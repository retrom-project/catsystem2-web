// SPDX-License-Identifier: MPL-2.0
// @ts-check
/** @type {Record<string, string>} */
const ENTITY_MAP = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/**
 * @param {string} text
 * @returns {string}
 */
const entities = (text) =>
  text.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (_, e) =>
      ENTITY_MAP[e] ??
      String.fromCodePoint(
        e.startsWith('#x') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10),
      ),
  );
export class XMLNode {
  /** @param {string} name */
  constructor(name) {
    this.name = name;
    /** @type {XMLNode[]} */
    this.children = [];
    this.text = '';
  }
  /**
   * @param {...string} path
   * @returns {XMLNode | undefined}
   */
  node(...path) {
    /** @type {XMLNode | undefined} */
    let n = this;
    for (const name of path)
      n = n?.children.find((c) => c.name.toLowerCase() === name.toLowerCase());
    return n;
  }
  /**
   * @param {...string} path
   * @returns {string}
   */
  value(...path) {
    return this.node(...path)?.text.trim() || '';
  }
}
/**
 * @param {string} text
 * @returns {XMLNode}
 */
export function parseXML(text) {
  if (/<!DOCTYPE/i.test(text) || text.length > 4 * 1024 * 1024)
    throw new Error('Unsupported XML document');
  const root = new XMLNode(''),
    stack = [root];
  let count = 0;
  for (const token of text
    .replace(/<!--[\s\S]*?-->/g, '')
    .match(/<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g) || []) {
    if (token.startsWith('<?')) continue;
    const top = stack[stack.length - 1];
    if (token.startsWith('<![CDATA[')) {
      top.text += token.slice(9, -3);
      continue;
    }
    if (token.startsWith('</')) {
      if (stack.length <= 1 || stack.pop()?.name !== token.slice(2, -1).trim())
        throw new Error('Mismatched XML close tag');
    } else if (token.startsWith('<')) {
      if (++count > 100000 || stack.length > 128) throw new Error('XML node limit');
      const name = /^<\s*([^\s/>]+)/.exec(token)?.[1];
      if (!name) throw new Error('Invalid XML tag');
      const node = new XMLNode(name);
      top.children.push(node);
      if (!token.endsWith('/>')) stack.push(node);
    } else top.text += entities(token);
  }
  if (stack.length !== 1 || root.children.length !== 1) throw new Error('Invalid XML root');
  return root.children[0];
}
