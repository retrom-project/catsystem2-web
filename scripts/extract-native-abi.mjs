// SPDX-License-Identifier: MPL-2.0
// Offline observations only. No image is loaded into an execution backend.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPE, readPointerTable } from './native-audit.mjs';
import { readEngineVersion, verifyNativeExecutableStructure } from '../src/native/profile.mjs';
import { NATIVE_ABIS } from '../src/native/abi/index.mjs';

const run = promisify(execFile);
const digest = (value) => createHash('sha256').update(value).digest('hex');

export function inspectNativeTables(bytes) {
  const pe = readPE(bytes);
  for (const section of pe.sections)
    if (section.rawOffset + section.rawSize > bytes.length)
      throw new Error('PE section exceeds the source file');
  const result = {
    sha256: digest(bytes),
    engineVersion: readEngineVersion(bytes),
    sections: pe.sections,
    status: 'needs-review',
    tables: [],
    candidates: [],
  };
  const wrappers = pe.sections.filter((s) =>
    /^(\.bind|\.enigma\d*|\.vmp\d*|upx\d*|\.adata)$/i.test(s.name),
  );
  if (wrappers.length) {
    result.status = 'needs-unwrapped-sample';
    result.reason = `Wrapper section marker ${wrappers.map((s) => s.name).join(', ')}`;
    return result;
  }
  const nt = bytes.readUInt32LE(60),
    headers = nt + 24 + bytes.readUInt16LE(nt + 20);
  for (const [index, section] of pe.sections.entries()) {
    const flags = bytes.readUInt32LE(headers + index * 40 + 36);
    if (section.executable || !(flags & 0x80000000)) continue;
    const end = section.rawOffset + section.rawSize;
    let at = section.rawOffset;
    while (at + 4 <= end) {
      const start = at;
      while (
        at + 4 <= end &&
        pe.sections.some(
          (s) =>
            s.executable &&
            bytes.readUInt32LE(at) >= s.va &&
            bytes.readUInt32LE(at) < s.va + Math.min(s.virtualSize, s.rawSize),
        )
      )
        at += 4;
      const count = (at - start) / 4;
      if (count >= 40 && at + 4 <= end && bytes.readUInt32LE(at) === 0)
        result.candidates.push({ va: section.va + start - section.rawOffset, count });
      at = Math.max(at, start + 4);
    }
  }
  // These are structural candidates, with explicit ambiguity and manual review.
  // Restrict the main search to writable, NULL-terminated pointer runs.
  const mains = result.candidates.filter((c) => c.count >= 256).sort((a, b) => b.count - a.count);
  const generic = result.candidates.filter((c) => c.count === 45);
  const pairs = result.candidates
    .filter((c) => c.count === 44)
    .flatMap((first) =>
      result.candidates
        .filter((second) => second.count === 51 && second.va === first.va + 184)
        .map((second) => [first, second]),
    );
  if (
    !mains.length ||
    mains[0].count === mains[1]?.count ||
    generic.length !== 1 ||
    pairs.length !== 1
  ) {
    result.reason = 'Pointer structures do not uniquely identify all four table candidates';
    return result;
  }
  const selected = [mains[0], generic[0], ...pairs[0]];
  result.tables = selected.map((candidate, i) =>
    readPointerTable(
      bytes,
      pe,
      ['main', 'generic', 'particle-v1', 'particle-v2'][i],
      candidate.va,
      candidate.count,
    ),
  );
  result.status = 'candidate';
  result.reason =
    'Writable pointer runs and adjacent 44/51 particle tables. Registration requires review.';
  return result;
}

export function parseDisassembly(text) {
  const instructions = new Map();
  for (const line of text.split('\n')) {
    const match = /^\s*([\da-f]+):\s+((?:[\da-f]{2}\s+)+)\s*(\S+)(?:\s+(.*))?$/i.exec(line);
    if (!match) continue;
    const address = parseInt(match[1], 16),
      bytes = match[2].trim().split(/\s+/);
    instructions.set(address, {
      address,
      size: bytes.length,
      bytes: bytes.join(''),
      op: match[3],
      operands: (match[4] ?? '').replace(/\s+#.*$/, '').trim(),
    });
  }
  return instructions;
}

function referencedString(bytes, pe, address) {
  if (pe.executable(address)) return null;
  let at;
  try {
    at = pe.offset(address);
  } catch {
    return null;
  }
  const end = bytes.indexOf(0, at);
  if (end < at + 4 || end > at + 120) return null;
  const value = bytes.subarray(at, end);
  return value.every((byte) => byte >= 32 && byte < 127) ? value.toString('ascii') : null;
}

function normalize(instruction, bytes, pe, local = new Map()) {
  return `${instruction.op} ${instruction.operands.replace(/0x[\da-f]+/gi, (value) => {
    const address = parseInt(value, 16);
    if (local.has(address) && /^j/.test(instruction.op)) return `block${local.get(address)}`;
    const section = pe.sections.find((s) => address >= s.va && address < s.va + s.virtualSize);
    if (!section) return value;
    const string = referencedString(bytes, pe, address);
    return string ? `string(${JSON.stringify(string)})` : section.executable ? '@code' : '@data';
  })}`;
}

function successors(instruction) {
  const next = instruction.address + instruction.size;
  if (/^(ret|int3|ud2)/.test(instruction.op)) return [];
  if (/^j/.test(instruction.op)) {
    const target = /^0x[\da-f]+$/.test(instruction.operands) ? Number(instruction.operands) : null;
    return instruction.op === 'jmp' ? [target] : [next, target];
  }
  return [next];
}

function controlSites(body, instructions) {
  const pending = [[body[0].address, null]],
    seen = new Set(),
    returns = new Set();
  const allowed = new Set(body.map((i) => i.address));
  let unknown = false;
  while (pending.length) {
    const [address, input] = pending.pop(),
      key = `${address}/${input}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const instruction = instructions.get(address);
    if (!allowed.has(address) || !instruction) {
      unknown = true;
      continue;
    }
    const { op, operands } = instruction;
    let value = input;
    if (/^mov\s*$/.test(op) && /^eax,0x[\da-f]+$/.test(operands)) value = Number(operands.slice(4));
    else if (op === 'xor' && operands === 'eax,eax') value = 0;
    else if (
      op === 'call' ||
      /^(mul|div|idiv|imul|popa)/.test(op) ||
      (!/^(cmp|test|push|j|ret)/.test(op) && /^(eax|ax|al|ah)[,\s]/.test(operands))
    )
      value = null;
    if (/^ret/.test(op)) {
      if (value === null || value < 0 || value > 5) unknown = true;
      else returns.add(value);
    }
    for (const next of successors(instruction)) pending.push([next, value]);
  }
  return { candidates: [...returns].sort(), unknown };
}

function argumentReads(body) {
  // Only direct argv accesses before the first branch/call are evidence here.
  // The universal handler receives VM, task, argv, output. No argc is encoded.
  const roots = new Set(),
    offsets = new Set();
  let stack = 0;
  for (const { op, operands } of body) {
    if (/^(j|ret|call)/.test(op)) break;
    const argv = /^([a-z]+),DWORD PTR \[esp\+0x([\da-f]+)\]$/.exec(operands);
    for (const root of roots) {
      const match = new RegExp(`\\[${root}(?:\\+0x([\\da-f]+))?\\]`).exec(operands);
      if (match) offsets.add(parseInt(match[1] ?? '0', 16));
    }
    const destination = /^([a-z]+),/.exec(operands)?.[1];
    if (destination && !/^(cmp|test)/.test(op)) roots.delete(destination);
    if (op === 'mov' && argv && parseInt(argv[2], 16) === stack + 12) roots.add(argv[1]);
    if (op === 'push') stack += 4;
    else if (op === 'pop') {
      roots.delete(operands);
      stack -= 4;
    } else if (/^(sub|add)$/.test(op) && /^esp,0x/.test(operands))
      stack += (op === 'sub' ? 1 : -1) * Number(operands.slice(4));
  }
  return [...offsets].sort((a, b) => a - b);
}

export function inspectHandler(bytes, pe, instructions, address) {
  const pending = [address],
    found = new Map();
  let complete = true;
  while (pending.length) {
    const at = pending.pop();
    if (found.has(at)) continue;
    const instruction = instructions.get(at);
    if (
      !instruction ||
      at < address ||
      at >= address + 4096 ||
      found.size >= 512 ||
      instruction.op === '(bad)' ||
      instruction.op === '.byte'
    ) {
      complete = false;
      continue;
    }
    found.set(at, instruction);
    pending.push(...successors(instruction));
  }
  const body = [...found.values()].sort((a, b) => a.address - b.address);
  if (!body.length) return { review: 'needs-review', reason: 'No decoded handler entry' };
  const local = new Map(body.map((i, index) => [i.address, index])),
    strings = new Set(),
    calls = [];
  for (const instruction of body) {
    for (const match of instruction.operands.matchAll(/0x[\da-f]+/gi)) {
      const text = referencedString(bytes, pe, Number(match[0]));
      if (text) strings.add(text);
    }
    if (instruction.op === 'call' && /^0x[\da-f]+$/.test(instruction.operands)) {
      let next = Number(instruction.operands);
      const preview = [];
      for (let i = 0; i < 16 && instructions.has(next); i++) {
        const item = instructions.get(next);
        preview.push(normalize(item, bytes, pe));
        if (/^(ret|jmp|int3)/.test(item.op)) break;
        next += item.size;
      }
      calls.push(digest(preview.join('\n')));
    }
  }
  const pattern = body.map((i) => normalize(i, bytes, pe, local)),
    controls = controlSites(body, instructions);
  return {
    review: 'needs-review',
    complete,
    instructions: body.length,
    rawFingerprint: digest(body.map((i) => i.bytes).join('')),
    structuralFingerprint: digest(pattern.join('\n')),
    contextFingerprint: digest([...pattern, ...calls].join('\n')),
    pattern,
    callAnchors: calls,
    strings: [...strings],
    // Static observations are not reviewed ABI declarations. Missing types stay
    // unknown here; no structured ABI signature is inferred from prefix reads.
    signature: {
      parameters: null,
      types: null,
      directArgumentByteOffsets: argumentReads(body),
      controlCodes: controls.candidates,
      controlsComplete: complete && !controls.unknown,
      reason:
        'Static return sites and direct argv reads are partial observations. Exact arity/types require review.',
    },
  };
}

export async function extractNativeABI(path) {
  const bytes = await readFile(path),
    inventory = inspectNativeTables(bytes);
  if (!inventory.tables.length) return inventory;
  const { stdout } = await run('objdump', ['-d', '-w', '-M', 'intel', '--', path], {
    maxBuffer: 128 * 1024 * 1024,
    timeout: 120000,
  });
  const instructions = parseDisassembly(stdout),
    pe = readPE(bytes),
    handlers = new Map();
  for (const table of inventory.tables)
    for (const entry of table.entries) {
      if (!handlers.has(entry.handlerVA))
        handlers.set(
          entry.handlerVA,
          inspectHandler(bytes, pe, instructions, Number(entry.handlerVA)),
        );
      entry.handler = handlers.get(entry.handlerVA);
    }
  return {
    ...inventory,
    disassembler: 'objdump -d -w -M intel',
    limitations: [
      'Structural table candidates require review.',
      'CFG bounded to 512 instructions and 4096 forward bytes. External tails remain unresolved.',
      'Pointer normalization loses data identity. Matching is candidate evidence, not behavioral proof.',
    ],
  };
}

function scanPushImmediates(bytes, offset, limit = 160) {
  const end = Math.min(bytes.length, offset + limit),
    values = [];
  for (let i = offset; i < end; ) {
    const op = bytes[i];
    if (op === 0xc3 || (op === 0xc2 && i + 2 < end && bytes[i + 2] === 0)) break;
    if (op === 0x68 && i + 4 < end) {
      const value = bytes.readUInt32LE(i + 1);
      if (value >= 10 && value <= 8000) values.push(value);
      i += 5;
      continue;
    }
    if (op === 0x6a && i + 1 < end) {
      const value = bytes[i + 1];
      if (value >= 10 && value <= 127) values.push(value);
      i += 2;
      continue;
    }
    i++;
  }
  return values;
}

function extractSysVoiceRows(bytes, offset, limit = 160) {
  const end = Math.min(bytes.length, offset + limit);
  for (let i = offset; i + 2 < end; i++) {
    if (bytes[i] === 0xc3 || (bytes[i] === 0xc2 && bytes[i + 2] === 0)) break;
    // cmp r32, imm8 (83 f8..ff XX)
    if (
      bytes[i] === 0x83 &&
      bytes[i + 1] >= 0xf8 &&
      bytes[i + 1] <= 0xff &&
      (bytes[i + 2] === 0x20 || bytes[i + 2] === 0x30)
    )
      return bytes[i + 2];
  }
  return null;
}

function extractScaledDisp32(bytes, offset, limit = 96) {
  const end = Math.min(bytes.length, offset + limit);
  for (let i = offset; i + 6 < end; i++) {
    if (bytes[i] === 0xc3 || (bytes[i] === 0xc2 && bytes[i + 2] === 0)) break;
    // mov r32, [base + index*4 + disp32]: 8b ModRM(mod=10, rm=100) SIB(scale=10) disp32
    if (bytes[i] === 0x8b && (bytes[i + 1] & 0xc7) === 0x84 && (bytes[i + 2] & 0xc0) === 0x80) {
      const disp = bytes.readInt32LE(i + 3);
      if (disp >= 0x1000 && disp <= 0x40000) return disp;
    }
  }
  return null;
}

function extractFieldDisp32(bytes, offset, limit = 128) {
  const end = Math.min(bytes.length, offset + limit);
  const found = [];
  for (let i = offset; i + 5 < end; i++) {
    if (bytes[i] === 0xc3 || (bytes[i] === 0xc2 && bytes[i + 2] === 0)) break;
    // mov r32, [base + disp32]: 8b ModRM(mod=10, rm!=100) disp32
    if (bytes[i] === 0x8b && (bytes[i + 1] & 0xc0) === 0x80 && (bytes[i + 1] & 0x07) !== 0x04) {
      const disp = bytes.readInt32LE(i + 2);
      if (disp >= 0x1000 && disp <= 0x40000) found.push(disp);
    }
  }
  return found.length >= 2 && found[1] === found[0] + 4 ? found[0] : (found[0] ?? null);
}

function isReservedStub(bytes, offset) {
  // mov eax, 2; ret 0x10
  return (
    offset >= 0 &&
    offset + 8 <= bytes.length &&
    bytes[offset] === 0xb8 &&
    bytes[offset + 1] === 0x02 &&
    bytes[offset + 2] === 0x00 &&
    bytes[offset + 3] === 0x00 &&
    bytes[offset + 4] === 0x00 &&
    bytes[offset + 5] === 0xc2 &&
    bytes[offset + 6] === 0x10 &&
    bytes[offset + 7] === 0x00
  );
}

function isUtf8FromCP932Stub(bytes, offset) {
  if (offset < 0 || offset + 48 > bytes.length) return false;
  const imms = scanPushImmediates(bytes, offset, 80);
  // Matches: mov ecx, [esp+4]; push ebx; push edi; ... push 0x100; ... ret 0x10
  return (
    bytes[offset] === 0x8b &&
    bytes[offset + 1] === 0x4c &&
    bytes[offset + 2] === 0x24 &&
    bytes[offset + 3] === 0x04 &&
    imms.includes(0x100)
  );
}

export function analyzeNativeExecutable(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes),
    inventory = inspectNativeTables(buf);
  const features = {
    string8: buf.includes('STRING8'),
    freeType: buf.includes('FreeType'),
    m2Plane: buf.includes('M2PLANE'),
    fileList: buf.includes('FILELIST'),
    redirectHeads: buf.includes('_redirect'),
    extendedLayoutModes:
      buf.includes('fontind') && buf.includes('scrolltype') && buf.includes('wipewidth'),
    mesChangeConfig: buf.includes('MES_CHANGECONFIG'),
    effekseer: buf.includes('Effekseer'),
  };
  if (inventory.status !== 'candidate') {
    return {
      sha256: inventory.sha256,
      engineVersion: inventory.engineVersion,
      status: inventory.status,
      reason: inventory.reason,
      features,
      tables: null,
      configuration: null,
      messages: null,
    };
  }
  const pe = readPE(buf),
    main = inventory.tables.find((t) => t.name === 'main'),
    slotOffset = (id) => {
      if (id >= main.count) return -1;
      try {
        return pe.offset(Number(main.entries[id].handlerVA));
      } catch {
        return -1;
      }
    },
    singleImm = (id, minValue = 128) => {
      const off = slotOffset(id);
      if (off < 0) return null;
      const imms = scanPushImmediates(buf, off, 140).filter((v) => v >= minValue && v <= 700);
      return imms.length === 1 ? imms[0] : (imms[0] ?? null);
    };
  const off360 = slotOffset(360),
    imms360 = off360 >= 0 ? scanPushImmediates(buf, off360, 180) : [],
    blockSizes = imms360.length >= 3 ? [...imms360.slice(0, 3), 12] : null;
  const off583 = slotOffset(583),
    systemVoiceRows = off583 >= 0 ? extractSysVoiceRows(buf, off583) : null;
  const off582 = slotOffset(582),
    off589 = slotOffset(589),
    sysplayOffset = off582 >= 0 ? extractScaledDisp32(buf, off582) : null,
    queryOffset = off589 >= 0 ? extractFieldDisp32(buf, off589) : null,
    systemVoiceQueryWordIndex =
      sysplayOffset !== null && queryOffset !== null && (queryOffset - sysplayOffset) % 4 === 0
        ? (queryOffset - sysplayOffset) / 4
        : null;
  const voiceStride =
    blockSizes && systemVoiceRows
      ? blockSizes[0] === 5628
        ? 116
        : (blockSizes[0] - 40) % systemVoiceRows === 0
          ? (blockSizes[0] - 40) / systemVoiceRows
          : null
      : null;
  const drawEnable = singleImm(262),
    drawFlag = singleImm(534),
    taskQuery = singleImm(69),
    soundFirst = singleImm(156),
    areaFirst = singleImm(256),
    particleFirst = singleImm(272),
    controlFirst = singleImm(520),
    notify570 = singleImm(570),
    notify571 = singleImm(571),
    notify572 = singleImm(572),
    textCp932First = singleImm(611),
    screenMosaicFirst = singleImm(690);
  const messages = {
    taskQuery,
    soundFirst,
    areaFirst,
    drawEnable,
    drawFlag,
    particleTaskMessageStart: particleFirst !== null ? particleFirst - 1 : null,
    controlFirst,
    scriptNotifications:
      notify570 !== null && notify571 !== null && notify572 !== null
        ? { 570: notify570, 571: notify571, 572: notify572 }
        : null,
    textCp932First,
    screenMosaicFirst,
    offsetsRelativeTo76: {
      areaOffset: drawEnable !== null ? drawEnable - 286 : null,
      controlOffset: controlFirst !== null ? controlFirst - 377 : null,
      screenPrimaryOffset: controlFirst !== null ? controlFirst - 377 : null,
      screenMosaicOffset: screenMosaicFirst !== null ? screenMosaicFirst - 507 : null,
    },
  };
  return {
    sha256: inventory.sha256,
    engineVersion: inventory.engineVersion,
    status: inventory.status,
    features,
    tables: Object.fromEntries(inventory.tables.map((t) => [t.name, t.count])),
    configuration: {
      blockSizes,
      systemVoiceRows,
      systemVoiceQueryWordIndex,
      voiceRecords:
        voiceStride !== null && systemVoiceRows !== null
          ? { count: systemVoiceRows, firstByte: 20, stride: voiceStride }
          : null,
    },
    messages,
    slotCheck: {
      hasUtf8FromCP932At1063: main.count > 1063 && isUtf8FromCP932Stub(buf, slotOffset(1063)),
      tailReservedFrom938: Array.from(
        { length: Math.max(0, main.count - 938) },
        (_, i) => 938 + i,
      ).filter((id) => isReservedStub(buf, slotOffset(id))),
    },
  };
}

export function proposeNativeABI(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes),
    analysis = analyzeNativeExecutable(buf),
    registered = Object.values(NATIVE_ABIS).find(
      (abi) => abi.engineVersion === analysis.engineVersion,
    );
  if (analysis.status !== 'candidate') {
    return {
      ...analysis,
      disposition: registered ? 'registered-version-unverifiable' : 'needs-unwrapped-or-manual',
      registeredProfile: registered?.profile ?? null,
      proposal: null,
    };
  }
  const verifiedExisting = registered
    ? Boolean(verifyNativeExecutableStructure(new Uint8Array(buf), registered))
    : false;
  const blocks = analysis.configuration.blockSizes,
    mainCount = analysis.tables.main;
  let strategy = 'manual-review',
    baseProfile = null,
    derivation = null;
  if (analysis.features.string8) {
    strategy = 'deriveModernABI';
    baseProfile = 'nekopara-vol3-engine-2.6.1.76';
    derivation = {
      engineVersion: analysis.engineVersion,
      executableSha256: analysis.sha256,
      mainCount,
      extraDeclared: analysis.slotCheck.hasUtf8FromCP932At1063 ? [1063] : [],
    };
  } else if (blocks && blocks[1] === 60 && analysis.messages.drawEnable === 281) {
    strategy = 'deriveModernABI';
    baseProfile = 'sdk-4.01-engine-2.6.1.74';
    derivation = {
      engineVersion: analysis.engineVersion,
      executableSha256: analysis.sha256,
      mainCount,
    };
  } else if (blocks && blocks[1] === 60 && analysis.features.freeType) {
    strategy = 'deriveEngine67Family';
    baseProfile = 'bokutomo-engine-2.6.1.67';
    const deltaOver67 =
      analysis.messages.drawEnable !== null ? analysis.messages.drawEnable - 275 : null;
    derivation = {
      engineVersion: analysis.engineVersion,
      executableSha256: analysis.sha256,
      mainCount,
      messageDeltaOver67: deltaOver67,
      blockSizes: blocks,
      systemVoiceRows: analysis.configuration.systemVoiceRows,
      systemVoiceQueryWordIndex: analysis.configuration.systemVoiceQueryWordIndex,
      textCp932First: analysis.messages.textCp932First,
      particleTaskMessageStart: analysis.messages.particleTaskMessageStart,
      scriptNotifications: analysis.messages.scriptNotifications,
    };
  } else if (blocks && blocks[1] === 56) {
    strategy = 'deriveLegacy63ABI';
    baseProfile = 'rebellions-jp-engine-2.6.1.63';
    derivation = {
      engineVersion: analysis.engineVersion,
      executableSha256: analysis.sha256,
      mainCount,
      blockSizes: blocks,
      systemVoiceRows: analysis.configuration.systemVoiceRows,
      systemVoiceQueryWordIndex: analysis.configuration.systemVoiceQueryWordIndex,
      voiceRecords: analysis.configuration.voiceRecords,
      particleTaskMessageStart: analysis.messages.particleTaskMessageStart,
      ...analysis.messages.offsetsRelativeTo76,
      scriptNotifications: analysis.messages.scriptNotifications,
      textCp932First: analysis.messages.textCp932First,
      includeM2Plane: analysis.features.m2Plane,
      includeRedirectHeads: analysis.features.redirectHeads,
    };
  } else if (blocks && blocks[1] < 56) {
    strategy = 'legacy-pre-2.6.1.23';
    baseProfile = 'grisaia-jp-engine-2.6.1.23';
    derivation = {
      note: `Compact message block (${blocks[1]} bytes < 56) requires dedicated pre-2.6.1.23 layout review`,
      engineVersion: analysis.engineVersion,
      mainCount,
      blockSizes: blocks,
      systemVoiceRows: analysis.configuration.systemVoiceRows,
      systemVoiceQueryWordIndex: analysis.configuration.systemVoiceQueryWordIndex,
      messages: analysis.messages,
    };
  }
  return {
    ...analysis,
    disposition: verifiedExisting
      ? 'already-admitted-by-fallback'
      : registered
        ? 'registered-version-anchor-mismatch'
        : 'new-version-proposal',
    registeredProfile: registered?.profile ?? null,
    proposal: { strategy, baseProfile, derivation },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--propose') {
    const [, path, output] = args;
    if (!path)
      throw new Error('Usage: node scripts/extract-native-abi.mjs --propose EXE [OUTPUT_JSON]');
    const report = `${JSON.stringify(proposeNativeABI(await readFile(resolve(path))), null, 2)}\n`;
    if (output) await writeFile(output, report);
    else process.stdout.write(report);
  } else {
    const [path, output] = args;
    if (!path || !output)
      throw new Error('Usage: node scripts/extract-native-abi.mjs EXE OUTPUT_JSON');
    await writeFile(output, `${JSON.stringify(await extractNativeABI(resolve(path)), null, 2)}\n`);
  }
}
