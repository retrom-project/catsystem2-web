// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { MAIN_CORE_SEMANTICS } from './main-core.mjs';
import { MAIN_MATH_SEMANTICS } from './main-math.mjs';
import { MAIN_STRINGS_SEMANTICS } from './main-strings.mjs';
import { MAIN_TEXT_SEMANTICS } from './main-text.mjs';
import { MAIN_PLANE_SEMANTICS } from './main-plane.mjs';
import { MAIN_BITMAP_SEMANTICS } from './main-bitmap.mjs';
import { MAIN_IMAGE_OWNER_SEMANTICS } from './main-image-owner.mjs';
import { MAIN_RENDER_SEMANTICS } from './main-render.mjs';
import { MAIN_EFFECTS_SEMANTICS } from './main-effects.mjs';
import { MAIN_AUDIO_MEDIA_SEMANTICS } from './main-audio-media.mjs';
import { MAIN_SCENE_SEMANTICS } from './main-scene.mjs';
import { MAIN_FES_SCRIPT_SEMANTICS } from './main-fes-script.mjs';
import { MAIN_MOTION_SEMANTICS } from './main-motion.mjs';
import { MAIN_EMOTE_SEMANTICS } from './main-emote.mjs';
import { MAIN_STORAGE_SEMANTICS } from './main-storage.mjs';
import { MAIN_DATA_STRUCTURES_SEMANTICS } from './main-data-structures.mjs';
import { MAIN_CONTENT_DATABASES_SEMANTICS } from './main-content-databases.mjs';
import { MAIN_TILE_GAME_SEMANTICS } from './main-tile-game.mjs';
import { MAIN_VIEW3D_SEMANTICS } from './main-view3d.mjs';

/** @typedef {import('../../../../types/abi.d.ts').NativeSemanticEntry} NativeSemanticEntry */
/** @typedef {import('../../../../types/abi.d.ts').NativeSemanticTable} NativeSemanticTable */

/**
 * @param {readonly Record<number, NativeSemanticEntry>[]} parts
 * @returns {Record<number, NativeSemanticEntry>}
 */
function mergeDisjoint(parts) {
  /** @type {Record<number, NativeSemanticEntry>} */
  const merged = {};
  for (const part of parts) {
    for (const [id, entry] of Object.entries(part)) {
      if (Object.hasOwn(merged, id)) throw new Error(`Duplicate main semantic slot ${id}`);
      merged[Number(id)] = entry;
    }
  }
  return merged;
}

/** @type {NativeSemanticTable} */
export const MAIN_SEMANTICS = mergeDisjoint(
  /** @type {readonly Record<number, NativeSemanticEntry>[]} */ ([
    MAIN_CORE_SEMANTICS,
    MAIN_MATH_SEMANTICS,
    MAIN_STRINGS_SEMANTICS,
    MAIN_TEXT_SEMANTICS,
    MAIN_PLANE_SEMANTICS,
    MAIN_BITMAP_SEMANTICS,
    MAIN_IMAGE_OWNER_SEMANTICS,
    MAIN_RENDER_SEMANTICS,
    MAIN_EFFECTS_SEMANTICS,
    MAIN_AUDIO_MEDIA_SEMANTICS,
    MAIN_SCENE_SEMANTICS,
    MAIN_FES_SCRIPT_SEMANTICS,
    MAIN_MOTION_SEMANTICS,
    MAIN_EMOTE_SEMANTICS,
    MAIN_STORAGE_SEMANTICS,
    MAIN_DATA_STRUCTURES_SEMANTICS,
    MAIN_CONTENT_DATABASES_SEMANTICS,
    MAIN_TILE_GAME_SEMANTICS,
    MAIN_VIEW3D_SEMANTICS,
  ]),
);
