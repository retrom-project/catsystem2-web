// SPDX-License-Identifier: MPL-2.0
// STRTABLE and TIPS own byte cells, independent of the remaining FES common prefix.
import { nativeDataCSV, nativeDataKey, nativeDataTSV } from './data-text.mjs';
import { parseNativeInteger } from './standard.mjs';

export function readFESStringTable(bytes) {
  const rows = new Map();
  for (const fields of nativeDataTSV(bytes)) {
    if (!fields.length) continue;
    const id = parseNativeInteger(nativeDataKey(fields[0])) ?? 0;
    // The original map inserts a row only once; later duplicates do not
    // replace its vector, including when the original row has no cells.
    if (!rows.has(id)) rows.set(id, fields.slice(1));
  }
  return [...rows];
}
export function fesStringTableCell(rows, row, column) {
  return rows.find(([id]) => id === (row | 0))?.[1][column >>> 0] ?? null;
}

export function readFESTipsTable(bytes) {
  const rows = new Map();
  for (const fields of nativeDataCSV(bytes)) {
    if (!fields.length) continue;
    const id = parseNativeInteger(nativeDataKey(fields[0]).trimStart());
    // Rows with empty or non-numeric column 0 (such as CSV headers) are skipped;
    // first occurrence wins on duplicate IDs.
    if (id === null) continue;
    if (!rows.has(id)) rows.set(id, fields.slice(1));
  }
  return [...rows];
}
export function fesTipsRow(rows, row) {
  return rows.find(([id]) => id === (row | 0))?.[1] ?? null;
}
