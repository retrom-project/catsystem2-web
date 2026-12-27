// SPDX-License-Identifier: MPL-2.0
// Draw, texture, and graphics main-table semantics.
export const MAIN_RENDER_SEMANTICS = {
  256: {
    name: 'draw.initialize',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 width',
          name: 'width',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word height',
          name: 'height',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  257: {
    name: 'draw.addBitmap',
    family: 'draw',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'handle bitmap',
          name: 'bitmap',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word baseX',
          name: 'baseX',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word baseY',
          name: 'baseY',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word rotation',
          name: 'rotation',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word scaleX',
          name: 'scaleX',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word scaleY',
          name: 'scaleY',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'u32 alpha',
          name: 'alpha',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word visible',
          name: 'visible',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word transformMode',
          name: 'transformMode',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  258: {
    name: 'draw.remove',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  259: {
    name: 'draw.updateBitmap',
    family: 'draw',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'handle bitmap',
          name: 'bitmap',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word baseX',
          name: 'baseX',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word baseY',
          name: 'baseY',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word rotation',
          name: 'rotation',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word scaleX',
          name: 'scaleX',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word scaleY',
          name: 'scaleY',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'u32 alpha',
          name: 'alpha',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word visible',
          name: 'visible',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word transformMode',
          name: 'transformMode',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  260: {
    name: 'draw.setOutputOffset',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word output x offset',
          name: 'x',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word output y offset',
          name: 'y',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  261: {
    name: 'draw.bitmap',
    family: 'draw',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'borrowed Draw bitmap handle',
        kind: 'integer',
        signed: false,
      },
      resultWritten: true,
      review: 'declared',
    },
  },
  262: {
    name: 'draw.setRasterEnabled',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word raster enabled flag',
          name: 'enabled',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  263: {
    name: 'draw.setEntryShown',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word shown flag',
          name: 'shown',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  264: {
    name: 'draw.countEntries',
    family: 'draw',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: true,
      review: 'declared',
    },
  },
  339: {
    name: 'draw.setClip',
    family: 'draw',
    signature: {
      argumentWords: 6,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'i32 x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 width',
          name: 'width',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 height',
          name: 'height',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  340: {
    name: 'draw.render',
    family: 'draw',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  341: {
    name: 'draw.clear',
    family: 'draw',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  342: {
    name: 'draw.forceOutput',
    family: 'draw',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle surface',
          name: 'surface',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  429: {
    name: 'draw.loadLegacyAnimation',
    family: 'draw',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'format* animation',
          name: 'animation',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              encoding: 'unknown',
              kind: 'format-string',
            },
          },
        },
        {
          description: 'handle imageData',
          name: 'imageData',
          type: {
            handleKind: 'image-data',
            kind: 'handle',
            ownership: 'borrowed',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'reviewed',
    },
  },
  432: {
    name: 'draw.legacyAnimationBitmap',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'u32 frameIndex',
          name: 'frameIndex',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'borrowed legacy animation frame bitmap handle',
        kind: 'integer',
        signed: false,
      },
      resultWritten: true,
      review: 'reviewed',
    },
  },
  439: {
    name: 'draw.setLegacyAnimationEnabled',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word enabled',
          name: 'enabled',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'reviewed',
    },
  },
  455: {
    name: 'draw.copyBaseImage',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle surface',
          name: 'surface',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'handle bitmap',
          name: 'bitmap',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  462: {
    name: 'draw.getValue',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  463: {
    name: 'draw.setAuxiliary',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  464: {
    name: 'draw.refreshEntry',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  534: {
    name: 'draw.setDirty',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word dirty flag',
          name: 'dirty',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  541: {
    name: 'texture.releaseRectangle',
    family: 'texture',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'i32 x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 width',
          name: 'width',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 height',
          name: 'height',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  542: {
    name: 'texture.allocateMissingPages',
    family: 'texture',
    signature: {
      argumentWords: 0,
      controlCodes: [2],
      parameters: [],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  622: {
    name: 'draw.imageData',
    family: 'draw',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'handle imageData',
          name: 'imageData',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'f32 x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseX',
          name: 'baseX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseY',
          name: 'baseY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 rotation',
          name: 'rotation',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleX',
          name: 'scaleX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleY',
          name: 'scaleY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'word alpha',
          name: 'alpha',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word visible',
          name: 'visible',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word transformMode',
          name: 'transformMode',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  623: {
    name: 'draw.replaceImageData',
    family: 'draw',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'handle imageData',
          name: 'imageData',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'f32 x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseX',
          name: 'baseX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseY',
          name: 'baseY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 rotation',
          name: 'rotation',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleX',
          name: 'scaleX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleY',
          name: 'scaleY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'word alpha',
          name: 'alpha',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word visible',
          name: 'visible',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word transformMode',
          name: 'transformMode',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  624: {
    name: 'draw.loadAnimation',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'format* filename',
          name: 'filename',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              encoding: 'unknown',
              kind: 'format-string',
            },
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  625: {
    name: 'draw.animationEnabled',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word enabled',
          name: 'enabled',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  657: {
    name: 'draw.entryBitmap',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: true,
      review: 'declared',
    },
  },
  663: {
    name: 'draw.resizeRenderer',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID initialized Draw task',
          name: 'task',
          type: { kind: 'object-id', objectKind: 'Draw' },
        },
        {
          description: 'u32 width',
          name: 'width',
          type: { kind: 'integer', bits: 32, signed: false },
        },
        {
          description: 'u32 height',
          name: 'height',
          type: { kind: 'integer', bits: 32, signed: false },
        },
      ],
      result: { kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  703: {
    name: 'draw.loadRenderSources',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* manifest',
          name: 'manifest',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              encoding: 'unknown',
              kind: 'format-string',
            },
          },
        },
        {
          description: 'VMptr destination',
          name: 'destination',
          type: {
            addressSpace: 'vm',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'unknown',
            },
          },
        },
        {
          description: 'i32 initializationCount',
          name: 'initializationCount',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  704: {
    name: 'draw.releaseRenderSources',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr sources',
          name: 'sources',
          type: {
            addressSpace: 'vm',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'unknown',
            },
          },
        },
        {
          description: 'u32 count',
          name: 'count',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  706: {
    name: 'draw.retainedGeometry',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'nativePtr retainedSource',
          name: 'retainedSource',
          type: {
            addressSpace: 'native',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'unknown',
            },
          },
        },
        {
          description: 'VMptr metadata36',
          name: 'metadata36',
          type: {
            addressSpace: 'vm',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'unknown',
            },
          },
        },
      ],
      result: {
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  707: {
    name: 'draw.retainedSource',
    family: 'draw',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'nativePtr retainedSource',
          name: 'retainedSource',
          type: {
            addressSpace: 'native',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'unknown',
            },
          },
        },
        {
          description: 'f32 x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseX',
          name: 'baseX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseY',
          name: 'baseY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 rotation',
          name: 'rotation',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleX',
          name: 'scaleX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleY',
          name: 'scaleY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'word alpha',
          name: 'alpha',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word visible',
          name: 'visible',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word transformMode',
          name: 'transformMode',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  708: {
    name: 'draw.updateRetainedSource',
    family: 'draw',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'nativePtr retainedSource',
          name: 'retainedSource',
          type: {
            addressSpace: 'native',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'unknown',
            },
          },
        },
        {
          description: 'f32 x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseX',
          name: 'baseX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 baseY',
          name: 'baseY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 rotation',
          name: 'rotation',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleX',
          name: 'scaleX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 scaleY',
          name: 'scaleY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'word alpha',
          name: 'alpha',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word visible',
          name: 'visible',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word transformMode',
          name: 'transformMode',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  709: {
    name: 'draw.borrowRetainedFrame',
    family: 'draw',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'nativePtr retainedSource',
          name: 'retainedSource',
          type: {
            addressSpace: 'native',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'unknown',
            },
          },
        },
        {
          description: 'i32 ordinal',
          name: 'ordinal',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        addressSpace: 'native',
        description: 'nativePtr',
        direction: 'unknown',
        kind: 'pointer',
        target: {
          kind: 'unknown',
        },
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  862: {
    name: 'draw.setRectangle',
    family: 'draw',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word width',
          name: 'width',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word height',
          name: 'height',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  879: {
    name: 'draw.bindAnimationSound',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word soundBank',
          name: 'soundBank',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  880: {
    name: 'draw.setAnimationVariable',
    family: 'draw',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word key',
          name: 'key',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'u32 index',
          name: 'index',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  881: {
    name: 'draw.setAnimationSoundThreshold',
    family: 'draw',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'word entry',
          name: 'entry',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'u32 threshold',
          name: 'threshold',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  1065: {
    name: 'camera.reset',
    family: 'graphics',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'int taskID',
          name: 'taskID',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  1066: {
    name: 'plane.attachCamera',
    family: 'graphics',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'int taskID',
          name: 'taskID',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'int cameraTaskID',
          name: 'cameraTaskID',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  1067: {
    name: 'plane.detachCamera',
    family: 'graphics',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'int taskID',
          name: 'taskID',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  1068: {
    name: 'particle.attachCamera',
    family: 'graphics',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'int taskID',
          name: 'taskID',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'int cameraTaskID',
          name: 'cameraTaskID',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  1069: {
    name: 'particle.detachCamera',
    family: 'graphics',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'int taskID',
          name: 'taskID',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
};
