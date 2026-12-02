// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Reviewed table/ID semantics. Presence here never enables a profile slot.
import { freeze } from './freeze.mjs';
import { MAIN_SEMANTICS } from './main.mjs';
import { GENERIC_SEMANTICS } from './generic.mjs';
import { PARTICLE_V1_SEMANTICS, PARTICLE_V2_SEMANTICS } from './particle.mjs';

/** @typedef {import('../../../../types/abi.d.ts').NativeSemanticsCatalog} NativeSemanticsCatalog */

/** @type {NativeSemanticsCatalog} */
export const NATIVE_SEMANTICS = freeze(
  /** @type {NativeSemanticsCatalog} */ ({
    main: MAIN_SEMANTICS,
    generic: GENERIC_SEMANTICS,
    'particle-v1': PARTICLE_V1_SEMANTICS,
    'particle-v2': PARTICLE_V2_SEMANTICS,
  }),
);
