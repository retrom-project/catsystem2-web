// SPDX-License-Identifier: MPL-2.0
import { EmoteAnimation } from './animation.mjs';
import { EmoteGeometry } from './geometry.mjs';
import { M2Variables } from './m2-variables.mjs';
import { M2Controllers } from './m2-controllers.mjs';
import { NativeMT19937 } from '../ppi/random.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { compareNativeBytes } from '../native/dictionary.mjs';

const f = Math.fround;
const TWO_PI = f(2 * Math.PI);
const PI = f(Math.PI);
const WAITING_CROSSFADE_FRAMES = 60;
const DIF_EASING = new Map([
  ['fix', 0],
  ['fade', 0],
  ['linear', 1],
  ['sin_fs', -f(1.2)],
  ['sin_sf', f(1.2)],
  ['sin_ss', 1],
]);

function modelBaseName(name) {
  if (!name) return '';
  const base = String(name).split(/[\\/]/).pop() ?? '';
  return base.replace(/\.[^.]+$/, '').toLowerCase();
}

function liveVariable(animation, name) {
  const controller = animation.references?.get(name)?.controller;
  if (controller) {
    if (controller.value instanceof Float32Array) return f(controller.value[0]);
    if (typeof controller.value === 'number') return f(controller.value);
  }
  return animation.variable(name);
}

function controllerSettled(animation, name) {
  const controller = animation.references?.get(name)?.controller;
  if (!controller) return true;
  return controller.state === 0 && !controller.queue?.length;
}

function resolveSame(list, target, reference) {
  if (!list?.length || !list.includes(target)) return target;
  let best = list[0];
  let bestDist = Math.abs(reference - best);
  for (let i = 1; i < list.length; i++) {
    const candidate = list[i];
    const dist = Math.abs(reference - candidate);
    if (dist < bestDist || (dist === bestDist && candidate < best)) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

function collectAppliedChanges(owner, prevCodes, prevTargets, definition) {
  const changes = new Map();
  for (const [index, options] of Object.entries(definition?.patterns ?? {})) {
    const oldCode = prevCodes[index];
    const newCode = owner.codes[index];
    if (newCode === undefined || newCode === oldCode) continue;
    const rule = definition.chains?.[index] ?? { curve: 'fix', frames: 1, pairs: {} };
    const transition = rule.pairs?.[`${oldCode}>${newCode}`] ?? rule;
    for (const name of new Set([
      ...Object.keys(options[oldCode]?.assignments ?? {}),
      ...Object.keys(options[newCode]?.assignments ?? {}),
    ])) {
      changes.set(name, {
        owner,
        definition,
        rule: transition,
        prevTarget: f(prevTargets.get(name) ?? 0),
        nextTarget: f(owner.targets.get(name) ?? 0),
      });
    }
  }
  for (const [index, code] of Object.entries(owner.codes)) {
    for (const name of Object.keys(definition?.patterns?.[index]?.[code]?.assignments ?? {})) {
      if (!prevTargets.has(name)) {
        changes.set(name, {
          owner,
          definition,
          rule: definition.chains?.[index] ?? { curve: 'fix', frames: 1, pairs: {} },
          prevTarget: 0,
          nextTarget: f(owner.targets.get(name) ?? 0),
        });
      }
    }
  }
  return changes;
}

function computeTransition(owner, name, rule, animate) {
  if (rule.curve === 'nomove') return null;
  const mode = DIF_EASING.get(rule.curve);
  if (mode === undefined) throw new Error(`Unsupported M2 DIF curve ${rule.curve}`);
  const speed = owner.speeds.get(name) ?? owner.speed;
  const duration =
    animate && owner.playing && owner.enabled && rule.curve !== 'fix' && rule.curve !== 'fade'
      ? f(f(rule.frames) / speed)
      : 0;
  if (!Number.isFinite(duration) || duration < 0)
    throw new Error(`Unverified M2 transition duration ${duration} (${name})`);
  return { duration, mode };
}

function evaluateWaitingTrack(track) {
  const duration = track.duration;
  if (!(duration > 0)) return 0;
  const elapsed = track.elapsed;
  if (track.algorithm === 0) {
    const split = track.startRatio * duration;
    let u;
    if (elapsed < split) {
      u = split > 0 ? (elapsed / split) * 0.5 : 0;
    } else {
      const rem = duration - split;
      u = (rem > 0 ? ((elapsed - split) / rem) * 0.5 : 0) + 0.5;
    }
    const s = Math.sin(u * TWO_PI + track.startPhase);
    return f(s < 0 ? track.minusAmp * s : track.plusAmp * s);
  }
  if (track.algorithm === 1) {
    const c = Math.cos((elapsed / duration) * TWO_PI);
    return f((1 - c) * 0.5 * (track.plusAmp + track.minusAmp) - track.minusAmp);
  }
  if (track.algorithm === 2) {
    const c = Math.cos((elapsed / duration) * TWO_PI);
    return f((c - 1) * 0.5 * (track.minusAmp + track.plusAmp) + track.plusAmp);
  }
  return 0;
}

class M2Waiting {
  constructor(random) {
    this.random = random;
    this.enabled = true;
    this.current = null;
    this.previous = null;
    this.crossfade = WAITING_CROSSFADE_FRAMES;
    this.lastFrame = null;
    this.applied = new Map();
  }
  get active() {
    return (this.enabled && Boolean(this.current || this.previous)) || this.applied.size > 0;
  }
  sampleRange(range) {
    const min = f(range?.[0] ?? 0);
    const max = f(range?.[1] ?? min);
    if (max <= min) return min;
    const span = Math.trunc(max - min);
    if (span <= 0) return min;
    return f(min + (this.random() % (span + 1)));
  }
  createMotionState(motion) {
    return {
      name: motion.name,
      tracks: motion.entries.map((entry) => {
        const durationRange = entry.durationRange ?? motion.time ?? [0, 0];
        return {
          variable: entry.variable,
          algorithm: entry.algorithm,
          minusRange: [...entry.minusRange],
          plusRange: [...entry.plusRange],
          durationRange: [...durationRange],
          startPhase: entry.startDir ? 0 : PI,
          startRatio: f(entry.startRatio),
          duration: this.sampleRange(durationRange),
          minusAmp: this.sampleRange(entry.minusRange),
          plusAmp: this.sampleRange(entry.plusRange),
          elapsed: 0,
        };
      }),
    };
  }
  setMotion(name, motions) {
    const targetName = name ? String(name) : '';
    if (!targetName) {
      if (this.current) {
        this.previous = this.current;
        this.current = null;
        this.crossfade = 0;
        this.lastFrame = null;
      }
      return false;
    }
    if (this.current?.name === targetName) return true;
    let motion = motions?.[targetName] ?? null;
    if (!motion && motions) {
      const lowered = targetName.toLowerCase();
      const matchedKey = Object.keys(motions).find((key) => key.toLowerCase() === lowered);
      if (matchedKey) motion = motions[matchedKey];
    }
    if (!motion) {
      if (this.current) {
        this.previous = this.current;
        this.current = null;
        this.crossfade = 0;
        this.lastFrame = null;
      }
      return false;
    }
    this.previous = this.current;
    this.current = this.createMotionState(motion);
    this.crossfade = this.previous ? 0 : WAITING_CROSSFADE_FRAMES;
    this.lastFrame = null;
    return true;
  }
  advanceState(state, step) {
    if (!state) return new Map();
    const outputs = new Map();
    for (const track of state.tracks) {
      track.elapsed += step;
      while (track.duration > 0 && track.elapsed >= track.duration) {
        track.elapsed -= track.duration;
        track.duration = this.sampleRange(track.durationRange);
        track.minusAmp = this.sampleRange(track.minusRange);
        track.plusAmp = this.sampleRange(track.plusRange);
      }
      outputs.set(track.variable, evaluateWaitingTrack(track));
    }
    return outputs;
  }
  update(frame) {
    if (!this.enabled) {
      const cleared = new Map();
      for (const name of this.applied.keys()) cleared.set(name, 0);
      return cleared;
    }
    const step = this.lastFrame === null ? 0 : (frame - this.lastFrame) >>> 0;
    if (step > 100000) throw new Error('M2 waiting frame delta exceeds its bounded update');
    this.lastFrame = frame;
    const nextOut = this.advanceState(this.current, step);
    let prevOut = null;
    if (this.previous) {
      this.crossfade = Math.min(WAITING_CROSSFADE_FRAMES, this.crossfade + step);
      if (this.crossfade < WAITING_CROSSFADE_FRAMES) {
        prevOut = this.advanceState(this.previous, step);
      } else {
        this.previous = null;
      }
    }
    const combined = new Map();
    const variables = new Set([
      ...this.applied.keys(),
      ...nextOut.keys(),
      ...(prevOut ? prevOut.keys() : []),
    ]);
    const ratio = prevOut ? this.crossfade / WAITING_CROSSFADE_FRAMES : 1;
    for (const name of variables) {
      const nextValue = nextOut.get(name) ?? 0;
      const value = prevOut
        ? f((1 - ratio) * (prevOut.get(name) ?? 0) + ratio * nextValue)
        : nextValue;
      combined.set(name, value);
    }
    return combined;
  }
  reset() {
    this.enabled = true;
    this.current = null;
    this.previous = null;
    this.crossfade = WAITING_CROSSFADE_FRAMES;
    this.lastFrame = null;
    this.applied.clear();
  }
  snapshot() {
    return structuredClone({
      enabled: this.enabled,
      current: this.current,
      previous: this.previous,
      crossfade: this.crossfade,
      lastFrame: this.lastFrame,
      applied: [...this.applied],
    });
  }
  restore(state) {
    this.enabled = Boolean(state.enabled);
    this.current = structuredClone(state.current ?? null);
    this.previous = structuredClone(state.previous ?? null);
    this.crossfade = state.crossfade ?? WAITING_CROSSFADE_FRAMES;
    this.lastFrame = state.lastFrame ?? null;
    this.applied = new Map(state.applied ?? []);
  }
}

function resolveModelRoot(document, pose) {
  if (pose?.character && pose?.motion && document.hasMotion?.(pose.character, pose.motion))
    return { object: pose.character, motion: pose.motion };
  return {};
}

// One script-visible M2 player. Parsed PSB documents/textures can be shared;
// controller, DIF and geometry state never belong to that shared document.
export class M2Model {
  constructor(
    document,
    { random, profiles, program, randomInteger = null, previousModel = null } = {},
  ) {
    this.document = document;
    this.profiles = profiles;
    this.animation = new EmoteAnimation(document, {
      random,
      resolveAnchor: (label) => this.geometry.anchor(label),
    });
    const initialPose = profiles && program != null ? profiles.pose(program, []) : null;
    this.geometry = new EmoteGeometry(
      document,
      this.animation,
      resolveModelRoot(document, initialPose),
    );
    this.variables = new M2Variables(this.animation);
    this.bodyVariables = new M2Variables(this.animation);
    this.patternShifts = new Map();
    this.shiftTransitions = new Set();
    this.pendingSettle = new Map();
    this.pendingGroupInertia = [];
    this.windowPosition = null;
    this.pendingWindowDelta = [0, 0];
    this._position = [0, 0];
    this.positionInitialized = false;
    this.scale = [1, 1];
    this.angle = 0;
    this.lastFrame = null;
    this.readyFrame = null;
    this.fadeFrames = profiles.fadeFrames;
    this.body = '';
    this.customTimeline = null;
    this.setProgram(program, { animate: false });
    this.integerRandom = randomInteger ? null : new NativeMT19937();
    const rng = randomInteger ?? (() => this.integerRandom.nextUint32());
    this.waiting = new M2Waiting(rng);
    this.external = new M2Controllers(this, rng);
    if (previousModel) this.applyGroupInertia(previousModel);
  }
  get position() {
    return this._position;
  }
  set position(value) {
    this._position = value;
    this.positionInitialized = true;
  }
  setProgram(program, options) {
    if (this.lastFrame !== null && this.readyFrame !== null)
      this.readyFrame = Math.min(this.readyFrame, this.lastFrame);
    const animate = options?.animate ?? true;
    const pose = this.profiles.pose(program, this.body ? this.body.split(',') : []);
    if (this.pose && pose.model !== this.pose.model)
      throw new Error('M2 model replacement requires a new document owner');
    const root = resolveModelRoot(this.document, pose);
    if (root.object && root.motion && this.geometry.root.name !== `${root.object}/${root.motion}`)
      this.geometry = new EmoteGeometry(this.document, this.animation, root);
    const sameFace = this.pose?.face === pose.face;
    const sameBody = this.pose?.body === pose.body;
    const prevFaceCodes = sameFace ? { ...this.variables.codes } : {};
    const prevBodyCodes = sameBody ? { ...this.bodyVariables.codes } : {};
    const prevFaceTargets = sameFace ? new Map(this.variables.targets) : new Map();
    const prevBodyTargets = sameBody ? new Map(this.bodyVariables.targets) : new Map();
    const prevShifts = new Map(this.patternShifts);
    const smoothSet = new Set([...(pose.face.smooth ?? []), ...(pose.body.smooth ?? [])]);
    const hasTransitionRules =
      Boolean(Object.keys(pose.face.same ?? {}).length) ||
      Boolean(Object.keys(pose.body.same ?? {}).length) ||
      Boolean(Object.keys(pose.face.start ?? {}).length) ||
      Boolean(Object.keys(pose.body.start ?? {}).length) ||
      smoothSet.size > 0;
    const liveBefore = new Map();
    if (hasTransitionRules) {
      for (const name of new Set([...prevFaceTargets.keys(), ...prevBodyTargets.keys()]))
        liveBefore.set(name, liveVariable(this.animation, name));
    }
    if (!sameFace) this.variables.codes = {};
    if (!sameBody) this.bodyVariables.codes = {};
    this.program = program;
    this.pose = pose;
    this.variables.apply(pose.face, pose.requestedCodes, options);
    this.bodyVariables.apply(pose.body, pose.requestedBodyCodes, options);
    pose.codes = this.variables.codes;
    pose.bodyCodes = this.bodyVariables.codes;

    const allChanges = new Map([
      ...collectAppliedChanges(this.variables, prevFaceCodes, prevFaceTargets, pose.face),
      ...collectAppliedChanges(this.bodyVariables, prevBodyCodes, prevBodyTargets, pose.body),
    ]);
    const nextShifts = new Map();
    for (const [name, prev] of prevShifts) {
      if (prev.value !== 0) nextShifts.set(name, { value: 0, curve: 'linear', frames: 20 });
    }
    for (const [definition, codes] of [
      [pose.face, this.variables.codes],
      [pose.body, this.bodyVariables.codes],
    ]) {
      const shifts = definition.patternShifts ?? {};
      for (const [digit, code] of Object.entries(codes)) {
        for (const entry of shifts[digit]?.[code] ?? []) {
          nextShifts.set(entry.variable, {
            value: f(entry.value),
            curve: entry.curve,
            frames: entry.frames,
          });
        }
      }
    }
    this.patternShifts = new Map([...nextShifts].filter(([, shift]) => shift.value !== 0));

    // Pass 1: apply `#same` / `#start` / `#smooth` and active `#pattern_shift`
    // offsets to variables already transitioning from `#pattern` changes.
    for (const [name, change] of allChanges) {
      this.pendingSettle.delete(name);
      this.shiftTransitions.delete(name);
      if (this.variables.pins.has(name) || this.bodyVariables.pins.has(name)) continue;
      const { owner, definition, rule, prevTarget, nextTarget } = change;
      const transition = computeTransition(owner, name, rule, animate);
      if (!transition) continue;
      const prevShift = f(prevShifts.get(name)?.value ?? 0);
      const nextShift = f(nextShifts.get(name)?.value ?? 0);
      const scale = owner.scales.get(name) ?? owner.scale;
      const rawStart = f(prevTarget + prevShift);
      const rawEnd = f(nextTarget + nextShift);
      if (transition.duration === 0) {
        if (nextShift !== 0) owner.drive(name, rawEnd, rule, false);
        continue;
      }
      if (smoothSet.has(name)) {
        if (nextShift !== 0) owner.drive(name, rawEnd, rule, animate);
        continue;
      }
      let w0 = rawStart;
      let w1 = rawEnd;
      const sameList =
        definition.same?.[name] ??
        (definition === pose.face ? pose.body.same?.[name] : pose.face.same?.[name]);
      if (sameList?.length) {
        w0 = resolveSame(sameList, w0, w1);
        w1 = resolveSame(sameList, w1, w0);
      }
      const startList =
        definition.start?.[name] ??
        (definition === pose.face ? pose.body.start?.[name] : pose.face.start?.[name]);
      for (const entry of startList ?? []) {
        if (entry.from === w0) {
          w0 = entry.to;
          break;
        }
      }
      const prevLive = liveBefore.has(name) ? liveBefore.get(name) : f(rawStart * scale);
      const needsStartSnap = w0 !== rawStart || (hasTransitionRules && f(w0 * scale) !== prevLive);
      const needsTargetRedrive = w1 !== rawEnd || nextShift !== 0;
      if (needsStartSnap || needsTargetRedrive) {
        if (needsStartSnap) this.animation.setVariable(name, f(w0 * scale), 0, 0);
        owner.activeTransitions.add(name);
        this.animation.setVariable(name, f(w1 * scale), transition.duration, transition.mode);
        if (w1 !== rawEnd) this.pendingSettle.set(name, f(rawEnd * scale));
      }
    }

    // Pass 2: drive `#pattern_shift` transitions (and `linear 20` resets) for
    // variables whose own `#pattern` digit did not change in this `setProgram`.
    for (const [name, shift] of nextShifts) {
      if (allChanges.has(name)) continue;
      if (this.variables.pins.has(name) || this.bodyVariables.pins.has(name)) continue;
      const prevShift = f(prevShifts.get(name)?.value ?? 0);
      const nextShift = f(shift.value);
      if (nextShift === prevShift) continue;
      const owner = this.bodyVariables.targets.has(name) ? this.bodyVariables : this.variables;
      const transition = computeTransition(owner, name, shift, animate);
      if (!transition) continue;
      const base = f(owner.targets.get(name) ?? 0);
      const scale = owner.scales.get(name) ?? owner.scale;
      this.pendingSettle.delete(name);
      if (transition.duration > 0) this.shiftTransitions.add(name);
      else this.shiftTransitions.delete(name);
      this.animation.setVariable(
        name,
        f(f(base + nextShift) * scale),
        transition.duration,
        transition.mode,
      );
    }

    if (this.idle !== pose.idle) {
      if (this.idle) this.animation.timelines.stop(this.idle);
      this.idle = pose.idle;
      if (this.idle && this.document.timelines.has(this.idle))
        this.animation.timelines.play(this.idle, 0);
    }
    this.external?.setPose(pose);
  }
  applyGroupInertia(previousModel, nextModel = this.pose?.model) {
    const prevBase = modelBaseName(previousModel);
    const nextBase = modelBaseName(nextModel);
    if (!prevBase || !nextBase || prevBase === nextBase) return false;
    const groups = { ...(this.pose?.face?.groups ?? {}), ...(this.pose?.body?.groups ?? {}) };
    const prevGroup = groups[prevBase];
    if (prevGroup === undefined || prevGroup !== groups[nextBase]) return false;
    const groupInertia = new Set([
      ...(this.pose?.face?.groupInertia ?? []),
      ...(this.pose?.body?.groupInertia ?? []),
    ]);
    if (!groupInertia.size) return false;
    const rules = [
      ...(this.pose?.face?.inertiaFromChange ?? []),
      ...(this.pose?.body?.inertiaFromChange ?? []),
    ].filter((rule) => groupInertia.has(rule.source));
    if (!rules.length) return false;
    this.pendingGroupInertia.push(...rules);
    return true;
  }
  setWaitingMotion(name) {
    const motions = {
      ...(this.pose?.face?.waitingMotions ?? {}),
      ...(this.pose?.body?.waitingMotions ?? {}),
    };
    return this.waiting.setMotion(name, motions);
  }
  setWaitingEnabled(enabled) {
    this.waiting.enabled = Boolean(enabled);
  }
  setWindowPosition(x, y) {
    const nx = f(x);
    const ny = f(y);
    if (!this.profiles?.linkedWithWindow) {
      this.windowPosition = [nx, ny];
      return false;
    }
    if (this.windowPosition !== null) {
      this.pendingWindowDelta[0] = f(this.pendingWindowDelta[0] + f(nx - this.windowPosition[0]));
      this.pendingWindowDelta[1] = f(this.pendingWindowDelta[1] + f(ny - this.windowPosition[1]));
    }
    this.windowPosition = [nx, ny];
    return true;
  }
  setBody(program, options) {
    this.body = program;
    this.setProgram(this.program, options);
  }
  get bodySelection() {
    return Object.entries(this.pose.body.patterns)
      .map(
        ([digit, options]) =>
          (options[this.bodyVariables.codes[digit]]
            ? this.bodyVariables.codes[digit]
            : undefined) ??
          Object.keys(options).sort((a, b) =>
            compareNativeBytes(encodeCP932(a), encodeCP932(b)),
          )[0] ??
          '$',
      )
      .join(',');
  }
  playTimeline(label) {
    if (this.customTimeline) this.animation.timelines.stop(this.customTimeline);
    this.customTimeline = null;
    if (!label || !this.document.timelines.has(label)) return;
    this.animation.timelines.play(label, 1);
    this.customTimeline = label;
  }
  update(frame) {
    frame >>>= 0;
    const initial = this.lastFrame === null,
      elapsed = initial ? 1 : (frame - this.lastAnimationFrame) >>> 0;
    this.firstFrame ??= frame;
    this.readyFrame ??= (frame + this.fadeFrames + 1) >>> 0;
    this.lastFrame = frame;
    const pose = this.pose,
      offset = f(1 - this.scale[0]);
    const context = { active: frame >= this.readyFrame, initial };
    this.variables.beforeUpdate();
    this.bodyVariables.beforeUpdate();
    for (const name of this.shiftTransitions)
      if (controllerSettled(this.animation, name)) this.shiftTransitions.delete(name);
    if (context.active) {
      const inertia = this.external?.inertia;
      if (
        this.pendingGroupInertia.length &&
        inertia &&
        inertia.enabled &&
        this.positionInitialized
      ) {
        const queued = this.pendingGroupInertia.splice(0);
        for (const rule of queued) {
          inertia.sources.set(rule.source, f(this.animation.variable(rule.source)));
          const spring = inertia.springs.get(rule.target);
          const material = inertia.materials[rule.target];
          if (spring && material && rule.limit) {
            const impulse = f(f(material.limit) * f(1 / f(rule.limit)));
            spring.position = f(spring.position - impulse);
          }
        }
      }
      if (this.pendingWindowDelta[0] !== 0 || this.pendingWindowDelta[1] !== 0) {
        const [dx, dy] = this.pendingWindowDelta;
        this.pendingWindowDelta[0] = this.pendingWindowDelta[1] = 0;
        if (
          this.profiles?.linkedWithWindow &&
          inertia &&
          inertia.enabled &&
          this.positionInitialized
        ) {
          for (const [names, delta] of [
            [inertia.definition.inertiaLR, dx],
            [inertia.definition.inertiaUD, dy],
          ])
            for (const name of names) {
              const spring = inertia.springs.get(name);
              if (spring) spring.position = f(spring.position - delta);
            }
        }
      }
    }
    this.external.beforeUpdate(frame, context);
    if (context.active && this.waiting.active) {
      const offsets = this.waiting.update(frame);
      const inertia = this.external?.inertia;
      for (const [name, offset] of offsets) {
        if (this.variables.pins.has(name) || this.bodyVariables.pins.has(name)) continue;
        if (!controllerSettled(this.animation, name)) continue;
        const prevApplied = f(this.waiting.applied.get(name) ?? 0);
        let base;
        if (inertia?.springs.has(name)) {
          base = inertia.contribution(name);
        } else if (this.bodyVariables.targets.has(name)) {
          const shift = this.patternShifts.get(name)?.value ?? 0;
          const scale = this.bodyVariables.scales.get(name) ?? this.bodyVariables.scale;
          base = f(f(this.bodyVariables.targets.get(name) + shift) * scale);
        } else if (this.variables.targets.has(name)) {
          const shift = this.patternShifts.get(name)?.value ?? 0;
          const scale = this.variables.scales.get(name) ?? this.variables.scale;
          base = f(f(this.variables.targets.get(name) + shift) * scale);
        } else {
          base = f(liveVariable(this.animation, name) - prevApplied);
        }
        this.animation.setVariable(name, f(base + offset));
        const activeTrack =
          this.waiting.enabled &&
          (this.waiting.current?.tracks.some((t) => t.variable === name) ||
            this.waiting.previous?.tracks.some((t) => t.variable === name));
        if (offset !== 0 || activeTrack) this.waiting.applied.set(name, offset);
        else this.waiting.applied.delete(name);
      }
    }
    const screenMag = f(this.profiles?.screenMag ?? 1),
      baseX = f(Math.trunc(f(f(Math.trunc(pose.positionX)) * screenMag)) | 0),
      baseY = f(Math.trunc(f(f(Math.trunc(pose.positionY)) * screenMag)) | 0);
    this.animation.setRoot('position', [
      f(f(this.position[0] + baseX) + f(f(pose.scaleOffsetX) * offset)),
      f(f(this.position[1] + baseY) + f(f(pose.scaleOffsetY) * offset)),
    ]);
    // The original PSB path uses the X factor for both axes. Y is retained
    // for queries and image fallback; it is not a second DLL scale argument.
    this.animation.setRoot('scale', [f(f(pose.scaleX) * this.scale[0])]);
    this.animation.setRoot('angle', this.angle);
    if (initial || context.active) {
      this.animation.update(elapsed);
      this.lastAnimationFrame = frame;
    }
    if (this.pendingSettle.size) {
      let settledAny = false;
      for (const [name, target] of this.pendingSettle) {
        if (!controllerSettled(this.animation, name)) continue;
        this.pendingSettle.delete(name);
        if (this.variables.pins.has(name) || this.bodyVariables.pins.has(name)) continue;
        this.animation.setVariable(name, target, 0, 0);
        settledAny = true;
      }
      if (settledAny) this.animation.update(0);
    }
    for (const name of this.shiftTransitions)
      if (controllerSettled(this.animation, name)) this.shiftTransitions.delete(name);
    this.variables.pending = this.bodyVariables.pending = false;
    this.external.afterUpdate(frame, context);
    if (this.finishHold && !this.sameRenderPose(this.finishHold.base)) this.finishHold = null;
    if (!this.finishHold) this.geometry.update();
    return this.geometry;
  }
  get busy() {
    return (
      this.variables.busy ||
      this.bodyVariables.busy ||
      this.shiftTransitions.size > 0 ||
      this.pendingSettle.size > 0 ||
      Boolean(this.external?.busy)
    );
  }
  setHitVariables(value) {
    if (!this.pose.hasFaceDescriptor) return;
    for (const name of this.pose.face.hitVariables) this.animation.setVariable(name, value);
    // The engine's effect command commits one player update before a same-
    // callback bitmap capture. This does not advance the World or DIF clocks.
    this.animation.update(1);
    if (this.finishHold && !this.sameRenderPose(this.finishHold.base)) this.finishHold = null;
    if (!this.finishHold) this.geometry.update();
  }
  prepareFadeSource() {
    // A document replacement captures the old program's requested pose, not
    // its transient automatic blink/lip values or an earlier crossfade.
    for (const variables of [this.variables, this.bodyVariables]) {
      for (const [name, value] of [...variables.targets, ...variables.pins]) {
        const shift = variables.pins.has(name) ? 0 : (this.patternShifts.get(name)?.value ?? 0);
        this.animation.setVariable(
          name,
          f(f(value + shift) * (variables.scales.get(name) ?? variables.scale)),
        );
      }
    }
    for (const [name, shift] of this.patternShifts) {
      if (
        this.variables.pins.has(name) ||
        this.bodyVariables.pins.has(name) ||
        this.variables.targets.has(name) ||
        this.bodyVariables.targets.has(name)
      )
        continue;
      this.animation.setVariable(
        name,
        f(shift.value * (this.variables.scales.get(name) ?? this.variables.scale)),
      );
    }
    this.pendingSettle.clear();
    this.shiftTransitions.clear();
    for (const { controller } of this.animation.controls.transition) controller.reset();
    this.animation.update(1);
    this.finishHold = null;
    this.geometry.update();
  }
  requestFade(frames) {
    this.fadeFrames = frames >>> 0;
    if (this.lastFrame === null) return;
    this.prepareFadeSource();
    this.external.setPose(this.pose);
    this.external.blink.pending.clear();
    this.external.lip.pending.clear();
    this.firstFrame = (this.lastFrame + 1) >>> 0;
    this.readyFrame = (this.firstFrame + this.fadeFrames) >>> 0;
  }
  finish() {
    const rendered = this.finishHold?.rendered ?? this.renderPose();
    this.variables.finish();
    this.bodyVariables.finish();
    const shiftNames = new Set([...this.patternShifts.keys(), ...this.shiftTransitions]);
    for (const name of shiftNames) {
      if (this.variables.pins.has(name) || this.bodyVariables.pins.has(name)) continue;
      const owner = this.bodyVariables.targets.has(name) ? this.bodyVariables : this.variables;
      const base = f(owner.targets.get(name) ?? 0);
      const shift = f(this.patternShifts.get(name)?.value ?? 0);
      const scale = owner.scales.get(name) ?? owner.scale;
      this.animation.setVariable(name, f(f(base + shift) * scale));
    }
    for (const [name, settled] of this.pendingSettle) {
      if (this.variables.pins.has(name) || this.bodyVariables.pins.has(name)) continue;
      this.animation.setVariable(name, settled);
    }
    this.shiftTransitions.clear();
    this.pendingSettle.clear();
    for (const { controller } of this.animation.controls.transition) controller.reset();
    this.animation.update(1);
    // Skip advances/settles controllers without redrawing the actor's retained
    // model target. A later visible parameter change invalidates that target.
    this.finishHold = { base: this.renderPose(), rendered };
  }
  renderPose() {
    return {
      bound: [...this.animation.bound],
      mirror: this.animation.mirrorChanged,
      root: Object.fromEntries(
        ['position', 'scale', 'angle', 'color'].map((name) => [
          name,
          typeof this.animation.root[name].value === 'number'
            ? [this.animation.root[name].value]
            : [...this.animation.root[name].value],
        ]),
      ),
    };
  }
  sameRenderPose(pose) {
    const a = this.animation;
    return (
      pose.mirror === a.mirrorChanged &&
      pose.bound.length === a.bound.size &&
      pose.bound.every(([name, value]) => Object.is(value, a.bound.get(name))) &&
      Object.entries(pose.root).every(([name, values]) =>
        values.every((v, i) =>
          Object.is(
            v,
            typeof a.root[name].value === 'number' ? a.root[name].value : a.root[name].value[i],
          ),
        ),
      )
    );
  }
  restoreRenderPose(pose) {
    this.animation.bound = new Map(pose.bound);
    this.animation.mirrorChanged = pose.mirror;
    for (const [name, values] of Object.entries(pose.root)) {
      if (typeof this.animation.root[name].value === 'number')
        this.animation.root[name].value = values[0];
      else this.animation.root[name].value.set(values);
    }
  }
  snapshot() {
    return structuredClone({
      finishHold: this.finishHold ?? null,
      program: this.program,
      body: this.body,
      position: this.position,
      positionInitialized: this.positionInitialized,
      scale: this.scale,
      angle: this.angle,
      lastFrame: this.lastFrame,
      lastAnimationFrame: this.lastAnimationFrame,
      idle: this.idle,
      customTimeline: this.customTimeline ?? null,
      animation: this.animation.snapshot(),
      variables: this.variables.snapshot(),
      bodyVariables: this.bodyVariables.snapshot(),
      patternShifts: [...this.patternShifts],
      shiftTransitions: [...this.shiftTransitions],
      pendingSettle: [...this.pendingSettle],
      pendingGroupInertia: this.pendingGroupInertia,
      waiting: this.waiting.snapshot(),
      windowPosition: this.windowPosition,
      pendingWindowDelta: this.pendingWindowDelta,
      readyFrame: this.readyFrame,
      fadeFrames: this.fadeFrames,
      firstFrame: this.firstFrame,
      external: this.external.snapshot(),
      integerRandom: this.integerRandom?.snapshot() ?? null,
    });
  }
  restore(state) {
    for (const key of [
      'program',
      'body',
      'position',
      'scale',
      'angle',
      'lastFrame',
      'lastAnimationFrame',
      'readyFrame',
      'fadeFrames',
      'firstFrame',
      'idle',
      'customTimeline',
      'positionInitialized',
    ])
      this[key] = structuredClone(state[key]);
    this.pose = this.profiles.pose(this.program, this.body ? this.body.split(',') : []);
    const root = resolveModelRoot(this.document, this.pose);
    if (root.object && root.motion && this.geometry.root.name !== `${root.object}/${root.motion}`)
      this.geometry = new EmoteGeometry(this.document, this.animation, root);
    this.animation.restore(state.animation);
    this.variables.restore(state.variables);
    this.bodyVariables.restore(state.bodyVariables);
    this.patternShifts = new Map(structuredClone(state.patternShifts ?? []));
    this.shiftTransitions = new Set(state.shiftTransitions ?? []);
    this.pendingSettle = new Map(state.pendingSettle ?? []);
    this.pendingGroupInertia = structuredClone(state.pendingGroupInertia ?? []);
    if (state.waiting) this.waiting.restore(state.waiting);
    else this.waiting.reset();
    this.windowPosition = structuredClone(state.windowPosition ?? null);
    this.pendingWindowDelta = structuredClone(state.pendingWindowDelta ?? [0, 0]);
    this.pose.codes = this.variables.codes;
    this.pose.bodyCodes = this.bodyVariables.codes;
    this.external.setPose(this.pose);
    this.external.restore(state.external);
    if (state.integerRandom) this.integerRandom.restore(state.integerRandom);
    this.finishHold = structuredClone(state.finishHold);
    if (this.finishHold) {
      const current = this.renderPose();
      this.restoreRenderPose(this.finishHold.rendered);
      this.geometry.update();
      this.restoreRenderPose(current);
    } else this.geometry.update();
  }
}
