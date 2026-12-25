// SPDX-License-Identifier: MPL-2.0
import { rain, rain_line, rain_v20 } from './rain.mjs';
import { energy } from './energy.mjs';
import { dark_tri } from './dark-tri.mjs';
import { digi, digiring } from './digi.mjs';
import { protect } from './protect.mjs';
import { radiate } from './radiate.mjs';
import { happy } from './happy.mjs';
import { paper } from './paper.mjs';
import { sakura } from './sakura.mjs';
import { fall_spark } from './fall-spark.mjs';
import { ice, ice_always_additive, ice2 } from './ice.mjs';
import { bang2 } from './bang2.mjs';
import { photon, photon_oneshot } from './photon.mjs';
import { exprode } from './exprode.mjs';
import { prism } from './prism.mjs';
import { rubble } from './rubble.mjs';
import { star } from './star.mjs';
import { dust, dust_wander } from './dust.mjs';
import { matrix_rain, matrix_snow } from './matrix-precipitation.mjs';
import { spark, spark_ex } from './spark.mjs';
import { modify } from './modify.mjs';
import { hanabi } from './hanabi.mjs';
import { rising3 } from './rising3.mjs';
import { spiral } from './spiral.mjs';
import { filmnoise } from './filmnoise.mjs';
import { em_angry, em_double, em_double_21, em_question, em_question_a } from './emote-symbols.mjs';
import { em_sweat } from './emote-sweat.mjs';
import { steam, wc_steam, arrow } from './steam.mjs';
import { blur } from './blur.mjs';
import { dash } from './dash.mjs';
import { em_note } from './emote-note.mjs';
import { em_notice, em_common, em_suprise, em_dis, em_exclamation } from './emote-comic.mjs';
import { asease, em_oko, warukira, ohanaburst } from './emote-bursts.mjs';
import { em_down, em_silent } from './emote-streaks.mjs';
import { em_sigh, em_kyupin, kirakira } from './emote-trails.mjs';
import { em_shy, em_shy_no_offset } from './emote-shy.mjs';
import { ring, wc_aoi } from './wc-rings.mjs';
import { wc_dark } from './wc-fields.mjs';
import { wc_thunder } from './wc-thunder.mjs';
import { wc_mirror, wc_prism } from './wc-mirror.mjs';
import { wc_roundy, wc_roundz } from './wc-round.mjs';
import { wc_slash } from './wc-slash.mjs';
import { s_080103, s_080103_inset_uv, s_080102 } from './numeric-mesh.mjs';
import { s_040102 } from './numeric-paths.mjs';
import { o_150102 } from './numeric-trails.mjs';
import { o_150101 } from './numeric-boxes.mjs';
import { s_040101, erase } from './numeric-envelopes.mjs';
import { s_040103 } from './numeric-fan.mjs';
import { s_080107, s_020402 } from './numeric-wander.mjs';
import { a_080102, a_080101 } from './numeric-radial.mjs';
import { cmnptcl } from './cmnptcl.mjs';
import { a_light } from './a-light.mjs';
import { s_arrow } from './s-arrow.mjs';
import { swordspark } from './swordspark.mjs';
import { rolling } from './rolling.mjs';
import { rising4 } from './rising4.mjs';
import { a_wind } from './a-wind.mjs';
import { hadou } from './hadou.mjs';
import { concent, concent_captured } from './concent.mjs';
import { createsquare } from './createsquare.mjs';
import { a_spark } from './a-spark.mjs';
import { spark2 } from './spark2.mjs';
import { square } from './square.mjs';
import { donyori } from './donyori.mjs';
import { lightball } from './lightball.mjs';
import { twinkle } from './twinkle.mjs';
import { torch } from './torch.mjs';
import { tsubasa } from './tsubasa.mjs';
import { fireball, fireball_21, fireball2, fireball2_21 } from './fireball.mjs';
import { firebase, firebase2, firebase3, firebase4, fireptn } from './firebase.mjs';
import { volt, volt2, volt3, volt4 } from './volt.mjs';
import { windball, vortex, darkund, ground } from './wind-vortex.mjs';
import { seed, seedrot, protect2 } from './seed.mjs';
import { damage, light, pond, message } from './wiz-effects.mjs';
import { rotbg, fall, invisi, bubble, heart } from './wc-extra.mjs';
import { text01 } from './text01.mjs';
const definitions = {
  windball,
  vortex,
  darkund,
  ground,
  seed,
  seedrot,
  protect2,
  damage,
  light,
  pond,
  message,
  wc_message: message,
  rotbg,
  wc_rotbg: rotbg,
  fall,
  wc_fall: fall,
  invisi,
  wc_invisi: invisi,
  bubble,
  wc_bubble: bubble,
  heart,
  wc_heart: heart,
  arrow,
  wc_arrow: arrow,
  text01,
  wc_text01: text01,
  volt,
  volt2,
  volt3,
  volt4,
  fireball: { ...fireball, variants: { 'fireball-2.1': fireball_21 } },
  fireball2: { ...fireball2, variants: { 'fireball2-2.1': fireball2_21 } },
  firebase,
  firebase2,
  firebase3,
  wc_firebase3: firebase3,
  firebase4,
  wc_firebase4: firebase4,
  fireptn,
  donyori,
  lightball,
  twinkle,
  torch,
  tsubasa,
  square,
  spark2,
  a_spark,
  createsquare,
  concent_o: { ...concent, variants: { 'captured-settings': concent_captured } },
  concent: { ...concent, variants: { 'captured-settings': concent_captured } },
  hadou,
  a_wind,
  rising4,
  rolling,
  swordspark,
  s_arrow,
  a_light,
  rain: { ...rain, variants: { 'rain-origin-scale': rain_line, 'rain-v2.0': rain_v20 } },
  energy,
  dark_tri,
  digi,
  digiring,
  protect,
  radiate,
  wc_energy: energy,
  happy,
  paper,
  sakura,
  fall_spark,
  dust: { ...dust, variants: { 'dust-wander': dust_wander } },
  star,
  rubble,
  ice: { ...ice, variants: { 'ice-always-additive': ice_always_additive } },
  ice2,
  bang2,
  photon: { ...photon, variants: { 'photon-oneshot': photon_oneshot } },
  a_photon: { ...photon, variants: { 'photon-oneshot': photon_oneshot } },
  exprode,
  prism: { ...prism, variants: { 'wc-prism': wc_prism } },
  matrix_rain,
  matrix_snow,
  spark: { ...spark, variants: { spark2 } },
  spark_ex,
  modify,
  hanabi,
  rising3,
  spiral,
  asease,
  em_oko,
  warukira,
  ohanaburst,
  em_down,
  em_silent,
  em_sigh,
  em_kyupin,
  kirakira,
  em_shy: { ...em_shy, variants: { 'em-shy-no-offset': em_shy_no_offset } },
  ring,
  wc_aoi,
  wc_dark,
  wc_thunder,
  wc_mirror,
  wc_prism,
  wc_roundy,
  wc_roundz,
  wc_slash,
  wc_steam,
  s_080103: { ...s_080103, variants: { 's-080103-inset-uv': s_080103_inset_uv } },
  s_080102,
  s_040102,
  o_150102,
  o_150101,
  s_040101,
  s_040103,
  s_080107,
  s_020402,
  a_080102,
  a_080101,
  erase,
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
  steam: { ...steam, variants: { 'wc-steam': wc_steam } },
  em_angry,
  em_double: { ...em_double, variants: { 'em-double-2.1': em_double_21 } },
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
