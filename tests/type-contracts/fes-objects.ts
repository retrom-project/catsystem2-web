// SPDX-License-Identifier: MPL-2.0
import { FESObject } from '../../src/fes/object.mjs';
import { FESInstance } from '../../src/fes/instance.mjs';
import { FES_OBJECT_TYPES } from '../../src/fes/types.mjs';
import type { FESObjectRecord, FESObjectType } from '../../types/world.d.ts';

const type: FESObjectType = 'STRING8';
const object = new FESObject(type, 'str', null, 1);
const view: FESObjectRecord = object;
object.nativeType.toFixed();
object.handle.toFixed();
object.reveal(10);
view.text.length;
FES_OBJECT_TYPES[type].toFixed();
declare const instance: FESInstance;
instance.objects.push(object);
instance.byKey.set(object.key, object);
const indexed = instance.byKey.get('str');
if (indexed) {
  indexed.text = 'dialogue';
  // @ts-expect-error The index returns the actual FES model, not any.
  indexed.text = 4;
}
// @ts-expect-error Object kinds come from the runtime factory catalogue.
new FESObject('MISSING', 'name', null, 1);
// @ts-expect-error A constructor name is text.
new FESObject('STRING8', 10, null, 1);
// @ts-expect-error Optional array indexes are numeric or null.
new FESObject('STRING8', 'str', 'bad', 1);
// @ts-expect-error FES handles use numeric IDs.
new FESObject('STRING8', 'str', null, 'bad');
// @ts-expect-error The engine's narrow object view uses the same kind catalogue.
const fake: FESObjectRecord = { type: 'MISSING', key: 'x', text: '', reveal: () => 0 };
// @ts-expect-error Reveal callers supply a frame count.
object.reveal('frame');
void fake;
