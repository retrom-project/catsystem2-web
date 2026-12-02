// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { freeze } from './freeze.mjs';

/** @typedef {import('../../../../types/abi.d.ts').NativeSlotDefaults} NativeSlotDefaults */

// Unknown is a lack of a proved semantic; the other two are explicit native stubs.
/** @type {NativeSlotDefaults} */
export const NATIVE_SLOT_DEFAULTS = freeze(
  /** @type {NativeSlotDefaults} */ ({
    reserved: {
      name: 'reserved.noop',
      family: 'reserved',
      signature: {
        argumentWords: null,
        controlCodes: [2],
        parameters: {
          description: 'ignored',
          kind: 'ignored',
        },
        result: {
          description: 'void',
          kind: 'void',
        },
        resultWritten: false,
        review: 'declared',
      },
    },
    unknown: {
      name: null,
      family: 'unrecovered',
      signature: {
        argumentWords: null,
        controlCodes: [],
        parameters: null,
        result: {
          kind: 'unknown',
        },
        resultWritten: null,
        review: 'needs-review',
      },
    },
    'constant-zero': {
      name: 'reserved.zero',
      family: 'reserved',
      signature: {
        argumentWords: null,
        controlCodes: [1],
        parameters: {
          description: 'ignored',
          kind: 'ignored',
        },
        result: {
          bits: 32,
          description: 'word',
          kind: 'bits',
        },
        resultWritten: null,
        review: 'declared',
      },
    },
  }),
);
