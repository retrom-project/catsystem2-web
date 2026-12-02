// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { freeze } from './freeze.mjs';
import { NATIVE_SEMANTICS } from './catalog.mjs';

/** @typedef {import('../../../../types/abi.d.ts').NativeParameter} NativeParameter */
/** @typedef {import('../../../../types/abi.d.ts').NativeParameters} NativeParameters */
/** @typedef {import('../../../../types/abi.d.ts').NativeSignatureGroup} NativeSignatureGroup */
/** @typedef {import('../../../../types/abi.d.ts').NativeTableName} NativeTableName */
/** @typedef {import('../../../../types/abi.d.ts').NativeType} NativeType */

/**
 * @param {NativeParameters} parameters
 * @returns {readonly NativeParameter[]}
 */
function parameterList(parameters) {
  if (!Array.isArray(parameters)) throw new Error('Expected structured native parameter list');
  return parameters;
}

// Shared reviewed contract; profiles still register their own presence and evidence.
/** @type {readonly number[]} */
export const NATIVE_TILE_GAME_IDS = freeze(Array.from({ length: 44 }, (_, index) => 470 + index));

/** @type {readonly NativeSignatureGroup[]} */
export const NATIVE_TILE_GAME_SIGNATURES = freeze(
  NATIVE_TILE_GAME_IDS.map((id) => {
    const signature = NATIVE_SEMANTICS.main[id].signature;
    return /** @type {NativeSignatureGroup} */ ({
      ids: [id],
      fields: {
        argumentWords: signature.argumentWords,
        controlCodes: signature.controlCodes,
        resultWritten: signature.controlCodes[0] === 1,
        ...(id === 470
          ? { result: { kind: 'handle', handleKind: 'tile-game', ownership: 'owned' } }
          : {}),
        parameters: parameterList(signature.parameters).map((parameter) =>
          parameter.type.kind === 'handle'
            ? {
                ...parameter,
                type: {
                  kind: 'handle',
                  handleKind: 'tile-game',
                  ownership: id === 471 ? 'owned' : 'borrowed',
                },
              }
            : parameter.type.kind === 'pointer'
              ? {
                  ...parameter,
                  type: {
                    kind: 'pointer',
                    addressSpace: 'vm',
                    direction: [472, 503, 505].includes(id) ? 'in' : 'out',
                    target: { kind: 'bits', bits: 32 },
                  },
                }
              : parameter,
        ),
        review: 'reviewed',
      },
    });
  }),
);

/** @type {readonly number[]} */
export const NATIVE_PREFERENCE_DATA_IDS = freeze([360, 582, 583, 584, 589]);

/**
 * @param {readonly number[]} [ids]
 * @returns {NativeSignatureGroup[]}
 */
export function nativePreferenceDataSignatures(ids = NATIVE_PREFERENCE_DATA_IDS) {
  return ids.map((id) => {
    const signature = NATIVE_SEMANTICS.main[id].signature;
    return {
      ids: [id],
      fields: {
        resultWritten: signature.controlCodes[0] === 1,
        parameters: parameterList(signature.parameters).map((parameter) =>
          parameter.type.kind === 'pointer'
            ? {
                ...parameter,
                type: {
                  ...parameter.type,
                  addressSpace: 'vm',
                  direction: id === 360 ? 'in' : 'out',
                  target: id === 360 ? parameter.type.target : { kind: 'bits', bits: 32 },
                },
              }
            : parameter,
        ),
        review: 'reviewed',
      },
    };
  });
}

// Shared content pointer/owner metadata; a profile must still admit each own-proved slot.
/**
 * @param {readonly number[]} ids
 * @returns {NativeSignatureGroup[]}
 */
export function nativeContentDatabaseSignatures(ids) {
  return ids.map((id) => {
    const signature = NATIVE_SEMANTICS.main[id].signature;
    return {
      ids: [id],
      fields: {
        resultWritten: signature.controlCodes.includes(1),
        ...([742, 779, 791, 795].includes(id)
          ? { result: { kind: 'handle', handleKind: 'content-database', ownership: 'owned' } }
          : {}),
        parameters: parameterList(signature.parameters).map((parameter) => {
          const type = parameter.type;
          if (type.kind === 'handle')
            return {
              ...parameter,
              type: { kind: 'handle', handleKind: 'content-database', ownership: 'borrowed' },
            };
          if (type.kind !== 'pointer') return parameter;
          const raw = [767, 768, 823, 824].includes(id);
          const format = type.target.kind === 'format-string';
          return {
            ...parameter,
            type: {
              kind: 'pointer',
              addressSpace: raw ? 'native' : 'vm',
              direction: raw
                ? [767, 823].includes(id)
                  ? 'out'
                  : 'in'
                : format || id === 816
                  ? 'in'
                  : 'out',
              target: raw
                ? {
                    kind: 'record',
                    name:
                      id < 795
                        ? 'question-state header and 88-byte records'
                        : 'mission-state header, 24-byte rows and 28-byte characters',
                  }
                : format
                  ? { kind: 'format-string', encoding: 'CP932' }
                  : id === 794
                    ? { kind: 'character', bits: 8, encoding: 'bytes' }
                    : [746, 748, 754, 757, 776, 804, 806].includes(id)
                      ? { kind: 'character', bits: 8, encoding: 'CP932' }
                      : { kind: 'integer', bits: 32, signed: true },
            },
          };
        }),
      },
    };
  });
}

// Shared raw/CSS ABI metadata; each build still owns admission and failure policy.
/**
 * @param {{ readonly sourceTarget?: NativeType }} [options]
 * @returns {NativeSignatureGroup[]}
 */
export function nativeRawCSSSignatures({ sourceTarget } = {}) {
  return [
    {
      ids: [238],
      fields: {
        result: { kind: 'handle', handleKind: 'global-file', ownership: 'owned' },
        resultWritten: true,
        review: 'reviewed',
      },
    },
    ...[833, 834, 835, 836].map((id) => {
      const signature = NATIVE_SEMANTICS.main[id].signature;
      return /** @type {NativeSignatureGroup} */ ({
        ids: [id],
        fields: {
          parameters: parameterList(signature.parameters).map((parameter) => {
            if (parameter.type.kind === 'handle')
              return {
                ...parameter,
                type: { kind: 'handle', handleKind: 'global-file', ownership: 'borrowed' },
              };
            if (parameter.type.kind !== 'pointer') return parameter;
            return {
              ...parameter,
              type: {
                kind: 'pointer',
                addressSpace: id === 836 ? 'vm' : 'native',
                direction: id === 836 ? 'out' : 'in',
                target:
                  id === 835 && sourceTarget
                    ? sourceTarget
                    : { kind: 'integer', bits: id === 836 ? 32 : 8, signed: false },
              },
            };
          }),
          ...([833, 836].includes(id)
            ? {
                result: {
                  kind: 'pointer',
                  addressSpace: 'native',
                  direction: 'out',
                  target: { kind: 'integer', bits: 8, signed: false },
                },
              }
            : {}),
          resultWritten: id !== 834,
          review: 'reviewed',
        },
      });
    }),
  ];
}

const particleScalarIDs = freeze([
  6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 41, 42, 43,
]);
/** @type {Readonly<Record<NativeTableName, readonly number[]>>} */
export const NATIVE_INTERPRETER_SCALAR_IDS = freeze({
  main: [50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 318, 319, 321, 397, 461],
  generic: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 41, 42],
  'particle-v1': particleScalarIDs,
  'particle-v2': particleScalarIDs,
});

// Metadata only: each profile must separately prove and admit these wrappers.
/**
 * @param {NativeTableName} table
 * @returns {NativeSignatureGroup[]}
 */
export function nativeInterpreterScalarSignatures(table) {
  return [
    {
      ids: NATIVE_INTERPRETER_SCALAR_IDS[table],
      fields: {
        resultWritten: true,
        review: 'reviewed',
        reviewReason:
          'Fixed wrapper argv reads are independent of the VM-declared GCALL word count. Mapped short frames and ignored tail words are proved separately; unmapped reads remain diagnostic.',
      },
    },
  ];
}

/** @type {Readonly<Record<'main' | 'generic', readonly number[]>>} */
export const NATIVE_INTERPRETER_GEOMETRY_IDS = freeze({
  main: [204, 205, 206, 207, 350, 351, 352, 353, 354, 355, 356, 357, 358, 662],
  generic: [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 43, 44],
});

/**
 * @param {'main' | 'generic'} table
 * @returns {NativeSignatureGroup[]}
 */
export function nativeInterpreterGeometrySignatures(table) {
  return NATIVE_INTERPRETER_GEOMETRY_IDS[table].map((id) => {
    const entry = NATIVE_SEMANTICS[table][id],
      operation = entry.name ?? '';
    return {
      ids: [id],
      fields: {
        resultWritten: entry.signature.controlCodes.includes(1),
        review: 'reviewed',
        reviewReason:
          'Own initialized wrapper and callee, full raw VM regions, fixed argv reads and ordered alias writes; argumentWords is the read footprint, independent of GCALL declared length.',
        parameters: parameterList(entry.signature.parameters).map((parameter, index) => {
          if (parameter.type.kind !== 'pointer') return parameter;
          const component = operation.startsWith('vector.') && !operation.startsWith('vector4.'),
            readOnly =
              ['vector4.length', 'vector4.lengthSquared'].includes(operation) ||
              (!component && index > 0),
            writeOnly =
              index === 0 &&
              ['matrix.identity', 'matrix.copy', 'matrix.setYawPitchRoll'].includes(operation),
            scalar = component || (operation === 'vector4.scale' && index === 1),
            matrix =
              (operation.startsWith('matrix.') &&
                !(operation === 'matrix.rotateRelative' && index === 2)) ||
              (operation === 'vector4.transform' && index === 1);
          return {
            ...parameter,
            type: {
              kind: 'pointer',
              addressSpace: 'vm',
              direction: readOnly ? 'in' : writeOnly ? 'out' : 'inout',
              target: scalar
                ? { kind: 'float', bits: 32 }
                : {
                    kind: 'record',
                    name: matrix
                      ? 'row-major f32 matrix (64 bytes)'
                      : operation === 'matrix.rotateRelative'
                        ? 'three f32 words (12 bytes)'
                        : 'four f32 words (16 bytes)',
                  },
            },
          };
        }),
      },
    };
  });
}

/** @type {Readonly<Record<'particle-v1' | 'particle-v2', readonly number[]>>} */
export const NATIVE_PARTICLE_STATE_IDS = freeze({
  'particle-v1': [1, 2, 3, 4, 5, 27, 28, 30, 31, 32, 35, 36, 39, 40],
  'particle-v2': [1, 2, 3, 4, 5, 27, 28, 30, 31, 32, 35, 36, 39, 40, 44, 45, 46, 50],
});

/**
 * @param {'particle-v1' | 'particle-v2'} table
 * @returns {NativeSignatureGroup[]}
 */
export function nativeParticleStateSignatures(table) {
  return NATIVE_PARTICLE_STATE_IDS[table].map((id) => ({
    ids: [id],
    fields: {
      review: 'reviewed',
      reviewReason:
        'Own constructed Particle receiver, original actor/VM and buffer lifecycle, fixed argv read footprint, raw word copies and full observable data/cold comparisons. Renderer and live attachment graphs have separate evidence boundaries.',
      ...([44, 45].includes(id) ? { argumentWords: 0, parameters: [] } : {}),
    },
  }));
}

/**
 * @returns {NativeSignatureGroup[]}
 */
export function nativeParticleRandomSignatures() {
  return [
    {
      ids: [33, 34],
      fields: {
        review: 'reviewed',
        reviewReason:
          'Complete own Particle wrappers differ from the proved Generic RNG wrappers only in relative-call displacement; own callee/global state are identical and no argv or receiver word is read. Real Particle KCS retains both complete MT streams and cold continuation.',
      },
    },
  ];
}

/** @type {readonly number[]} */
export const NATIVE_PARTICLE_GEOMETRY_IDS = freeze([22, 23, 24, 25, 26, 29, 37, 38]);

/**
 * @param {'particle-v1' | 'particle-v2'} table
 * @returns {NativeSignatureGroup[]}
 */
export function nativeParticleGeometrySignatures(table) {
  return NATIVE_PARTICLE_GEOMETRY_IDS.map((id) => {
    const parameters = parameterList(NATIVE_SEMANTICS[table][id].signature.parameters);
    return {
      ids: [id],
      fields: {
        review: 'reviewed',
        reviewReason:
          'Own constructed receiver and original physical geometry/CRT/D3DX calls, full local/array/control/owner comparison through real KCS and cold. Fixed argv reads and strided vertex access footprints are independent of declared GCALL bytes.',
        ...(id === 29 ? { argumentWords: 3, parameters: parameters.slice(0, 3) } : {}),
      },
    };
  });
}

/**
 * @returns {NativeSignatureGroup[]}
 */
export function nativeParticleAttachmentSignatures() {
  return [
    {
      ids: [47, 48, 49],
      fields: {
        review: 'reviewed',
        reviewReason:
          'Own real view/manager/GraphGroup registration, original field writers and actual Particle KCS queries; fixed argv, raw float words, missing groups, complete data/control and independent cold continuation. Full device startup and file/texture resources are separate scopes.',
      },
    },
  ];
}
