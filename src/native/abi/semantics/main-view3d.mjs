// SPDX-License-Identifier: MPL-2.0
// Legacy 3D scene view (kcTask3DView, kind 42) main-table semantics.
const handleParam = (name, description = `handle ${name}`) => ({
  name,
  description,
  type: { handleKind: 'unknown', kind: 'handle', ownership: 'unknown' },
});
const wordParam = (name, description = `word ${name}`) => ({
  name,
  description,
  type: { bits: 32, kind: 'bits' },
});
const u32Param = (name, description = `u32 ${name}`) => ({
  name,
  description,
  type: { bits: 32, kind: 'integer', signed: false },
});
const fmtParam = (name, description = `format* ${name}`) => ({
  name,
  description,
  type: {
    addressSpace: 'unknown',
    direction: 'unknown',
    kind: 'pointer',
    target: { encoding: 'unknown', kind: 'format-string' },
  },
});
const vmPtrParam = (name, description, direction = 'in') => ({
  name,
  description,
  type: {
    addressSpace: 'vm',
    direction,
    kind: 'pointer',
    target: { kind: 'unknown' },
  },
});

const voidSig = (parameters) => ({
  argumentWords: parameters.length,
  controlCodes: [2],
  parameters,
  result: { description: 'void', kind: 'void' },
  resultWritten: false,
  review: 'reviewed',
});
const u32Sig = (parameters) => ({
  argumentWords: parameters.length,
  controlCodes: [1],
  parameters,
  result: { bits: 32, description: 'u32', kind: 'integer', signed: false },
  resultWritten: true,
  review: 'reviewed',
});
const boolSig = (parameters) => ({
  argumentWords: parameters.length,
  controlCodes: [1],
  parameters,
  result: { description: 'bool', kind: 'boolean' },
  resultWritten: true,
  review: 'reviewed',
});

export const MAIN_VIEW3D_SEMANTICS = {
  543: {
    name: 'view3d.loadScene',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('modelName'), wordParam('priorityBits')]),
  },
  544: {
    name: 'view3d.attachModel',
    family: 'view3d',
    signature: voidSig([
      handleParam('task'),
      u32Param('flags'),
      fmtParam('targetNode'),
      fmtParam('modelName'),
    ]),
  },
  545: {
    name: 'view3d.deleteNode',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('nodeSpec')]),
  },
  546: {
    name: 'view3d.setLegacyMode',
    family: 'view3d',
    signature: voidSig([handleParam('task'), u32Param('mode')]),
  },
  547: {
    name: 'view3d.selectCamera',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('cameraName')]),
  },
  548: {
    name: 'view3d.setFlag',
    family: 'view3d',
    signature: voidSig([handleParam('task'), u32Param('flag')]),
  },
  550: {
    name: 'view3d.setVisible',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('nodeSpec'), u32Param('visible')]),
  },
  551: {
    name: 'view3d.getVisible',
    family: 'view3d',
    signature: u32Sig([handleParam('task'), fmtParam('nodeSpec')]),
  },
  552: {
    name: 'view3d.reparentNode',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('childSpec'), fmtParam('parentSpec')]),
  },
  553: {
    name: 'view3d.playAnimation',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('nodeSpec'), u32Param('durationTicks')]),
  },
  554: {
    name: 'view3d.getAnimationPlaying',
    family: 'view3d',
    signature: u32Sig([handleParam('task'), fmtParam('nodeSpec')]),
  },
  555: {
    name: 'view3d.getAnimationElapsed',
    family: 'view3d',
    signature: u32Sig([handleParam('task'), fmtParam('nodeSpec')]),
  },
  556: {
    name: 'view3d.seekAnimation',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('nodeSpec'), u32Param('offsetTicks')]),
  },
  559: {
    name: 'view3d.reparentNodeAlias',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('childSpec'), fmtParam('parentSpec')]),
  },
  560: {
    name: 'view3d.setNodeOffset',
    family: 'view3d',
    signature: voidSig([
      handleParam('task'),
      fmtParam('nodeSpec'),
      vmPtrParam('pos', 'float4* pos', 'in'),
      vmPtrParam('scale', 'float4* scale', 'in'),
      vmPtrParam('rotMatrix', 'float16* rotMatrix', 'in'),
    ]),
  },
  561: {
    name: 'view3d.setLegacyNodeOffset',
    family: 'view3d',
    signature: voidSig([
      handleParam('task'),
      fmtParam('nodeSpec'),
      vmPtrParam('pos', 'float4* pos', 'in'),
      vmPtrParam('scale', 'float4* scale', 'in'),
      vmPtrParam('rotMatrix', 'float16* rotMatrix', 'in'),
    ]),
  },
  562: {
    name: 'view3d.reparentNodeDirect',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('childSpec'), fmtParam('parentSpec')]),
  },
  563: {
    name: 'view3d.setGlobalTexture',
    family: 'view3d',
    signature: voidSig([handleParam('task'), u32Param('slotIndex'), fmtParam('textureName')]),
  },
  573: {
    name: 'view3d.clearGlobalTexture',
    family: 'view3d',
    signature: voidSig([handleParam('task'), u32Param('slotIndex')]),
  },
  574: {
    name: 'view3d.setShader',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('targetSpec'), fmtParam('shaderName')]),
  },
  575: {
    name: 'globalFile.writeOptionalTaskRecord',
    family: 'globalFile',
    signature: boolSig([
      {
        name: 'globalFile',
        description: 'handle globalFile',
        type: { handleKind: 'global-file', kind: 'handle', ownership: 'borrowed' },
      },
      u32Param('record', 'u32 record'),
      {
        name: 'task',
        description: 'nativeID task',
        type: { kind: 'object-id', objectKind: 'task' },
      },
    ]),
  },
  578: {
    name: 'view3d.setFog',
    family: 'view3d',
    signature: voidSig([
      handleParam('task'),
      wordParam('color'),
      u32Param('fogStart'),
      u32Param('fogEnd'),
    ]),
  },
  579: {
    name: 'view3d.setMaterialColor',
    family: 'view3d',
    signature: voidSig([handleParam('task'), fmtParam('materialName'), wordParam('color')]),
  },
  580: {
    name: 'view3d.getMaterialColor',
    family: 'view3d',
    signature: u32Sig([handleParam('task'), fmtParam('materialName')]),
  },
  581: {
    name: 'view3d.forceUpdate',
    family: 'view3d',
    signature: voidSig([handleParam('task')]),
  },
};
