// SPDX-License-Identifier: MPL-2.0
import { mapABIMessage } from './messages.mjs';

// Observation is deliberately separate from admission. A family resemblance or
// an immediate in a wrapper is not proof of the complete slot's semantics.
export const NATIVE_ABI_OBSERVATION_LIMIT = 1024;

function anchorChecks(abi, anchors) {
  const mapped = (channel, message, kind) => {
    try {
      return mapABIMessage(abi.profile, channel, 'raw', message, kind);
    } catch {
      return null;
    }
  };
  const notification = (id) =>
    anchors?.observedScriptNotifications?.[id] ?? anchors?.scriptNotifications?.[id] ?? null;
  return [
    ['blockSizes', anchors?.blockSizes ?? null, abi.configuration.blockSizes, 360],
    ['systemVoiceRows', anchors?.systemVoiceRows ?? null, abi.configuration.systemVoiceRows, 583],
    [
      'systemVoiceQueryWordIndex',
      anchors?.systemVoiceQueryWordIndex ?? null,
      abi.configuration.systemVoiceQueryWordIndex,
      589,
    ],
    ['soundFirst', anchors?.soundFirst ?? null, abi.sound.firstMessage + 2, 156],
    ['drawEnable', anchors?.drawEnable ?? null, shifted(mapped('area', 257, 26), 29), 262],
    [
      'particleTaskMessageStart',
      anchors?.particleTaskMessageStart ?? null,
      abi.particle.taskMessageStart,
      272,
    ],
    ['controlFirst', anchors?.controlFirst ?? null, shifted(mapped('control', 353, 40), 24), 520],
    ...[570, 571, 572].map((id) => [
      `scriptNotifications.${id}`,
      notification(id),
      abi.messages.scriptNotifications?.[id] ?? null,
      id,
    ]),
    ['textCp932First', anchors?.textCp932First ?? null, abi.text.resourceMessages.first.cp932, 611],
    [
      'screenMosaicFirst',
      anchors?.screenMosaicFirst ?? null,
      shifted(mapped('screen', 516), -9),
      690,
    ],
  ].map(([name, observed, expected, slot]) => ({
    name,
    slot,
    observed,
    expected: expected ?? null,
    status:
      observed === null || expected === null || expected === undefined
        ? 'missing'
        : JSON.stringify(observed) === JSON.stringify(expected)
          ? 'match'
          : 'conflict',
    scope: 'wrapper-anchor-only',
  }));
}

const shifted = (value, delta) => (value === null ? null : value + delta);

function slotAssessment(abi, origin, table, entry) {
  const canonicalID = entry.canonicalID ?? entry.id,
    checks = anchorChecks(abi, origin.anchors),
    localChecks = table === 'main' ? checks.filter((check) => check.slot === entry.id) : [],
    modernTail =
      origin.route === 'dynamic' &&
      origin.anchors?.features.string8 &&
      table === 'main' &&
      entry.id >= 1055,
    recognized =
      table === 'main' && entry.id === 1063 && origin.anchors?.hasUtf8FromCP932At1063 === true;
  const reasons = [
    origin.route === 'structural' ? 'unverified-structural-slot' : 'unverified-family-slot',
  ];
  if (modernTail && !recognized) reasons.push('table-length-semantic');
  if (entry.status === 'reserved' || entry.status === 'constant-zero')
    reasons.push('unverified-stub-semantics');
  if (localChecks.some((check) => check.status === 'missing')) reasons.push('missing-anchor');
  if (localChecks.some((check) => check.status === 'conflict')) reasons.push('conflicting-anchor');
  return {
    canonicalID,
    semantic: entry.name,
    status: entry.status,
    reasons,
    evidence: {
      // This evidence belongs to the selected declaration, not the new EXE.
      inheritedDeclaration: {
        profile: origin.templateProfile ?? abi.profile,
        evidence: entry.evidence ?? null,
        signatureReview: abi.tables[table].entries[entry.id].signature.review ?? null,
        provesCurrentBuild: false,
      },
      mainCount: origin.anchors?.mainCount ?? origin.structure?.mainCount ?? null,
      structuralChecks: origin.structure ?? null,
      features: origin.anchors?.features ?? null,
      anchors: checks,
      recognizedMapping: recognized
        ? {
            kind: 'utf8-from-cp932-wrapper-shape',
            id: 1063,
            canonicalID,
            provesCompleteSemantics: false,
          }
        : null,
      canonicalAlias: canonicalID !== entry.id ? { id: entry.id, canonicalID } : null,
      cameraMessages:
        modernTail && entry.id >= 1065 && entry.id <= 1069
          ? { value: abi.graphics.cameraMessages ?? null, basis: 'table-length' }
          : null,
    },
    missingEvidence: ['current-build-slot-semantics'],
  };
}

const location = (task, machine, site) => ({
  task: task.id,
  script: task.name,
  pc: site.pc,
  source: {
    file: typeof machine.debug?.file === 'string' ? machine.debug.file : '',
    line: Number.isInteger(machine.debug?.line) ? machine.debug.line : 0,
    initialized: machine.debug?.sourceInitialized === true,
  },
});

// One bounded record per actual table slot/semantic in this runtime. Repeated
// GCALLs retain first and last locations, counts and outcomes without retaining
// every script call, argument buffer, guest object or executable byte.
export class NativeABIObservations {
  #records = new Map();
  #dropped = 0;
  constructor(abi, origin, diagnostic, limit = NATIVE_ABI_OBSERVATION_LIMIT) {
    if (!Number.isInteger(limit) || limit < 1 || limit > NATIVE_ABI_OBSERVATION_LIMIT)
      throw new Error('Invalid native ABI observation limit');
    this.abi = abi;
    this.origin = origin ? structuredClone(origin) : null;
    this.diagnostic = diagnostic;
    this.limit = limit;
  }
  begin(table, entry, machine, task, scheduler, site, dispatch) {
    if (
      !this.origin ||
      !site ||
      site.pc !== machine.pc ||
      site.id !== entry?.id ||
      task.machine !== machine ||
      scheduler.tasks.get(task.id) !== task ||
      entry.status === 'unknown'
    )
      return null;
    const key = `${table}:${entry.id}:${entry.canonicalID ?? entry.id}`,
      at = location(task, machine, site);
    let record = this.#records.get(key);
    if (!record) {
      if (this.#records.size === this.limit) {
        this.#dropped++;
        return null;
      }
      const assessment = slotAssessment(this.abi, this.origin, table, entry);
      record = {
        type: 'native-abi-would-block',
        mode: 'observe',
        blockingEnabled: false,
        route: this.origin.route,
        build: {
          engineVersion: this.abi.engineVersion,
          executableSha256: this.origin.executableSha256,
          executable: this.origin.name ?? null,
          profile: this.abi.profile,
        },
        table,
        id: entry.id,
        ...assessment,
        dispatch,
        confirmation: 'missing-evidence-only',
        first: at,
        last: at,
        calls: 0,
        firstArgumentWords: site.argumentWords,
        lastArgumentWords: site.argumentWords,
        declaredArgumentWords: entry.argumentWords,
        outcomes: { returned: 0, threw: 0 },
        lastControl: null,
      };
      this.#records.set(key, record);
      // The existing host receives only the first record for a slot. The owned
      // snapshot below remains available even without a diagnostic subscriber.
    }
    record.calls++;
    record.last = at;
    record.lastArgumentWords = site.argumentWords;
    if (record.calls === 1) this.diagnostic?.(structuredClone(record));
    return record;
  }
  finish(record, reply, error = false) {
    if (!record) return;
    record.outcomes[error ? 'threw' : 'returned']++;
    if (!error) record.lastControl = reply.control;
  }
  snapshot() {
    return structuredClone({
      mode: 'observe',
      blockingEnabled: false,
      origin: this.origin,
      limit: this.limit,
      dropped: this.#dropped,
      records: [...this.#records.values()],
    });
  }
}
