// SPDX-License-Identifier: MPL-2.0
import { parseXML } from '../../xml.mjs';
import { f, integer, alpha, opacity, uv, anchorOffset } from './common.mjs';
import { trailGroups } from './trail.mjs';
import { easeOut } from './wc-extra.mjs';

const AXIS_INDEX = { x: 0, y: 1, z: 2 };
const SLOT_FIELDS = {
  startpos: 'startPos',
  endpos: 'endPos',
  startrot: 'startRot',
  endrot: 'endRot',
  startscale: 'startScale',
  endscale: 'endScale',
};
const KEY_RE = /^(startpos|endpos|startrot|endrot|startscale|endscale)([xyz])([1-8])$/;

function emptyWordSlot() {
  return {
    startPos: [0, 0, 0],
    endPos: [0, 0, 0],
    startRot: [0, 0, 0],
    endRot: [0, 0, 0],
    startScale: [0, 0, 0],
    endScale: [0, 0, 0],
  };
}

function parseText01Plist(data) {
  const xml = parseXML(new TextDecoder().decode(data).replace(/<!DOCTYPE[^>]*>/g, '')),
    nodes = xml.node('dict')?.children;
  if (xml.name !== 'plist' || !nodes) throw new Error('PPI text01 requires a plist dictionary');
  let numword = 0;
  const wordSlots = Array.from({ length: 8 }, emptyWordSlot);
  for (let n = 0; n + 1 < nodes.length; n += 2) {
    if (nodes[n].name !== 'key') throw new Error('PPI text01 dictionary key is missing');
    const key = nodes[n].text,
      raw = Number(nodes[n + 1].text);
    if (key === 'numword') {
      if (!Number.isFinite(raw)) throw new Error('PPI text01 invalid numeric field numword');
      numword = integer(f(raw));
      continue;
    }
    const match = KEY_RE.exec(key);
    if (!match) continue;
    if (!Number.isFinite(raw)) throw new Error('PPI text01 invalid numeric field ' + key);
    const [, prefix, axis, slotStr] = match,
      slot = wordSlots[Number(slotStr) - 1],
      field = SLOT_FIELDS[prefix],
      axisIdx = AXIS_INDEX[axis];
    // Original binary reads startroty{1..8} as int32 before converting to float32.
    slot[field][axisIdx] = prefix === 'startrot' && axis === 'y' ? f(integer(f(raw))) : f(raw);
  }
  return { numword: Math.max(1, numword), wordSlots };
}

function resetWord(instance, g) {
  const s = instance.state,
    h = instance.host,
    group = s.groups[g],
    head = instance.particle(group.head),
    v = s.particles[group.head],
    cfg = s.wordSlots[g] ?? emptyWordSlot();
  head.base.x = f(instance.parameters.width * 0.5);
  head.base.y = f(instance.parameters.height * 0.5);
  uv(head, f((g & 3) * 0.25), f((g >>> 2) * 0.25), 0.25, 0.25);
  alpha(head, 0);
  v.startPos = [...cfg.startPos];
  v.endPos = [...cfg.endPos];
  v.startScale = [...cfg.startScale];
  v.endScale = [...cfg.endScale];
  v.startRot = [...cfg.startRot];
  v.endRot = [...cfg.endRot];
  head.pos.set(v.startPos);
  head.rot.set(v.startRot);
  head.scale.set(v.startScale);
  v.d0 = integer(s.delay);
  v.d1 = integer(s.flyDur);
  v.d2 = integer(f(s.holdBase - f(((s.spawnInterval + 1) * g) | 0)));
  v.d3 = 20;
  v.d4 = 10;
  v.d5 = 5;
  v.drift = [
    f(f(f(h.frand() * 2) - 1) * f(0.05)),
    f(f(f(h.frand() * 2) - 1) * f(0.05)),
    f(f(f(h.frand() * 2) - 1) * f(0.05)),
  ];
  v.tick = 0;
  v.mode = 0;
  v.mark = 0;
  v.prevPos = [...v.startPos];
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailState = s.particles[n];
    tailState.tick = 0;
    tailState.mode = 0;
    tailState.life = 0;
    tail.base.set(head.base);
    for (let k = 0; k < 4; k++) {
      tail.vertices[k].u = head.vertices[k].u;
      tail.vertices[k].v = head.vertices[k].v;
    }
    alpha(tail, 0);
  }
}

function spawnTail(instance, group, head) {
  const s = instance.state;
  for (let idx = 0; idx < group.tails.length; idx++) {
    const n = group.tails[idx],
      tailState = s.particles[n];
    if (tailState.mode !== 0) continue;
    const tail = instance.particle(n);
    tail.pos.set([head.pos.x, head.pos.y, f(head.pos.z + f(idx))]);
    tail.disp = 1;
    tail.scale.set(head.scale);
    tail.rot.set(head.rot);
    tailState.life = group.tails.length;
    tailState.tick = 0;
    tailState.mode = 1;
    opacity(tail, 0);
    break;
  }
}

function updateTrailsEarly(instance, group, step) {
  const s = instance.state,
    h = instance.host;
  for (let idx = 0; idx < group.tails.length; idx++) {
    const n = group.tails[idx],
      tailState = s.particles[n];
    if (tailState.mode === 0) continue;
    const tail = instance.particle(n);
    opacity(tail, h.LinearInt(10, 0, 0, f(tailState.life), f(tailState.tick)));
    tailState.tick = (tailState.tick + step) | 0;
    // Preserve original inverted comparison (life > tick) in modes 1 and 2.
    if (tailState.life > tailState.tick) {
      opacity(tail, 0);
      tailState.mode = 0;
    }
  }
}

function updateTrailsGlow(instance, group, step, fadeDur) {
  const s = instance.state,
    h = instance.host;
  for (let idx = 0; idx < group.tails.length; idx++) {
    const n = group.tails[idx],
      tailState = s.particles[n];
    if (tailState.mode === 0) continue;
    const tail = instance.particle(n);
    opacity(tail, h.LinearInt(10, 0, 0, fadeDur, f(tailState.tick)));
    tail.scale.x = f(tail.scale.x * f(1.006));
    tail.scale.y = f(tail.scale.y * f(1.006));
    tailState.tick = (tailState.tick + step) | 0;
    if (tailState.tick > 30) {
      tailState.mode = 0;
      opacity(tail, 0);
    }
  }
}

export const text01 = {
  name: 'text01-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      first = integer(r[0]),
      second = integer(r[1]),
      suffix =
        second < 0 ? '-' + String(-second).padStart(2, '0') : String(second).padStart(3, '0'),
      name = 'ptcl' + first + suffix + '.plist',
      len = instance.host.LoadParticleData(name);
    delete s.groups;
    delete s.particles;
    if (!len) return;
    const data = new Uint8Array(len);
    instance.host.LoadParticleData(name, data);
    const parsed = parseText01Plist(data);
    s.numword = parsed.numword;
    s.wordSlots = parsed.wordSlots;
    if (r[2] !== 0) instance.blendMode = 1;
    s.flyDur = r[3];
    s.spawnInterval = integer(r[4]);
    s.delay = r[5];
    s.holdBase = r[6];
    s.active = 1;
    s.spawnCounter = 0;
    s.elapsed = 0;
    const groupSize = Math.floor((instance.count >>> 0) / (s.numword >>> 0));
    trailGroups(instance, groupSize);
    for (let g = 0; g < s.groups.length; g++) resetWord(instance, g);
  },
  exec(instance) {
    const s = instance.state;
    if (!s.groups) return;
    if (s.delay > 0) {
      s.delay = f(s.delay - 1);
      return;
    }
    const h = instance.host,
      dt = f((instance.frame - instance.before) >>> 0),
      step = integer(dt),
      offset = anchorOffset(instance);
    if (s.spawnCounter > s.spawnInterval) {
      s.active = Math.min(s.groups.length, (s.active + 1) | 0);
      s.spawnCounter = 0;
    }
    let tmpPos = [0, 0, 0];
    const active = Math.min(s.active, s.groups.length);
    for (let g = 0; g < active; g++) {
      const group = s.groups[g],
        v = s.particles[group.head],
        head = instance.particle(group.head);
      if (v.mode === 0) v.mode = 1;
      if (v.mode === 1) {
        const e = integer(f((v.tick - v.mark) | 0)),
          pos = easeOut(h, v.startPos, v.endPos, f(e), f(v.d1));
        tmpPos = [pos[0], pos[1], pos[2]];
        head.pos.set(pos);
        head.rot.set(easeOut(h, v.startRot, v.endRot, f(e), f(v.d1)));
        head.scale.set(easeOut(h, v.startScale, v.endScale, f(e), f(v.d1)));
        const dx = f(pos[0] - v.prevPos[0]),
          dy = f(pos[1] - v.prevPos[1]),
          dz = f(pos[2] - v.prevPos[2]),
          dist = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + f(dz * dz))));
        opacity(head, h.LinearInt(255, 50, f(0.01), 30, dist));
        spawnTail(instance, group, head);
        updateTrailsEarly(instance, group, step);
        if (e > v.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = integer(f((v.tick - v.mark) | 0));
        head.pos.x = f(head.pos.x + v.drift[0]);
        head.pos.y = f(head.pos.y + v.drift[1]);
        head.pos.z = f(head.pos.z + v.drift[2]);
        opacity(head, 255);
        updateTrailsEarly(instance, group, step);
        if (e > v.d2) {
          v.mode = 3;
          v.mark = v.tick;
          opacity(head, 0);
          instance.blendMode = 1;
          for (const vtx of head.vertices) vtx.v = f(vtx.v + 0.5);
          for (const n of group.tails) {
            for (const vtx of instance.particle(n).vertices) vtx.v = f(vtx.v + 0.5);
          }
        }
      } else if (v.mode === 3) {
        const e = integer(f((v.tick - v.mark) | 0));
        head.pos.x = f(head.pos.x + v.drift[0]);
        head.pos.y = f(head.pos.y + v.drift[1]);
        head.pos.z = f(head.pos.z + v.drift[2]);
        opacity(head, h.LinearInt(0, 255, 0, f(v.d3), f(e)));
        spawnTail(instance, group, head);
        updateTrailsGlow(instance, group, step, 30);
        if (e > v.d3) {
          v.mode = 4;
          v.mark = v.tick;
        }
      } else if (v.mode === 4) {
        const e = integer(f((v.tick - v.mark) | 0));
        head.pos.x = f(head.pos.x + v.drift[0]);
        head.pos.y = f(head.pos.y + v.drift[1]);
        head.pos.z = f(head.pos.z + v.drift[2]);
        updateTrailsGlow(instance, group, step, 30);
        if (e > v.d4) {
          v.mode = 5;
          v.mark = v.tick;
        }
      } else if (v.mode === 5) {
        const e = integer(f((v.tick - v.mark) | 0));
        head.pos.x = f(head.pos.x + v.drift[0]);
        head.pos.y = f(head.pos.y + v.drift[1]);
        head.pos.z = f(head.pos.z + v.drift[2]);
        head.scale.x = f(head.scale.x * f(1.15));
        head.scale.y = f(head.scale.y * f(0.85));
        opacity(head, h.LinearInt(255, 0, 0, f(v.d5), f(e)));
        updateTrailsGlow(instance, group, step, f(v.d5));
      }
      head.pos.x = f(head.pos.x + offset[0]);
      head.pos.y = f(head.pos.y + offset[1]);
      v.prevPos = [tmpPos[0], tmpPos[1], tmpPos[2]];
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = (s.elapsed + step) | 0;
    s.spawnCounter = (s.spawnCounter + 1) | 0;
  },
  stop() {},
};
