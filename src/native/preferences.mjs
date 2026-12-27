// SPDX-License-Identifier: MPL-2.0
import { nativeABI } from './abi/index.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { parseNativeXML } from './xml.mjs';
import { isStartupIniBytes, parseSetupIni } from './startup-ini.mjs';

const two = (index) => String(index).padStart(2, '0');
const blockWord = (configuration, block, word) => {
  const bytes = configuration.blocks[block];
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(word * 4, true);
};
const node = (name, children) => ({ name, children, text: '' });
const leaf = (name, value) => ({
  name,
  children: [],
  text: typeof value === 'number' ? String(value | 0) : String(value).split('\0')[0],
});
const fields = (configuration, pairs) =>
  pairs.map(([tag, field]) => {
    const value = configuration.getField(field);
    if (value === undefined) throw new Error(`Native preferences lack backing for ${field}`);
    return leaf(tag, value);
  });
const words = (configuration, block, pairs) =>
  pairs.map(([tag, index]) => leaf(tag, blockWord(configuration, block, index)));

function system(configuration, extended) {
  const result = [];
  if (extended)
    result.push(
      node('language', [
        node(
          'id',
          fields(configuration, [
            ['sub', 'language.sub'],
            ['main', 'language.main'],
            ['UI', 'language.ui'],
          ]),
        ),
      ]),
    );
  result.push(
    node(
      'FULL_SCREEN',
      fields(configuration, [
        ['no_full_res', 'screen.noFullResolution'],
        ['wall', 'screen.wall'],
        ['mw_pos', 'screen.multiWindowPosition'],
        ['full_pos', 'screen.fullPosition'],
        ['full_size', 'screen.fullSize'],
      ]),
    ),
    node(
      'D3D',
      fields(configuration, [
        ['tex_comp', 'd3d.textureCompression'],
        ['tex_size', 'd3d.textureSize'],
        ['fogtype', 'd3d.fogType'],
        ['antialias', 'd3d.antialias'],
        ['vsync', 'd3d.vsync'],
        ['light', 'd3d.light'],
        ['hardTnL', 'd3d.hardTnL'],
        ['backbuffer', 'd3d.backBuffer'],
      ]),
    ),
    node(
      'DEPEND',
      fields(configuration, [
        ['use_z', 'general.useZ'],
        ['z32', 'general.z32'],
        ['gdi_cap', 'general.gdiCap'],
      ]),
    ),
    node(
      'ETC',
      fields(configuration, [
        ['waitd3dcommand', 'general.waitD3DCommand'],
        ['disablepixelshader', 'general.disablePixelShader'],
        ['imgimport', 'paths.imageImport'],
        ['export', 'paths.export'],
        ['picture', 'paths.picture'],
        ['disablemovie', 'general.disableMovie'],
        ['dualcore', 'general.dualCore'],
        ['imgcache', 'general.imageCache'],
        ['cache', 'general.cache'],
      ]),
    ),
    node('SOUND', [
      leaf('stereo', configuration.soundOptions.stereo),
      leaf('sticky', configuration.soundOptions.sticky),
      leaf('ds3d', configuration.soundOptions.use3d),
    ]),
    node(
      'TEXTURE',
      fields(configuration, [
        ['dither', 'texture.dither'],
        ['mag', 'texture.mag'],
        ['min', 'texture.min'],
        ['bpp', 'texture.bpp'],
      ]),
    ),
    node(
      'WINDOW',
      fields(configuration, [
        ['setmode', 'screen.setMode'],
        ['fullscreen', 'screen.fullscreen'],
        ['out_info', 'screen.outInfo'],
        ['camouflage', 'screen.camouflage'],
        ['screensaver', 'screen.screensaver'],
        ['cursor_mode', 'screen.cursorMode'],
        ['limit', 'screen.limit'],
        ['full_wide', 'screen.fullWide'],
        ['bpp', 'screen.bpp'],
        ['mode', 'screen.mode'],
        ['fps', 'screen.fps'],
        ['full_height', 'screen.fullHeight'],
        ['full_width', 'screen.fullWidth'],
        ['height', 'screen.height'],
        ['width', 'screen.width'],
      ]),
    ),
  );
  return result;
}

function objects(configuration, extended) {
  const { count: voiceRows, volumeWord, muteWord, flat, hasMaster } = configuration.voiceLayout,
    systemVoice = configuration.getField('voice.sysplay'),
    keySlots = configuration.fields.keySlotsPerGroup ?? 4;
  const keyRows = [];
  for (let row = configuration.keys.rows.length - 1; row >= 0; row--)
    if (configuration.keys.rows[row].enabled)
      for (let key = keySlots - 1; key >= 0; key--)
        for (const [prefix, field, repeat] of [
          ['jp', 'rep_joypad', true],
          ['ms', 'rep_mouse', true],
          ['kb', 'rep_keyboard', true],
          ['jp', 'joypad', false],
          ['ms', 'mouse', false],
          ['kb', 'keyboard', false],
        ])
          keyRows.push(
            leaf(
              `${prefix}${key + 1}${repeat ? 'r' : ''}_${two(row)}`,
              configuration.keys.rows[row][field][key],
            ),
          );
  keyRows.push(leaf('enable_joypad', configuration.keys.enableJoypad));
  const compact52 = configuration.blocks[1].length === 52,
    compactEffect24 = configuration.blocks[2].length === 24;
  const message = [
    ...(extended ? [['enable_read_sel', 17]] : []),
    ...(configuration.blocks[1].length > 56 ? [['wipe', 14]] : []),
    ['contskip', compact52 ? 12 : 13],
    ['skipspeed', compact52 ? 11 : 12],
    ['read_color', compact52 ? 10 : 11],
    ['enable_read', compact52 ? 9 : 10],
    ...(extended
      ? [
          ['autoleft', 16],
          ['ctrlmode', 15],
        ]
      : []),
    ...(!compact52 ? [['log_limit', 9]] : []),
    ['skip_full', 8],
    ['waitpcm', 7],
    ['still', 5],
    ['cont', 6],
    ['ind', 2],
    ['CHAR', 4],
    ['base', 3],
    ['auto_p', 1],
    ['speed', 0],
  ].filter(([, index]) => index * 4 < configuration.blocks[1].length);
  const effect = compactEffect24
    ? [
        ['dramatic', 5],
        ['auto_cds', 4],
        ['auto_cd', 3],
        ['auto_c', 2],
        ['help', 1],
        ['speed', 0],
      ]
    : [
        ...(extended ? [['skipmot', 7]] : []),
        ['dramatic', 6],
        ['auto_cds', 5],
        ['auto_cd', 4],
        ['auto_c', 3],
        ['help', 2],
        ['skipdraw', 1],
        ['speed', 0],
      ];
  const volumeEntries =
    flat && !hasMaster
      ? [
          ['vol_play', 3],
          ['vol_voice', 2],
          ['vol_se', 1],
          ['vol_bgm', 0],
        ]
      : [
          ['vol_master', volumeWord],
          ['vol_play', volumeWord + 4],
          ['vol_voice', volumeWord + 3],
          ['vol_se', volumeWord + 2],
          ['vol_bgm', volumeWord + 1],
        ];
  return [
    node(
      'SYSTEMVOICE',
      Array.from({ length: systemVoice.length }, (_, i) => {
        const row = systemVoice.length - 1 - i;
        return leaf(`play${two(row)}`, systemVoice[row]);
      }),
    ),
    node('GAME', [
      ...(configuration.fields.abi.sound.textToSpeech
        ? fields(configuration, [['use_jtalk', 'scene.useJtalk']])
        : []),
      ...(configuration.fields.abi.configuration.sceneSkip
        ? fields(configuration, [['use_scene_skip', 'scene.useSceneSkip']])
        : []),
      ...(extended
        ? fields(configuration, [
            ['enable_scene_anm', 'scene.animation'],
            ['always_active', 'window.active'],
          ])
        : []),
      ...fields(configuration, [['autoselect', 'scene.autoSelect']]),
      ...words(configuration, 3, [
        ['drawwnd', 2],
        ['enabledrag', 1],
        ['wndcolor', 0],
      ]),
    ]),
    node('EFFECT', words(configuration, 2, effect)),
    node('MESSAGE', words(configuration, 1, message)),
    node('VOICE', [
      ...(muteWord === null
        ? []
        : words(configuration, 0, [
            ['mute_play', muteWord + 4],
            ['mute_voice', muteWord + 3],
            ['mute_se', muteWord + 2],
            ['mute_bgm', muteWord + 1],
            ['mute_master', muteWord],
          ])),
      leaf('cont_voice', blockWord(configuration, 0, configuration.contVoiceWord())),
      ...Array.from({ length: voiceRows }, (_, i) => {
        const row = voiceRows - 1 - i;
        return leaf(
          `play${two(row)}`,
          blockWord(configuration, 0, configuration.voicePlayWord(row)),
        );
      }),
      ...(flat && hasMaster
        ? Array.from({ length: voiceRows }, (_, i) => {
            const row = voiceRows - 1 - i;
            return leaf(
              `mastervol${two(row)}`,
              blockWord(configuration, 0, configuration.voiceMasterVolWord(row)),
            );
          })
        : []),
      ...words(configuration, 0, volumeEntries),
    ]),
    node('KEY', keyRows),
    node('FONT', [
      ...fields(configuration, [
        ['fixed', 'font.fix'],
        ['proportional', 'font.prop'],
        ['bold', 'font.weight'],
      ]),
      node(
        'shadow',
        fields(configuration, [
          ['around', 'font.around'],
          ['rightdown', 'font.rightdown'],
        ]),
      ),
      ...fields(configuration, [
        ['faceruby', 'font.ruby'],
        ['face', 'font.name'],
      ]),
    ]),
    ...(configuration.fields.tts
      ? [
          node('TTS', [
            leaf('tone', configuration.fields.tts.tone.toFixed(6)),
            leaf('speed', configuration.fields.tts.speed.toFixed(6)),
            leaf('id', configuration.fields.tts.id),
          ]),
        ]
      : []),
    node('CONFIG', fields(configuration, [['type', 'configuration.type']])),
  ];
}

function serialize(node, depth = 0, omitted = new Set(), path = '') {
  if (omitted.has(path)) return '';
  const indent = '  '.repeat(depth);
  if (!node.children.length) return `${indent}<${node.name}>${node.text}</${node.name}>\r\n`;
  const children = node.children
    .map((child) =>
      serialize(child, depth + 1, omitted, path ? `${path}/${child.name}` : child.name),
    )
    .join('');
  return children ? `${indent}<${node.name}>\r\n${children}${indent}</${node.name}>\r\n` : '';
}

export function serializeNativePreferences(configuration, { flags = 3 } = {}) {
  const abi = nativeABI(configuration?.profile);
  const extended = abi.configuration.extendedPreferences;
  const document = node('document', [
    ...(flags & 2 ? objects(configuration, extended) : []),
    ...(flags & 1 ? system(configuration, extended) : []),
  ]);
  // Both original serializers write string contents verbatim, including XML
  // punctuation. Escaping these strings would change the native file format.
  const omitted = new Set(abi.configuration.preferenceOmittedFields);
  const text = `<?xml version="1.0" encoding="${abi.xmlEncoding}"?>\r\n${serialize(document, 0, omitted)}`;
  return abi.xmlEncoding === 'UTF-8' ? new TextEncoder().encode(text) : encodeCP932(text);
}

export function applyNativePreferences(configuration, bytes, { flags = 3 } = {}) {
  const abi = nativeABI(configuration?.profile);
  let root;
  try {
    root = isStartupIniBytes(bytes) ? parseSetupIni(bytes) : parseNativeXML(bytes, abi.xmlEncoding);
  } catch {
    return false;
  }
  configuration.applyUserPreferences(root, flags);
  return true;
}
