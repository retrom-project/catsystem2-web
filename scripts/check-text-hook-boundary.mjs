// SPDX-License-Identifier: MPL-2.0
// Static regression guard for RTXTTHK1 error prefixing, UTF-8 fail-fast wrapping,
// and production `byId` provenance forwarding across every text sink.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';

const TEXT_HOOK_MODULE = 'src/native/text-hook.mjs';
const PRODUCTION_TEXT_SINKS = Object.freeze([
  'src/native/text-core.mjs',
  'src/native/text-legacy.mjs',
  'src/native/text-log.mjs',
]);

function propertyName(node) {
  return node.computed ? node.property.value : node.property.name;
}

function leadingErrorText(arg) {
  if (!arg) return null;
  if (arg.type === 'Literal' && typeof arg.value === 'string') return arg.value;
  if (arg.type === 'TemplateLiteral' && arg.quasis.length > 0) {
    return arg.quasis[0].value.cooked ?? arg.quasis[0].value.raw ?? null;
  }
  return null;
}

function isPrefixedErrorThrow(node) {
  if (!node || node.type !== 'ThrowStatement') return false;
  const arg = node.argument;
  if (
    !arg ||
    arg.type !== 'NewExpression' ||
    arg.callee.type !== 'Identifier' ||
    !['Error', 'TypeError', 'RangeError'].includes(arg.callee.name)
  ) {
    return false;
  }
  const text = leadingErrorText(arg.arguments[0]);
  return typeof text === 'string' && text.startsWith('RTXTTHK1');
}

function enclosingTryStatement(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (
      current.type === 'TryStatement' &&
      current.block.range[0] <= node.range[0] &&
      current.block.range[1] >= node.range[1]
    ) {
      return current;
    }
    if (
      current.type === 'FunctionDeclaration' ||
      current.type === 'FunctionExpression' ||
      current.type === 'ArrowFunctionExpression'
    ) {
      return null;
    }
  }
  return null;
}

export function validateTextHookModule(source, file = TEXT_HOOK_MODULE) {
  let throwCount = 0;
  let decodeCount = 0;
  const messages = new Linter().verify(
    source,
    [
      {
        plugins: {
          boundary: {
            rules: {
              'text-hook-errors': {
                create(context) {
                  return {
                    ThrowStatement(node) {
                      throwCount++;
                      if (!isPrefixedErrorThrow(node)) {
                        context.report({
                          node,
                          message:
                            'Every throw in text-hook.mjs must construct an RTXTTHK1-prefixed Error/TypeError',
                        });
                      }
                    },
                    CallExpression(node) {
                      if (
                        node.callee.type !== 'MemberExpression' ||
                        propertyName(node.callee) !== 'decode'
                      ) {
                        return;
                      }
                      decodeCount++;
                      const tryStmt = enclosingTryStatement(node);
                      const catchBody = tryStmt?.handler?.body?.body ?? [];
                      if (!tryStmt || !catchBody.some((stmt) => isPrefixedErrorThrow(stmt))) {
                        context.report({
                          node,
                          message:
                            'TextDecoder.decode() in text-hook.mjs must be wrapped in try/catch throwing an RTXTTHK1-prefixed Error',
                        });
                      }
                    },
                  };
                },
              },
            },
          },
        },
        rules: { 'boundary/text-hook-errors': 'error' },
      },
    ],
    { filename: file },
  );
  if (messages.length) throw new Error(`${file}: ${messages[0].message}`);
  if (throwCount === 0 || decodeCount === 0) {
    throw new Error(
      `${file}: expected at least one ThrowStatement and TextDecoder.decode call (found throws=${throwCount}, decodes=${decodeCount})`,
    );
  }
}

export function validateTextSinkProvenance(source, file) {
  let resolveCalls = 0;
  const messages = new Linter().verify(
    source,
    [
      {
        plugins: {
          boundary: {
            rules: {
              'text-hook-provenance': {
                create(context) {
                  return {
                    CallExpression(node) {
                      if (node.callee.type !== 'MemberExpression') return;
                      const method = propertyName(node.callee);
                      if (method !== 'resolveText' && method !== 'resolveSpeaker') return;
                      resolveCalls++;
                      if (node.arguments.length < 2) {
                        context.report({
                          node,
                          message: `Production ${method}() call must forward provenance options as its second argument`,
                        });
                      }
                    },
                  };
                },
              },
            },
          },
        },
        rules: { 'boundary/text-hook-provenance': 'error' },
      },
    ],
    { filename: file },
  );
  if (messages.length) throw new Error(`${file}: ${messages[0].message}`);
  if (resolveCalls === 0) {
    throw new Error(`${file}: expected at least one production resolveText/resolveSpeaker call`);
  }
}

export async function checkTextHookBoundary(root) {
  validateTextHookModule(await readFile(resolve(root, TEXT_HOOK_MODULE), 'utf8'), TEXT_HOOK_MODULE);
  for (const file of PRODUCTION_TEXT_SINKS) {
    validateTextSinkProvenance(await readFile(resolve(root, file), 'utf8'), file);
  }
  console.log('TextHook boundary checked: RTXTTHK1 error prefixing and byId provenance wiring.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await checkTextHookBoundary(fileURLToPath(new URL('..', import.meta.url)));
}
