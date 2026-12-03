// SPDX-License-Identifier: MPL-2.0
import { findNativeXML, parseNativeXML } from './xml.mjs';

const dictionaryFiles = ['char.bin', 'matrix.bin', 'sys.dic', 'unk.dic'];
const number = (root, key, fallback) => {
  const value = findNativeXML(root, key)?.text;
  return value === undefined ? fallback : Number(value);
};

// Owns source paths and a synthesis session, never native DLL objects or an OS
// voice. Immutable table/dictionary/model input belongs to this World's source.
export class NativeTextToSpeech {
  constructor(
    world,
    createSession = async (options) => {
      const { createOpenJTalk } = await import('../audio/openjtalk.mjs');
      return createOpenJTalk(options);
    },
  ) {
    this.world = world;
    this.createSession = createSession;
    this.closed = false;
    this.pending = null;
    this.table = null;
    this.session = null;
  }
  get enabled() {
    return (
      !this.closed &&
      this.world.textToSpeech &&
      !!this.world.configuration.getField('scene.useJtalk')
    );
  }
  async definition() {
    if (this.table) return this.table;
    if (!this.world.startupDocument) return null;
    const name = findNativeXML(this.world.startupDocument, 'APP/ttstable')?.text;
    if (!name) return null;
    const bytes = await this.world.game.read(name);
    if (!bytes) return null;
    const document = parseNativeXML(bytes),
      rows = [];
    for (let index = 0; ; index++) {
      const root = findNativeXML(document, `tbl${String(index).padStart(2, '0')}`),
        id = root && findNativeXML(root, `${root.name}/id`)?.text;
      if (!id) break;
      rows.push({ id, voice: findNativeXML(root, `${root.name}/voice`)?.text ?? '' });
    }
    this.table = {
      dictionary: findNativeXML(document, 'dic')?.text ?? 'dic',
      volume: number(document, 'volume', 1),
      selected: number(document, 'default', 0),
      rows,
    };
    return this.table;
  }
  async descriptor(text) {
    if (!this.enabled) return null;
    const table = await this.definition(),
      settings = this.world.configuration.fields?.tts,
      row =
        table && (table.rows.find((row) => row.id === settings?.id) ?? table.rows[table.selected]);
    if (row && settings) settings.id = row.id;
    return row
      ? {
          text,
          dictionary: table.dictionary,
          voice: row.voice,
          speed: settings?.speed ?? 1,
          pitch: settings?.tone ?? 0,
          volume: table.volume,
        }
      : null;
  }
  async synthesize(descriptor) {
    if (this.closed) return null;
    if (!this.world.textToSpeech) throw new Error('Native text-to-speech contract is unavailable');
    const table = await this.definition();
    if (
      !table ||
      !descriptor ||
      typeof descriptor.text !== 'string' ||
      descriptor.dictionary !== table.dictionary ||
      !table.rows.some((row) => row.voice === descriptor.voice) ||
      ![descriptor.speed, descriptor.pitch, descriptor.volume].every(Number.isFinite)
    )
      throw new Error('Invalid native text-to-speech source descriptor');
    const readPhysical = this.world.game.readLoose
      ? (name) => this.world.game.readLoose(name)
      : (name) => this.world.game.read(name);
    const voice =
      this.voice?.path === descriptor.voice
        ? this.voice.bytes
        : await readPhysical(descriptor.voice);
    if (voice) this.voice = { path: descriptor.voice, bytes: voice };
    if (!voice || this.closed) return null;
    if (!this.pending && !this.session)
      this.pending = (async () => {
        const dictionary = new Map();
        for (const file of dictionaryFiles) {
          const bytes = await readPhysical(`${table.dictionary}\\${file}`);
          if (!bytes || this.closed) return null;
          dictionary.set(file, bytes);
        }
        const session = await this.createSession({ dictionary });
        if (this.closed) {
          session.close();
          return null;
        }
        return (this.session = session);
      })().finally(() => {
        this.pending = null;
      });
    let result;
    try {
      const session = this.session ?? (await this.pending);
      if (!session || this.closed) return null;
      result = await session.synthesize({
        text: descriptor.text,
        voice,
        speed: descriptor.speed,
        pitch: descriptor.pitch,
        volume: descriptor.volume,
      });
    } catch (error) {
      if (this.closed || error.code === 'CATSYSTEM2_OPENJTALK_RESOURCE') return null;
      throw error;
    }
    return this.closed ? null : result;
  }
  close() {
    this.closed = true;
    this.session?.close();
    this.session = null;
    this.voice = null;
  }
}
