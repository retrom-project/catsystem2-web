// SPDX-License-Identifier: MPL-2.0
// Offline static compatibility scanner for CatSystem2 game directories and ZIP archives.
// Never launches a browser, never executes native x86 code, and never mutates game files.
import { readdir, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeGame } from './node-files.mjs';
import { commandBody } from './fes-audit.mjs';
import { readKCS } from '../src/kcs.mjs';
import { readScene, readTranslation, readFES } from '../src/formats/scene.mjs';
import { HG3 } from '../src/formats/hg3.mjs';
import { parseMessage } from '../src/scene.mjs';
import { cstCommandBody } from '../src/cst-syntax.mjs';
import { parseProgram } from '../src/fes/program.mjs';
import { replaceFESMacros } from '../src/fes/source.mjs';
import { FES_BUILTIN_VERBS } from '../src/fes/object.mjs';
import { FES_OBJECT_DEFINITION_ORDER, canonicalFESDefinitionType } from '../src/fes/types.mjs';
import { fesByteView, fesNarrowText } from '../src/fes/tokens.mjs';
import { parseNativeXML, findNativeXML } from '../src/native/xml.mjs';
import { selectNativeProfile, readEngineVersion } from '../src/native/profile.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { NATIVE_SEMANTICS } from '../src/native/abi/semantics.mjs';
import { FES_COMMON_HEAD_CATALOGUE } from '../src/native/abi/fes-common-heads.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { compileFESDefinitionColumns } from '../src/native/fes-definitions.mjs';
import { FES_COMMON_COMMANDS } from '../src/native/fes-common-commands.mjs';
import { FES_RESOURCE_COMMANDS } from '../src/native/fes-resource-commands.mjs';
import { FES_IMAGE_CONTROL_COMMANDS } from '../src/native/fes-image-control-commands.mjs';
import { FES_TEXT_VERBS } from '../src/native/fes-string-driver.mjs';
import { FES_LOG_VERBS } from '../src/native/fes-log-driver.mjs';
import { FES_M2_VERBS } from '../src/native/emote-fes.mjs';
import { FES_PLATFORM_COMMANDS } from '../src/native/fes-platform-frontends.mjs';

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

// Authoritative top-level FES commands handled by FESInstance / FESCoordinator / platform frontends.
const KNOWN_FES_TOP_COMMANDS = new Set([
  ...Object.keys(FES_COMMON_HEAD_CATALOGUE).map((k) => k.toLowerCase()),
  ...FES_PLATFORM_COMMANDS.map((k) => k.toLowerCase()),
  'next',
  'call',
  'return',
  'ret',
  'wait',
  'end',
  'exit',
  'result',
  'break',
  'continue',
  'goto',
  'jump',
  'decode',
  'reset_frame',
  'randtbl',
  'automove',
  'automoveex',
  'restoremove',
  'react',
  'resetactive',
  'lockactive',
  'btnsimulate',
  'execfes',
  'execkcs',
  'endfes',
  'endkcs',
  'baseimg',
  'baseimg_pri',
  'rdraw',
  'rwipe',
  'rwmos',
  'rfmos',
  'wbreak',
  'strvar',
  'strvar_beta',
  'clearstrvar',
  'steam_achievementunlockcount',
  'setstbl',
  'getstbl',
  'strcmp',
  'setexvar',
  'getexvar',
  'rand',
  'fileexist',
  'config',
  'getconf',
  'setconf',
  'getsndconf',
  'setsndconf',
  'getsndconfex',
  'setsndconfex',
  'm2_getconf',
  'm2_setconf',
  'm2_waiteff',
  'saveexist',
  'newsave',
  'datasave',
  'savedelete',
  'savecopy',
  'gettime',
  'getweek',
  'messagebox',
  'rettitle',
  'send',
  'sendscript',
  'cgreg_init',
  'cgreg',
  'cgreg_t',
  'cgregnum',
  'cgregmax',
  'cgregtbl',
  'cgreg_getlist',
  'input_text',
  'xchgcursor',
  'isdebug',
  'touch_enable',
  'touch_kill',
  'keyskip',
  'dbgstr',
  'dbgstru8',
  'debug',
  'basebtnpri',
  'deletebgbutton',
  'sendbtn',
  'force_redraw',
  'dic_find',
  'dic_appear',
  'dic_max_appear',
  'dic_id',
  'dic_title',
  'dic_ind',
  'dic_update',
  'dic_update_clear',
  'bitcount',
  'cursormove',
  'vramget',
  'fpsenable',
  'fpsget',
  'create',
  'delete',
  'tonetbl',
  'sysvoice',
  'sysvoice_play',
  'sysvoice_stop',
  'sysvoice_set',
  'sysvoice_get',
  'sysvoice_num',
  'sysvoice_name',
  'sysvoice_ch',
  'sysvoice_int',
  'sysvoice_isplay',
  'load',
  'save',
  'qload',
  'qsave',
  'wait_tag',
  'stop',
  'play',
  'title',
  'window',
  'screen',
  'if',
  'else',
  'endif',
  'for',
  'while',
  'switch',
  'case',
  'default',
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

const KNOWN_CST_LINE_KINDS = new Set([0x02, 0x20, 0x21, 0x30, 0x31]);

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
  // Strip optional root wrapper (e.g., <startup>/... or <xml>/...)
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
      // Push placeholder return value (statement-end op 60 / op 45 cleans up void calls).
      push(null);
      continue;
    }

    // Track stack depth and immediate constants conservatively within basic blocks.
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

export async function scanGame(targetPath, options = {}) {
  const { hg3Limit = 40, hg3All = false } = options;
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
    media: null,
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
    // 1. Archive & extension inventory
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
    report.startup = {
      title: game.title || '',
      archives: game.archives.length,
      resources: game.index.size,
      hasStartupXml: Boolean(startupBytes),
      screen: [game.width, game.height],
      utfMode,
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

    // 3. PE / Native ABI detection & NativeWorld construction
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
    try {
      selected = await selectNativeProfile(game);
      abi = nativeABI(selected.profile);
      world = buildInspectionWorld(game, selected, startupDoc);
      report.native = {
        executable: selected.executable?.name ?? null,
        engineVersion: abi.engineVersion,
        profile: selected.profile,
        narrowEncoding: selected.narrowEncoding,
        localized: Boolean(selected.localized),
        abiOrigin: selected.executable?.abiObservation?.origin ?? 'reviewed',
        mainSlots: world.runtime.tables.get('main')?.length ?? 0,
        registeredMainHandlers: [...world.runtime.handlers.keys()].filter((k) =>
          k.startsWith('main:'),
        ).length,
        registeredTaskKinds: [...world.objects.factories.keys()].sort((a, b) => a - b),
        capabilities: { ...abi.capabilities },
        exeVersions,
      };
      if (utfMode === 1 && !abi.capabilities.utf8Text) {
        report.blockers.push({
          category: 'native',
          code: 'UTFMODE_WITHOUT_UTF8_CAPABILITY',
          message: `startup.xml sets APP/utfmode=1 but profile ${selected.profile} has capabilities.utf8Text=false`,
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

    // 4. KCS static bytecode & task-kind audit
    const kcsNames = game.names('kcs');
    const kcsParseErrors = [];
    const dynamicNativeCalls = [];
    const callsByKey = new Map();
    const taskCreatesByKind = new Map();
    let dynamicTaskCreateCount = 0;

    // Determine which main IDs map to canonical 0x42 (task.create) for this profile.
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
          const implemented = await isMainSlotImplemented(world, agg.id, entry);
          if (!implemented) {
            unimplementedDeclaredNatives.push({
              ...info,
              canonicalID: entry.canonicalID ?? agg.id,
              name: entry.name,
              status: entry.status,
            });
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

    report.kcs = {
      scriptCount: kcsNames.length,
      parseErrors: kcsParseErrors,
      uniqueNativeCalls: callsByKey.size,
      dynamicNativeCalls,
      outOfRangeNatives,
      unknownNatives,
      unimplementedDeclaredNatives,
      arityMismatches,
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

    // 5. FES static audit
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
    const fesParseErrors = [];
    const unsupportedObjectTypes = new Map();
    const unknownColumns = new Map();
    const missingContractCommands = new Map();
    const missingContractObjectVerbs = new Map();
    const unknownFesCommands = new Map();
    const unknownFesObjectVerbs = new Map();
    const observedFesObjectTypes = new Set();

    const addMapHit = (map, key, script) => {
      let set = map.get(key);
      if (!set) {
        set = new Set();
        map.set(key, set);
      }
      set.add(script);
    };

    const activeCommonHeads = new Set([
      ...KNOWN_FES_TOP_COMMANDS,
      ...(world?.fesCommonHeads?.keywords ?? []).map((k) => k.toLowerCase()),
    ]);

    for (const fesName of fesNames) {
      try {
        const source = await readFES(await game.require(fesName));
        const program = parseProgram(source.bytes, {
          prepared: source.prepared,
          include: (inc) => includes.get(inc.toLowerCase()),
        });
        const macros = new Map(
          program.macros.filter((row) => row.length > 1).map(([k, v]) => [fesByteView(k), v]),
        );
        const subcommands = collectFESSubcommands(program);
        const declaredObjects = new Map();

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
          if (rawName) {
            const base = rawName.split('[')[0];
            if (base) declaredObjects.set(base, canonical);
          }
        }

        // Check definition table columns via real engine column compiler
        for (const table of program.tables) {
          compileFESDefinitionColumns(table.columns, {
            report: (msg) => {
              const m = msg.match(/Unknown FES definition column (.+)$/);
              addMapHit(unknownColumns, m ? m[1] : msg, fesName);
            },
          });
        }

        // Check commands & object verbs across all blocks
        for (const lines of Object.values(program.blocks)) {
          for (const rawLine of lines) {
            const line = commandBody(replaceFESMacros(rawLine, macros)).trim();
            if (
              !line ||
              line.startsWith('#') ||
              line.startsWith('//') ||
              /^(?:(?:\+\+|--))?[$\\@]/.test(line)
            ) {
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
              }
              continue;
            }
            const [head, verb] = line.split(/\s+/);
            if (!head) continue;
            const baseHead = head.split('[')[0];
            const objType = declaredObjects.get(baseHead);
            if (objType) {
              if (verb && /^[A-Za-z_][A-Za-z0-9_]*$/.test(verb)) {
                const vLow = verb.toLowerCase();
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
              if (subcommands.has(hLow) || activeCommonHeads.has(hLow)) continue;
              const contractStatus = FES_TOP_CONTRACT_STATUS.get(hLow);
              if (contractStatus === 'missing') {
                addMapHit(missingContractCommands, head, fesName);
              } else if (!contractStatus) {
                // Skip bare object invocations referencing macro/dynamic/removed names with a known verb or #SUBCOMMAND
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
      } catch (error) {
        fesParseErrors.push({ name: fesName, error: error.message });
      }
    }

    const mapToEntries = (map) =>
      [...map.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, scripts]) => ({ name, scripts: [...scripts].sort() }));

    report.fes = {
      scriptCount: fesNames.length,
      headerCount: headerNames.length,
      parseErrors: fesParseErrors,
      observedObjectTypes: [...observedFesObjectTypes].sort(),
      unsupportedObjectTypes: mapToEntries(unsupportedObjectTypes),
      unknownColumns: mapToEntries(unknownColumns),
      missingContractCommands: mapToEntries(missingContractCommands),
      missingContractObjectVerbs: mapToEntries(missingContractObjectVerbs),
      unknownCommands: mapToEntries(unknownFesCommands),
      unknownObjectVerbs: mapToEntries(unknownFesObjectVerbs),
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
    if (report.fes.unknownColumns.length)
      report.blockers.push({
        category: 'fes',
        code: 'FES_UNKNOWN_COLUMNS',
        count: report.fes.unknownColumns.length,
        items: report.fes.unknownColumns,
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

    // 6. CST / CSTL static audit
    const cstNames = game.names('cst');
    const cstlNames = game.names('cstl');
    const cstParseErrors = [];
    const unknownLineKinds = new Set();
    const scenePlayerMissing = new Map();
    const scenePlayerUnknown = new Map();
    const unknownEscapes = new Set();

    for (const cstName of cstNames) {
      try {
        const script = await readScene(await game.require(cstName));
        for (const line of script.lines) {
          if (!KNOWN_CST_LINE_KINDS.has(line.kind)) unknownLineKinds.add(line.kind);
          if (line.kind === 0x20 && line.text) {
            const parsed = parseMessage(line.text);
            for (const u of parsed.unknown || []) unknownEscapes.add(u);
          } else if (line.kind === 0x30) {
            const body = cstCommandBody(line.text).trim();
            if (!body || /^[\d#($\\@!]/.test(body)) continue;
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
        readTranslation(await game.require(cstlName));
      } catch (error) {
        cstParseErrors.push({ name: cstlName, error: error.message });
      }
    }

    report.cst = {
      scriptCount: cstNames.length,
      translationCount: cstlNames.length,
      parseErrors: cstParseErrors,
      unknownLineKinds: [...unknownLineKinds].sort((a, b) => a - b),
      unknownEscapes: [...unknownEscapes].sort(),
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
    if (unknownLineKinds.size)
      report.warnings.push({
        category: 'cst',
        code: 'CST_UNKNOWN_LINE_KINDS',
        items: [...unknownLineKinds],
      });
    if (report.cst.scenePlayerMissingContractCommands.length)
      report.warnings.push({
        category: 'cst',
        code: 'CST_SCENE_PLAYER_MISSING_COMMANDS',
        count: report.cst.scenePlayerMissingContractCommands.length,
        items: report.cst.scenePlayerMissingContractCommands.slice(0, 20),
      });

    // 7. HG3 & Media resource risk scan
    const hg3Names = game.names('hg3');
    let sampledHG3;
    if (hg3All) {
      sampledHG3 = hg3Names;
    } else {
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
          if (offset < 8 * 1024 * 1024) largeDeflatedHG3.push({ name, offset });
        } else {
          fastHG3.push(name);
        }
      }
      if (fastHG3.length >= hg3Limit) {
        sampledHG3 = sampleEqually(fastHG3, hg3Limit);
      } else {
        largeDeflatedHG3.sort((a, b) => a.offset - b.offset);
        const need = Math.min(hg3Limit - fastHG3.length, 6);
        sampledHG3 = [...fastHG3, ...largeDeflatedHG3.slice(0, need).map((e) => e.name)];
      }
    }
    const hg3ParseErrors = [];
    const hg3Sections = {};
    const unknownHG3Sections = new Set();
    const imgModes = new Set();
    const blendTypes = new Set();
    let imgJpgFrames = 0,
      imgWbpFrames = 0,
      imgJpaFrames = 0;

    for (const hg3Name of sampledHG3) {
      try {
        const hg3 = new HG3(await game.require(hg3Name));
        for (const frame of hg3.frames) {
          imgModes.add(frame.imageMode);
          blendTypes.add(frame.blendType);
          if (frame.sections.has('img_jpg')) imgJpgFrames++;
          if (frame.sections.has('img_wbp')) imgWbpFrames++;
          if (frame.sections.has('img_jpa')) imgJpaFrames++;
          for (const secName of frame.sections.keys()) {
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

    report.media = {
      extensionCounts: extCounts,
      hg3Total: hg3Names.length,
      hg3Sampled: sampledHG3.length,
      hg3ParseErrors,
      hg3Sections,
      unknownHG3Sections: [...unknownHG3Sections].sort(),
      imgJpgFrames,
      imgWbpFrames,
      imgJpaFrames,
      imgModes: [...imgModes].sort((a, b) => a - b),
      blendTypes: [...blendTypes].sort((a, b) => a - b),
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
    hg3Limit: 40,
    hg3All: false,
    json: false,
    quiet: false,
    failOnBlockers: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--output' && argv[i + 1]) options.output = resolve(argv[++i]);
    else if (arg === '--hg3-limit' && argv[i + 1]) options.hg3Limit = Number(argv[++i]) || 0;
    else if (arg === '--hg3-all') options.hg3All = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--quiet') options.quiet = true;
    else if (arg === '--fail-on-blockers') options.failOnBlockers = true;
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/static-scan.mjs <game-dir-or-zip-or-corpus-dir>... [--output report.json] [--hg3-limit 40] [--hg3-all] [--json] [--quiet] [--fail-on-blockers]',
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
    onProgress:
      options.json || options.quiet
        ? null
        : (res, index, total) => {
            const status = res.ok ? 'PASS' : 'FAIL';
            const ver = res.native?.engineVersion || '?';
            const prof = res.native?.profile || 'UNRESOLVED';
            const blockers = res.blockers.map((b) => b.code).join(',') || '-';
            console.log(
              `[${String(index).padStart(2, ' ')}/${total}] ${status} ${res.label} | v=${ver} profile=${prof} | kcs=${res.kcs?.scriptCount ?? 0} fes=${res.fes?.scriptCount ?? 0} cst=${res.cst?.scriptCount ?? 0} | blockers=${blockers} (${res.elapsedMs}ms)`,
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
    if (options.output) console.log(`Full JSON report written to ${options.output}`);
  }
  if (options.failOnBlockers && summary.failed > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
