// SPDX-License-Identifier: MPL-2.0
// @ts-check
/** @typedef {import('../types/files.d.ts').ReadableFile} ReadableFile */
/** @typedef {import('./files.mjs').GameFiles} GameFiles */

/** @param {string} path */
export function reservedResourcePath(path) {
  return path
    .replaceAll('\\', '/')
    .split('/')
    .some((part) => part.toLowerCase() === '.retrom');
}

/** @param {unknown} path @returns {path is string} */
function safePath(path) {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    path.length <= 240 &&
    !path.includes('\\') &&
    !path.includes('\0') &&
    !path.includes(':') &&
    path.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..')
  );
}

/** @param {unknown} roots @returns {string[]} */
export function resourceOverlayRoots(roots) {
  if (roots === undefined) return [];
  if (!Array.isArray(roots) || roots.length > 62)
    throw new TypeError('Invalid resource overlay roots');
  const result = roots.map((root) => {
    if (!safePath(root) || !root.startsWith('.retrom/patches/') || root.split('/').length < 3)
      throw new TypeError('Invalid resource overlay root');
    return root;
  });
  if (new Set(result.map((root) => root.toLowerCase())).size !== result.length)
    throw new TypeError('Duplicate resource overlay roots');
  return result;
}

/** @param {unknown} path @returns {string | undefined} */
export function resourceEnginePath(path) {
  if (path === undefined) return undefined;
  if (!safePath(path) || reservedResourcePath(path) || !/\.exe$/i.test(path))
    throw new TypeError('Invalid base executable path');
  return path;
}

/** @param {unknown} path @param {readonly string[]} roots @returns {{layer: number; name: string} | undefined} */
export function resourceOverlayFont(path, roots) {
  if (path === undefined) return undefined;
  if (!safePath(path)) throw new TypeError('Invalid overlay font path');
  const layer = roots.findIndex((root) => path.startsWith(`${root}/`));
  if (layer < 0 || !/\.(?:ttf|otf)$/i.test(path))
    throw new TypeError('Overlay font is outside active roots');
  return { layer, name: path.slice(roots[layer].length + 1) };
}

/** @param {unknown} path @param {readonly string[]} roots @returns {{layer: number; name: string} | undefined} */
export function resourceOverlayCodepage(path, roots) {
  if (path === undefined) return undefined;
  if (!safePath(path)) throw new TypeError('Invalid text codepage path');
  const layer = roots.findIndex((root) => path.startsWith(`${root}/`));
  if (layer < 0) throw new TypeError('Text codepage is outside active roots');
  return { layer, name: path.slice(roots[layer].length + 1) };
}

/**
 * @param {[string, ReadableFile][]} entries
 * @param {readonly string[]} roots
 * @returns {[string, ReadableFile][][]}
 */
export function selectedResourceLayers(entries, roots) {
  return roots.map((root) => {
    const prefix = `${root.toLowerCase()}/`;
    const selected = entries.flatMap(([path, file]) => {
      if (!path.toLowerCase().startsWith(prefix)) return [];
      const relative = path.slice(prefix.length);
      if (!safePath(relative) || reservedResourcePath(relative))
        throw new TypeError('Invalid resource overlay member');
      return [/** @type {[string, ReadableFile]} */ ([relative, file])];
    });
    if (!selected.length) throw new Error('Selected resource overlay has no mounted files');
    return selected;
  });
}

/** @param {GameFiles} layer @param {string} name */
export function resourceOverlayLooseHit(layer, name) {
  const key = name.replaceAll('\\', '/').toLowerCase();
  const hit = key.includes('/') ? layer.qualifiedIndex.get(key) : layer.index.get(key);
  return hit && !hit.archive ? hit : undefined;
}
