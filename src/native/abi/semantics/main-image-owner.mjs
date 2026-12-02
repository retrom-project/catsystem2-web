// SPDX-License-Identifier: MPL-2.0
// Image-owner main-table semantics.
export const MAIN_IMAGE_OWNER_SEMANTICS = {
  710: {
    name: 'imageOwner.load',
    family: 'imageOwner',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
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
        description: 'handle',
        handleKind: 'unknown',
        kind: 'handle',
        ownership: 'unknown',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  711: {
    name: 'imageOwner.release',
    family: 'imageOwner',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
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
  712: {
    name: 'imageOwner.size',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr width',
          name: 'width',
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
          description: 'VMptr height',
          name: 'height',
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  713: {
    name: 'imageOwner.scaleRGB',
    family: 'imageOwner',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word blue',
          name: 'blue',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word green',
          name: 'green',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word red',
          name: 'red',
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
  714: {
    name: 'imageOwner.canvasSize',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr width',
          name: 'width',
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
          description: 'VMptr height',
          name: 'height',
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  715: {
    name: 'imageOwner.offset',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr x',
          name: 'x',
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
          description: 'VMptr y',
          name: 'y',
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  716: {
    name: 'imageOwner.multiplyColor',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word ARGB',
          name: 'ARGB',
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
  717: {
    name: 'imageOwner.base',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr x',
          name: 'x',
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
          description: 'VMptr y',
          name: 'y',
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
  718: {
    name: 'imageOwner.setCanvasSize',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  719: {
    name: 'imageOwner.setOffset',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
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
      ],
      result: {
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  720: {
    name: 'imageOwner.setBase',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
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
      ],
      result: {
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  721: {
    name: 'imageOwner.hasAlpha',
    family: 'imageOwner',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  722: {
    name: 'imageOwner.setAlphaHint',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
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
      review: 'declared',
    },
  },
  723: {
    name: 'imageOwner.rotate',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 degrees',
          name: 'degrees',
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
  724: {
    name: 'imageOwner.attribute',
    family: 'imageOwner',
    signature: {
      argumentWords: 7,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u16 index',
          name: 'index',
          type: {
            bits: 16,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'VMptr a',
          name: 'a',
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
          description: 'VMptr b',
          name: 'b',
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
          description: 'VMptr c',
          name: 'c',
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
          description: 'VMptr d',
          name: 'd',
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
          description: 'VMptr e',
          name: 'e',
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
  725: {
    name: 'imageOwner.copyAttributes',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle destination',
          name: 'destination',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'handle source',
          name: 'source',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  726: {
    name: 'imageOwner.blur',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 radiusX',
          name: 'radiusX',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 radiusY',
          name: 'radiusY',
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
  727: {
    name: 'imageOwner.flip',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word horizontal',
          name: 'horizontal',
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
  728: {
    name: 'imageOwner.setMask',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word mask',
          name: 'mask',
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
  729: {
    name: 'imageOwner.scaleAlpha',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word percent',
          name: 'percent',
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
  730: {
    name: 'imageOwner.resize',
    family: 'imageOwner',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 canvasWidth',
          name: 'canvasWidth',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 canvasHeight',
          name: 'canvasHeight',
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
  731: {
    name: 'imageOwner.draw',
    family: 'imageOwner',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID surface',
          name: 'surface',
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
          description: 'handle image',
          name: 'image',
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
          description: 'f32 angle',
          name: 'angle',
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
          description: 'word display',
          name: 'display',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word mode',
          name: 'mode',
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
  732: {
    name: 'imageOwner.replaceDraw',
    family: 'imageOwner',
    signature: {
      argumentWords: 13,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID surface',
          name: 'surface',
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
          description: 'handle image',
          name: 'image',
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
          description: 'f32 angle',
          name: 'angle',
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
          description: 'word display',
          name: 'display',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word mode',
          name: 'mode',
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
  733: {
    name: 'imageOwner.create',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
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
          description: 'u32 height',
          name: 'height',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        description: 'handle',
        handleKind: 'unknown',
        kind: 'handle',
        ownership: 'unknown',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  734: {
    name: 'imageOwner.blendRect',
    family: 'imageOwner',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle readSource',
          name: 'readSource',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
        {
          description: 'handle writeDestination',
          name: 'writeDestination',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 sourceX',
          name: 'sourceX',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 sourceY',
          name: 'sourceY',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 sourceWidth',
          name: 'sourceWidth',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 sourceHeight',
          name: 'sourceHeight',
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
  735: {
    name: 'imageOwner.copyRect',
    family: 'imageOwner',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle readSource',
          name: 'readSource',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
        {
          description: 'handle writeDestination',
          name: 'writeDestination',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 sourceX',
          name: 'sourceX',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 sourceY',
          name: 'sourceY',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 sourceWidth',
          name: 'sourceWidth',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 sourceHeight',
          name: 'sourceHeight',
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
  736: {
    name: 'imageOwner.fill',
    family: 'imageOwner',
    signature: {
      argumentWords: 6,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle nullableImage',
          name: 'nullableImage',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
        {
          description: 'word ARGB',
          name: 'ARGB',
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
  737: {
    name: 'imageOwner.colorMode',
    family: 'imageOwner',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle image',
          name: 'image',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word mode',
          name: 'mode',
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
};
