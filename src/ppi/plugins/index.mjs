// SPDX-License-Identifier: MPL-2.0
import { rain } from './rain.mjs';
import { happy } from './happy.mjs';
import { modify } from './modify.mjs';
import { hanabi } from './hanabi.mjs';
import { rising3 } from './rising3.mjs';
import { spiral } from './spiral.mjs';
import { filmnoise } from './filmnoise.mjs';
import { em_angry, em_double, em_question, em_question_a } from './emote-symbols.mjs';
import { em_sweat } from './emote-sweat.mjs';
import { steam } from './steam.mjs';
import { blur } from './blur.mjs';
import { dash } from './dash.mjs';
import { em_note } from './emote-note.mjs';
import { cmnptcl } from './cmnptcl.mjs';
const definitions = {
  rain,
  happy,
  modify,
  hanabi,
  rising3,
  spiral,
  filmnoise,
  em_note,
  cmnptcl,
  blur,
  dash,
  em_sweat,
  steam,
  em_angry,
  em_double,
  em_question,
  em_question_a,
};

// The original constructors leave the private particle array absent until Init.
// Reloading an already-active task can call Exec before an explicit start.
function guarded(definition) {
  return {
    ...definition,
    ...(definition.variants && {
      variants: Object.fromEntries(
        Object.entries(definition.variants).map(([key, variant]) => [key, guarded(variant)]),
      ),
    }),
    exec(instance) {
      if (instance.state.particles) definition.exec(instance);
    },
  };
}
export const PPI_IMPLEMENTATIONS = Object.fromEntries(
  Object.entries(definitions).map(([name, definition]) => [name, guarded(definition)]),
);
