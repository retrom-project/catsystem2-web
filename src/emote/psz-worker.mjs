// SPDX-License-Identifier: MPL-2.0
import { inflate } from '../binary.mjs';
import { PSB } from '../formats/psb.mjs';
import { EmoteDocument } from './document.mjs';

const BUDGET = 128 * 1024 * 1024;

function buildAtlases(expanded, psbKey = null) {
  const document = new EmoteDocument(new PSB(expanded, { allowUnverifiedVersion: true, psbKey }));
  if (!document.sources.size) return null;
  const atlases = [];
  let usedBytes = expanded.length;
  for (const [name, source] of document.sources) {
    const data = source?.texture;
    if (
      data?.type !== 'RGBA8' ||
      (data.compress && data.compress !== 'RL') ||
      !Number.isInteger(data.pixel?.resource)
    )
      continue;
    const width = data.truncated_width ?? data.width,
      height = data.truncated_height ?? data.height;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
      continue;
    const bytes = width * height * 4;
    if (usedBytes + bytes > BUDGET) break;
    usedBytes += bytes;
    atlases.push({
      name,
      resource: data.pixel.resource,
      storedWidth: data.width,
      storedHeight: data.height,
      compress: data.compress ?? null,
      texture: document.texture(name),
    });
  }
  return atlases.length ? atlases : null;
}

self.onmessage = async ({ data }) => {
  if (data === 'ready') {
    self.postMessage('ready');
    return;
  }
  try {
    const { bytes, length, psbKey = null } = data;
    const expanded = await inflate(bytes, length, BUDGET);
    let atlases = null;
    try {
      atlases = buildAtlases(expanded, psbKey);
    } catch {
      // A texture error belongs to the real texture request. The PSZ is ready.
    }
    const transfer = [expanded.buffer];
    if (atlases) {
      for (const atlas of atlases) transfer.push(atlas.texture.rgba.buffer);
    }
    const atlas = atlases?.length === 1 ? atlases[0] : null;
    self.postMessage({ expanded, atlases, atlas }, transfer);
  } catch {
    self.postMessage(null);
  }
};
