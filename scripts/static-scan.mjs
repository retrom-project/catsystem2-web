// SPDX-License-Identifier: MPL-2.0
// Offline static compatibility scanner for CatSystem2 game directories and ZIP archives.
// Never launches a browser, never executes native x86 code, and never mutates game files.
import { readdir, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeGame } from './node-files.mjs';
import { commandBody } from './fes-audit.mjs';
import { Binary } from '../src/binary.mjs';
import { readKCS } from '../src/kcs.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { readScene, readTranslation, readFES } from '../src/formats/scene.mjs';
import { HG3 } from '../src/formats/hg3.mjs';
import { readPSB } from '../src/formats/psb.mjs';
import { parseMessage } from '../src/scene.mjs';
import { cstCommandBody } from '../src/cst-syntax.mjs';
import { parseProgram } from '../src/fes/program.mjs';
import { replaceFESMacros } from '../src/fes/source.mjs';
import { evaluate, assign, condition } from '../src/fes/expression.mjs';
import { FES_BUILTIN_VERBS } from '../src/fes/object.mjs';
import { FES_OBJECT_DEFINITION_ORDER, canonicalFESDefinitionType } from '../src/fes/types.mjs';
import { fesByteView, fesNarrowText, tokenizeFESByteLine } from '../src/fes/tokens.mjs';
import { parseNativeXML, findNativeXML } from '../src/native/xml.mjs';
import {
  selectNativeProfile,
  readEngineVersion,
  extractRuntimeNativeAnchors,
} from '../src/native/profile.mjs';
import { nativeABI, nativeABIByVersion } from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { NATIVE_SEMANTICS } from '../src/native/abi/semantics.mjs';
import {
  FES_COMMON_HEAD_CATALOGUE,
  lookupFESCommonHead,
} from '../src/native/abi/fes-common-heads.mjs';
import { hasProvedNativeEmote } from '../src/native/abi/mid-emote-evidence.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { compileFESDefinitionColumns } from '../src/native/fes-definitions.mjs';
import { FES_COMMON_COMMANDS } from '../src/native/fes-common-commands.mjs';
import { FES_RESOURCE_COMMANDS } from '../src/native/fes-resource-commands.mjs';
import { FES_IMAGE_CONTROL_COMMANDS } from '../src/native/fes-image-control-commands.mjs';
import { FES_TEXT_VERBS } from '../src/native/fes-string-driver.mjs';
import { FES_TEXT_LAYOUT_MODES } from '../src/native/fes-text-layout.mjs';
import { FES_LOG_VERBS } from '../src/native/fes-log-driver.mjs';
import { FES_M2_VERBS } from '../src/native/emote-fes.mjs';
import { FES_PLATFORM_COMMANDS } from '../src/native/fes-platform-frontends.mjs';
import { NATIVE_FES_SAVE_COMMANDS } from '../src/native/save-slots.mjs';
import { detectFESTextEncoding, detectFESProgramEncoding } from '../src/native/data-text.mjs';
import { EmoteProfiles, sections as parseEmoteSections } from '../src/emote/profiles.mjs';
import { diagnoseMountedEmoteDriver, extractEmotePSBKey } from '../src/emote/driver-identity.mjs';
import { EmoteDocument } from '../src/emote/document.mjs';
import { EmoteAnimation } from '../src/emote/animation.mjs';
import { readEffekseerEffect } from '../src/effekseer/effect-reader.mjs';
import { EmoteGeometry } from '../src/emote/geometry.mjs';
import { curveValue } from '../src/emote/geometry-content.mjs';
import { EmoteMaterials } from '../src/emote/materials.mjs';

const sjisDecoder = new TextDecoder('shift_jis');

// KCS opcode arity table matching src/kcs/vm.mjs.
const KCS_UNARY = new Set([
  8, 12, 22, 23, 24, 25, 26, 37, 38, 39, 40, 41, 46, 47, 49, 50, 54, 55, 56, 57, 61, 66, 68,
]);
const KCS_NULLARY = new Set([0, 45, 51, 58, 59, 60]);

// Load reviewed FES/CST contract registry for cross-checking missing vs implemented commands.
const CONTRACT_REGISTRY = JSON.parse(
  await readFile(new URL('./fes-audit.contracts.json', import.meta.url), 'utf8'),
);

const FES_TOP_CONTRACT_STATUS = new Map();
const FES_OBJ_CONTRACT_STATUS = new Map();
const CST_CONTRACT_STATUS = new Map();
for (const row of CONTRACT_REGISTRY.contracts) {
  const target = row.domain.startsWith('cst')
    ? CST_CONTRACT_STATUS
    : row.domain === 'fes-object-command' || row.domain === 'fes-object-extension'
      ? FES_OBJ_CONTRACT_STATUS
      : row.domain === 'fes-command' || row.domain === 'fes-extension'
        ? FES_TOP_CONTRACT_STATUS
        : null;
  if (!target) continue;
  for (const name of row.names) {
    const key = name.trim().toLowerCase();
    const rank = { implemented: 4, 'platform-substitution': 3, partial: 2, missing: 1 };
    const existing = target.get(key);
    if (!existing || rank[row.status] > rank[existing]) target.set(key, row.status);
  }
}

// Top-level FES commands handled directly by src/fes/instance.mjs in normal runtime mode.
const FES_DIRECT_RUNTIME_COMMANDS = new Set([
  ...FES_PLATFORM_COMMANDS,
  ...NATIVE_FES_SAVE_COMMANDS,
  'if',
  'else',
  'endif',
  'break',
  'next',
  'call',
  'decode',
  'reset_frame',
  'randtbl',
  'automove',
  'automoveex',
  'restoremove',
  'react',
  'btnsimulate',
  'sysvoice',
  'sysvoiceex',
  'rdraw',
  'rwipe',
  'wbreak',
  'rwmos',
  'rfmos',
  'exit',
  'result',
  'execfes',
  'execkcs',
  'endfes',
  'endkcs',
  'baseimg',
  'strvar',
  'clearstrvar',
  'strvar_beta',
  'setstbl',
  'getstbl',
  'strcmp',
  'rand',
  'fileexist',
  'config',
  'getconf',
  'setconf',
  'getsndconfex',
  'setsndconfex',
  'setsndconfexnonotify',
  'm2_getconf',
  'm2_setconf',
  'gettime',
  'getweek',
  'messagebox',
  'rettitle',
  'send',
  'sendscript',
  'steam_init',
  'steam_isenable',
  'steam_achievementunlockcount',
  'steam_isbroadcast',
  'cgreg_init',
  'cgreg',
  'cgreg_t',
  'cgregnum',
  'cgregmax',
  'cgregtbl',
  'cgreg_getlist',
  'input_text',
  'xchgcursor',
  'keyskip',
  'dbgstr',
  'dbgstru8',
  'debug',
  'basebtnpri',
  'deletebgbutton',
  'sendbtn',
  'force_redraw',
  'wndmenu',
  'steam_achievement',
  'steam_achievement_reset',
  'steam_enablescreenshot',
]);

// Commands in src/fes/instance.mjs that gate execution on nativeFESCommonHead() === 'present'.
const FES_COMMON_HEAD_GATED_COMMANDS = new Set([
  'setexvar',
  'getexvar',
  'isdebug',
  'touch_enable',
  'touch_kill',
]);

// Commands handled in src/native/fes-coordinator.mjs commonHead() once present in world.fesCommonHeads.
const FES_COORDINATOR_HANDLED_COMMON_HEADS = new Set([
  'baseimg_pri',
  'm2_waiteff',
  'm2_resetview',
  'bitcount',
  'cursormove',
  'vram_get',
  'fps_enable',
  'fps_get',
  'psversion',
  'opensiteenc',
  'fw_init',
  'fw_destroy',
  'fw_auth',
  'fw_hash',
  'fw_limitpos',
  'fw_activate',
  'fw_status',
  'fw_actcode',
  'fw_uniquecode',
  'dic_find',
  'dic_appear',
  'dic_max_appear',
  'dic_id',
  'dic_title',
  'dic_ind',
  'dic_update',
  'dic_update_clear',
]);

// Commands requiring ABI commonHead membership even when handled in switch() (e.g. soundConfigEx).
const FES_ABI_MEMBERSHIP_CHECKED_COMMANDS = new Set(['getsndconfex', 'setsndconfex']);

// Exact dispatchBinding values implemented in src/native/fes-coordinator.mjs commonHead().
const FES_SUPPORTED_DISPATCH_BINDINGS = new Set([
  'active-reference-null',
  'active-lock-int32',
  'native-wait',
]);

// FES control object types -> native task kind in src/native/control-task-js.mjs.
const FES_CONTROL_KINDS = Object.freeze({
  SCROLL: 40,
  SCROLL2: 41,
  SLIDER: 42,
});

// Numeric #OBJECT definition columns whose values are FES expressions (single or comma tuples).
const FES_NUMERIC_DEF_COLUMNS = new Set([
  'POS',
  'SIZE',
  'BASE',
  'VRAM',
  'KEYBLOCK',
  'PRI',
  'PRI_P',
  'DISP',
  'ENABLE',
  'BLEND',
  'TYPE',
  'CHANNEL',
  'DIV',
  'STYPE',
  'COLOR',
  'IDN',
  'MASK',
  'COUNT',
  'BTYPE',
  'EXPOS',
  'PATHMODE',
]);

// Authoritative FES object verbs handled across FESCoordinator and typed drivers.
const KNOWN_FES_OBJECT_VERBS = new Set([
  ...[...FES_BUILTIN_VERBS].map((v) => v.toLowerCase()),
  ...[...FES_COMMON_COMMANDS].map((v) => v.toLowerCase()),
  ...[...FES_RESOURCE_COMMANDS].map((v) => v.toLowerCase()),
  ...[...FES_IMAGE_CONTROL_COMMANDS].map((v) => v.toLowerCase()),
  ...[...FES_TEXT_VERBS].map((v) => v.toLowerCase()),
  ...[...FES_LOG_VERBS].map((v) => v.toLowerCase()),
  ...[...FES_M2_VERBS].map((v) => v.toLowerCase()),
  // Additional verbs dispatched directly in FESCoordinator / plane / particle / sound / panel / effect drivers
  'noact',
  'setact',
  'init',
  'start',
  'stop',
  'play',
  'pause',
  'resume',
  'fade',
  'volume',
  'vol',
  'pan',
  'loop',
  'is_play',
  'isplay',
  'param',
  'attach',
  'draw',
  'wipe',
  'rdraw',
  'rwipe',
  'rwmos',
  'rfmos',
  'wbreak',
  'reset',
  'clear',
  'mot',
  'kx2',
  'tonetbl',
  'viewport',
]);

// Commands directly handled by src/scene.mjs ScenePlayer.
const KNOWN_SCENE_PLAYER_COMMANDS = new Set([
  'next',
  'call',
  'return',
  'select',
  'select2',
  'fselect',
  'str',
  'strn',
  'strcmp',
  'max',
  'min',
  'getfbit',
  'setfbit',
  'clearfbit',
  'week',
  'keyskip',
  'skipstop',
  'jumpstop',
  'auto',
  'undo',
  'title',
  'bg',
  'cg',
  'eg',
  'fg',
  'fw',
  'pl',
  'mpl',
  'fmpl',
  'wait',
  'bgm',
  'se',
  'pcm',
  'rdraw',
  'rwipe',
  'rwmos',
  'rfmos',
  'wipe',
  'drawdef',
  'wipedef',
  'frameoff',
  'frameon',
  'view',
  'novel',
  'scenetitle',
  'scene',
  'mesdraw',
  'callmestag',
  'sysbtn',
  'fes',
  'fesjs',
  'fesds',
  'movie',
  'particle',
  'particle2',
  'particle3',
  'baseimg',
  'cgflag',
  'cgreg',
  'end_of_kaisou',
  'cancellabel',
  'forcemesdel',
  'autoface',
  'voiceoff',
  'thumbnail',
  'tonetbl',
  'place',
  'initialize_header',
  'steam',
  'if',
  'else',
  'endif',
  'goto',
  'jump',
  'set',
  'end',
]);

// Known runtime directives in m2view.cnf, .pfl, .dif/.inc/.def/.inf, and action files.
export const KNOWN_M2VIEW_DIRECTIVES = new Set([
  'fade',
  'screenmag',
  'profile',
  'spline',
  'action',
  'chheader',
  'inertia_lv_label',
  'inertia_enable_label',
  'linked_with_window',
]);

// Standalone M2View previewer/editor-only directives in m2view.cnf (no runtime effect in cs2.exe).
export const KNOWN_M2VIEW_EDITOR_DIRECTIVES = new Set([
  'body',
  'dataext',
  'datapath',
  'hg3baseatt',
  'hg3ext',
  'hg3path',
  'hg3position',
  'position',
  'profilepath',
  'wndsize',
]);

export const KNOWN_PFL_DIRECTIVES = new Set(['charaname', 'motname']);

export const KNOWN_DIF_DIRECTIVES = new Set([
  'include',
  'scale',
  'position',
  'scaleoffset',
  'defval',
  'dif',
  'pattern',
  'pattern_shift',
  'same',
  'start',
  'smooth',
  'group',
  'group_inertia',
  'waiting',
  'blink',
  'lip',
  'lip_variable',
  'lip_table',
  'clipper_default',
  'lip_flow',
  'attribute',
  'chain',
  'material',
  'material_min',
  'material_max',
  'inertia_lv',
  'inertia_enable',
  'inertia_lr',
  'inertia_ud',
  'inertia_dif',
  'hittest',
  'touch',
]);

export const KNOWN_ACTION_DIRECTIVES = new Set(['action']);

// Known text control escapes handled by src/native/text-scanner.mjs (plus literal punctuation escapes).
const KNOWN_NATIVE_TEXT_ESCAPE_CHARS = new Set([
  '\\',
  '$',
  'z',
  'c',
  'f',
  'i',
  'p',
  'w',
  'x',
  'y',
  'n',
  '@',
  'r',
  's',
  '_',
  '[',
  ']',
  '/',
]);

// Known non-model subcommands for CST `mpl` / `fmpl` commands.
const MPL_SUBCOMMANDS = new Set([
  'init',
  'off',
  'del',
  'clear',
  'stop',
  'wait',
  'fade',
  'pos',
  'mpos',
  'mcpos',
  'base',
  'scale',
  'mscale',
  'mcscale',
  'rot',
  'mrot',
  'angle',
  'alpha',
  'blend',
  'bmode',
  'pri',
  'disp',
  'color',
  'tone',
  'blur',
  'mode',
  'shift',
  'delay',
  'quake',
  'mcquake',
  'arc',
  'mcarc',
  'spline',
  'mcspline',
  'm2spline',
  'm2att',
  'm2body',
  'm2eff',
  'm2fspeed',
  'm2prmscale',
  'm2iner',
  'm2enable_blink',
  'm2enable_lip',
  'm2enable_eff',
  'm2splay',
  'm2draw',
  'm2act',
  'm2action',
  'm2var',
  'm2timeline',
  'm2play',
  'm2stop',
  'm2time',
  'm2touch',
  'm2hit',
  'm2lip',
  'm2blink',
  'm2wind',
  'm2mirror',
  'attr',
  'attr_def',
  'def',
  'clone',
  'load',
]);

const KNOWN_CST_LINE_KINDS = new Set([0x02, 0x20, 0x21, 0x30, 0x31]);
const PE_WRAPPER_SECTION_RX = /^(\.bind|\.enigma\d*|\.vmp\d*|upx\d*|\.adata)$/i;
const STRAY_SAVE_BASENAME_RX = /^(?:savegen\.dat|save-?\d+\.dat|tmp_save_\d+\.tmp|.*\.sav)$/i;

// Known HG3 section tags handled by src/formats/hg3.mjs (plus ats* and img\d+ patterns).
function isKnownHG3Section(name) {
  return (
    name === 'stdinfo' ||
    name === 'img_al' ||
    name === 'img_jpg' ||
    name === 'img_jpa' ||
    name === 'img_wbp' ||
    name === 'img_box' ||
    name === 'cptype' ||
    name === 'imgmode' ||
    /^img\d+$/.test(name) ||
    /^ats[+-]?(?:0[xX][0-9a-fA-F]*|\d+)(?!\.)/.test(name)
  );
}

// Known normalized startup.xml paths consumed across src/ or standard script-owned sections.
const KNOWN_STARTUP_PATH_PATTERNS = [
  /^app\/(?:title|touch|utfmode|imgcache|dualcore|v_code|v_code2|key_code|key_code2|ttstable|save_dir|savedir|company|product|version|icon|iconno|mutex|mutex_cfg|debug|steam|appid|locale|lang|codepage|script|main|startup|splash|copyright|author|url|web|support|id|banner|brand|cdid|direct|trial|demo|name|dir|path|folder|font|sub|ex|mode|flag|type|check|key|code|win|cfg|config|setup|install|uninstall|manual|readme|help|homepage|mail|twitter|x|sns|age|rating|disk|disc|dvd|cd|reg|registry|guid|uuid)$/,
  /^screen\/(?:width|height|v_width|v_height|full_width|full_height|full_size|full_pos|mw_pos|wall|no_full_res|limit|fps|no_skip|frameimg|bpp|mode|fullscreen|list\/type\d+\/[wh])$/,
  /^texture\/(?:size\/[xy]|vt\/[xy]|area\d+\/(?:sx|sy|dx|dy)|bpp|bpp32y|bpp16y|filter_min|filter_mag|dither)$/,
  /^game\/(?:strframe_frame|autoselect|wndcolor|enabledrag|drawwnd|log\/(?:static|type|col|prof|nameline|indent|nameindent|disp\/(?:mes|name)|space|escape|cr_next|nameformat\/(?:first|last)))$/,
  /^general\/(?:screensaver|camouflage)$/,
  /^cursor\/mode$/,
  /^etc\/(?:cache|dragwnd)$/,
  /^font\/(?:face\/f\d+|faceruby\/f\d+|shadow\/(?:around|rightdown))$/,
  /^keycustomize\/key\d+\/(?:name|hide|(?:rep_)?(?:keyboard|mouse|joypad|touch)\d+)$/,
  /^systemvoice\/ch\d+\/(?:name|int|play)$/,
  /^int\/int\d+\/(?:name|int|ext|dir)$/,
  /^language\/(?:default|opttable|l\d+\/(?:code|prefix|lang|accel|accelsub))$/,
  /^soundconfig$/,
  /^(?:config_[a-z0-9_]+|config|sound|voice|message|effect|menu|window|full_screen|d3d|replace|debug|shortcut|dialog|emote|m2|movie|steam|savedata|save|load|cg|bgm|scene|extra|info|system|option|default|preset|user|path|paths|file|files|version|author|media|audio|video|input|joypad|pad|mouse|keyboard|touch|display|graphic|graphics|render|text|ui|gui|fes|kcs|cst|script|plugin|ppi|openjtalk|tts)\/.*$/,
  /^v_code2?$/,
  /^key_code2?$/,
  /^title$/,
];

function collectStartupLeafPaths(node, prefix = '', out = []) {
  if (!node) return out;
  const children = node.children || [];
  if (!children.length) {
    if (prefix) out.push({ path: prefix, text: (node.text || '').trim() });
    return out;
  }
  for (const child of children) {
    const next = prefix ? `${prefix}/${child.name}` : child.name;
    collectStartupLeafPaths(child, next, out);
  }
  return out;
}

function isKnownStartupPath(path) {
  const lower = path.toLowerCase();
  const stripped = lower.replace(/^(?:startup|xml|config|cs2)\//, '');
  return KNOWN_STARTUP_PATH_PATTERNS.some((rx) => rx.test(stripped) || rx.test(lower));
}

function readCStringFromBuffer(bytes, offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset >= bytes.length) return null;
  let end = offset;
  while (end < bytes.length && bytes[end] !== 0 && end - offset < 256) end++;
  if (end === offset) return '';
  return sjisDecoder.decode(bytes.subarray(offset, end));
}

export function hasAsciiCString(bytes, text) {
  if (!(bytes instanceof Uint8Array) || !text || bytes.length <= text.length) return false;
  const len = text.length;
  const first = text.charCodeAt(0);
  const limit = bytes.length - len - 1;
  for (
    let at = bytes.indexOf(first, 0);
    at >= 0 && at <= limit;
    at = bytes.indexOf(first, at + 1)
  ) {
    if (bytes[at + len] !== 0) continue;
    let match = true;
    for (let i = 1; i < len; i++) {
      if (bytes[at + i] !== text.charCodeAt(i)) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function hasAsciiSubstring(bytes, text) {
  if (!(bytes instanceof Uint8Array) || !text || bytes.length < text.length) return false;
  const len = text.length;
  const first = text.charCodeAt(0);
  const limit = bytes.length - len;
  for (
    let at = bytes.indexOf(first, 0);
    at >= 0 && at <= limit;
    at = bytes.indexOf(first, at + 1)
  ) {
    let match = true;
    for (let i = 1; i < len; i++) {
      if (bytes[at + i] !== text.charCodeAt(i)) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function compareEngineVersion(a, b) {
  const pa = String(a || '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b || '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * General PE32 main native-table inspector (reads ImageBase and sections directly
 * from PE headers without any hardcoded executable addresses).
 */
export function inspectPEMainTable(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 256) return null;
  let b;
  const sections = [];
  let wrapped = false;
  try {
    b = new Binary(bytes, 'PE');
    if (!b.magic('MZ')) return null;
    const nt = b.u32(0x3c);
    if (!b.magic('PE\0\0', nt)) return null;
    const sectionCount = b.u16(nt + 6);
    const optionalSize = b.u16(nt + 20);
    const optional = nt + 24;
    if (b.u16(optional) !== 0x10b || optionalSize < 96) return null;
    const imageBase = b.u32(optional + 28);
    for (let i = 0; i < sectionCount; i++) {
      const at = optional + optionalSize + i * 40;
      const nameBytes = b.range(at, 8);
      let nameEnd = nameBytes.indexOf(0);
      if (nameEnd < 0) nameEnd = 8;
      const name = String.fromCharCode(...nameBytes.subarray(0, nameEnd));
      const virtualSize = b.u32(at + 8);
      const rva = b.u32(at + 12);
      const rawSize = b.u32(at + 16);
      const rawOffset = b.u32(at + 20);
      const flags = b.u32(at + 36);
      if (rawOffset + rawSize > bytes.length) return null;
      if (PE_WRAPPER_SECTION_RX.test(name)) {
        wrapped = true;
        return { wrapped: true, main: null };
      }
      sections.push({
        name,
        va: (imageBase + rva) >>> 0,
        virtualSize,
        rawOffset,
        rawSize,
        executable: Boolean(flags & 0x20000020),
        writable: Boolean(flags & 0x80000000),
      });
    }
  } catch {
    return null;
  }
  const execSections = sections.filter((s) => s.executable);
  if (!execSections.length) return null;
  const isCodeVA = (va) =>
    execSections.some((s) => va >= s.va && va < s.va + Math.min(s.virtualSize, s.rawSize));
  const vaToOffset = (va) => {
    for (const s of sections) {
      const span = Math.min(s.virtualSize, s.rawSize);
      if (va >= s.va && va < s.va + span) return s.rawOffset + (va - s.va);
    }
    return -1;
  };
  const candidates = [];
  for (const section of sections) {
    if (section.executable || !section.writable) continue;
    const end = section.rawOffset + section.rawSize;
    for (let at = section.rawOffset; at + 4 <= end; ) {
      const start = at;
      while (at + 4 <= end && isCodeVA(b.u32(at))) at += 4;
      const count = (at - start) / 4;
      if (count >= 256 && at + 4 <= end && b.u32(at) === 0) {
        candidates.push({
          va: (section.va + start - section.rawOffset) >>> 0,
          rawOffset: start,
          count,
        });
      }
      at = Math.max(at, start + 4);
    }
  }
  candidates.sort((a, c) => c.count - a.count);
  if (!candidates.length || candidates[0].count === candidates[1]?.count) return null;
  const main = candidates[0];
  const slotVA = (slot) => (slot >= 0 && slot < main.count ? b.u32(main.rawOffset + slot * 4) : 0);
  const slotOffset = (slot) => {
    const va = slotVA(slot);
    return va ? vaToOffset(va) : -1;
  };
  return { wrapped, main, slotVA, slotOffset, isCodeVA, vaToOffset };
}

/**
 * Classify a native main[slot] PE handler body as 'noop', 'const-zero', 'real', or 'unknown'.
 */
export function classifyPESlotBody(bytes, peTable, slot) {
  if (!peTable?.main || slot < 0 || slot >= peTable.main.count) return 'unknown';
  const off = peTable.slotOffset(slot);
  if (off < 0 || off + 8 > bytes.length) return 'unknown';
  const isNoopBytes = (at) => {
    if (at < 0 || at + 6 > bytes.length) return false;
    // mov eax, 2; ret 0x10  (b8 02 00 00 00 c2 10 00)
    if (
      at + 8 <= bytes.length &&
      bytes[at] === 0xb8 &&
      bytes[at + 1] === 0x02 &&
      bytes[at + 2] === 0x00 &&
      bytes[at + 3] === 0x00 &&
      bytes[at + 4] === 0x00 &&
      bytes[at + 5] === 0xc2 &&
      bytes[at + 6] === 0x10 &&
      bytes[at + 7] === 0x00
    )
      return true;
    // mov eax, 2; ret (b8 02 00 00 00 c3)
    if (
      bytes[at] === 0xb8 &&
      bytes[at + 1] === 0x02 &&
      bytes[at + 2] === 0x00 &&
      bytes[at + 3] === 0x00 &&
      bytes[at + 4] === 0x00 &&
      bytes[at + 5] === 0xc3
    )
      return true;
    // xor eax, eax; ret 0x10 (33 c0 c2 10 00 / 31 c0 c2 10 00)
    if (
      (bytes[at] === 0x33 || bytes[at] === 0x31) &&
      bytes[at + 1] === 0xc0 &&
      bytes[at + 2] === 0xc2 &&
      bytes[at + 3] === 0x10 &&
      bytes[at + 4] === 0x00
    )
      return true;
    return false;
  };
  if (isNoopBytes(off)) return 'noop';
  if (
    slot !== 0 &&
    peTable.slotVA(slot) === peTable.slotVA(0) &&
    isNoopBytes(peTable.slotOffset(0))
  )
    return 'noop';

  // Detect short constant-zero returning handler (<= 24 bytes, no CALL 0xe8, ends in ret 0x10,
  // stores 0 into result pointer and returns control=1).
  const slice = bytes.subarray(off, Math.min(bytes.length, off + 28));
  let retAt = -1;
  for (let i = 0; i + 3 <= slice.length; i++) {
    if (slice[i] === 0xe8) {
      retAt = -1;
      break;
    }
    if (slice[i] === 0xc2 && slice[i + 1] === 0x10 && slice[i + 2] === 0x00) {
      retAt = i;
      break;
    }
  }
  if (retAt >= 5 && retAt <= 22) {
    // Ends with `mov eax, 1; ret 0x10` (b8 01 00 00 00 c2 10 00)
    if (
      slice[retAt - 5] === 0xb8 &&
      slice[retAt - 4] === 0x01 &&
      slice[retAt - 3] === 0x00 &&
      slice[retAt - 2] === 0x00 &&
      slice[retAt - 1] === 0x00
    ) {
      const prefix = slice.subarray(0, retAt - 5);
      // Stores zero (`c7 00 00 00 00 00` / `c7 01 00 00 00 00` / `33 c9 89 08` / `33 c0 89 01`)
      // or empty constant return without dereferencing game state.
      const hasCallOrMemoryGlobal =
        prefix.length === 0 ||
        (prefix.length <= 16 && !prefix.includes(0xe8) && !prefix.includes(0xff));
      if (hasCallOrMemoryGlobal) return 'const-zero';
    }
  }
  return 'real';
}

export function isStubJSHandler(fn) {
  if (typeof fn !== 'function') return false;
  const src = fn.toString().replace(/\s+/g, ' ').trim();
  return (
    /^(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*(?:\{\s*return\s+)?nativeReply\(\s*2\s*\)\s*;?\s*\}?$/.test(
      src,
    ) ||
    /^(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*(?:\{\s*return\s+)?nativeReply\(\s*1\s*,\s*0\s*\)\s*;?\s*\}?$/.test(
      src,
    )
  );
}

/**
 * Cross-check PE structural evidence directly against the resolved ABI & World.
 */
export function checkPEAgainstABI(exeBytes, abi, world) {
  if (!(exeBytes instanceof Uint8Array) || !abi) {
    return { peInspectable: false, reason: 'no-executable-or-abi', mismatches: [], anchors: null };
  }
  const peTable = inspectPEMainTable(exeBytes);
  if (peTable?.wrapped) {
    return {
      peInspectable: false,
      reason: 'wrapped-executable',
      mismatches: [],
      anchors: null,
      peTable: null,
    };
  }
  const anchors = extractRuntimeNativeAnchors(exeBytes);
  const mismatches = [];

  if (!anchors) {
    return {
      peInspectable: Boolean(peTable?.main),
      reason: peTable?.main ? 'anchors-unavailable' : 'non-standard-pe',
      mismatches,
      anchors: null,
      peTable,
    };
  }

  // 1. mainCount check
  if (anchors.mainCount !== abi.tables.main.count) {
    mismatches.push({
      field: 'tables.main.count',
      severity: anchors.mainCount > abi.tables.main.count ? 'blocker' : 'warning',
      peValue: anchors.mainCount,
      abiValue: abi.tables.main.count,
      message: `PE main table has ${anchors.mainCount} slots vs ABI ${abi.tables.main.count}`,
    });
  }

  // 2. activeFes check
  const fesCommonHeads = world?.fesCommonHeads ?? abi.fes.commonHeads;
  const lockEntry = lookupFESCommonHead(fesCommonHeads, encodeCP932('lockactive'));
  const resetEntry = lookupFESCommonHead(fesCommonHeads, encodeCP932('resetactive'));
  const abiHasActiveFes =
    lockEntry.kind === 'present' &&
    lockEntry.entry.dispatchBinding === 'active-lock-int32' &&
    resetEntry.kind === 'present' &&
    resetEntry.entry.dispatchBinding === 'active-reference-null';
  if (anchors.midEmote?.activeFes === true && !abiHasActiveFes) {
    mismatches.push({
      field: 'fes.commonHeads.activeFes',
      severity: 'blocker',
      peValue: true,
      abiValue: false,
      message:
        'PE proves activeFes (lockactive/resetactive) but resolved ABI lacks active-lock/active-reference bindings',
    });
  }

  // 3. soundConfigEx check
  const getSndEx = lookupFESCommonHead(fesCommonHeads, encodeCP932('getsndconfex'));
  const setSndEx = lookupFESCommonHead(fesCommonHeads, encodeCP932('setsndconfex'));
  const abiHasSoundConfigEx = getSndEx.kind === 'present' && setSndEx.kind === 'present';
  if (anchors.features?.soundConfigEx === true && !abiHasSoundConfigEx) {
    mismatches.push({
      field: 'fes.commonHeads.soundConfigEx',
      severity: 'blocker',
      peValue: true,
      abiValue: false,
      message:
        'PE contains getsndconfex/setsndconfex but resolved ABI commonHeads omits soundConfigEx',
    });
  }

  // 4. E-mote native driver & FES capability check
  const peNativeEmote = hasProvedNativeEmote(anchors);
  if (peNativeEmote && abi.plugins.emoteDriver !== 'native') {
    mismatches.push({
      field: 'plugins.emoteDriver',
      severity: 'blocker',
      peValue: 'native',
      abiValue: abi.plugins.emoteDriver,
      message: `PE proves native E-mote dispatch but ABI plugins.emoteDriver=${abi.plugins.emoteDriver}`,
    });
  }
  if (anchors.midEmote?.nativeEmote?.fesM2 === true && !abi.capabilities.emoteFes) {
    mismatches.push({
      field: 'capabilities.emoteFes',
      severity: 'blocker',
      peValue: true,
      abiValue: Boolean(abi.capabilities.emoteFes),
      message: 'PE proves FES M2PLANE kind-54 load dispatch but ABI capabilities.emoteFes=false',
    });
  }

  // 5. E-mote program header tokens (2 vs 3)
  const peHeaderTokens = anchors.midEmote?.emoteProgramHeaderTokens ?? null;
  const abiHeaderTokens = abi.plugins.emoteProgramHeaderTokens ?? 2;
  if ((peHeaderTokens === 2 || peHeaderTokens === 3) && peHeaderTokens !== abiHeaderTokens) {
    mismatches.push({
      field: 'plugins.emoteProgramHeaderTokens',
      severity: 'blocker',
      peValue: peHeaderTokens,
      abiValue: abiHeaderTokens,
      message: `PE M2 splitter proves ${peHeaderTokens}-token header but ABI configures ${abiHeaderTokens}-token header`,
    });
  }

  // 6. STRING8 / utf8Text check
  if (Boolean(anchors.features?.string8) !== Boolean(abi.capabilities.utf8Text)) {
    mismatches.push({
      field: 'capabilities.utf8Text',
      severity: 'blocker',
      peValue: Boolean(anchors.features?.string8),
      abiValue: Boolean(abi.capabilities.utf8Text),
      message: `PE STRING8=${Boolean(anchors.features?.string8)} disagrees with ABI capabilities.utf8Text=${Boolean(abi.capabilities.utf8Text)}`,
    });
  }

  // 7. messagebox8 / utf8MessageBox check
  const peHasMessageBox8 = hasAsciiCString(exeBytes, 'messagebox8');
  if (peHasMessageBox8 && !abi.fes?.utf8MessageBox) {
    mismatches.push({
      field: 'fes.utf8MessageBox',
      severity: 'blocker',
      peValue: true,
      abiValue: Boolean(abi.fes?.utf8MessageBox),
      message: 'PE contains messagebox8 C-string but ABI fes.utf8MessageBox is false',
    });
  }

  // 8. VIEWPORT / TIPS definition type checks
  const abiDefTypes = abi.fes?.definitionTypes ?? FES_OBJECT_DEFINITION_ORDER;
  if (anchors.features?.viewport && !abiDefTypes.includes('VIEWPORT')) {
    mismatches.push({
      field: 'fes.definitionTypes.VIEWPORT',
      severity: 'warning',
      peValue: true,
      abiValue: false,
      message: 'PE contains VIEWPORT marker but ABI fes.definitionTypes omits VIEWPORT',
    });
  }
  if (anchors.features?.tips && !abiDefTypes.includes('TIPS')) {
    mismatches.push({
      field: 'fes.definitionTypes.TIPS',
      severity: 'warning',
      peValue: true,
      abiValue: false,
      message: 'PE contains TIPS marker but ABI fes.definitionTypes omits TIPS',
    });
  }

  // 9. Key wrapper anchor cross-checks (matching src/native/abi/observation.mjs)
  const mapped = (channel, message, kind) => {
    try {
      return mapABIMessage(abi.profile, channel, 'raw', message, kind);
    } catch {
      return null;
    }
  };
  const shifted = (v, d) => (v === null ? null : v + d);
  const anchorPairs = [
    ['configuration.blockSizes', anchors.blockSizes, abi.configuration.blockSizes],
    ['configuration.systemVoiceRows', anchors.systemVoiceRows, abi.configuration.systemVoiceRows],
    [
      'configuration.systemVoiceQueryWordIndex',
      anchors.systemVoiceQueryWordIndex,
      abi.configuration.systemVoiceQueryWordIndex,
    ],
    ['sound.firstMessage+2', anchors.soundFirst, abi.sound.firstMessage + 2],
    ['particle.taskMessageStart', anchors.particleTaskMessageStart, abi.particle.taskMessageStart],
    ['controlFirst', anchors.controlFirst, shifted(mapped('control', 353, 40), 24)],
    ['text.cp932First', anchors.textCp932First, abi.text.resourceMessages.first.cp932],
    ['screenMosaicFirst', anchors.screenMosaicFirst, shifted(mapped('screen', 516), -9)],
  ];
  for (const [name, observed, expected] of anchorPairs) {
    if (observed === null || observed === undefined || expected === null || expected === undefined)
      continue;
    if (JSON.stringify(observed) !== JSON.stringify(expected)) {
      mismatches.push({
        field: `anchor.${name}`,
        severity: 'warning',
        peValue: observed,
        abiValue: expected,
        message: `PE anchor ${name}=${JSON.stringify(observed)} disagrees with ABI ${JSON.stringify(expected)}`,
      });
    }
  }

  return {
    peInspectable: true,
    reason: 'ok',
    peMainCount: anchors.mainCount,
    peNativeEmote,
    peActiveFes: Boolean(anchors.midEmote?.activeFes),
    peSoundConfigEx: Boolean(anchors.features?.soundConfigEx),
    peHeaderTokens,
    peHasMessageBox8,
    mismatches,
    anchors,
    peTable,
  };
}

/**
 * Validate a FES expression string using the real src/fes/expression.mjs parser.
 * Uses non-zero dummy variable values so valid expressions do not fail on dummy division by zero.
 */
export function validateFESExpression(expr, { macros = new Map(), discardLiteral = false } = {}) {
  const cleaned = String(expr ?? '').trim();
  if (!cleaned) return { ok: true };
  // Skip expressions containing dynamic runtime string substitutions ($strN / %VAR%).
  if (/\$str\d+/i.test(cleaned) || /%[A-Za-z_][A-Za-z0-9_]*%/.test(cleaned)) return { ok: true };
  const ctx = {
    global: () => 1,
    setGlobal: () => {},
    local: () => 1,
    setLocal: () => {},
    system: () => 1,
    objectHandle: () => 1,
    macro: (name) => {
      const val = macros.get(name);
      return val === undefined ? undefined : fesNarrowText(val);
    },
    player: { nativeNamedVariable: () => 1 },
    discardLiteralAssignmentWrites: discardLiteral,
  };
  try {
    evaluate(cleaned, ctx);
    return { ok: true };
  } catch (error) {
    if (error instanceof RangeError && /by zero/i.test(error.message)) return { ok: true };
    return { ok: false, error: error.message };
  }
}

function validateFESAssignment(line, opts) {
  const cleaned = String(line ?? '').trim();
  if (!cleaned) return { ok: true };
  if (/\$str\d+/i.test(cleaned) || /%[A-Za-z_][A-Za-z0-9_]*%/.test(cleaned)) return { ok: true };
  const ctx = {
    global: () => 1,
    setGlobal: () => {},
    local: () => 1,
    setLocal: () => {},
    system: () => 1,
    objectHandle: () => 1,
    macro: (name) => {
      const val = opts.macros?.get(name);
      return val === undefined ? undefined : fesNarrowText(val);
    },
    player: { nativeNamedVariable: () => 1 },
    discardLiteralAssignmentWrites: Boolean(opts.discardLiteral),
  };
  try {
    assign(cleaned, ctx);
    return { ok: true };
  } catch (error) {
    if (error instanceof RangeError && /by zero/i.test(error.message)) return { ok: true };
    return { ok: false, error: error.message };
  }
}

/**
 * Audit all #directives in m2view.cnf, .pfl, .dif/.inc/.def/.inf, and action files.
 */
export function auditEmoteDirectives(texts) {
  const m2viewText = texts.get('m2view.cnf') || '';
  const m2viewSections = m2viewText ? parseEmoteSections(m2viewText) : {};
  const m2viewEditorDirectives = Object.keys(m2viewSections)
    .filter((k) => k && KNOWN_M2VIEW_EDITOR_DIRECTIVES.has(k))
    .sort();
  const m2viewUnknownDirectives = Object.keys(m2viewSections)
    .filter((k) => k && !KNOWN_M2VIEW_DIRECTIVES.has(k) && !KNOWN_M2VIEW_EDITOR_DIRECTIVES.has(k))
    .sort();

  const splineFiles = new Set((m2viewSections.spline || []).map(([f]) => f.toLowerCase()));
  const actionFiles = new Set((m2viewSections.action || []).map(([f]) => f.toLowerCase()));
  const pflFiles = new Set(
    (m2viewSections.profile || []).map(([, rest]) => rest[0]?.toLowerCase()),
  );

  const pflUnknownDirectives = new Map();
  const difUnknownDirectives = new Map();
  const actionUnknownDirectives = new Map();

  const recordUnknown = (map, directive, file) => {
    let set = map.get(directive);
    if (!set) {
      set = new Set();
      map.set(directive, set);
    }
    set.add(file);
  };

  for (const [name, text] of texts.entries()) {
    const low = name.toLowerCase();
    if (low === 'm2view.cnf' || splineFiles.has(low)) continue;
    const parsed = parseEmoteSections(text);
    const keys = Object.keys(parsed).filter(Boolean);
    if (actionFiles.has(low)) {
      for (const k of keys)
        if (!KNOWN_ACTION_DIRECTIVES.has(k)) recordUnknown(actionUnknownDirectives, k, name);
    } else if (pflFiles.has(low) || low.endsWith('.pfl')) {
      for (const k of keys)
        if (!KNOWN_PFL_DIRECTIVES.has(k)) recordUnknown(pflUnknownDirectives, k, name);
    } else if (/\.(dif|inc|def|inf)$/i.test(low)) {
      for (const k of keys)
        if (!KNOWN_DIF_DIRECTIVES.has(k)) recordUnknown(difUnknownDirectives, k, name);
    }
  }

  const toList = (map) =>
    [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([directive, files]) => ({ directive: `#${directive}`, files: [...files].sort() }));

  return {
    m2viewDirectives: Object.keys(m2viewSections).filter(Boolean).sort(),
    m2viewEditorDirectives: m2viewEditorDirectives.map((d) => `#${d}`),
    m2viewUnknownDirectives: m2viewUnknownDirectives.map((d) => `#${d}`),
    pflUnknownDirectives: toList(pflUnknownDirectives),
    difUnknownDirectives: toList(difUnknownDirectives),
    actionUnknownDirectives: toList(actionUnknownDirectives),
  };
}

/**
 * Audit extracted `mpl`/`fmpl`/`M2PLANE` program strings against EmoteProfiles,
 * verifying pose() succeeds and checking 2-token vs 3-token header consistency against
 * `.dif` `%N` pattern placeholders and valid pattern codes.
 */
export function auditEmoteProgramHeaderTokens(profiles, mplSpecs, configuredHeaderTokens = 2) {
  const errors = [];
  let tested = 0;
  let overflowCount = 0;
  let twoTokenMatches = 0;
  let twoTokenChecked = 0;
  let twoTokenOverflows = 0;
  let threeTokenMatches = 0;
  let threeTokenChecked = 0;
  let threeTokenOverflows = 0;
  const overflowSamples = [];

  for (const { spec, script } of mplSpecs) {
    const baseSpec = spec.split(':')[0];
    const fields = baseSpec.split(',').map((s) => s.trim());
    if (!fields[0] || !Object.hasOwn(profiles.profileFiles, fields[0].toLowerCase())) {
      errors.push({ spec, script, error: `Unknown E-mote profile '${fields[0]}'` });
      continue;
    }
    tested++;
    let pose;
    try {
      pose = profiles.pose(spec, [], { headerTokens: configuredHeaderTokens });
    } catch (error) {
      errors.push({ spec, script, error: error.message });
      continue;
    }
    const patternKeys = Object.keys(pose.face.patterns)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    const maxPlaceholder = patternKeys.length ? Math.max(...patternKeys) : 0;
    if (maxPlaceholder === 0) continue;

    const scoreFor = (ht) => {
      let p = pose;
      if (ht !== configuredHeaderTokens) {
        try {
          p = profiles.pose(spec, [], { headerTokens: ht });
        } catch {
          return { checked: 0, matched: 0, overflow: true };
        }
      }
      const pKeys = Object.keys(p.face.patterns)
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0);
      const maxP = pKeys.length ? Math.max(...pKeys) : 0;
      const digits = fields.slice(ht);
      const overflow = maxP > 0 && digits.length > maxP;
      let checked = 0;
      let matched = 0;
      for (let i = 0; i < digits.length; i++) {
        const code = digits[i];
        if (!code || code === '@') continue;
        checked++;
        if (p.face.patterns[i + 1]?.[code.toLowerCase()]) matched++;
      }
      return { checked, matched, overflow };
    };

    const s2 = scoreFor(2);
    const s3 = scoreFor(3);
    twoTokenMatches += s2.matched;
    twoTokenChecked += s2.checked;
    if (s2.overflow) twoTokenOverflows++;
    threeTokenMatches += s3.matched;
    threeTokenChecked += s3.checked;
    if (s3.overflow) threeTokenOverflows++;

    const active = configuredHeaderTokens === 3 ? s3 : s2;
    if (active.overflow) {
      overflowCount++;
      if (overflowSamples.length < 10) {
        overflowSamples.push({
          spec,
          script,
          fieldCount: fields.length,
          headerTokens: configuredHeaderTokens,
          digitCount: fields.length - configuredHeaderTokens,
          maxPlaceholder,
        });
      }
    }
  }

  const rate2 = twoTokenChecked > 0 ? twoTokenMatches / twoTokenChecked : 0;
  const rate3 = threeTokenChecked > 0 ? threeTokenMatches / threeTokenChecked : 0;
  let inferred = null;
  if (twoTokenChecked >= 5 && threeTokenChecked >= 5) {
    if (twoTokenOverflows > 0 && threeTokenOverflows === 0 && rate3 >= rate2) inferred = 3;
    else if (rate3 - rate2 >= 0.15) inferred = 3;
    else if (rate2 - rate3 >= 0.15 && twoTokenOverflows === 0) inferred = 2;
    else if (twoTokenOverflows === 0 && rate2 >= 0.9 && rate3 < 0.9) inferred = 2;
  }
  const mismatch = inferred !== null && inferred !== configuredHeaderTokens;

  return {
    tested,
    errors: errors.slice(0, 30),
    errorCount: errors.length,
    configured: configuredHeaderTokens,
    inferred,
    mismatch,
    overflowCount,
    overflowSamples,
    twoTokenStats: {
      checked: twoTokenChecked,
      matched: twoTokenMatches,
      rate: Number(rate2.toFixed(4)),
      overflows: twoTokenOverflows,
    },
    threeTokenStats: {
      checked: threeTokenChecked,
      matched: threeTokenMatches,
      rate: Number(rate3.toFixed(4)),
      overflows: threeTokenOverflows,
    },
  };
}

/**
 * Compile and validate one `.psz` E-mote model with real PSB + EmoteDocument +
 * EmoteAnimation + EmoteGeometry + curveValue + EmoteMaterials checks.
 */
export async function auditPSZDocument(
  bytes,
  name,
  { psbKey = null, decodeTextures = false, materials = new EmoteMaterials() } = {},
) {
  const psb = await readPSB(bytes, { allowUnverifiedVersion: true, psbKey });
  const doc = new EmoteDocument(psb, { name, ownedPSB: false });
  const textureTypes = new Set();
  const compressModes = new Set();
  const stencilTypes = new Set();
  const layerTypes = new Set();
  const blendModes = new Set();
  const errors = [];
  const validTextureEntries = [];
  let decodedPixels = false;

  try {
    // 1. Validate every texture resource header (type, compression, dimensions, resource bounds)
    const validateTextureEntry = (sourceName, iconName, data) => {
      if (!data?.pixel) return;
      const label = iconName ? `${sourceName}/${iconName}` : sourceName;
      textureTypes.add(String(data.type ?? 'undefined'));
      compressModes.add(data.compress ? String(data.compress) : 'raw');
      if (!['RGBA8', 'A8', 'L8', 'A8L8'].includes(data.type)) {
        errors.push(`Unsupported texture type ${data.type} (${label})`);
        return;
      }
      if (data.compress && data.compress !== 'RL') {
        errors.push(`Unsupported texture compression ${data.compress} (${label})`);
        return;
      }
      try {
        const stored = psb.resource(data.pixel.resource);
        const bpp = data.type === 'RGBA8' ? 4 : data.type === 'A8L8' ? 2 : 1;
        if (
          !Number.isSafeInteger(data.width) ||
          !Number.isSafeInteger(data.height) ||
          data.width < 1 ||
          data.height < 1
        ) {
          errors.push(`Invalid texture dimensions ${data.width}x${data.height} (${label})`);
          return;
        }
        const expectedBytes = data.width * data.height * bpp;
        if (!data.compress && stored.length !== expectedBytes) {
          errors.push(
            `Texture byte length mismatch ${stored.length} != ${expectedBytes} (${label})`,
          );
          return;
        }
        validTextureEntries.push([sourceName, iconName, label]);
      } catch (error) {
        errors.push(`Texture ${label}: ${error.message}`);
      }
    };

    for (const [sourceName, source] of doc.sources) {
      if (source?.texture?.pixel) {
        validateTextureEntry(sourceName, undefined, source.texture);
      } else if (source?.icon) {
        for (const [iconName, icon] of Object.entries(source.icon)) {
          if (icon?.pixel) validateTextureEntry(sourceName, iconName, icon);
        }
      }
    }

    // 2. Walk every motion & layer across all objects for layer types, stencils, blends, and easing curves
    const easings = doc.root?.easing ?? null;
    const walkLayer = (layer) => {
      if (!layer) return;
      layerTypes.add(layer.type);
      if (![0, 1, 2, 3, 4, 7, 12].includes(layer.type)) {
        errors.push(`Unsupported layer type ${layer.type} (${layer.label ?? ''})`);
      }
      const st = layer.stencilType ?? 0;
      if (st) stencilTypes.add(st);
      for (const frame of layer.frameList ?? []) {
        const content = frame?.content;
        if (!content) continue;
        const mask = content.mask ?? 0;
        const blend = mask & 131072 ? (content.bm ?? 0) : 16;
        blendModes.add(blend);
        try {
          materials.get(blend, st ? 1 : 0, (st & 3) === 2 ? 'invert' : false);
        } catch (error) {
          errors.push(`Material blend=${blend} stencil=${st}: ${error.message}`);
        }
        if (frame.type === 3) {
          for (const curve of [
            content.ccc,
            content.zcc,
            content.scc,
            content.acc,
            content.mesh?.cc,
          ]) {
            if (curve == null) continue;
            try {
              curveValue(curve, 0.5, easings);
            } catch (error) {
              errors.push(`Easing curve=${curve}: ${error.message}`);
            }
          }
        }
      }
      for (const child of layer.children ?? []) walkLayer(child);
    };

    for (const obj of doc.objects.values()) {
      for (const motion of Object.values(obj?.motion ?? {})) {
        for (const layer of motion?.layer ?? []) walkLayer(layer);
      }
    }

    const meta = {
      containerVersion: doc.containerVersion,
      motionVersion: doc.motionVersion,
      metadataVersion: doc.metadata?.version ?? null,
      hasEasings: Array.isArray(easings) && easings.length > 0,
      textureTypes: [...textureTypes].sort(),
      compressModes: [...compressModes].sort(),
      stencilTypes: [...stencilTypes].sort((a, b) => a - b),
      layerTypes: [...layerTypes].sort((a, b) => a - b),
      blendModes: [...blendModes].sort((a, b) => a - b),
    };

    // 3. Compile default motion with real EmoteAnimation + EmoteGeometry
    const shouldDecode =
      typeof decodeTextures === 'function'
        ? Boolean(decodeTextures(meta))
        : Boolean(decodeTextures);
    try {
      const animation = new EmoteAnimation(doc);
      const geometry = new EmoteGeometry(doc, animation);
      if (shouldDecode) {
        decodedPixels = true;
        for (const [sourceName, iconName, label] of validTextureEntries) {
          try {
            doc.texture(sourceName, iconName);
            doc.textures.clear();
          } catch (error) {
            errors.push(`Texture decode ${label}: ${error.message}`);
          }
        }
        animation.update(1);
        geometry.update();
        for (const cmd of geometry.commands) {
          materials.get(cmd.blend, cmd.stencil, cmd.maskWrite);
        }
      }
    } catch (error) {
      errors.push(`Geometry compile: ${error.message}`);
    }

    return {
      ok: errors.length === 0,
      ...meta,
      decodedPixels,
      errors: [...new Set(errors)].slice(0, 10),
    };
  } finally {
    doc.textures.clear();
    if (psb) psb.b = null;
    doc.psb = null;
  }
}

/**
 * Streaming header-only reader for `.hg3` files. Jumps straight over compressed
 * pixel payloads (`img####`, `img_jpg`, `img_wbp`, `img_al`) using section `step`,
 * reading only frame headers + `stdinfo` / `cptype` / `imgmode` bytes.
 */
export async function readHG3Headers(hit) {
  const size = hit.size;
  if (size < 12) throw new Error('HG3 truncated header');

  let windowStart = -1;
  let windowBytes = null;
  const ensureWindow = async (pos, needed) => {
    if (pos < 0 || pos + needed > size) throw new Error('HG3 read out of bounds');
    if (windowBytes && pos >= windowStart && pos + needed <= windowStart + windowBytes.length) {
      return pos - windowStart;
    }
    const readLen = Math.min(size - pos, Math.max(needed, 256));
    windowStart = pos;
    windowBytes = await hit.file.read(hit.offset + pos, readLen);
    if (windowBytes.length < needed) throw new Error('HG3 truncated read');
    return 0;
  };

  const viewAt = async (pos, needed) => {
    const rel = await ensureWindow(pos, needed);
    return new DataView(windowBytes.buffer, windowBytes.byteOffset + rel, needed);
  };

  const headOff = await ensureWindow(0, 12);
  if (
    windowBytes[headOff] !== 0x48 ||
    windowBytes[headOff + 1] !== 0x47 ||
    windowBytes[headOff + 2] !== 0x2d ||
    windowBytes[headOff + 3] !== 0x33
  ) {
    throw new Error('Expected HG-3');
  }
  const headView = new DataView(windowBytes.buffer, windowBytes.byteOffset + headOff, 12);
  let at = headView.getUint32(4, true);
  const frames = [];

  for (let i = 0; i < 10000; i++) {
    const fv = await viewAt(at, 8);
    const next = fv.getUint32(0, true);
    const id = fv.getUint32(4, true);
    const sections = [];
    let stdinfo = null;
    let blendType = 0;
    let imageMode = null;
    let hasJpg = false;
    let hasWbp = false;
    let hasJpa = false;

    let tag = at + 8;
    for (let j = 0; j < 10000; j++) {
      const rel = await ensureWindow(tag, 16);
      let name = '';
      for (let k = 0; k < 8; k++) {
        const ch = windowBytes[rel + k];
        if (!ch) break;
        name += String.fromCharCode(ch);
      }
      const sv = new DataView(windowBytes.buffer, windowBytes.byteOffset + rel, 16);
      const step = sv.getUint32(8, true);
      const secSize = sv.getUint32(12, true);
      if (tag + 16 + secSize > size) throw new Error('HG3 section exceeds file bounds');
      sections.push(name);
      if (name === 'stdinfo') {
        if (secSize < 40) throw new Error('HG3 missing stdinfo');
        const iv = await viewAt(tag + 16, 40);
        stdinfo = {
          width: iv.getUint32(0, true),
          height: iv.getUint32(4, true),
          bpp: iv.getUint32(8, true),
        };
      } else if (name === 'cptype' && secSize >= 4) {
        const cv = await viewAt(tag + 16, 4);
        blendType = cv.getUint32(0, true);
      } else if (name === 'imgmode' && secSize >= 4) {
        const mv = await viewAt(tag + 16, 4);
        imageMode = mv.getUint32(0, true);
      } else if (name === 'img_jpg') hasJpg = true;
      else if (name === 'img_wbp') hasWbp = true;
      else if (name === 'img_jpa') hasJpa = true;

      if (!step) break;
      if (step < 16) throw new Error('HG3 invalid section link');
      tag += step;
    }

    if (!stdinfo) throw new Error('HG3 missing stdinfo');
    if (
      stdinfo.width < 1 ||
      stdinfo.height < 1 ||
      stdinfo.width * stdinfo.height > 64 * 1024 * 1024
    )
      throw new Error('HG3 unreasonable dimensions');
    frames.push({
      id,
      width: stdinfo.width,
      height: stdinfo.height,
      bpp: stdinfo.bpp,
      blendType,
      imageMode: imageMode !== null ? imageMode : Number(hasJpg || hasJpa),
      hasJpg,
      hasWbp,
      hasJpa,
      sections,
    });
    if (!next) return { frames };
    if (next < 8) throw new Error('HG3 invalid frame link');
    at += next;
  }
  throw new Error('HG3 frame limit exceeded');
}

/**
 * Scan CatSystem2 message text for native text escapes and bare CR vertical-offset patterns.
 */
export function scanNativeTextEscapesAndCR(text) {
  const unknownNativeEscapes = [];
  let hasCrEscape = false;
  let crEscapeCount = 0;
  let hasVerticalCrOffset = false;
  let hasRawBareCr = false;

  if (!text) {
    return { unknownNativeEscapes, hasCrEscape, crEscapeCount, hasVerticalCrOffset, hasRawBareCr };
  }

  // Raw ASCII 0x0D without following 0x0A
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 0x0d && text.charCodeAt(i + 1) !== 0x0a) {
      hasRawBareCr = true;
      break;
    }
  }

  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\\') continue;
    const next = text[i + 1];
    if (next === undefined) break;
    const low = next.toLowerCase();
    if (low === '\\') {
      i++;
      continue;
    }
    if (low === 'r') {
      hasCrEscape = true;
      crEscapeCount++;
      const after = text[i + 2];
      // Bare \r without \n (e.g. \r\x1f, repeated \r\r, \r\pc, or \r at end/before text)
      if (after === '\x1f' || after === undefined || after === '\\') hasVerticalCrOffset = true;
      i++;
      continue;
    }
    if (!KNOWN_NATIVE_TEXT_ESCAPE_CHARS.has(low)) {
      unknownNativeEscapes.push(`\\${next}`);
    }
    i++;
  }
  if (crEscapeCount >= 2) hasVerticalCrOffset = true;
  if (hasCrEscape && !/\\n/i.test(text)) hasVerticalCrOffset = true;

  return { unknownNativeEscapes, hasCrEscape, crEscapeCount, hasVerticalCrOffset, hasRawBareCr };
}

/**
 * Classify loose file paths in a game directory/ZIP for archive & save hygiene.
 */
export function classifyArchiveHygiene(loosePaths) {
  const straySubfolderSaves = [];
  const rootShippedSaves = [];
  for (const rawPath of loosePaths) {
    const normalized = String(rawPath).replaceAll('\\', '/').replace(/^\/+/, '');
    const slash = normalized.lastIndexOf('/');
    const base = slash >= 0 ? normalized.slice(slash + 1) : normalized;
    if (!STRAY_SAVE_BASENAME_RX.test(base)) continue;
    if (slash >= 0) straySubfolderSaves.push(normalized);
    else rootShippedSaves.push(normalized);
  }
  return {
    straySubfolderSaves: straySubfolderSaves.sort(),
    rootShippedSaves: rootShippedSaves.sort(),
  };
}

/**
 * Statically disassemble one KCS script, collecting native calls, opcode errors,
 * and constant task-creation kinds passed to main:0x42 (task.create).
 */
export function scanKCSBytecode(script, { table, name, taskCreateIDs = new Set([0x42]) }) {
  const bytes = script.body.bytes,
    codeSize = script.codeSize;
  const instructions = [];
  const jumpTargets = new Set();

  let pc = 0;
  while (pc < codeSize) {
    const op = bytes[pc];
    if (op === undefined || op > 68 || op === 63 || op === 64)
      throw new Error(`${name}:0x${pc.toString(16)} invalid opcode ${op}`);
    const count = KCS_NULLARY.has(op) ? 0 : KCS_UNARY.has(op) ? 1 : op === 53 ? 3 : 2,
      size = 1 + count * 5;
    if (pc + size > codeSize) throw new Error(`${name}:0x${pc.toString(16)} truncated instruction`);
    const operands = [];
    for (let i = 0, p = pc + 1; i < count; i++, p += 5) {
      const mode = bytes[p],
        value =
          (bytes[p + 1] | (bytes[p + 2] << 8) | (bytes[p + 3] << 16) | (bytes[p + 4] << 24)) >>> 0;
      operands.push({ mode, value });
    }
    if ([39, 40, 41, 42].includes(op) && !(operands[0].mode & 0x50))
      jumpTargets.add(operands[0].value);
    else if (op === 52 && !(operands[1].mode & 0x50)) jumpTargets.add(operands[1].value);
    else if (op === 53 && !(operands[2].mode & 0x50)) jumpTargets.add(operands[2].value);
    instructions.push({ pc, op, operands });
    pc += size;
  }

  const nativeCalls = [];
  const dynamicNativeCalls = [];
  const taskCreates = [];
  const stack = [];
  const pop = () => (stack.length ? stack.pop() : null);
  const push = (val) => stack.push(val);
  const readOperand = (operand) => {
    if (operand.mode & 0x40) {
      const popped = pop();
      if (operand.mode & 0x10) return null;
      return popped;
    }
    if (operand.mode & 0x10) return null;
    return operand.value;
  };

  for (const insn of instructions) {
    if (jumpTargets.has(insn.pc)) stack.length = 0;
    const { op, operands } = insn;
    if (op === 43) {
      const idOp = operands[0],
        byteOp = operands[1];
      if (idOp.mode !== 3 || byteOp.mode !== 3) {
        dynamicNativeCalls.push({
          script: name,
          pc: `0x${insn.pc.toString(16)}`,
          idMode: idOp.mode,
          byteMode: byteOp.mode,
        });
        stack.length = 0;
        continue;
      }
      const id = idOp.value,
        argumentBytes = byteOp.value;
      if (argumentBytes % 4 !== 0)
        throw new Error(
          `${name}:0x${insn.pc.toString(16)} unaligned native arguments (${argumentBytes})`,
        );
      const argc = argumentBytes >>> 2;
      const argValues = new Array(argc).fill(null);
      for (let i = argc - 1; i >= 0; i--) argValues[i] = pop();
      nativeCalls.push({ id, argc, pc: insn.pc });
      if (table === 'main' && taskCreateIDs.has(id) && argc >= 1) {
        const kind = argValues[0];
        const taskName =
          argc >= 3 && typeof argValues[2] === 'number'
            ? readCStringFromBuffer(script.data, argValues[2])
            : null;
        taskCreates.push({
          script: name,
          pc: `0x${insn.pc.toString(16)}`,
          kind,
          taskName,
        });
      }
      push(null);
      continue;
    }

    if (op === 37) {
      const m0 = operands[0].mode;
      if (!(m0 & 0x40)) push(m0 & 0x10 ? null : operands[0].value);
      else if (m0 & 0x10) {
        pop();
        push(null);
      }
    } else if (op === 46) {
      const m0 = operands[0].mode;
      if (m0 & 0x40) push(pop());
      else push(operands[0].value);
    } else if (op === 47) {
      if (operands[0].mode & 0x40) pop();
      push(null);
    } else if (op === 38) {
      if (operands[0].mode & 0x40) pop();
      pop();
    } else if (op === 45 || op === 51) {
      pop();
    } else if (op === 58) {
      const top = pop();
      push(top);
      push(top);
    } else if (op === 42) {
      const byteOp = operands[1];
      if (!(byteOp.mode & 0x50) && byteOp.value % 4 === 0) {
        for (let i = 0; i < byteOp.value >>> 2; i++) pop();
      } else {
        stack.length = 0;
      }
      if (operands[0].mode & 0x40) pop();
      push(null);
    } else if ([39, 40, 41, 44, 49, 50, 59, 60].includes(op)) {
      stack.length = 0;
    } else if (
      (op >= 1 && op <= 21) ||
      (op >= 27 && op <= 36) ||
      op === 62 ||
      op === 54 ||
      op === 55 ||
      op === 56 ||
      op === 57 ||
      op === 61 ||
      (op >= 22 && op <= 26)
    ) {
      for (const operand of operands) readOperand(operand);
      push(null);
    } else if (op === 48) {
      for (const operand of operands) readOperand(operand);
    }
  }

  return {
    instructionCount: instructions.length,
    nativeCalls,
    dynamicNativeCalls,
    taskCreates,
  };
}

/**
 * Construct a minimal headless NativeWorld for a detected profile so we inspect the
 * exact live handler table, ABI tables, FES common heads, and task factories.
 */
function buildInspectionWorld(game, selected, startupDocument) {
  const random = new ParticleRandom();
  const configuration = new NativeConfiguration({
    profile: selected.profile,
    startup: startupDocument,
    narrowEncoding: selected.narrowEncoding,
  });
  return new NativeWorld({
    profile: selected.profile,
    game,
    random,
    host: {},
    images: {},
    configuration,
    bootstrapOwner: { executable: selected.executable },
    startupDocument,
    narrowEncoding: selected.narrowEncoding,
    prepareSceneWorkers: false,
    motionLibrary: new MotionLibrary(game, { profile: selected.profile, random }),
    storage: { read: async () => null, write: async () => true },
  });
}

/**
 * Check whether a declared/recovered main native slot has an actual implementation
 * (either registered in world.runtime.handlers or handled by built-in dispatchers).
 */
async function isMainSlotImplemented(world, id, entry) {
  if (entry.status === 'reserved' || entry.status === 'constant-zero') return true;
  if (entry.status === 'unknown') return false;
  const canonicalID = entry.canonicalID ?? id;
  if (world.runtime.handlers.has(`main:${canonicalID}`)) return true;
  const fakeTask = { id: 1, name: 'static-scan.kcs', context: {} };
  const fakeMachine = {
    pc: 0,
    debug: {},
    memory: new Uint8Array(64),
    load: () => 0,
    store: () => {},
    bytes: () => new Uint8Array(1),
    string: () => '',
    writeString: () => {},
    waitMessage: () => ({ control: 0 }),
  };
  try {
    const reply = world.runtime.dispatchNative(
      'main',
      id,
      [],
      fakeMachine,
      fakeTask,
      world.runtime.scheduler,
    );
    if (reply && typeof reply.then === 'function') await reply.catch(() => {});
    return true;
  } catch (error) {
    return error?.name !== 'UnsupportedKCSNative';
  }
}

function sampleEqually(items, limit) {
  if (!limit || items.length <= limit) return items;
  const result = [];
  const step = items.length / limit;
  for (let i = 0; i < limit; i++) result.push(items[Math.floor(i * step)]);
  return result;
}

function classifyKCSBinding(sourcePath, scriptVersion) {
  if (/(^|\/)mot\.int$/i.test(sourcePath) || /(^|\/)mot\//i.test(sourcePath)) return 'generic';
  if (/(^|\/)ptcl(?:\.int|\/)/i.test(sourcePath))
    return scriptVersion === 0x20000 ? 'particle-v2' : 'particle-v1';
  return 'main';
}

function collectFESSubcommands(program) {
  const subs = new Set();
  if (!program.subcommands) return subs;
  for (const name of Object.keys(program.subcommands)) {
    const low = name.trim().toLowerCase();
    if (low) subs.add(low);
  }
  return subs;
}

export function extractMplSpecFromCst(body) {
  const parts = String(body || '')
    .trim()
    .split(/\s+/);
  const head = parts[0]?.toLowerCase();
  if (head !== 'mpl' && head !== 'fmpl') return null;
  // Forms: `mpl <slot-or-range-or-bracket> [load] <spec> ...` or `mpl <spec> ...` (when slot omitted).
  const isSlotSelector = (tok) =>
    /^(?:-?\d+|\d+-\d+|\[\s*\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*\s*\])$/.test(tok);
  let idx = 1;
  if (idx < parts.length && isSlotSelector(parts[idx])) idx++;
  if (idx < parts.length && parts[idx].toLowerCase() === 'load') idx++;
  const candidate = parts[idx] ?? null;
  if (!candidate || !candidate.includes(',')) return null;
  const lower = candidate.toLowerCase();
  if (MPL_SUBCOMMANDS.has(lower)) return null;
  const firstField = candidate.split(',')[0].trim();
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(firstField)) return null;
  if (/[\x80-\xff]/.test(candidate)) return null;
  return candidate;
}

function extractScriptBlendModeFromCst(body) {
  const parts = body.split(/\s+/);
  const head = parts[0]?.toLowerCase();
  if (!['bg', 'cg', 'eg', 'fg', 'fw', 'pl'].includes(head)) return null;
  for (let i = 1; i < parts.length - 1; i++) {
    if (parts[i].toLowerCase() === 'bmode' && /^-?\d+$/.test(parts[i + 1])) {
      return { command: head, mode: Number.parseInt(parts[i + 1], 10) };
    }
  }
  return null;
}

export function extractRwipeMaskFromCst(body) {
  const parts = String(body || '')
    .trim()
    .split(/\s+/);
  if (parts[0]?.toLowerCase() !== 'rwipe') return null;
  const mask = parts[1];
  if (!mask || /^[-+\d@$%#\\(]/.test(mask)) return null;
  const clean = mask.split(':')[0];
  return clean || null;
}

export function extractWipeMaskFromFes(tokens, hasObjectHead = false) {
  const parts = Array.isArray(tokens)
    ? tokens
    : String(tokens || '')
        .trim()
        .split(/\s+/);
  const verb = (hasObjectHead ? parts[1] : parts[0])?.toLowerCase();
  if (hasObjectHead ? verb !== 'wipe' : verb !== 'rwipe') return null;
  const rawMask = hasObjectHead ? parts[3] : parts[2];
  if (!rawMask) return null;
  const stripped = rawMask.replace(/^["']|["']$/g, '');
  if (!stripped || /^[-+\d@$%#\\(]/.test(stripped)) return null;
  const clean = stripped.split(':')[0];
  return clean || null;
}

export function extractParticleAuditFromCst(body) {
  const parts = String(body || '')
    .trim()
    .split(/\s+/);
  const verb = parts[0]?.toLowerCase();
  if (verb !== 'particle' && verb !== 'particle2' && verb !== 'particle3') return null;
  const words = parts.slice(1);
  const hasBank = /^-?\d+$/.test(words[0] || '');
  const bank = hasBank ? Number.parseInt(words.shift(), 10) : null;
  const sub = words.shift()?.toLowerCase() ?? '';
  const invalidBank = bank !== null && (bank < 0 || bank >= 8);
  if (!sub || ['stop', 'end', 'set', 'alpha', 'blend', 'fade'].includes(sub)) {
    return { verb, bank, invalidBank, program: null, texture: null };
  }
  // Ignore numeric-first forms or variable placeholders (e.g. `particle3 0 60 fade` or `$str0`).
  if (/^[-+\d@$%#\\(]/.test(sub)) {
    return { verb, bank, invalidBank, program: null, texture: null };
  }
  const rawTex = words[0] ?? '';
  const texture =
    rawTex && rawTex.toLowerCase() !== 'none' && rawTex !== '0' && !/^[-+\d@$%#\\(]/.test(rawTex)
      ? rawTex.split(':')[0] || null
      : null;
  return { verb, bank, invalidBank, program: sub, texture };
}

export async function scanGame(targetPath, options = {}) {
  const {
    hg3Limit = 0,
    hg3All = false,
    fullEmote = false,
    decodeAllTextures = false,
    emoteLimit = 8,
    profile = null,
  } = options;
  const startedAt = Date.now();
  const report = {
    target: targetPath,
    label: basename(targetPath),
    ok: false,
    elapsedMs: 0,
    blockers: [],
    warnings: [],
    startup: null,
    native: null,
    kcs: null,
    fes: null,
    cst: null,
    emote: null,
    media: null,
    hygiene: null,
  };

  let game;
  try {
    game = await nodeGame(targetPath);
  } catch (error) {
    report.blockers.push({
      category: 'startup',
      code: 'GAME_OPEN_FAILED',
      message: error.message,
    });
    report.elapsedMs = Date.now() - startedAt;
    return report;
  }

  try {
    // 1. Archive & extension inventory + save hygiene
    const extCounts = {};
    const notableFiles = { dll: [], ppi: [], px: [], efk: [], movies: [], fonts: [] };
    const movieExts = new Set(['mpg', 'mpeg', 'wmv', 'avi', 'ogv', 'mp4', 'webm', 'mkv']);
    const fontExts = new Set(['ttf', 'otf', 'ttc']);
    for (const [name, entry] of game.index.entries()) {
      const ext = extname(name).slice(1).toLowerCase() || '(none)';
      extCounts[ext] = (extCounts[ext] || 0) + 1;
      if (ext === 'dll') notableFiles.dll.push(entry.path || name);
      else if (ext === 'ppi') notableFiles.ppi.push(entry.path || name);
      else if (ext === 'px') notableFiles.px.push(entry.path || name);
      else if (ext === 'efk') notableFiles.efk.push(name);
      else if (movieExts.has(ext)) notableFiles.movies.push(name);
      else if (fontExts.has(ext)) notableFiles.fonts.push(name);
    }

    const hygiene = classifyArchiveHygiene(game.looseIndex ? [...game.looseIndex.keys()] : []);
    report.hygiene = hygiene;
    if (hygiene.straySubfolderSaves.length) {
      report.warnings.push({
        category: 'hygiene',
        code: 'ARCHIVE_STRAY_SUBFOLDER_SAVES',
        count: hygiene.straySubfolderSaves.length,
        items: hygiene.straySubfolderSaves.slice(0, 20),
      });
    }

    // 2. startup.xml inspection
    let startupDoc = null;
    const startupBytes = await game.read('startup.xml');
    if (startupBytes) {
      try {
        startupDoc = parseNativeXML(startupBytes);
      } catch (error) {
        report.blockers.push({
          category: 'startup',
          code: 'STARTUP_XML_PARSE_ERROR',
          message: error.message,
        });
      }
    }
    const startupLeaves = startupDoc ? collectStartupLeafPaths(startupDoc) : [];
    const unrecognizedStartupPaths = [
      ...new Set(startupLeaves.map((l) => l.path).filter((p) => !isKnownStartupPath(p))),
    ].sort();
    const utfModeNode = startupDoc && findNativeXML(startupDoc, 'APP/utfmode');
    const utfMode = utfModeNode ? Number.parseInt(utfModeNode.text, 10) || 0 : 0;
    const hasLanguageTable = Boolean(startupDoc && findNativeXML(startupDoc, 'LANGUAGE/l0/prefix'));
    report.startup = {
      title: game.title || '',
      archives: game.archives.length,
      resources: game.index.size,
      hasStartupXml: Boolean(startupBytes),
      screen: [game.width, game.height],
      utfMode,
      hasLanguageTable,
      keyCodePresent: Boolean(
        startupDoc &&
          (findNativeXML(startupDoc, 'APP/key_code') || findNativeXML(startupDoc, 'KEY_CODE')),
      ),
      vCode2Present: Boolean(
        startupDoc &&
          (findNativeXML(startupDoc, 'APP/v_code2') || findNativeXML(startupDoc, 'V_CODE2')),
      ),
      soundConfig: (startupDoc && findNativeXML(startupDoc, 'SOUNDCONFIG')?.text) || '',
      ttsTable: (startupDoc && findNativeXML(startupDoc, 'APP/ttstable')?.text) || '',
      unrecognizedStartupPaths,
    };
    if (unrecognizedStartupPaths.length) {
      report.warnings.push({
        category: 'startup',
        code: 'UNRECOGNIZED_STARTUP_PATHS',
        count: unrecognizedStartupPaths.length,
        items: unrecognizedStartupPaths.slice(0, 20),
      });
    }

    // 3. PE / Native ABI detection, NativeWorld construction & PE-vs-ABI cross-check
    const exeNames = game.nativeExecutableNames ? game.nativeExecutableNames() : game.names('exe');
    const exeVersions = [];
    for (const exeName of exeNames) {
      try {
        const bytes = await game.require(exeName);
        exeVersions.push({ name: exeName, version: readEngineVersion(bytes) });
      } catch (error) {
        exeVersions.push({ name: exeName, error: error.message });
      }
    }

    let selected = null;
    let world = null;
    let abi = null;
    let peAudit = null;
    let selectedExeBytes = null;
    try {
      const resolvedProfile = profile ? (nativeABIByVersion(profile)?.profile ?? profile) : null;
      selected = resolvedProfile
        ? { profile: resolvedProfile, narrowEncoding: 'cp932', localized: false, executable: null }
        : await selectNativeProfile(game);
      abi = nativeABI(selected.profile);
      world = buildInspectionWorld(game, selected, startupDoc);
      selectedExeBytes = selected.executable?.bytes ?? null;
      peAudit = checkPEAgainstABI(selectedExeBytes, abi, world);

      report.native = {
        executable: selected.executable?.name ?? null,
        engineVersion: abi.engineVersion,
        profile: selected.profile,
        narrowEncoding: selected.narrowEncoding ?? 'cp932',
        localized: Boolean(selected.localized),
        abiOrigin: selected.executable?.abiObservation?.origin ?? 'reviewed',
        mainSlots: world.runtime.tables.get('main')?.length ?? 0,
        registeredMainHandlers: [...world.runtime.handlers.keys()].filter((k) =>
          k.startsWith('main:'),
        ).length,
        registeredTaskKinds: [...world.objects.factories.keys()].sort((a, b) => a - b),
        capabilities: { ...abi.capabilities },
        policies: {
          emoteDriver: abi.plugins.emoteDriver,
          emoteProgramHeaderTokens: abi.plugins.emoteProgramHeaderTokens ?? 2,
          utf8MessageBox: Boolean(abi.fes?.utf8MessageBox),
          utf8CrBreaksLine:
            Boolean(abi.text?.utf8CrBreaksLine) ||
            (abi.text?.resourceMessages?.maxOperation ?? 0) >= 20,
          bitmapMaskNativeRows: Boolean(abi.input?.bitmapMaskNativeRows),
          controlKinds: abi.fes?.controlResources?.kinds ?? null,
          imageCompositeBlendTypes: abi.graphics?.imageCompositeBlendTypes ?? [0],
          imageOwnerBlendTypes: abi.graphics?.imageOwnerBlendTypes ?? [0],
        },
        peAudit: {
          peInspectable: peAudit.peInspectable,
          reason: peAudit.reason,
          peMainCount: peAudit.peMainCount ?? null,
          peNativeEmote: peAudit.peNativeEmote ?? null,
          peActiveFes: peAudit.peActiveFes ?? null,
          peSoundConfigEx: peAudit.peSoundConfigEx ?? null,
          peHeaderTokens: peAudit.peHeaderTokens ?? null,
          peHasMessageBox8: peAudit.peHasMessageBox8 ?? null,
          mismatches: peAudit.mismatches,
        },
        exeVersions,
      };
      if (utfMode === 1 && !abi.capabilities.utf8Text) {
        report.blockers.push({
          category: 'native',
          code: 'UTFMODE_WITHOUT_UTF8_CAPABILITY',
          message: `startup.xml sets APP/utfmode=1 but profile ${selected.profile} has capabilities.utf8Text=false`,
        });
      }
      const peBlockers = peAudit.mismatches.filter((m) => m.severity === 'blocker');
      const peWarnings = peAudit.mismatches.filter((m) => m.severity !== 'blocker');
      if (peBlockers.length) {
        report.blockers.push({
          category: 'native',
          code: 'PE_ABI_MISMATCH',
          count: peBlockers.length,
          items: peBlockers,
        });
      }
      if (peWarnings.length) {
        report.warnings.push({
          category: 'native',
          code: 'PE_ABI_ANCHOR_DRIFT',
          count: peWarnings.length,
          items: peWarnings,
        });
      }
    } catch (error) {
      report.native = {
        executable: null,
        engineVersion: exeVersions.find((e) => e.version)?.version ?? null,
        profile: null,
        error: error.message,
        exeVersions,
      };
      report.blockers.push({
        category: 'native',
        code: 'NATIVE_ABI_OR_WORLD_INIT_FAILED',
        message: error.message,
        exeVersions,
      });
    }

    // 4. KCS static bytecode, stub/reserved PE cross-check, %LANG% & task-kind audit
    const kcsNames = game.names('kcs');
    const kcsParseErrors = [];
    const dynamicNativeCalls = [];
    const callsByKey = new Map();
    const taskCreatesByKind = new Map();
    let dynamicTaskCreateCount = 0;
    const kcsLangPlaceholderScripts = new Set();

    const taskCreateIDs = new Set([0x42]);
    if (world) {
      for (const entry of world.runtime.tables.get('main') || []) {
        if ((entry.canonicalID ?? entry.id) === 0x42) taskCreateIDs.add(entry.id);
      }
    }

    for (const name of kcsNames) {
      try {
        const bytes = await game.require(name);
        const script = await readKCS(bytes);
        if (hasAsciiSubstring(script.data, '%LANG%') || hasAsciiSubstring(script.data, '%LANG_M%'))
          kcsLangPlaceholderScripts.add(name);
        const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const scriptVersion =
          ((header.getUint16(8, true) << 16) | header.getUint16(10, true)) >>> 0;
        const sourcePath = game.index.get(name)?.path || name;
        const table = classifyKCSBinding(sourcePath, scriptVersion);
        const scan = scanKCSBytecode(script, { table, name, taskCreateIDs });
        dynamicNativeCalls.push(...scan.dynamicNativeCalls);
        for (const call of scan.nativeCalls) {
          const key = `${table}:${call.id}`;
          let agg = callsByKey.get(key);
          if (!agg) {
            agg = { table, id: call.id, scripts: new Set(), argCounts: new Set(), count: 0 };
            callsByKey.set(key, agg);
          }
          agg.scripts.add(name);
          agg.argCounts.add(call.argc);
          agg.count++;
        }
        for (const tc of scan.taskCreates) {
          if (typeof tc.kind === 'number') {
            let agg = taskCreatesByKind.get(tc.kind);
            if (!agg) {
              agg = { kind: tc.kind, names: new Set(), scripts: new Set(), count: 0 };
              taskCreatesByKind.set(tc.kind, agg);
            }
            if (tc.taskName) agg.names.add(tc.taskName);
            agg.scripts.add(tc.script);
            agg.count++;
          } else {
            dynamicTaskCreateCount++;
          }
        }
      } catch (error) {
        kcsParseErrors.push({ name, error: error.message });
      }
    }

    const outOfRangeNatives = [];
    const unknownNatives = [];
    const unimplementedDeclaredNatives = [];
    const arityMismatches = [];
    const calledReservedWithRealPE = [];
    const calledConstZeroWithRealPE = [];
    const calledStubHandlerWithRealPE = [];
    const calledReservedOrConstZero = [];

    if (world) {
      for (const agg of callsByKey.values()) {
        const entries = world.runtime.tables.get(agg.table);
        const entry = entries?.[agg.id];
        const info = {
          table: agg.table,
          id: agg.id,
          hex: `0x${agg.id.toString(16)}`,
          argCounts: [...agg.argCounts].sort((a, b) => a - b),
          scripts: [...agg.scripts].sort(),
          callCount: agg.count,
        };
        if (!entry) {
          outOfRangeNatives.push({ ...info, tableLength: entries?.length ?? 0 });
          continue;
        }
        if (entry.status === 'unknown') {
          unknownNatives.push({
            ...info,
            semanticHint: NATIVE_SEMANTICS[agg.table]?.[agg.id]?.name ?? null,
          });
          continue;
        }
        if (agg.table === 'main') {
          const peBody =
            selectedExeBytes && peAudit?.peTable
              ? classifyPESlotBody(selectedExeBytes, peAudit.peTable, agg.id)
              : 'unknown';
          if (entry.status === 'reserved' || entry.status === 'constant-zero') {
            const detail = {
              ...info,
              status: entry.status,
              peBody,
              semanticHint: NATIVE_SEMANTICS.main?.[agg.id]?.name ?? null,
            };
            calledReservedOrConstZero.push(detail);
            if (entry.status === 'reserved' && peBody === 'real')
              calledReservedWithRealPE.push(detail);
            else if (entry.status === 'constant-zero' && peBody === 'real')
              calledConstZeroWithRealPE.push(detail);
          } else {
            const implemented = await isMainSlotImplemented(world, agg.id, entry);
            if (!implemented) {
              unimplementedDeclaredNatives.push({
                ...info,
                canonicalID: entry.canonicalID ?? agg.id,
                name: entry.name,
                status: entry.status,
              });
            } else {
              const canonicalID = entry.canonicalID ?? agg.id;
              const handler = world.runtime.handlers.get(`main:${canonicalID}`);
              if (handler && isStubJSHandler(handler) && peBody === 'real') {
                calledStubHandlerWithRealPE.push({
                  ...info,
                  canonicalID,
                  name: entry.name,
                  peBody,
                });
              }
            }
          }
        }
        const sig = entry.signature;
        if (
          sig &&
          !sig.variadic &&
          Array.isArray(sig.parameters) &&
          entry.status !== 'reserved' &&
          entry.status !== 'constant-zero'
        ) {
          const expected = sig.parameters.length;
          const mismatched = info.argCounts.filter((c) => c !== expected);
          if (mismatched.length) {
            arityMismatches.push({
              ...info,
              name: entry.name,
              expectedArgs: expected,
              observedArgs: info.argCounts,
            });
          }
        }
      }
    }

    const unimplementedTaskKinds = [];
    if (world) {
      for (const agg of taskCreatesByKind.values()) {
        if (!world.objects.factories.has(agg.kind)) {
          unimplementedTaskKinds.push({
            kind: agg.kind,
            names: [...agg.names].sort(),
            scripts: [...agg.scripts].sort(),
            count: agg.count,
          });
        }
      }
    }

    // Verify %LANG% / %LANG_M% placeholder support via main[1062]
    const callsSlot1062 = callsByKey.has('main:1062');
    const slot1062Entry = world?.runtime.tables.get('main')?.[1062] ?? null;
    const slot1062Handler = world?.runtime.handlers.get('main:1062') ?? null;
    const slot1062Supported =
      Boolean(slot1062Entry) &&
      ['declared', 'recovered'].includes(slot1062Entry.status) &&
      typeof slot1062Handler === 'function' &&
      !isStubJSHandler(slot1062Handler);

    report.kcs = {
      scriptCount: kcsNames.length,
      parseErrors: kcsParseErrors,
      uniqueNativeCalls: callsByKey.size,
      dynamicNativeCalls,
      outOfRangeNatives,
      unknownNatives,
      unimplementedDeclaredNatives,
      calledReservedWithRealPE,
      calledConstZeroWithRealPE,
      calledStubHandlerWithRealPE,
      calledReservedOrConstZero,
      arityMismatches,
      langPlaceholders: {
        kcsScripts: [...kcsLangPlaceholderScripts].sort(),
        callsSlot1062,
        slot1062Supported,
      },
      observedTaskKinds: [...taskCreatesByKind.values()]
        .map((t) => ({
          kind: t.kind,
          names: [...t.names].sort(),
          count: t.count,
          implemented: world ? world.objects.factories.has(t.kind) : null,
        }))
        .sort((a, b) => a.kind - b.kind),
      unimplementedTaskKinds,
      dynamicTaskCreateCount,
    };

    if (kcsParseErrors.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_PARSE_ERRORS',
        count: kcsParseErrors.length,
        items: kcsParseErrors.slice(0, 10),
      });
    if (outOfRangeNatives.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_OUT_OF_RANGE_NATIVES',
        count: outOfRangeNatives.length,
        items: outOfRangeNatives,
      });
    if (unknownNatives.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_UNKNOWN_NATIVES',
        count: unknownNatives.length,
        items: unknownNatives,
      });
    if (unimplementedDeclaredNatives.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_UNIMPLEMENTED_DECLARED_NATIVES',
        count: unimplementedDeclaredNatives.length,
        items: unimplementedDeclaredNatives,
      });
    if (calledReservedWithRealPE.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_RESERVED_SLOT_HAS_REAL_PE_IMPL',
        count: calledReservedWithRealPE.length,
        items: calledReservedWithRealPE,
      });
    if (calledConstZeroWithRealPE.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_CONST_ZERO_SLOT_HAS_REAL_PE_IMPL',
        count: calledConstZeroWithRealPE.length,
        items: calledConstZeroWithRealPE,
      });
    if (calledStubHandlerWithRealPE.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_STUB_HANDLER_WITH_REAL_PE_IMPL',
        count: calledStubHandlerWithRealPE.length,
        items: calledStubHandlerWithRealPE,
      });
    if (callsSlot1062 && !slot1062Supported)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_LANG_PLACEHOLDER_SLOT1062_UNSUPPORTED',
        message: 'KCS calls main[1062] (%LANG%/%LANG_M% expansion) but slot 1062 is unsupported',
      });
    if (unimplementedTaskKinds.length)
      report.blockers.push({
        category: 'kcs',
        code: 'KCS_UNIMPLEMENTED_TASK_KINDS',
        count: unimplementedTaskKinds.length,
        items: unimplementedTaskKinds,
      });
    if (arityMismatches.length)
      report.warnings.push({
        category: 'kcs',
        code: 'KCS_NATIVE_ARITY_MISMATCHES',
        count: arityMismatches.length,
        items: arityMismatches.slice(0, 20),
      });
    if (dynamicNativeCalls.length)
      report.warnings.push({
        category: 'kcs',
        code: 'KCS_DYNAMIC_NATIVE_CALLS',
        count: dynamicNativeCalls.length,
        items: dynamicNativeCalls.slice(0, 10),
      });

    // 5. FES static audit (commands, controls, expressions, TYPE 1 masks, UTF-8/mixed encoding, layout modes)
    const fesNames = game.names('fes');
    const headerNames = game.names('h');
    const includes = new Map();
    for (const hName of headerNames) {
      try {
        includes.set(hName.toLowerCase(), await readFES(await game.require(hName)));
      } catch {
        // Non-FES header files (if any) are ignored unless included.
      }
    }

    const allowedDefTypes = new Set(abi?.fes?.definitionTypes ?? FES_OBJECT_DEFINITION_ORDER);
    const fesCommonHeads = world?.fesCommonHeads ?? abi?.fes?.commonHeads ?? null;
    const worldNarrowEncoding = selected?.narrowEncoding ?? 'cp932';
    const allowedControlKinds = Array.isArray(abi?.fes?.controlResources?.kinds)
      ? new Set(abi.fes.controlResources.kinds)
      : null;
    const allowedLayoutModes = Array.isArray(abi?.text?.layoutModes)
      ? new Set(abi.text.layoutModes)
      : null;

    const fesParseErrors = [];
    const unsupportedObjectTypes = new Map();
    const unsupportedControlKinds = new Map();
    const unknownColumns = new Map();
    const pendingOrUnhandledCommands = new Map();
    const absentInAbiCommands = new Map();
    const missingContractCommands = new Map();
    const missingContractObjectVerbs = new Map();
    const unknownFesCommands = new Map();
    const unknownFesObjectVerbs = new Map();
    const unsupportedLayoutModes = new Map();
    const observedFesObjectTypes = new Set();
    const observedLayoutModes = new Set();
    const expressionErrors = [];
    const alphaMaskButtonScripts = new Set();
    let alphaMaskButtonCount = 0;
    const utf8Dialogs = {
      inputTextScripts: new Set(),
      messageboxUtf8Scripts: new Set(),
      messagebox8Scripts: new Set(),
      strvarUtf8Scripts: new Set(),
    };
    const encodingCounts = { cp932: 0, gbk: 0, big5: 0, utf8: 0, ascii: 0 };
    const mixedEncodingScripts = [];
    const utf8StringConsistencyIssues = [];
    const fesMplSpecs = [];
    const fesLangPlaceholderScripts = new Set();
    const fesWipeMissingMasks = new Map();
    let usesM2PlaneInFes = false;
    const hasMountedImage = (imageName) => {
      if (!imageName) return true;
      if (typeof game.resolveCategory === 'function')
        return game.resolveCategory(imageName, 'image') !== null;
      return Boolean(
        game.has?.(imageName) ||
          game.has?.(`${imageName}.hg3`) ||
          game.has?.(`${imageName}.hg2`) ||
          game.has?.(`${imageName}.png`) ||
          game.has?.(`${imageName}.bmp`),
      );
    };

    const addMapHit = (map, key, script) => {
      let set = map.get(key);
      if (!set) {
        set = new Set();
        map.set(key, set);
      }
      set.add(script);
    };

    const exeCommandPresenceCache = new Map();
    const exeHasCommandString = (cmd) => {
      if (!selectedExeBytes) return null;
      if (!exeCommandPresenceCache.has(cmd)) {
        exeCommandPresenceCache.set(cmd, hasAsciiCString(selectedExeBytes, cmd));
      }
      return exeCommandPresenceCache.get(cmd);
    };

    for (const fesName of fesNames) {
      try {
        const source = await readFES(await game.require(fesName));
        if (
          hasAsciiSubstring(source.bytes, '%LANG%') ||
          hasAsciiSubstring(source.bytes, '%LANG_M%')
        )
          fesLangPlaceholderScripts.add(fesName);
        const program = parseProgram(source.bytes, {
          prepared: source.prepared,
          include: (inc) => includes.get(inc.toLowerCase()),
        });
        const macros = new Map(
          program.macros.filter((row) => row.length > 1).map(([k, v]) => [fesByteView(k), v]),
        );
        const exprOpts = {
          macros,
          discardLiteral: Boolean(abi?.fes?.discardLiteralAssignmentWrites),
        };
        const subcommands = collectFESSubcommands(program);
        const declaredObjects = new Map();

        // Encoding classification via real detectFESProgramEncoding
        const progEnc = detectFESProgramEncoding(program, worldNarrowEncoding);
        encodingCounts[progEnc ?? 'ascii'] = (encodingCounts[progEnc ?? 'ascii'] || 0) + 1;

        // Check mixed CP932 lines inside a GBK/Big5 program (or vice versa)
        let cp932LineCount = 0;
        let worldNarrowLineCount = 0;

        // Check #DEFINE rows (row 0 is section header)
        for (let i = 1; i < program.definitions.length; i++) {
          const rawLine = fesNarrowText(program.definitions[i]).trim();
          if (!rawLine || rawLine.startsWith('#') || rawLine.startsWith('//')) continue;
          const parts = rawLine.split(/\s+/);
          const rawType = parts[0],
            rawName = parts[1];
          if (!rawType || rawType.startsWith('$') || rawType.startsWith('\\')) continue;
          const canonical = canonicalFESDefinitionType(rawType);
          if (!canonical) {
            addMapHit(unsupportedObjectTypes, `${rawType} (unknown)`, fesName);
            continue;
          }
          observedFesObjectTypes.add(canonical);
          if (canonical === 'M2PLANE') usesM2PlaneInFes = true;
          if (!allowedDefTypes.has(canonical)) {
            addMapHit(unsupportedObjectTypes, `${canonical} (not in ABI)`, fesName);
          } else if (canonical === 'EFKPLANE' && abi && !abi.capabilities.effekseerTask) {
            addMapHit(unsupportedObjectTypes, 'EFKPLANE (effekseerTask=false)', fesName);
          } else if (
            ['STRING8', 'LOGSTRING8', 'NVSTRING8'].includes(canonical) &&
            abi &&
            !abi.capabilities.utf8Text
          ) {
            addMapHit(unsupportedObjectTypes, `${canonical} (utf8Text=false)`, fesName);
          }

          // Control kinds check (SCROLL=40, SCROLL2=41, SLIDER=42)
          if (Object.hasOwn(FES_CONTROL_KINDS, canonical) && abi) {
            const kind = FES_CONTROL_KINDS[canonical];
            if (allowedControlKinds && !allowedControlKinds.has(kind)) {
              addMapHit(
                unsupportedControlKinds,
                `${canonical} (kind ${kind} not in controlResources.kinds)`,
                fesName,
              );
            }
            if (
              canonical === 'SCROLL2' &&
              abi.fes?.controlResources?.scroll2Skin !== 'state-direct'
            ) {
              addMapHit(
                unsupportedControlKinds,
                'SCROLL2 (missing controlResources.scroll2Skin=state-direct)',
                fesName,
              );
            }
          }

          // STRING8 / NVSTRING8 runtime & layout consistency
          if (abi && world) {
            if (
              canonical === 'STRING8' ||
              (canonical === 'STRING' && utfMode === 1 && abi.capabilities.utf8Text)
            ) {
              if (!world.objects.factories.has(63)) {
                utf8StringConsistencyIssues.push({
                  script: fesName,
                  type: canonical,
                  issue: 'Missing task kind 63 factory for STRING8',
                });
              }
              if (!abi.text?.fesLayouts?.[37]) {
                utf8StringConsistencyIssues.push({
                  script: fesName,
                  type: canonical,
                  issue: 'Missing abi.text.fesLayouts[37] for STRING8',
                });
              }
            }
            if (canonical === 'NVSTRING8') {
              if (!world.objects.factories.has(64)) {
                utf8StringConsistencyIssues.push({
                  script: fesName,
                  type: canonical,
                  issue: 'Missing task kind 64 factory for NVSTRING8',
                });
              }
              const utf8CfgSize = abi.layouts?.textCores?.utf8?.configSize ?? 0;
              if (utf8CfgSize < 280) {
                utf8StringConsistencyIssues.push({
                  script: fesName,
                  type: canonical,
                  issue: `utf8 textCore configSize=${utf8CfgSize} < 280`,
                });
              }
            }
          }

          if (rawName) {
            const bracketMatch = /^([^[\s]+)\[([^\]]+)\]/.exec(rawName);
            const base = bracketMatch ? bracketMatch[1] : rawName.split('[')[0];
            if (base) declaredObjects.set(base, canonical);
            if (bracketMatch && expressionErrors.length < 30) {
              const check = validateFESExpression(bracketMatch[2], exprOpts);
              if (!check.ok) {
                expressionErrors.push({
                  script: fesName,
                  context: '#DEFINE',
                  expr: bracketMatch[2],
                  error: check.error,
                });
              }
            }
          }
        }

        // Check definition table columns, TYPE 1 buttons, M2PLANE FILE specs, and numeric cells
        for (const table of program.tables) {
          compileFESDefinitionColumns(table.columns, {
            report: (msg) => {
              const m = msg.match(/Unknown FES definition column (.+)$/);
              addMapHit(unknownColumns, m ? m[1] : msg, fesName);
            },
          });
          const colNames = table.columns.map((c) => fesNarrowText(c).toUpperCase());
          const typeColIdx = colNames.indexOf('TYPE');
          const fileColIdx = colNames.indexOf('FILE');

          for (const row of table.rows || []) {
            const targetName = fesNarrowText(row.target).split('[')[0];
            const objType = declaredObjects.get(targetName);
            if (typeColIdx >= 0 && row.values[typeColIdx] !== undefined) {
              const rawVal = fesNarrowText(replaceFESMacros(row.values[typeColIdx], macros)).trim();
              if (objType === 'BUTTON' && rawVal && rawVal !== '0') {
                alphaMaskButtonCount++;
                alphaMaskButtonScripts.add(fesName);
              }
            }
            if (objType === 'M2PLANE' && fileColIdx >= 0 && row.values[fileColIdx] !== undefined) {
              const rawFile = fesNarrowText(
                replaceFESMacros(row.values[fileColIdx], macros),
              ).trim();
              if (rawFile.includes(',') && !/\$|%/.test(rawFile)) {
                fesMplSpecs.push({ spec: rawFile, script: fesName });
              }
            }
            // Validate numeric definition cell expressions
            for (let ci = 0; ci < Math.min(colNames.length, row.values.length); ci++) {
              const colBase = colNames[ci].split('.')[0];
              if (!FES_NUMERIC_DEF_COLUMNS.has(colBase) && !/^ID\./.test(colNames[ci])) continue;
              const rawVal = fesNarrowText(replaceFESMacros(row.values[ci], macros)).trim();
              if (!rawVal || rawVal === '@') continue;
              const comps = /^(POS|SIZE|BASE|VRAM|KEYBLOCK)$/.test(colBase)
                ? rawVal.split(',')
                : [rawVal];
              for (const comp of comps) {
                const c = comp.trim().replace(/%$/, '');
                if (!c || c === '@' || c.includes(':')) continue;
                if (expressionErrors.length < 30) {
                  const check = validateFESExpression(c, exprOpts);
                  if (!check.ok) {
                    expressionErrors.push({
                      script: fesName,
                      context: `#OBJECT ${colNames[ci]}`,
                      expr: c,
                      error: check.error,
                    });
                  }
                }
              }
            }
          }
        }

        // Check commands, object verbs, expressions, layout modes & dialog encodings across all blocks
        for (const [blockName, lines] of Object.entries(program.blocks)) {
          for (const rawLine of lines) {
            const expandedBytes = replaceFESMacros(rawLine, macros);
            const rawView = fesByteView(expandedBytes).trim();
            if (!rawView || rawView.startsWith('#') || rawView.startsWith('//')) continue;

            // Track mixed CP932 vs GBK/Big5 non-debug lines inside localized worlds
            if (worldNarrowEncoding !== 'cp932') {
              const lineHead = rawView.split(/\s+/)[0]?.toLowerCase();
              if (lineHead !== 'dbgstr' && lineHead !== 'dbgstru8') {
                const lineEnc = detectFESTextEncoding(expandedBytes, worldNarrowEncoding);
                if (lineEnc === 'cp932') cp932LineCount++;
                else if (lineEnc === worldNarrowEncoding) worldNarrowLineCount++;
              }
            }

            // Validate `if (...)` conditions before stripping them with commandBody()
            let workingView = rawView;
            while (/^if *\(/.test(workingView)) {
              try {
                const [condExpr, rest] = condition(workingView);
                if (expressionErrors.length < 30) {
                  const check = validateFESExpression(condExpr, exprOpts);
                  if (!check.ok) {
                    expressionErrors.push({
                      script: fesName,
                      context: `${blockName} if(...)`,
                      expr: condExpr,
                      error: check.error,
                    });
                  }
                }
                workingView = rest.trim();
              } catch (error) {
                if (expressionErrors.length < 30) {
                  expressionErrors.push({
                    script: fesName,
                    context: `${blockName} if(...)`,
                    expr: workingView.slice(0, 80),
                    error: error.message,
                  });
                }
                workingView = '';
                break;
              }
            }

            const line = workingView || commandBody(expandedBytes).trim();
            if (!line || line.startsWith('#') || line.startsWith('//')) continue;

            // Validate assignments
            if (/^(?:(?:\+\+|--))?[$\\]/.test(line)) {
              if (expressionErrors.length < 30) {
                const check = validateFESAssignment(line, exprOpts);
                if (!check.ok) {
                  expressionErrors.push({
                    script: fesName,
                    context: `${blockName} assign`,
                    expr: line.slice(0, 80),
                    error: check.error,
                  });
                }
              }
              continue;
            }

            if (line.startsWith('@')) {
              const [, verb] = line.split(/\s+/);
              if (verb && /^[A-Za-z_][A-Za-z0-9_]*$/.test(verb)) {
                const vLow = verb.toLowerCase();
                if (!KNOWN_FES_OBJECT_VERBS.has(vLow) && !subcommands.has(vLow)) {
                  const objStatus = FES_OBJ_CONTRACT_STATUS.get(vLow);
                  if (objStatus === 'missing')
                    addMapHit(missingContractObjectVerbs, `@.${verb}`, fesName);
                  else if (!objStatus) addMapHit(unknownFesObjectVerbs, `@.${verb}`, fesName);
                }
              }
              continue;
            }

            const tokens = line.split(/\s+/);
            const [head, verb, arg2] = tokens;
            if (!head) continue;
            const baseHead = head.split('[')[0];
            const objType = declaredObjects.get(baseHead);

            if (objType) {
              if (verb && /^[A-Za-z_][A-Za-z0-9_]*$/.test(verb)) {
                const vLow = verb.toLowerCase();
                // Check `layout <mode>` on STRING / NVSTRING / STRING8 / NVSTRING8
                if (
                  vLow === 'layout' &&
                  ['STRING', 'NVSTRING', 'STRING8', 'NVSTRING8'].includes(objType) &&
                  arg2
                ) {
                  const mode = arg2.toLowerCase();
                  observedLayoutModes.add(mode);
                  if (
                    FES_TEXT_LAYOUT_MODES.includes(mode) &&
                    allowedLayoutModes &&
                    !allowedLayoutModes.has(mode)
                  ) {
                    addMapHit(unsupportedLayoutModes, `${objType}.layout.${mode}`, fesName);
                  }
                  if (mode === 'profmode' && objType === 'NVSTRING8' && abi) {
                    const utf8CfgSize = abi.layouts?.textCores?.utf8?.configSize ?? 0;
                    if (utf8CfgSize < 284) {
                      utf8StringConsistencyIssues.push({
                        script: fesName,
                        type: 'NVSTRING8',
                        issue: `profmode used on NVSTRING8 with utf8 configSize=${utf8CfgSize} < 284`,
                      });
                    }
                  }
                }
                // Check M2PLANE `load <spec>`
                if (
                  objType === 'M2PLANE' &&
                  vLow === 'load' &&
                  arg2 &&
                  arg2.includes(',') &&
                  !/\$|%/.test(arg2)
                ) {
                  fesMplSpecs.push({ spec: arg2, script: fesName });
                }
                const fesAreaMask = extractWipeMaskFromFes(tokens, true);
                if (fesAreaMask && !hasMountedImage(fesAreaMask))
                  addMapHit(fesWipeMissingMasks, `wipe:${fesAreaMask}`, fesName);
                if (!KNOWN_FES_OBJECT_VERBS.has(vLow) && !subcommands.has(vLow)) {
                  const objStatus = FES_OBJ_CONTRACT_STATUS.get(vLow);
                  if (objStatus === 'missing')
                    addMapHit(missingContractObjectVerbs, `${objType}.${verb}`, fesName);
                  else if (!objStatus)
                    addMapHit(unknownFesObjectVerbs, `${objType}.${verb}`, fesName);
                }
              }
            } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(head)) {
              const hLow = head.toLowerCase();
              const fesScreenMask = extractWipeMaskFromFes(tokens, false);
              if (fesScreenMask && !hasMountedImage(fesScreenMask))
                addMapHit(fesWipeMissingMasks, `rwipe:${fesScreenMask}`, fesName);

              // Validate `debug <expr>` expression (catches leading-operator crashes like `debug /55`)
              if (hLow === 'debug' && verb && expressionErrors.length < 30) {
                const check = validateFESExpression(verb, exprOpts);
                if (!check.ok) {
                  expressionErrors.push({
                    script: fesName,
                    context: `${blockName} debug`,
                    expr: verb,
                    error: check.error,
                  });
                }
              }

              // Track UTF-8 dialog & string commands
              if (hLow === 'input_text') {
                utf8Dialogs.inputTextScripts.add(fesName);
              } else if (hLow === 'messagebox8') {
                utf8Dialogs.messagebox8Scripts.add(fesName);
              } else if (hLow === 'messagebox') {
                const byteTokens = tokenizeFESByteLine(expandedBytes);
                const hasUtf8Arg = byteTokens
                  .slice(3)
                  .some((t) => detectFESTextEncoding(t, worldNarrowEncoding) === 'utf8');
                if (hasUtf8Arg) utf8Dialogs.messageboxUtf8Scripts.add(fesName);
              } else if (hLow === 'strvar' || hLow === 'strvar_beta') {
                const byteTokens = tokenizeFESByteLine(expandedBytes);
                const hasUtf8Arg = byteTokens
                  .slice(2)
                  .some((t) => detectFESTextEncoding(t, worldNarrowEncoding) === 'utf8');
                if (hasUtf8Arg) utf8Dialogs.strvarUtf8Scripts.add(fesName);
              }

              if (subcommands.has(hLow)) continue;

              // Runtime FES command dispatch coverage against real instance.mjs + coordinator + abi.fes.commonHeads
              if (hLow === 'messagebox8') {
                if (abi && !abi.fes?.utf8MessageBox) {
                  addMapHit(
                    pendingOrUnhandledCommands,
                    'messagebox8 (utf8MessageBox=false)',
                    fesName,
                  );
                }
                continue;
              }

              if (fesCommonHeads) {
                const lookup = lookupFESCommonHead(fesCommonHeads, encodeCP932(hLow));
                if (FES_DIRECT_RUNTIME_COMMANDS.has(hLow)) {
                  if (FES_ABI_MEMBERSHIP_CHECKED_COMMANDS.has(hLow) && lookup.kind === 'absent') {
                    addMapHit(
                      absentInAbiCommands,
                      `${hLow}|inExe=${exeHasCommandString(hLow)}`,
                      fesName,
                    );
                  }
                  continue;
                }
                if (FES_COMMON_HEAD_GATED_COMMANDS.has(hLow)) {
                  if (lookup.kind === 'absent') {
                    addMapHit(
                      absentInAbiCommands,
                      `${hLow}|inExe=${exeHasCommandString(hLow)}`,
                      fesName,
                    );
                  }
                  continue;
                }
                if (lookup.kind === 'present') {
                  const handledByCoordinator =
                    FES_COORDINATOR_HANDLED_COMMON_HEADS.has(hLow) ||
                    FES_SUPPORTED_DISPATCH_BINDINGS.has(lookup.entry.dispatchBinding);
                  if (!handledByCoordinator) {
                    const reason =
                      lookup.entry.dispatchBinding !== null
                        ? `unsupported binding ${lookup.entry.dispatchBinding}`
                        : 'pending common head';
                    addMapHit(pendingOrUnhandledCommands, `${hLow} (${reason})`, fesName);
                  }
                  continue;
                }
                if (Object.hasOwn(FES_COMMON_HEAD_CATALOGUE, hLow)) {
                  // Known catalogue command, but absent in this profile's commonHeads
                  addMapHit(
                    absentInAbiCommands,
                    `${hLow}|inExe=${exeHasCommandString(hLow)}`,
                    fesName,
                  );
                  continue;
                }
              } else if (
                FES_DIRECT_RUNTIME_COMMANDS.has(hLow) ||
                FES_COMMON_HEAD_GATED_COMMANDS.has(hLow) ||
                FES_COORDINATOR_HANDLED_COMMON_HEADS.has(hLow) ||
                Object.hasOwn(FES_COMMON_HEAD_CATALOGUE, hLow)
              ) {
                continue;
              }

              // Not in runtime commands or common-head catalogue -> contract / unknown command check
              const contractStatus = FES_TOP_CONTRACT_STATUS.get(hLow);
              if (contractStatus === 'missing') {
                addMapHit(missingContractCommands, head, fesName);
              } else if (!contractStatus) {
                if (
                  verb &&
                  (KNOWN_FES_OBJECT_VERBS.has(verb.toLowerCase()) ||
                    subcommands.has(verb.toLowerCase()))
                )
                  continue;
                addMapHit(unknownFesCommands, head, fesName);
              }
            }
          }
        }

        if (worldNarrowEncoding !== 'cp932' && cp932LineCount > 0 && worldNarrowLineCount > 0) {
          mixedEncodingScripts.push({
            script: fesName,
            classifiedAs: progEnc,
            cp932Lines: cp932LineCount,
            worldNarrowLines: worldNarrowLineCount,
          });
        }
      } catch (error) {
        fesParseErrors.push({ name: fesName, error: error.message });
      }
    }

    const mapToEntries = (map) =>
      [...map.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, scripts]) => ({ name, scripts: [...scripts].sort() }));

    const absentInAbiEntries = [...absentInAbiCommands.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, scripts]) => {
        const [name, exeFlag] = key.split('|inExe=');
        return {
          name,
          inExe: exeFlag === 'true' ? true : exeFlag === 'false' ? false : null,
          scripts: [...scripts].sort(),
        };
      });
    const absentInAbiBlockers = absentInAbiEntries.filter((e) => e.inExe === true);

    report.fes = {
      scriptCount: fesNames.length,
      headerCount: headerNames.length,
      parseErrors: fesParseErrors,
      observedObjectTypes: [...observedFesObjectTypes].sort(),
      unsupportedObjectTypes: mapToEntries(unsupportedObjectTypes),
      unsupportedControlKinds: mapToEntries(unsupportedControlKinds),
      unknownColumns: mapToEntries(unknownColumns),
      pendingOrUnhandledCommands: mapToEntries(pendingOrUnhandledCommands),
      absentInAbiCommands: absentInAbiEntries,
      missingContractCommands: mapToEntries(missingContractCommands),
      missingContractObjectVerbs: mapToEntries(missingContractObjectVerbs),
      unknownCommands: mapToEntries(unknownFesCommands),
      unknownObjectVerbs: mapToEntries(unknownFesObjectVerbs),
      expressionErrors,
      alphaMaskButtons: {
        count: alphaMaskButtonCount,
        scripts: [...alphaMaskButtonScripts].sort(),
        abiBitmapMaskNativeRows: abi ? Boolean(abi.input?.bitmapMaskNativeRows) : null,
      },
      utf8Dialogs: {
        inputTextScripts: [...utf8Dialogs.inputTextScripts].sort(),
        messageboxUtf8Scripts: [...utf8Dialogs.messageboxUtf8Scripts].sort(),
        messagebox8Scripts: [...utf8Dialogs.messagebox8Scripts].sort(),
        strvarUtf8Scripts: [...utf8Dialogs.strvarUtf8Scripts].sort(),
        abiUtf8Text: abi ? Boolean(abi.capabilities?.utf8Text) : null,
        abiUtf8MessageBox: abi ? Boolean(abi.fes?.utf8MessageBox) : null,
      },
      encodingSummary: {
        worldNarrowEncoding,
        counts: encodingCounts,
        mixedEncodingScripts,
      },
      observedLayoutModes: [...observedLayoutModes].sort(),
      unsupportedLayoutModes: mapToEntries(unsupportedLayoutModes),
      utf8StringConsistencyIssues,
      langPlaceholderScripts: [...fesLangPlaceholderScripts].sort(),
      wipeMissingMasks: mapToEntries(fesWipeMissingMasks),
    };

    if (fesParseErrors.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_PARSE_ERRORS',
        count: fesParseErrors.length,
        items: fesParseErrors.slice(0, 10),
      });
    if (report.fes.unsupportedObjectTypes.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_UNSUPPORTED_OBJECT_TYPES',
        count: report.fes.unsupportedObjectTypes.length,
        items: report.fes.unsupportedObjectTypes,
      });
    if (report.fes.unsupportedControlKinds.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_UNSUPPORTED_CONTROL_KINDS',
        count: report.fes.unsupportedControlKinds.length,
        items: report.fes.unsupportedControlKinds,
      });
    if (report.fes.unknownColumns.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_UNKNOWN_COLUMNS',
        count: report.fes.unknownColumns.length,
        items: report.fes.unknownColumns,
      });
    if (report.fes.pendingOrUnhandledCommands.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_PENDING_OR_UNHANDLED_COMMANDS',
        count: report.fes.pendingOrUnhandledCommands.length,
        items: report.fes.pendingOrUnhandledCommands,
      });
    if (absentInAbiBlockers.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_COMMON_HEAD_ABSENT_IN_ABI',
        count: absentInAbiBlockers.length,
        items: absentInAbiBlockers,
      });
    if (expressionErrors.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_EXPRESSION_ERRORS',
        count: expressionErrors.length,
        items: expressionErrors.slice(0, 20),
      });
    if (alphaMaskButtonCount > 0 && abi && abi.input?.bitmapMaskNativeRows !== true)
      report.blockers.push({
        category: 'fes',
        code: 'FES_ALPHA_MASK_WITHOUT_NATIVE_ROWS',
        count: alphaMaskButtonCount,
        items: [...alphaMaskButtonScripts].sort().slice(0, 20),
      });
    if (utf8Dialogs.messageboxUtf8Scripts.size > 0 && abi && !abi.fes?.utf8MessageBox)
      report.warnings.push({
        category: 'fes',
        code: 'FES_UTF8_MESSAGEBOX_WITHOUT_ABI',
        count: utf8Dialogs.messageboxUtf8Scripts.size,
        items: [...utf8Dialogs.messageboxUtf8Scripts].sort().slice(0, 20),
      });
    if (
      utf8Dialogs.inputTextScripts.size > 0 &&
      utf8Dialogs.strvarUtf8Scripts.size > 0 &&
      abi &&
      !abi.capabilities?.utf8Text
    )
      report.blockers.push({
        category: 'fes',
        code: 'FES_UTF8_DIALOG_WITHOUT_UTF8_CAPABILITY',
        count: utf8Dialogs.inputTextScripts.size,
        items: [...utf8Dialogs.inputTextScripts].sort().slice(0, 20),
      });
    else if (utf8Dialogs.strvarUtf8Scripts.size > 0 && abi && !abi.capabilities?.utf8Text)
      report.warnings.push({
        category: 'fes',
        code: 'FES_UTF8_STRVAR_WITHOUT_UTF8_CAPABILITY',
        count: utf8Dialogs.strvarUtf8Scripts.size,
        items: [...utf8Dialogs.strvarUtf8Scripts].sort().slice(0, 20),
      });
    if (report.fes.unsupportedLayoutModes.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_UNSUPPORTED_TEXT_LAYOUT_MODE',
        count: report.fes.unsupportedLayoutModes.length,
        items: report.fes.unsupportedLayoutModes,
      });
    if (utf8StringConsistencyIssues.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_UTF8_STRING_INCONSISTENCY',
        count: utf8StringConsistencyIssues.length,
        items: utf8StringConsistencyIssues.slice(0, 20),
      });
    if (mixedEncodingScripts.length)
      report.warnings.push({
        category: 'fes',
        code: 'FES_MIXED_NARROW_ENCODING_SCRIPT',
        count: mixedEncodingScripts.length,
        items: mixedEncodingScripts.slice(0, 20),
      });
    if (report.fes.missingContractCommands.length)
      report.warnings.push({
        category: 'fes',
        code: 'FES_MISSING_CONTRACT_COMMANDS',
        count: report.fes.missingContractCommands.length,
        items: report.fes.missingContractCommands,
      });
    if (report.fes.missingContractObjectVerbs.length)
      report.warnings.push({
        category: 'fes',
        code: 'FES_MISSING_CONTRACT_OBJECT_VERBS',
        count: report.fes.missingContractObjectVerbs.length,
        items: report.fes.missingContractObjectVerbs,
      });
    if (report.fes.wipeMissingMasks.length)
      report.warnings.push({
        category: 'fes',
        code: 'FES_WIPE_MISSING_MASK',
        count: report.fes.wipeMissingMasks.length,
        items: report.fes.wipeMissingMasks.slice(0, 20),
      });
    if (report.fes.unknownCommands.length)
      report.warnings.push({
        category: 'fes',
        code: 'FES_UNKNOWN_COMMANDS',
        count: report.fes.unknownCommands.length,
        items: report.fes.unknownCommands.slice(0, 30),
      });
    if (report.fes.unknownObjectVerbs.length)
      report.warnings.push({
        category: 'fes',
        code: 'FES_UNKNOWN_OBJECT_VERBS',
        count: report.fes.unknownObjectVerbs.length,
        items: report.fes.unknownObjectVerbs.slice(0, 30),
      });

    // 6. CST / CSTL static audit (messages, bare CR, native escapes, mpl specs, bmode, %LANG%)
    const cstNames = game.names('cst');
    const cstlNames = game.names('cstl');
    const cstParseErrors = [];
    const unknownLineKinds = new Set();
    const scenePlayerMissing = new Map();
    const scenePlayerUnknown = new Map();
    const unknownEscapes = new Set();
    const unknownNativeTextEscapes = new Set();
    const cstMplSpecs = [];
    const scriptBlendModes = new Set();
    const cstLangPlaceholderScripts = new Set();
    const rwipeMissingMasks = new Map();
    const particleInvalidBanks = new Map();
    const particleMissingTextures = new Map();
    let cstBareCrCount = 0;
    const cstBareCrSamples = [];
    let cstlBareCrCount = 0;
    const cstlBareCrSamples = [];

    for (const cstName of cstNames) {
      try {
        const script = await readScene(await game.require(cstName));
        for (const line of script.lines) {
          if (!KNOWN_CST_LINE_KINDS.has(line.kind)) unknownLineKinds.add(line.kind);
          if (line.text && (line.text.includes('%LANG%') || line.text.includes('%LANG_M%'))) {
            cstLangPlaceholderScripts.add(cstName);
          }
          if (line.kind === 0x20 && line.text) {
            const parsed = parseMessage(line.text);
            for (const u of parsed.unknown || []) unknownEscapes.add(u);
            const nativeScan = scanNativeTextEscapesAndCR(line.text);
            for (const u of nativeScan.unknownNativeEscapes) unknownNativeTextEscapes.add(u);
            if (nativeScan.hasVerticalCrOffset || nativeScan.hasRawBareCr) {
              cstBareCrCount++;
              if (cstBareCrSamples.length < 10)
                cstBareCrSamples.push({ script: cstName, sample: line.text.slice(0, 80) });
            }
          } else if (line.kind === 0x30) {
            const body = cstCommandBody(line.text).trim();
            if (!body || /^[\d#($\\@!]/.test(body)) continue;
            const mplSpec = extractMplSpecFromCst(body);
            if (mplSpec) cstMplSpecs.push({ spec: mplSpec, script: cstName });
            const bmode = extractScriptBlendModeFromCst(body);
            if (bmode) scriptBlendModes.add(bmode.mode);
            const rwipeMask = extractRwipeMaskFromCst(body);
            if (rwipeMask && !hasMountedImage(rwipeMask))
              addMapHit(rwipeMissingMasks, rwipeMask, cstName);
            const ptclAudit = extractParticleAuditFromCst(body);
            if (ptclAudit) {
              if (ptclAudit.invalidBank)
                addMapHit(particleInvalidBanks, `${ptclAudit.verb}:${ptclAudit.bank}`, cstName);
              if (ptclAudit.texture && !hasMountedImage(ptclAudit.texture))
                addMapHit(
                  particleMissingTextures,
                  `${ptclAudit.verb}:${ptclAudit.program}:${ptclAudit.texture}`,
                  cstName,
                );
            }
            const head = body.split(/\s+/)[0];
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(head)) continue;
            const low = head.toLowerCase();
            if (KNOWN_SCENE_PLAYER_COMMANDS.has(low)) continue;
            const cStatus = CST_CONTRACT_STATUS.get(low);
            if (cStatus === 'missing') addMapHit(scenePlayerMissing, head, cstName);
            else if (!cStatus) addMapHit(scenePlayerUnknown, head, cstName);
          }
        }
      } catch (error) {
        cstParseErrors.push({ name: cstName, error: error.message });
      }
    }
    for (const cstlName of cstlNames) {
      try {
        const tr = readTranslation(await game.require(cstlName));
        for (const [lang, entries] of Object.entries(tr)) {
          for (const entry of entries) {
            if (!entry?.text) continue;
            const nativeScan = scanNativeTextEscapesAndCR(entry.text);
            for (const u of nativeScan.unknownNativeEscapes) unknownNativeTextEscapes.add(u);
            if (nativeScan.hasVerticalCrOffset || nativeScan.hasRawBareCr) {
              cstlBareCrCount++;
              if (cstlBareCrSamples.length < 10)
                cstlBareCrSamples.push({
                  script: cstlName,
                  lang,
                  sample: entry.text.slice(0, 80),
                });
            }
          }
        }
      } catch (error) {
        cstParseErrors.push({ name: cstlName, error: error.message });
      }
    }

    const supportsUtf8Cr = Boolean(
      abi &&
        (Boolean(abi.text?.utf8CrBreaksLine) ||
          (abi.text?.resourceMessages?.maxOperation ?? 0) >= 20),
    );
    const hasUtf8TextUse =
      utfMode === 1 ||
      cstlNames.length > 0 ||
      observedFesObjectTypes.has('STRING8') ||
      observedFesObjectTypes.has('NVSTRING8');
    const totalUtf8BareCr = cstlBareCrCount + (utfMode === 1 ? cstBareCrCount : 0);

    report.cst = {
      scriptCount: cstNames.length,
      translationCount: cstlNames.length,
      parseErrors: cstParseErrors,
      unknownLineKinds: [...unknownLineKinds].sort((a, b) => a - b),
      unknownEscapes: [...unknownEscapes].sort(),
      unknownNativeTextEscapes: [...unknownNativeTextEscapes].sort(),
      bareCrEntries: {
        cstCount: cstBareCrCount,
        cstlCount: cstlBareCrCount,
        cstSamples: cstBareCrSamples,
        cstlSamples: cstlBareCrSamples,
        abiSupportsUtf8Cr: abi ? supportsUtf8Cr : null,
      },
      scriptBlendModes: [...scriptBlendModes].sort((a, b) => a - b),
      mplSpecsCount: cstMplSpecs.length,
      langPlaceholderScripts: [...cstLangPlaceholderScripts].sort(),
      rwipeMissingMasks: mapToEntries(rwipeMissingMasks),
      particleInvalidBanks: mapToEntries(particleInvalidBanks),
      particleMissingTextures: mapToEntries(particleMissingTextures),
      scenePlayerMissingContractCommands: mapToEntries(scenePlayerMissing),
      scenePlayerUnknownCommands: mapToEntries(scenePlayerUnknown),
    };

    if (cstParseErrors.length)
      report.blockers.push({
        category: 'cst',
        code: 'CST_PARSE_ERRORS',
        count: cstParseErrors.length,
        items: cstParseErrors.slice(0, 10),
      });
    if (
      hasUtf8TextUse &&
      totalUtf8BareCr > 0 &&
      abi &&
      !supportsUtf8Cr &&
      compareEngineVersion(abi.engineVersion, '2.6.1.80') >= 0
    ) {
      report.blockers.push({
        category: 'cst',
        code: 'TEXT_UTF8_CR_WITHOUT_ABI',
        count: totalUtf8BareCr,
        message: `Found ${totalUtf8BareCr} UTF-8 bare \\r entries on ${abi.engineVersion} but abi.text.utf8CrBreaksLine is false`,
        items: [...cstlBareCrSamples, ...cstBareCrSamples].slice(0, 10),
      });
    } else if (hasUtf8TextUse && totalUtf8BareCr > 0 && abi && !supportsUtf8Cr) {
      report.warnings.push({
        category: 'cst',
        code: 'TEXT_UTF8_CR_LEGACY_ENGINE',
        count: totalUtf8BareCr,
        message: `Found ${totalUtf8BareCr} UTF-8 bare \\r entries on pre-2.6.1.80 engine ${abi.engineVersion}`,
      });
    }
    if (unknownNativeTextEscapes.size)
      report.warnings.push({
        category: 'cst',
        code: 'CST_UNKNOWN_NATIVE_TEXT_ESCAPES',
        count: unknownNativeTextEscapes.size,
        items: [...unknownNativeTextEscapes].sort(),
      });
    if (unknownLineKinds.size)
      report.warnings.push({
        category: 'cst',
        code: 'CST_UNKNOWN_LINE_KINDS',
        items: [...unknownLineKinds],
      });
    if (report.cst.rwipeMissingMasks.length)
      report.warnings.push({
        category: 'cst',
        code: 'CST_RWIPE_MISSING_MASK',
        count: report.cst.rwipeMissingMasks.length,
        items: report.cst.rwipeMissingMasks.slice(0, 20),
      });
    if (report.cst.particleInvalidBanks.length)
      report.warnings.push({
        category: 'cst',
        code: 'CST_PARTICLE_INVALID_BANK',
        count: report.cst.particleInvalidBanks.length,
        items: report.cst.particleInvalidBanks.slice(0, 20),
      });
    if (report.cst.particleMissingTextures.length)
      report.warnings.push({
        category: 'cst',
        code: 'CST_PARTICLE_MISSING_TEXTURE',
        count: report.cst.particleMissingTextures.length,
        items: report.cst.particleMissingTextures.slice(0, 20),
      });
    if (report.cst.scenePlayerMissingContractCommands.length)
      report.warnings.push({
        category: 'cst',
        code: 'CST_SCENE_PLAYER_MISSING_COMMANDS',
        count: report.cst.scenePlayerMissingContractCommands.length,
        items: report.cst.scenePlayerMissingContractCommands.slice(0, 20),
      });

    // 7. E-mote ABI, m2view.cnf/.pfl/.dif directives, mpl program verification & .psz compile smoke
    const pszNames = game.names('psz');
    const pflNames = game.names('pfl');
    const difNames = game.names('dif');
    const hasM2View = game.has('m2view.cnf');
    const hasEmoteDriverDll = notableFiles.dll.some((d) => /(?:^|[\\/])emotedriver\.dll$/i.test(d));
    const peHasEmoteLinkage =
      Boolean(peAudit?.peNativeEmote) ||
      Boolean(
        selectedExeBytes &&
          (hasAsciiCString(selectedExeBytes, 'emotedriver.dll') ||
            hasAsciiCString(selectedExeBytes, '.?AVPSBObject@@')),
      );
    const hasEmoteAssets = pszNames.length > 0 || hasM2View || hasEmoteDriverDll;

    if (hasEmoteAssets || peHasEmoteLinkage || usesM2PlaneInFes) {
      const driverDiag = await diagnoseMountedEmoteDriver(game, { warn: () => {} });
      let psbKey = driverDiag?.psbKey ?? null;
      let psbKeySource = psbKey !== null ? 'emotedriver.dll' : 'none';
      const exePsbKey =
        psbKey === null && selectedExeBytes ? extractEmotePSBKey(selectedExeBytes) : null;
      const configuredHeaderTokens = abi?.plugins?.emoteProgramHeaderTokens ?? 2;

      let directiveAudit = null;
      const pflErrors = [];
      const pflNaNKeys = [];
      const pflMissingModels = [];
      const difErrors = [];
      let headerTokenAudit = null;

      if (hasM2View) {
        try {
          const profiles = await EmoteProfiles.load(game, {
            programHeaderTokens: configuredHeaderTokens,
          });
          directiveAudit = auditEmoteDirectives(profiles.texts);

          // Validate every registered .pfl profile and referenced models/difs
          const checkedDifs = new Set();
          for (const [profileName, pflFile] of Object.entries(profiles.profileFiles)) {
            try {
              const p = profiles.profile(profileName);
              for (const bucketName of [
                'bodies',
                'characters',
                'expressions',
                'idles',
                'motionExpressions',
              ]) {
                const bucket = p[bucketName];
                if (bucket && Object.hasOwn(bucket, 'NaN')) {
                  pflNaNKeys.push({ profile: profileName, file: pflFile, bucket: bucketName });
                }
              }
              for (const [charaKey, modelFile] of Object.entries(p.bodies)) {
                const exists =
                  game.has(modelFile) ||
                  (typeof game.resolveCategory === 'function' &&
                    game.resolveCategory(modelFile, 'm2psb') !== null);
                if (!exists) {
                  pflMissingModels.push({ profile: profileName, key: charaKey, model: modelFile });
                }
              }
              const difCandidates = new Set([
                ...Object.values(p.expressions),
                ...Object.values(p.bodyFiles),
              ]);
              for (const motMap of Object.values(p.motionExpressions)) {
                for (const entry of Object.values(motMap)) {
                  if (entry.face) difCandidates.add(entry.face);
                  if (entry.body) difCandidates.add(entry.body);
                }
              }
              for (const difFile of difCandidates) {
                if (!difFile || checkedDifs.has(difFile.toLowerCase())) continue;
                checkedDifs.add(difFile.toLowerCase());
                if (!profiles.texts.has(difFile.toLowerCase())) {
                  difErrors.push({ file: difFile, error: 'Missing .dif file referenced by .pfl' });
                  continue;
                }
                try {
                  const expr = profiles.expressions(difFile);
                  if (!Number.isFinite(expr.scaleX) || !Number.isFinite(expr.scaleY)) {
                    difErrors.push({
                      file: difFile,
                      error: `Non-finite scale (${expr.scaleX}, ${expr.scaleY})`,
                    });
                  }
                  if (!Number.isFinite(expr.positionX) || !Number.isFinite(expr.positionY)) {
                    difErrors.push({
                      file: difFile,
                      error: `Non-finite position (${expr.positionX}, ${expr.positionY})`,
                    });
                  }
                } catch (error) {
                  difErrors.push({ file: difFile, error: error.message });
                }
              }
            } catch (error) {
              pflErrors.push({ profile: profileName, file: pflFile, error: error.message });
            }
          }

          // Audit mpl / fmpl / M2PLANE specs against EmoteProfiles
          const allMplSpecs = [...cstMplSpecs, ...fesMplSpecs];
          if (allMplSpecs.length) {
            headerTokenAudit = auditEmoteProgramHeaderTokens(
              profiles,
              allMplSpecs,
              configuredHeaderTokens,
            );
          }
        } catch (error) {
          pflErrors.push({ profile: 'm2view.cnf', file: 'm2view.cnf', error: error.message });
        }
      }

      // Compile & smoke-check .psz PSB models
      // Default mode samples up to emoteLimit models with full texture decode + geometry.update().
      // --full-emote compiles 100% of .psz models concurrently AND runs full texture decode +
      // geometry.update() on the first 8 models + every model introducing a new schema signature.
      const pszTargets =
        emoteLimit > 0 && !fullEmote ? sampleEqually(pszNames, emoteLimit) : pszNames;
      const pszErrors = [];
      const pszEncryptedExeKeyNeeded = [];
      const pszContainerVersions = new Set();
      const pszMotionVersions = new Set();
      const pszMetadataVersions = new Set();
      const pszTextureTypes = new Set();
      const pszCompressModes = new Set();
      const pszStencilTypes = new Set();
      const pszLayerTypes = new Set();
      const seenSchemaSignatures = new Set();
      let pszWithEasings = 0;
      let pszDecodedTexturesCount = 0;
      const materials = new EmoteMaterials();

      const shouldDecodeModel = (index, meta) => {
        if (decodeAllTextures || !fullEmote) return true;
        const sig = `${meta.containerVersion}|${meta.motionVersion.toFixed(2)}|${meta.textureTypes.join(',')}|${meta.compressModes.join(',')}|${meta.stencilTypes.join(',')}|${meta.hasEasings}`;
        if (!seenSchemaSignatures.has(sig)) {
          seenSchemaSignatures.add(sig);
          return true;
        }
        return index < 8;
      };

      const processOnePSZ = async (pszName, index) => {
        try {
          const bytes = await game.require(pszName);
          let res;
          try {
            res = await auditPSZDocument(bytes, pszName, {
              psbKey,
              decodeTextures: (meta) => shouldDecodeModel(index, meta),
              materials,
            });
          } catch (error) {
            if (/Encrypted PSB/i.test(error.message) && exePsbKey !== null && psbKey === null) {
              pszEncryptedExeKeyNeeded.push(pszName);
              psbKey = exePsbKey;
              psbKeySource = 'exe-fallback';
              res = await auditPSZDocument(bytes, pszName, {
                psbKey,
                decodeTextures: (meta) => shouldDecodeModel(index, meta),
                materials,
              });
            } else {
              throw error;
            }
          }
          pszContainerVersions.add(res.containerVersion);
          pszMotionVersions.add(Number(res.motionVersion.toFixed(2)));
          pszMetadataVersions.add(res.metadataVersion);
          for (const t of res.textureTypes) pszTextureTypes.add(t);
          for (const c of res.compressModes) pszCompressModes.add(c);
          for (const s of res.stencilTypes) pszStencilTypes.add(s);
          for (const l of res.layerTypes) pszLayerTypes.add(l);
          if (res.hasEasings) pszWithEasings++;
          if (res.decodedPixels) pszDecodedTexturesCount++;
          if (!res.ok) pszErrors.push({ name: pszName, errors: res.errors });
        } catch (error) {
          pszErrors.push({ name: pszName, errors: [error.message] });
        }
      };

      if (pszTargets.length > 0) {
        // Probe first model sequentially to stabilize any EXE-fallback PSB key cleanly.
        await processOnePSZ(pszTargets[0], 0);
        if (pszTargets.length > 1) {
          let cursor = 1;
          const concurrency = Math.min(6, pszTargets.length - 1);
          const worker = async () => {
            while (cursor < pszTargets.length) {
              const i = cursor++;
              await processOnePSZ(pszTargets[i], i);
            }
          };
          await Promise.all(Array.from({ length: concurrency }, worker));
        }
      }

      report.emote = {
        hasEmoteAssets,
        hasM2View,
        hasEmoteDriverDll,
        peHasEmoteLinkage,
        usesM2PlaneInFes,
        pszCount: pszNames.length,
        pflCount: pflNames.length,
        difCount: difNames.length,
        psbKeySource,
        exeFallbackPsbKeyNeededCount: pszEncryptedExeKeyNeeded.length,
        abiDriver: abi?.plugins?.emoteDriver ?? null,
        abiEmoteFes: abi ? Boolean(abi.capabilities?.emoteFes) : null,
        abiHeaderTokens: configuredHeaderTokens,
        peHeaderTokens: peAudit?.peHeaderTokens ?? null,
        directiveAudit,
        pflErrors: pflErrors.slice(0, 20),
        pflNaNKeys: pflNaNKeys.slice(0, 20),
        pflMissingModels: pflMissingModels.slice(0, 20),
        pflMissingModelCount: pflMissingModels.length,
        difErrors: difErrors.slice(0, 20),
        headerTokenAudit,
        pszTested: pszTargets.length,
        pszDecodedTexturesCount,
        pszErrorCount: pszErrors.length,
        pszErrors: pszErrors.slice(0, 20),
        pszSchema: {
          containerVersions: [...pszContainerVersions].sort((a, b) => a - b),
          motionVersions: [...pszMotionVersions].sort((a, b) => a - b),
          metadataVersions: [...pszMetadataVersions],
          textureTypes: [...pszTextureTypes].sort(),
          compressModes: [...pszCompressModes].sort(),
          stencilTypes: [...pszStencilTypes].sort((a, b) => a - b),
          layerTypes: [...pszLayerTypes].sort((a, b) => a - b),
          modelsWithEasings: pszWithEasings,
        },
      };

      // E-mote blockers & warnings
      if (
        abi &&
        (pszNames.length > 0 || peAudit?.peNativeEmote) &&
        abi.plugins.emoteDriver !== 'native'
      ) {
        report.blockers.push({
          category: 'emote',
          code: 'EMOTE_DRIVER_NOT_NATIVE',
          message: `Game ships ${pszNames.length} .psz models / PE E-mote linkage but ABI plugins.emoteDriver=${abi.plugins.emoteDriver}`,
        });
      }
      if (abi && usesM2PlaneInFes && !abi.capabilities.emoteFes) {
        report.blockers.push({
          category: 'emote',
          code: 'EMOTE_FES_DISABLED',
          message: 'FES scripts define M2PLANE but ABI capabilities.emoteFes=false',
        });
      }
      if (pszEncryptedExeKeyNeeded.length > 0) {
        report.blockers.push({
          category: 'emote',
          code: 'EMOTE_STATIC_EXE_PSB_KEY_UNREAD_BY_DRIVER_DIAG',
          count: pszEncryptedExeKeyNeeded.length,
          message:
            'Encrypted .psz models require a PSB key embedded in the main EXE (no emotedriver.dll), which diagnoseMountedEmoteDriver() currently does not extract',
          items: pszEncryptedExeKeyNeeded.slice(0, 10),
        });
      }
      if (directiveAudit?.m2viewUnknownDirectives.length) {
        report.warnings.push({
          category: 'emote',
          code: 'EMOTE_UNKNOWN_M2VIEW_DIRECTIVES',
          items: directiveAudit.m2viewUnknownDirectives,
        });
      }
      if (directiveAudit?.difUnknownDirectives.length) {
        report.warnings.push({
          category: 'emote',
          code: 'EMOTE_UNKNOWN_DIF_DIRECTIVES',
          count: directiveAudit.difUnknownDirectives.length,
          items: directiveAudit.difUnknownDirectives.slice(0, 20),
        });
      }
      if (directiveAudit?.pflUnknownDirectives.length) {
        report.warnings.push({
          category: 'emote',
          code: 'EMOTE_UNKNOWN_PFL_DIRECTIVES',
          count: directiveAudit.pflUnknownDirectives.length,
          items: directiveAudit.pflUnknownDirectives.slice(0, 20),
        });
      }
      if (pflErrors.length) {
        report.blockers.push({
          category: 'emote',
          code: 'EMOTE_PFL_PARSE_ERRORS',
          count: pflErrors.length,
          items: pflErrors.slice(0, 10),
        });
      }
      if (pflNaNKeys.length) {
        report.blockers.push({
          category: 'emote',
          code: 'EMOTE_PFL_NAN_KEYS',
          count: pflNaNKeys.length,
          items: pflNaNKeys.slice(0, 10),
        });
      }
      if (pflMissingModels.length) {
        report.warnings.push({
          category: 'emote',
          code: 'EMOTE_PFL_MISSING_MODELS',
          count: pflMissingModels.length,
          items: pflMissingModels.slice(0, 20),
        });
      }
      if (difErrors.length) {
        report.warnings.push({
          category: 'emote',
          code: 'EMOTE_DIF_ERRORS',
          count: difErrors.length,
          items: difErrors.slice(0, 20),
        });
      }
      if (headerTokenAudit?.mismatch) {
        report.blockers.push({
          category: 'emote',
          code: 'EMOTE_HEADER_TOKEN_MISMATCH',
          message: `mpl calls match ${headerTokenAudit.inferred}-token header better than configured ${headerTokenAudit.configured}-token header`,
          detail: {
            configured: headerTokenAudit.configured,
            inferred: headerTokenAudit.inferred,
            twoTokenStats: headerTokenAudit.twoTokenStats,
            threeTokenStats: headerTokenAudit.threeTokenStats,
            overflowSamples: headerTokenAudit.overflowSamples.slice(0, 5),
          },
        });
      }
      if (headerTokenAudit?.errorCount > 0) {
        report.warnings.push({
          category: 'emote',
          code: 'EMOTE_MPL_POSE_ERRORS',
          count: headerTokenAudit.errorCount,
          items: headerTokenAudit.errors.slice(0, 15),
        });
      }
      if (pszErrors.length) {
        report.blockers.push({
          category: 'emote',
          code: 'EMOTE_PSZ_COMPILE_ERRORS',
          count: pszErrors.length,
          items: pszErrors.slice(0, 20),
        });
      }
    }

    // 8. HG3 & Media resource risk scan (streaming header-only scan across 100% of fast HG3s)
    const hg3Names = game.names('hg3');
    const archiveByName = new Map(game.archives.map((a) => [a.name.toLowerCase(), a]));
    const archiveEntryOffsets = new Map();
    const fastHG3 = [];
    const largeDeflatedHG3 = [];
    for (const name of hg3Names) {
      const hit = game.index.get(name);
      const archive = hit?.archive ? archiveByName.get((hit.path || '').toLowerCase()) : null;
      const backing = archive?.file ?? hit?.file;
      const isLargeDeflated = backing?.method === 8 && (backing?.size ?? 0) > 32 * 1024 * 1024;
      if (isLargeDeflated) {
        let offsetMap = archiveEntryOffsets.get(archive);
        if (!offsetMap) {
          offsetMap = new Map(archive.entries.map((e) => [e.name.toLowerCase(), e.offset]));
          archiveEntryOffsets.set(archive, offsetMap);
        }
        const offset = offsetMap.get(name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
        if (hg3All || offset < 8 * 1024 * 1024) largeDeflatedHG3.push({ name, offset });
      } else {
        fastHG3.push(name);
      }
    }
    let sampledHG3;
    if (hg3All || hg3Limit === 0) {
      largeDeflatedHG3.sort((a, b) => a.offset - b.offset);
      const deflatedPick = hg3All
        ? largeDeflatedHG3.map((e) => e.name)
        : largeDeflatedHG3.slice(0, 6).map((e) => e.name);
      sampledHG3 = [...fastHG3, ...deflatedPick];
    } else if (fastHG3.length >= hg3Limit) {
      sampledHG3 = sampleEqually(fastHG3, hg3Limit);
    } else {
      largeDeflatedHG3.sort((a, b) => a.offset - b.offset);
      const need = Math.min(hg3Limit - fastHG3.length, 6);
      sampledHG3 = [...fastHG3, ...largeDeflatedHG3.slice(0, need).map((e) => e.name)];
    }

    const hg3ParseErrors = [];
    const hg3Sections = {};
    const unknownHG3Sections = new Set();
    const imgModes = new Set();
    const blendTypes = new Set();
    const blendTypeSamples = new Map();
    const bppValues = new Set();
    const unsupportedBppSamples = [];
    let imgJpgFrames = 0,
      imgWbpFrames = 0,
      imgJpaFrames = 0;

    for (const hg3Name of sampledHG3) {
      try {
        const hit = game.index.get(hg3Name);
        let frames;
        if (hit && hit.file && typeof hit.file.read === 'function') {
          frames = (await readHG3Headers(hit)).frames;
        } else {
          const hg3 = new HG3(await game.require(hg3Name));
          frames = hg3.frames.map((f) => ({
            ...f,
            hasJpg: f.sections.has('img_jpg'),
            hasWbp: f.sections.has('img_wbp'),
            hasJpa: f.sections.has('img_jpa'),
            sections: [...f.sections.keys()],
          }));
        }
        for (const frame of frames) {
          imgModes.add(frame.imageMode);
          blendTypes.add(frame.blendType);
          bppValues.add(frame.bpp);
          if (!blendTypeSamples.has(frame.blendType)) blendTypeSamples.set(frame.blendType, []);
          const sampleList = blendTypeSamples.get(frame.blendType);
          if (sampleList.length < 5 && !sampleList.includes(hg3Name)) sampleList.push(hg3Name);

          if (frame.hasJpg) imgJpgFrames++;
          if (frame.hasWbp) imgWbpFrames++;
          if (frame.hasJpa) imgJpaFrames++;
          const hasImgPart = frame.sections.some((s) => /^img\d+$/.test(s));
          if (hasImgPart && ![24, 32].includes(frame.bpp) && unsupportedBppSamples.length < 10) {
            unsupportedBppSamples.push({ name: hg3Name, bpp: frame.bpp });
          }
          for (const secName of frame.sections) {
            const key = /^img\d+$/.test(secName)
              ? 'img####'
              : /^ats/.test(secName)
                ? 'ats*'
                : secName;
            hg3Sections[key] = (hg3Sections[key] || 0) + 1;
            if (!isKnownHG3Section(secName)) unknownHG3Sections.add(secName);
          }
        }
      } catch (error) {
        hg3ParseErrors.push({ name: hg3Name, error: error.message });
      }
    }

    // Cross-check every observed HG3 blendType against ABI imageCompositeBlendTypes & imageOwnerBlendTypes.
    // On legacy-row / physical-row profiles, the runtime explicitly rejects any blendType absent from
    // imageCompositeBlendTypes / imageOwnerBlendTypes (defaulting to [0]). On newer blit-path profiles,
    // NativeBitmap.blit() supports CatSystem2 cptype 0..5 natively (any >5 is invalid).
    const usesLegacyComposite = Boolean(abi?.graphics?.bitmapCompositeUsesLegacyRows);
    const usesPhysicalOwnerBlend = Boolean(abi?.graphics?.imageOwnerBlendPhysicalRows);
    const allowedCompositeBlends = new Set(
      abi?.graphics?.imageCompositeBlendTypes ?? (usesLegacyComposite ? [0] : [0, 1, 2, 3, 4, 5]),
    );
    const allowedOwnerBlends = new Set(
      abi?.graphics?.imageOwnerBlendTypes ?? (usesPhysicalOwnerBlend ? [0] : [0, 1, 2, 3, 4, 5]),
    );
    const unsupportedBlendTypes = [];
    if (abi) {
      for (const bt of [...blendTypes].sort((a, b) => a - b)) {
        const missingComposite = !allowedCompositeBlends.has(bt);
        const missingOwner = !allowedOwnerBlends.has(bt);
        if (missingComposite || missingOwner) {
          unsupportedBlendTypes.push({
            blendType: bt,
            missingComposite,
            missingOwner,
            allowedComposite: [...allowedCompositeBlends].sort((a, b) => a - b),
            allowedOwner: [...allowedOwnerBlends].sort((a, b) => a - b),
            samples: blendTypeSamples.get(bt) ?? [],
          });
        }
      }
    }

    const efkParseErrors = [];
    const efkVersionWarnings = [];
    for (const efkName of notableFiles.efk) {
      try {
        const bytes = await game.require(efkName);
        readEffekseerEffect(bytes, {
          identity: efkName,
          onWarning: (warning) => efkVersionWarnings.push({ name: efkName, ...warning }),
        });
      } catch (error) {
        efkParseErrors.push({ name: efkName, error: error.message });
      }
    }

    report.media = {
      extensionCounts: extCounts,
      hg3Total: hg3Names.length,
      hg3Sampled: sampledHG3.length,
      hg3FullHeaderScan: sampledHG3.length === hg3Names.length,
      hg3ParseErrors,
      hg3Sections,
      unknownHG3Sections: [...unknownHG3Sections].sort(),
      imgJpgFrames,
      imgWbpFrames,
      imgJpaFrames,
      imgModes: [...imgModes].sort((a, b) => a - b),
      bppValues: [...bppValues].sort((a, b) => a - b),
      blendTypes: [...blendTypes].sort((a, b) => a - b),
      blendTypeSamples: Object.fromEntries(
        [...blendTypeSamples.entries()].sort(([a], [b]) => a - b),
      ),
      unsupportedBlendTypes,
      efkParseErrors,
      efkVersionWarnings,
      notableFiles,
    };

    if (hg3ParseErrors.length)
      report.blockers.push({
        category: 'media',
        code: 'HG3_PARSE_ERRORS',
        count: hg3ParseErrors.length,
        items: hg3ParseErrors.slice(0, 10),
      });
    if (unknownHG3Sections.size)
      report.blockers.push({
        category: 'media',
        code: 'HG3_UNKNOWN_SECTIONS',
        items: [...unknownHG3Sections].sort(),
      });
    if (unsupportedBlendTypes.length)
      report.blockers.push({
        category: 'media',
        code: 'HG3_UNSUPPORTED_BLEND_TYPES',
        count: unsupportedBlendTypes.length,
        items: unsupportedBlendTypes,
      });
    if (unsupportedBppSamples.length)
      report.blockers.push({
        category: 'media',
        code: 'HG3_UNSUPPORTED_BPP',
        count: unsupportedBppSamples.length,
        items: unsupportedBppSamples,
      });
    if (imgJpaFrames > 0)
      report.warnings.push({
        category: 'media',
        code: 'HG3_USES_IMG_JPA',
        count: imgJpaFrames,
      });
    if (notableFiles.efk.length > 0 && abi && !abi.capabilities.effekseerTask)
      report.warnings.push({
        category: 'media',
        code: 'EFK_ASSETS_WITHOUT_CAPABILITY',
        count: notableFiles.efk.length,
      });
    if (efkParseErrors.length)
      report.warnings.push({
        category: 'media',
        code: 'EFK_INVALID_EFFECT',
        count: efkParseErrors.length,
        items: efkParseErrors.slice(0, 10),
      });
    if (efkVersionWarnings.length)
      report.warnings.push({
        category: 'media',
        code: 'EFK_UNVERIFIED_VERSION',
        count: efkVersionWarnings.length,
        items: efkVersionWarnings.slice(0, 10),
      });
    if (notableFiles.ppi.length > 0)
      report.warnings.push({
        category: 'media',
        code: 'USES_PPI_PLUGINS',
        items: notableFiles.ppi,
      });

    report.ok = report.blockers.length === 0;
  } finally {
    await game.close?.();
    report.elapsedMs = Date.now() - startedAt;
  }
  return report;
}

async function expandTargets(inputs) {
  const targets = [];
  for (const input of inputs) {
    const abs = resolve(input);
    const info = await stat(abs);
    if (info.isFile()) {
      if (/\.zip$/i.test(abs)) targets.push(abs);
      continue;
    }
    const entries = await readdir(abs, { withFileTypes: true });
    const looksLikeGameDir = entries.some(
      (e) => e.isFile() && /^(?:startup\.xml|.*\.(?:int|exe))$/i.test(e.name),
    );
    if (looksLikeGameDir) {
      targets.push(abs);
      continue;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.')) continue;
      const child = join(abs, entry.name);
      if (entry.isFile() && /\.zip$/i.test(entry.name)) targets.push(child);
      else if (entry.isDirectory()) {
        const sub = await readdir(child, { withFileTypes: true });
        if (sub.some((e) => e.isFile() && /^(?:startup\.xml|.*\.(?:int|exe))$/i.test(e.name)))
          targets.push(child);
      }
    }
  }
  return targets;
}

export async function scanCorpus(inputs, options = {}) {
  const targets = await expandTargets(inputs);
  const games = [];
  const blockerIndex = new Map();
  const warningIndex = new Map();

  for (const target of targets) {
    const result = await scanGame(target, options);
    games.push(result);
    if (options.onProgress) options.onProgress(result, games.length, targets.length);
    for (const b of result.blockers) {
      const key = `${b.category}:${b.code}`;
      if (!blockerIndex.has(key)) blockerIndex.set(key, []);
      blockerIndex.get(key).push(result.label);
    }
    for (const w of result.warnings) {
      const key = `${w.category}:${w.code}`;
      if (!warningIndex.has(key)) warningIndex.set(key, []);
      warningIndex.get(key).push(result.label);
    }
  }

  return {
    scannedAt: new Date().toISOString(),
    total: games.length,
    passed: games.filter((g) => g.ok).length,
    failed: games.filter((g) => !g.ok).length,
    blockerSummary: Object.fromEntries(
      [...blockerIndex.entries()].sort(([a], [b]) => a.localeCompare(b)),
    ),
    warningSummary: Object.fromEntries(
      [...warningIndex.entries()].sort(([a], [b]) => a.localeCompare(b)),
    ),
    games,
  };
}

function parseArgs(argv) {
  const inputs = [];
  const options = {
    output: null,
    hg3Limit: 0,
    hg3All: false,
    fullEmote: false,
    decodeAllTextures: false,
    emoteLimit: 8,
    json: false,
    quiet: false,
    failOnBlockers: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--output' && argv[i + 1]) options.output = resolve(argv[++i]);
    else if (arg === '--hg3-limit' && argv[i + 1]) options.hg3Limit = Number(argv[++i]) || 0;
    else if (arg === '--hg3-all') options.hg3All = true;
    else if (arg === '--full-emote') options.fullEmote = true;
    else if (arg === '--decode-all-textures') options.decodeAllTextures = true;
    else if (arg === '--emote-limit' && argv[i + 1]) options.emoteLimit = Number(argv[++i]) || 0;
    else if (arg === '--json') options.json = true;
    else if (arg === '--quiet') options.quiet = true;
    else if (arg === '--fail-on-blockers') options.failOnBlockers = true;
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/static-scan.mjs <game-dir-or-zip-or-corpus-dir>... [--output report.json] [--hg3-limit 0] [--hg3-all] [--full-emote] [--decode-all-textures] [--emote-limit 8] [--json] [--quiet] [--fail-on-blockers]',
      );
      process.exit(0);
    } else inputs.push(arg);
  }
  return { inputs, options };
}

async function main() {
  const { inputs, options } = parseArgs(process.argv.slice(2));
  if (!inputs.length) {
    console.error(
      'Usage: node scripts/static-scan.mjs <game-dir-or-zip-or-corpus-dir>... [--output report.json]',
    );
    process.exitCode = 2;
    return;
  }
  const summary = await scanCorpus(inputs, {
    hg3Limit: options.hg3Limit,
    hg3All: options.hg3All,
    fullEmote: options.fullEmote,
    decodeAllTextures: options.decodeAllTextures,
    emoteLimit: options.emoteLimit,
    onProgress:
      options.json || options.quiet
        ? null
        : (res, index, total) => {
            const status = res.ok ? 'PASS' : 'FAIL';
            const ver = res.native?.engineVersion || '?';
            const prof = res.native?.profile || 'UNRESOLVED';
            const blockers = res.blockers.map((b) => b.code).join(',') || '-';
            const pszInfo = res.emote ? ` psz=${res.emote.pszTested}/${res.emote.pszCount}` : '';
            console.log(
              `[${String(index).padStart(2, ' ')}/${total}] ${status} ${res.label} | v=${ver} profile=${prof} | kcs=${res.kcs?.scriptCount ?? 0} fes=${res.fes?.scriptCount ?? 0} cst=${res.cst?.scriptCount ?? 0} hg3=${res.media?.hg3Sampled ?? 0}/${res.media?.hg3Total ?? 0}${pszInfo} | blockers=${blockers} (${res.elapsedMs}ms)`,
            );
          },
  });
  if (options.output) {
    await mkdir(dirname(options.output), { recursive: true });
    await writeFile(options.output, `${JSON.stringify(summary, null, 2)}\n`);
  }
  if (options.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `\nStatic scan complete: ${summary.passed}/${summary.total} clean (${summary.failed} with blockers)`,
    );
    if (Object.keys(summary.blockerSummary).length) {
      console.log('Blockers by category:');
      for (const [k, list] of Object.entries(summary.blockerSummary))
        console.log(`  - ${k} (${list.length}): ${list.join(', ')}`);
    }
    if (Object.keys(summary.warningSummary).length) {
      console.log('Warnings by category:');
      for (const [k, list] of Object.entries(summary.warningSummary))
        console.log(`  - ${k} (${list.length}): ${list.join(', ')}`);
    }
    if (options.output) console.log(`Full JSON report written to ${options.output}`);
  }
  if (options.failOnBlockers && summary.failed > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
