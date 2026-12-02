// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Reviewed table/ID semantics. Presence here never enables a profile slot.
export { NATIVE_SEMANTICS } from './semantics/catalog.mjs';
export { NATIVE_SLOT_DEFAULTS } from './semantics/slot-defaults.mjs';
export {
  NATIVE_TILE_GAME_IDS,
  NATIVE_TILE_GAME_SIGNATURES,
  NATIVE_PREFERENCE_DATA_IDS,
  nativePreferenceDataSignatures,
  nativeContentDatabaseSignatures,
  nativeRawCSSSignatures,
  NATIVE_INTERPRETER_SCALAR_IDS,
  nativeInterpreterScalarSignatures,
  NATIVE_INTERPRETER_GEOMETRY_IDS,
  nativeInterpreterGeometrySignatures,
  NATIVE_PARTICLE_STATE_IDS,
  nativeParticleStateSignatures,
  nativeParticleRandomSignatures,
  NATIVE_PARTICLE_GEOMETRY_IDS,
  nativeParticleGeometrySignatures,
  nativeParticleAttachmentSignatures,
} from './semantics/signatures.mjs';
