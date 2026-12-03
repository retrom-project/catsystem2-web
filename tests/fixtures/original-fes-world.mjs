// SPDX-License-Identifier: MPL-2.0
// Only tests of actual guest objects select this reference owner. Ordinary JS
// fixtures and differential candidate endpoints continue to use NativeWorld.
import { installFESProjectionOracle } from '../../oracle/fes-projection-world.mjs';
import { NativeWorld } from '../../web/transitional-entry.mjs';
import { createNativeFESTask } from '../../oracle/fes-task-reference.mjs';
import { installNativeControls } from '../../oracle/control-task-reference.mjs';
import { installGraphicsOracle } from './graphics-oracle-world.mjs';
import { installNativeFESImages } from '../../oracle/fes-images-original.mjs';
import { installNativeFESPlanes } from '../../oracle/fes-planes-original.mjs';
import { installNativeFESArea } from '../../oracle/fes-area-original.mjs';
import { installNativeFESEffects } from '../../oracle/fes-effects-original.mjs';
import { NativeFESLog, nativeFESLogAdapter } from '../../oracle/fes-log-original.mjs';
import { NativeFESText, nativeFESTextAdapter } from '../../oracle/fes-text-original.mjs';
import { NativeTextRuntime } from '../../oracle/text.mjs';
import { registerNativeFESObjectType } from '../../oracle/fes-objects-original.mjs';
import { NativeGraphics } from '../../oracle/graphics-original.mjs';

export class OriginalFESWorld extends NativeWorld {
  constructor(options) {
    super(options);
    installGraphicsOracle(this);
    for (const method of ['bindFES', 'initializeFES', 'syncFES', 'closeFES', 'setFESSleep'])
      this.graphics[method] = NativeGraphics.prototype[method].bind(this.graphics);
    installNativeFESImages(this);
    installNativeFESPlanes(this);
    for (const kind of [40, 41, 42]) this.objects.factories.delete(kind);
    installNativeControls(this);
    installNativeFESArea(this);
    installNativeFESEffects(this);
    this.nativeFeatureFactories.set(
      'text',
      (engine) =>
        new NativeTextRuntime(engine, {
          glyphs: options.host?.nativeTextGlyphs?.(),
        }),
    );
    this.text.runtime = () => this.getNativeFeature('text');
    this.text.fes = new NativeFESText(this.text);
    this.text.log = new NativeFESLog(this);
    for (const type of [21, 29, ...(this.profile.startsWith('sdk-') ? [] : [37])])
      registerNativeFESObjectType(this, type, (runtime) => nativeFESTextAdapter(runtime, type));
    for (const type of [24, ...(this.profile.startsWith('sdk-') ? [] : [38])])
      registerNativeFESObjectType(this, type, (runtime) => nativeFESLogAdapter(runtime, type));
    installFESProjectionOracle(this);
  }
  fes(record) {
    return createNativeFESTask(this, record);
  }
}
