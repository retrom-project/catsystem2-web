// SPDX-License-Identifier: MPL-2.0
import { NativeWorld } from '../../src/native/world.mjs';
import { NativeConfiguration } from '../../src/native/config.mjs';
import { MotionLibrary } from '../../src/motion/library.mjs';
import { ParticleRandom } from '../../src/ppi/random.mjs';
import { kcsProgram, memoryGame } from '../helpers.mjs';

export async function dataWorld(
  profile,
  files = {},
  {
    initialize = true,
    World = NativeWorld,
    storage = { read: async () => null, write: async () => true },
    glyphs,
    startup,
    soundConfiguration,
    frameSource,
    bootstrapOwner,
    narrowEncoding,
    sceneTextEncoding,
    textCharacterMap,
    textHook,
  } = {},
) {
  const game = memoryGame({
      'case.kcs': kcsProgram([[37, 240], [43, 0x47, 4], [59]]),
      ...files,
    }),
    random = new ParticleRandom(),
    world = new World({
      profile,
      game,
      random,
      host: glyphs ? { nativeTextGlyphs: () => glyphs } : {},
      images: {},
      configuration: new NativeConfiguration({ profile, startup }),
      soundConfiguration,
      frameSource,
      bootstrapOwner,
      narrowEncoding,
      sceneTextEncoding,
      textCharacterMap,
      textHook,
      motionLibrary: new MotionLibrary(game, { profile, random }),
      storage,
    });
  if (World === NativeWorld)
    world.ensureNativeEngine = () => {
      throw new Error('JS data native attempted to load the EXE');
    };
  if (initialize) await world.initialize('case.kcs');
  return world;
}
