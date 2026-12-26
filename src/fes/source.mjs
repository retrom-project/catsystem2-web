// SPDX-License-Identifier: MPL-2.0
// Plain-source preparation and one-pass macro emission are separate from
// runtime parameter tokenization and raw command-tail extraction.
import { tokenizeFESByteLine, fesByteView, fesViewBytes, fesSourceBytes } from './tokens.mjs';
import { copyDisplayTextSpans, sliceDisplayTextSpans } from '../native/data-text.mjs';
import { copyTextSourceSpans, sliceTextSourceSpans } from '../native/text-provenance.mjs';

export function splitFESLines(source) {
  return fesByteView(source)
    .split(/\r\n|\r|\n/)
    .map(fesViewBytes);
}
export function uncommentFESSource(source) {
  // The native source cleaner is quote/escape blind and does not nest comments.
  // Delete comment bytes, retaining line breaks even across a block comment.
  return fesViewBytes(
    fesByteView(source).replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*/g, (comment) =>
      comment.replace(/[^\r\n]/g, ''),
    ),
  );
}
export function fesRawTail(source, count) {
  const line = fesByteView(source);
  let at = 0;
  while (count-- > 0) {
    at = line.indexOf(' ', at);
    if (at < 0) return new Uint8Array();
    at++;
  }
  return fesViewBytes(line.slice(at));
}
export function prepareFESSource(source, { tokens = tokenizeFESByteLine } = {}) {
  const lines = splitFESLines(uncommentFESSource(source))
    .map(fesByteView)
    .map((line) => line.replaceAll('\t', ' ').replace(/ +/g, ' ').replace(/^ | $/g, ''))
    .filter(Boolean);
  for (let index = 0; index < lines.length; index++) {
    let line = lines[index];
    const at = line.startsWith('if(') ? 0 : line.indexOf(' if(');
    if (at === 0 && line.startsWith('if(')) line = 'if (' + line.slice(3);
    else if (at >= 0) line = line.slice(0, at) + ' if (' + line.slice(at + 4);
    let depth = 0,
      output = '';
    for (const character of line) {
      if (character === '(') depth++;
      else if (character === ')') depth--;
      if (character !== ' ' || depth <= 0) output += character;
    }
    lines[index] = output;
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index],
      words = tokens(fesViewBytes(line)),
      first =
        words[0] === undefined
          ? ''
          : fesByteView(words[0]).replace(/[A-Z]/g, (c) => c.toLowerCase());
    const count =
      first === 'if' && words[2] !== undefined
        ? 2
        : first === 'else' && words[1] !== undefined
          ? 1
          : 0;
    if (!count) continue;
    let boundary = -1;
    for (let word = 0; word < count; word++) {
      boundary = line.indexOf(' ', boundary + 1);
      if (boundary < 0) break;
    }
    if (boundary < 0) continue;
    const tail = line.slice(boundary + 1);
    lines[index] = line.slice(0, boundary);
    lines.splice(index + 1, 0, tail, 'endif');
  }
  return lines.map(fesViewBytes);
}

const rawLiterals = Object.freeze({ string: 'raw', character: 'raw' });
const macroNumber = /(?:0[xX][\da-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)[fFlLuU]*/y;
const macroIdentifier = /[A-Za-z_][A-Za-z_\d]*/y;
const digit = (code) => code >= 48 && code <= 57;

export function replaceFESMacros(source, macros, literals = rawLiterals) {
  return emitFESMacros(source, macros, literals).bytes;
}
export function replaceFESMacrosDisplay(
  source,
  macros,
  displaySpans,
  literals = rawLiterals,
  textSourceSpans = [],
) {
  return emitFESMacros(source, macros, literals, displaySpans, textSourceSpans);
}
function emitFESMacros(
  source,
  macros,
  literals = rawLiterals,
  displaySpans = [],
  textSourceSpans = [],
) {
  const rawBytes = fesSourceBytes(source);
  const provenance = copyDisplayTextSpans(displaySpans, rawBytes.length);
  const textProvenance = copyTextSourceSpans(textSourceSpans, rawBytes.length);
  if (macros instanceof Map && !macros.size)
    return textProvenance.length
      ? { bytes: rawBytes.slice(), spans: provenance, textSourceSpans: textProvenance }
      : { bytes: rawBytes.slice(), spans: provenance };
  const line = fesByteView(source);
  if (!(macros instanceof Map)) throw new TypeError('FES macro dictionary must be a Map');
  if (
    !['raw', 'unescape-quote'].includes(literals.string) ||
    !['raw', 'wrap-raw'].includes(literals.character)
  )
    throw new Error('Unknown FES macro literal emission policy');
  let output = '',
    at = 0;
  const spans = [];
  const textSpans = [];
  const retain = (start, end) => {
    for (const span of sliceDisplayTextSpans(provenance, start, end))
      spans.push({ ...span, offset: output.length + span.offset });
    for (const span of sliceTextSourceSpans(textProvenance, start, end))
      textSpans.push({ ...span, offset: output.length + span.offset });
    output += line.slice(start, end);
  };
  const pair = (index) => {
    const lead = line.charCodeAt(index),
      trail = line.charCodeAt(index + 1);
    return (
      ((lead >= 0x81 && lead <= 0x9f) || (lead >= 0xe0 && lead <= 0xef)) &&
      ((trail >= 0x40 && trail <= 0x7e) || (trail >= 0x80 && trail <= 0xfc))
    );
  };
  while (at < line.length && line.charCodeAt(at)) {
    const start = at,
      character = line[at];
    if (character === '\x1a') break;
    if (line.startsWith('//', at)) {
      const end = line.indexOf('\r\n', at + 2);
      if (end < 0) break;
      at = end;
      continue;
    }
    if (line.startsWith('/*', at)) {
      const end = line.indexOf('*/', at + 2);
      if (end < 0) break;
      at = end + 2;
      continue;
    }
    if (line.startsWith('\\\r\n', at)) {
      at += 3;
      continue;
    }
    if (character === '"') {
      at++;
      let value = '';
      const valueSpans = [];
      const valueTextSpans = [];
      const retainValue = (start, end) => {
        for (const span of sliceDisplayTextSpans(provenance, start, end))
          valueSpans.push({ ...span, offset: value.length + span.offset });
        for (const span of sliceTextSourceSpans(textProvenance, start, end))
          valueTextSpans.push({ ...span, offset: value.length + span.offset });
        value += line.slice(start, end);
      };
      while (at < line.length && line[at] !== '"') {
        if (pair(at)) {
          retainValue(at, at + 2);
          at += 2;
        } else {
          if (line[at] === '\\' && line[at + 1] === '"') at++;
          retainValue(at, at + 1);
          at++;
        }
      }
      if (line[at] === '"') at++;
      if (literals.string === 'unescape-quote') {
        spans.push(
          ...valueSpans.map((span) => ({ ...span, offset: output.length + 1 + span.offset })),
        );
        textSpans.push(
          ...valueTextSpans.map((span) => ({ ...span, offset: output.length + 1 + span.offset })),
        );
        output += '"' + value + '"';
      } else retain(start, at);
      continue;
    }
    if (character === "'") {
      let end = at + 1;
      while (end < line.length && line[end] !== "'") {
        if (line[end] === '\\' && (line[end + 1] === "'" || line[end + 1] === '\\')) end++;
        end++;
      }
      if (line[end] === "'") {
        at = end + 1;
        if (literals.character === 'wrap-raw') output += "'";
        retain(start, at);
        if (literals.character === 'wrap-raw') output += "'";
        continue;
      }
    }
    const code = line.charCodeAt(at);
    if (digit(code) || (character === '.' && digit(line.charCodeAt(at + 1)))) {
      macroNumber.lastIndex = at;
      const number = macroNumber.exec(line);
      if (number) {
        retain(at, at + number[0].length);
        at += number[0].length;
        continue;
      }
    }
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95) {
      macroIdentifier.lastIndex = at;
      const word = macroIdentifier.exec(line)[0];
      if (macros.has(word)) output += fesByteView(macros.get(word));
      else retain(at, at + word.length);
      at += word.length;
    } else {
      const count = pair(at) ? 2 : 1;
      retain(at, at + count);
      at += count;
    }
  }
  const normalizedTextSpans = copyTextSourceSpans(textSpans, output.length);
  return normalizedTextSpans.length
    ? {
        bytes: fesViewBytes(output),
        spans: copyDisplayTextSpans(spans, output.length),
        textSourceSpans: normalizedTextSpans,
      }
    : {
        bytes: fesViewBytes(output),
        spans: copyDisplayTextSpans(spans, output.length),
      };
}
