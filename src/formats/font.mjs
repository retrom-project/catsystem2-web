// SPDX-License-Identifier: MPL-2.0
// OpenType name records identify the names exposed to Win32 font selection.
// https://learn.microsoft.com/en-us/typography/opentype/spec/name
const codePages = [
  [17, 128],
  [18, 134],
  [19, 129],
  [20, 136],
  [21, 130],
  [0, 0],
  [1, 238],
  [2, 204],
  [3, 161],
  [4, 162],
  [5, 177],
  [6, 178],
  [7, 186],
  [8, 163],
  [16, 222],
  [31, 2],
];

function parseFontTables(readSlice, fileLength, tables) {
  const names = tables.get('name');
  if (!names) throw new Error('OpenType font has no name table');
  const nameBytes = readSlice(names.offset, names.size),
    nameView = new DataView(nameBytes.buffer, nameBytes.byteOffset, nameBytes.byteLength),
    u16 = (view, at) => {
      if (at < 0 || at + 2 > view.byteLength) throw new Error('OpenType table exceeds font bounds');
      return view.getUint16(at);
    },
    u32 = (view, at) => {
      if (at < 0 || at + 4 > view.byteLength) throw new Error('OpenType table exceeds font bounds');
      return view.getUint32(at);
    },
    format = u16(nameView, 0),
    count = u16(nameView, 2),
    storage = u16(nameView, 4),
    records = [];
  if (format > 1 || 6 + count * 12 > names.size) throw new Error('Invalid OpenType name table');
  for (let i = 0; i < count; i++) {
    const record = 6 + i * 12,
      platform = u16(nameView, record),
      encoding = u16(nameView, record + 2),
      language = u16(nameView, record + 4),
      id = u16(nameView, record + 6),
      length = u16(nameView, record + 8),
      offset = storage + u16(nameView, record + 10);
    if (offset + length > names.size) throw new Error('OpenType name record exceeds its table');
    if (![1, 2, 4, 16, 17].includes(id)) continue;
    const codec =
      platform === 0 || platform === 3
        ? 'utf-16be'
        : platform === 1 && encoding === 0
          ? 'macintosh'
          : null;
    if (!codec) continue;
    records.push({
      platform,
      encoding,
      language,
      id,
      text: new TextDecoder(codec, { fatal: true }).decode(
        nameBytes.subarray(offset, offset + length),
      ),
    });
  }
  const os2 = tables.get('OS/2'),
    post = tables.get('post'),
    head = tables.get('head'),
    os2Bytes = os2 ? readSlice(os2.offset, Math.min(os2.size, 86)) : null,
    os2View = os2Bytes && new DataView(os2Bytes.buffer, os2Bytes.byteOffset, os2Bytes.byteLength),
    postBytes = post ? readSlice(post.offset, Math.min(post.size, 16)) : null,
    postView =
      postBytes && new DataView(postBytes.buffer, postBytes.byteOffset, postBytes.byteLength),
    headBytes = head ? readSlice(head.offset, Math.min(head.size, 20)) : null,
    headView =
      headBytes && new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength),
    version = os2 && os2.size >= 2 ? u16(os2View, 0) : 0,
    pages = version >= 1 && os2.size >= 86 ? [u32(os2View, 78), u32(os2View, 82)] : [0, 0],
    charset = codePages.find(([bit]) => pages[0] & (1 << bit))?.[1] ?? 1;
  void fileLength;
  return {
    records,
    names: [...new Set(records.filter((r) => [1, 4, 16].includes(r.id)).map((r) => r.text))],
    weight: os2 && os2.size >= 6 ? u16(os2View, 4) : 400,
    windows: {
      charset,
      italic: os2 && os2.size >= 64 ? u16(os2View, 62) & 1 : 0,
      pitchAndFamily: post && post.size >= 16 ? (u32(postView, 12) ? 1 : 2) : 0,
      unitsPerEm: head && head.size >= 20 ? u16(headView, 18) : 0,
      firstChar: os2 && os2.size >= 68 ? u16(os2View, 64) : 0,
      lastChar: os2 && os2.size >= 68 ? u16(os2View, 66) : 0,
      signature: [
        ...Array.from({ length: 4 }, (_, i) =>
          os2 && os2.size >= 58 ? u32(os2View, 42 + i * 4) : 0,
        ),
        ...pages,
      ],
    },
  };
}

const asciiDecoder = new TextDecoder('ascii');

export function readFontNames(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    range = (offset, size) => {
      if (
        !Number.isSafeInteger(offset) ||
        !Number.isSafeInteger(size) ||
        offset < 0 ||
        size < 0 ||
        offset + size > bytes.length
      )
        throw new Error('OpenType table exceeds font bounds');
      return bytes.subarray(offset, offset + size);
    },
    u16 = (at) => {
      range(at, 2);
      return view.getUint16(at);
    },
    u32 = (at) => {
      range(at, 4);
      return view.getUint32(at);
    },
    tag = (at) => asciiDecoder.decode(range(at, 4));
  if (u32(0) !== 0x00010000 && !['OTTO', 'true', 'typ1'].includes(tag(0)))
    throw new Error('Unsupported OpenType font container');
  const tables = new Map();
  for (let index = 0; index < u16(4); index++) {
    const at = 12 + index * 16,
      offset = u32(at + 8),
      size = u32(at + 12);
    range(offset, size);
    tables.set(tag(at), { offset, size });
  }
  return parseFontTables(range, bytes.length, tables);
}

export async function readFontNamesFromFile(file, baseOffset, fileSize) {
  if (fileSize <= 65536) return readFontNames(await file.read(baseOffset, fileSize));
  if (fileSize < 12) throw new Error('OpenType table exceeds font bounds');
  const header = await file.read(baseOffset, 12),
    headerView = new DataView(header.buffer, header.byteOffset, header.byteLength),
    magic = headerView.getUint32(0),
    magicTag = asciiDecoder.decode(header.subarray(0, 4));
  if (magic !== 0x00010000 && !['OTTO', 'true', 'typ1'].includes(magicTag))
    throw new Error('Unsupported OpenType font container');
  const tableCount = headerView.getUint16(4),
    dirBytes = tableCount * 16;
  if (12 + dirBytes > fileSize) throw new Error('OpenType table exceeds font bounds');
  const dir = await file.read(baseOffset + 12, dirBytes),
    dirView = new DataView(dir.buffer, dir.byteOffset, dir.byteLength),
    tables = new Map();
  for (let index = 0; index < tableCount; index++) {
    const at = index * 16,
      offset = dirView.getUint32(at + 8),
      size = dirView.getUint32(at + 12);
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset + size > fileSize)
      throw new Error('OpenType table exceeds font bounds');
    tables.set(asciiDecoder.decode(dir.subarray(at, at + 4)), { offset, size });
  }
  const needed = [
    ['name', Infinity],
    ['OS/2', 86],
    ['post', 16],
    ['head', 20],
  ]
    .map(([key, cap]) => {
      const entry = tables.get(key);
      return entry ? { offset: entry.offset, size: Math.min(entry.size, cap) } : null;
    })
    .filter(Boolean);
  if (!tables.has('name')) throw new Error('OpenType font has no name table');
  let minStart = Infinity,
    maxEnd = 0;
  for (const slice of needed) {
    if (slice.offset < minStart) minStart = slice.offset;
    if (slice.offset + slice.size > maxEnd) maxEnd = slice.offset + slice.size;
  }
  if (maxEnd - minStart <= 131072) {
    const block = await file.read(baseOffset + minStart, maxEnd - minStart);
    return parseFontTables(
      (offset, size) => block.subarray(offset - minStart, offset - minStart + size),
      fileSize,
      tables,
    );
  }
  const uniqueByOffset = new Map();
  for (const slice of needed) {
    const prev = uniqueByOffset.get(slice.offset) ?? 0;
    if (slice.size > prev) uniqueByOffset.set(slice.offset, slice.size);
  }
  const chunks = await Promise.all(
    [...uniqueByOffset].map(async ([offset, size]) => [
      offset,
      await file.read(baseOffset + offset, size),
    ]),
  );
  const byOffset = new Map(chunks);
  return parseFontTables(
    (offset, size) => byOffset.get(offset).subarray(0, size),
    fileSize,
    tables,
  );
}
