// SPDX-License-Identifier: MPL-2.0
import { rain } from './rain.mjs';
import { filmnoise } from './filmnoise.mjs';
import { em_angry, em_double, em_question, em_question_a } from './emote-symbols.mjs';
import { em_sweat } from './emote-sweat.mjs';
import { steam } from './steam.mjs';
import { blur } from './blur.mjs';
import { dash } from './dash.mjs';
import { em_note } from './emote-note.mjs';
import { em_notice, em_common, em_suprise, em_dis, em_exclamation } from './emote-comic.mjs';
import { asease, em_oko, warukira, ohanaburst } from './emote-bursts.mjs';
import { em_down, em_silent } from './emote-streaks.mjs';
import { em_sigh, em_kyupin, kirakira } from './emote-trails.mjs';
import { em_shy } from './emote-shy.mjs';
import { ring, wc_aoi } from './wc-rings.mjs';
import { wc_dark } from './wc-fields.mjs';
import { cmnptcl } from './cmnptcl.mjs';
const definitions = {
  rain,
  asease,
  em_oko,
  warukira,
  ohanaburst,
  em_down,
  em_silent,
  em_sigh,
  em_kyupin,
  kirakira,
  em_shy,
  ring,
  wc_aoi,
  wc_dark,
  filmnoise,
  em_note,
  em_notice,
  em_common,
  em_suprise,
  em_dis,
  em_exclamation,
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
export const PPI_IMPLEMENTATIONS = Object.fromEntries(
  Object.entries(definitions).map(([name, definition]) => [
    name,
    {
      ...definition,
      exec(instance) {
        if (instance.state.particles) definition.exec(instance);
      },
    },
  ]),
);
