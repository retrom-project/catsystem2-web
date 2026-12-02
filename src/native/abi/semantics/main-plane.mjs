// SPDX-License-Identifier: MPL-2.0
// Plane, view, and input main-table semantics.
export const MAIN_PLANE_SEMANTICS = {
  8: {
    name: 'view.dimensions',
    family: 'view',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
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
  12: {
    name: 'view.setCameraNear',
    family: 'view',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'f32 distance',
          name: 'distance',
          type: {
            bits: 32,
            kind: 'float',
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
  78: {
    name: 'plane.texturedRectangle',
    family: 'plane',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 native task ID (zero skips delivery)',
          name: 'target',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'f32 width',
          name: 'width',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 height',
          name: 'height',
          type: {
            bits: 32,
            kind: 'float',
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
  79: {
    name: 'plane.createColoredRectangle',
    family: 'plane',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 native task ID (zero skips delivery)',
          name: 'target',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'f32 width',
          name: 'width',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 height',
          name: 'height',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'ARGB color word',
          name: 'argb',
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
  80: {
    name: 'plane.releaseBitmap',
    family: 'plane',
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
  81: {
    name: 'plane.loadKX2',
    family: 'plane',
    signature: {
      argumentWords: 2,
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
  82: {
    name: 'plane.loadColoredKX2',
    family: 'plane',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'native Plane task ID',
          name: 'target',
          type: { kind: 'object-id', objectKind: 'plane' },
        },
        {
          description: 'NUL-terminated CP932 model filename format',
          name: 'filename',
          type: {
            addressSpace: 'vm',
            direction: 'in',
            kind: 'pointer',
            target: { encoding: 'CP932', kind: 'format-string' },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  83: {
    name: 'plane.resetBase',
    family: 'plane',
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
  84: {
    name: 'plane.setPosition',
    family: 'plane',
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
          description: 'f32 z',
          name: 'z',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'u32 coordinateMode',
          name: 'coordinateMode',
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
  85: {
    name: 'plane.setBaseXY',
    family: 'plane',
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
          description: 'u32 geometryOrTexture',
          name: 'geometryOrTexture',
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
  86: {
    name: 'plane.getBaseXY',
    family: 'plane',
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
        {
          description: 'u32 geometryOrTexture',
          name: 'geometryOrTexture',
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
  87: {
    name: 'plane.getPositionXYZ',
    family: 'plane',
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
        {
          description: 'VMptr z',
          name: 'z',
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
          description: 'u32 coordinateMode',
          name: 'coordinateMode',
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
  88: {
    name: 'plane.setPriority',
    family: 'plane',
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
          description: 'f32 z',
          name: 'z',
          type: {
            bits: 32,
            kind: 'float',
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
  89: {
    name: 'plane.priority',
    family: 'plane',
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
        description: 'f32',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  90: {
    name: 'plane.inheritPosition',
    family: 'plane',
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
          description: 'f32 xOffset',
          name: 'xOffset',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 yOffset',
          name: 'yOffset',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 zOffset',
          name: 'zOffset',
          type: {
            bits: 32,
            kind: 'float',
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
  91: {
    name: 'plane.stopInheritingPosition',
    family: 'plane',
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
  92: {
    name: 'plane.setVisible',
    family: 'plane',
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
          description: 'word visible',
          name: 'visible',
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
  93: {
    name: 'plane.setRotation',
    family: 'plane',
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
          description: 'f32 z',
          name: 'z',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'u32 coordinateMode',
          name: 'coordinateMode',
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
  94: {
    name: 'plane.setAlpha',
    family: 'plane',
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
          description: 'u32 alpha',
          name: 'alpha',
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
  95: {
    name: 'plane.registerGraphInput',
    family: 'plane',
    signature: {
      argumentWords: 2,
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
          description: 'word flags',
          name: 'flags',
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
  96: {
    name: 'plane.configureButton',
    family: 'plane',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'native Plane task ID',
          name: 'target',
          type: { kind: 'object-id', objectKind: 'plane' },
        },
        {
          description: 'button and initial Input flags',
          name: 'flags',
          type: { kind: 'bits', bits: 32 },
        },
        {
          description: 'four enabled/signed-X/signed-Y rows, 48 bytes',
          name: 'states',
          type: {
            addressSpace: 'vm',
            direction: 'in',
            kind: 'pointer',
            target: { kind: 'record', name: 'Plane button states' },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  97: {
    name: 'plane.selectButtonState',
    family: 'plane',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'native Plane task ID',
          name: 'target',
          type: { kind: 'object-id', objectKind: 'plane' },
        },
        {
          description: 'low 16 bits select the state, high bit blocks the button',
          name: 'selection',
          type: { kind: 'bits', bits: 32 },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  98: {
    name: 'plane.buttonState',
    family: 'plane',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'native Plane task ID',
          name: 'target',
          type: { kind: 'object-id', objectKind: 'plane' },
        },
      ],
      result: {
        description: 'button state with the blocked flag in bit 31',
        kind: 'bits',
        bits: 32,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  99: {
    name: 'plane.clear',
    family: 'plane',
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
  100: {
    name: 'plane.setColor',
    family: 'plane',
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
          description: 'word colorARGB',
          name: 'colorARGB',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word override',
          name: 'override',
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
  101: {
    name: 'plane.setScale',
    family: 'plane',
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
          description: 'f32 z',
          name: 'z',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'u32 coordinateMode',
          name: 'coordinateMode',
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
  102: {
    name: 'plane.setImageSelector',
    family: 'plane',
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
          description: 'word selector',
          name: 'selector',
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
  103: {
    name: 'plane.setAttribute',
    family: 'plane',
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
          description: 'word flags',
          name: 'flags',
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
  104: {
    name: 'plane.bindInputRegion',
    family: 'plane',
    signature: {
      argumentWords: 7,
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
          description: 'word priority',
          name: 'priority',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word retained binding data',
          name: 'bindingWord',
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
  105: {
    name: 'plane.setInputEnabled',
    family: 'plane',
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
      review: 'declared',
    },
  },
  106: {
    name: 'plane.setInputActive',
    family: 'plane',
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
          description: 'word active',
          name: 'active',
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
  107: {
    name: 'input.activeWord',
    family: 'input',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'word owner',
          name: 'owner',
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
  108: {
    name: 'plane.setInputReturn',
    family: 'plane',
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
          description: '32-bit return word',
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
  109: {
    name: 'plane.flags',
    family: 'plane',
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
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  110: {
    name: 'plane.setFlags',
    family: 'plane',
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
          description: 'word flags',
          name: 'flags',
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
  144: {
    name: 'input.register',
    family: 'input',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'word sender',
          name: 'sender',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'i32 priority',
          name: 'priority',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'VMptr rectangle',
          name: 'rectangle',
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
  145: {
    name: 'input.unregisterCurrentTask',
    family: 'input',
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
  146: {
    name: 'input.setPriority',
    family: 'input',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle owner',
          name: 'owner',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 priority',
          name: 'priority',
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
  147: {
    name: 'input.setRectangle',
    family: 'input',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle owner',
          name: 'owner',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr rectangle',
          name: 'rectangle',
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
  148: {
    name: 'input.setMask',
    family: 'input',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle owner',
          name: 'owner',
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
  149: {
    name: 'input.cursorPosition',
    family: 'input',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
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
  150: {
    name: 'input.warpCursor',
    family: 'input',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'u16 x',
          name: 'x',
          type: {
            bits: 16,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u16 y',
          name: 'y',
          type: {
            bits: 16,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 frames',
          name: 'frames',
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
  151: {
    name: 'input.beginText',
    family: 'input',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'char* initial',
          name: 'initial',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 8,
              encoding: 'unknown',
              kind: 'character',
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
  152: {
    name: 'input.textStatus',
    family: 'input',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  153: {
    name: 'input.textValue',
    family: 'input',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'char* destination',
          name: 'destination',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 8,
              encoding: 'unknown',
              kind: 'character',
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
  154: {
    name: 'input.setCursorAutoHide',
    family: 'input',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word enabled',
          name: 'enabled',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'u32 timeAt60Hz',
          name: 'timeAt60Hz',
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
  285: {
    name: 'input.keySources',
    family: 'input',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 keyIndex',
          name: 'keyIndex',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  286: {
    name: 'input.refreshRegions',
    family: 'input',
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
  346: {
    name: 'plane.sendKX3Path',
    family: 'plane',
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
        {
          description: 'word wParam',
          name: 'wParam',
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
  394: {
    name: 'input.captureBitmapMask',
    family: 'input',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'taskID target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'handle bitmapOrNull',
          name: 'bitmapOrNull',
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
  395: {
    name: 'input.setCursorImage',
    family: 'input',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr CP932Filename',
          name: 'CP932Filename',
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
          description: 'u16 hotspotX',
          name: 'hotspotX',
          type: {
            bits: 16,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u16 hotspotY',
          name: 'hotspotY',
          type: {
            bits: 16,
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
  396: {
    name: 'input.cursorVisible',
    family: 'input',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  398: {
    name: 'plane.configureTrail',
    family: 'plane',
    signature: {
      argumentWords: 12,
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
          description: 'i32 samples',
          name: 'samples',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 interval',
          name: 'interval',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'f32 offsetX',
          name: 'offsetX',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 offsetY',
          name: 'offsetY',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 offsetZ',
          name: 'offsetZ',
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
          description: 'f32 scaleZ',
          name: 'scaleZ',
          type: {
            bits: 32,
            kind: 'float',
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
        {
          description: 'word depth',
          name: 'depth',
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
  399: {
    name: 'plane.pushTrailSample',
    family: 'plane',
    signature: {
      argumentWords: 7,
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
          description: 'VMptr vector1',
          name: 'vector1',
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
          description: 'VMptr vector2',
          name: 'vector2',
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
          description: 'VMptr vector3',
          name: 'vector3',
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
          description: 'VMptr matrix4',
          name: 'matrix4',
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
          description: 'word state',
          name: 'state',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word attributes',
          name: 'attributes',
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
  401: {
    name: 'input.setCursorEnabled',
    family: 'input',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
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
  403: {
    name: 'input.setKeyEnabled',
    family: 'input',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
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
  404: {
    name: 'input.enableAllKeys',
    family: 'input',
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
  433: {
    name: 'plane.makeTiled',
    family: 'plane',
    signature: {
      argumentWords: 5,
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
          description: 'f32 tileWidth',
          name: 'tileWidth',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 tileHeight',
          name: 'tileHeight',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'i32 columns',
          name: 'columns',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 rows',
          name: 'rows',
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
  466: {
    name: 'plane.setCoordinateMode',
    family: 'plane',
    signature: {
      argumentWords: 2,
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
  467: {
    name: 'plane.loadDividedMesh',
    family: 'plane',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          name: 'target',
          description: 'nativeID target',
          type: { kind: 'object-id', objectKind: 'plane' },
        },
        {
          name: 'records',
          description: '64-byte divided mesh records',
          type: {
            kind: 'pointer',
            addressSpace: 'vm',
            direction: 'in',
            target: { kind: 'unknown' },
          },
        },
        {
          name: 'count',
          description: 'i32 number of input records',
          type: { kind: 'integer', signed: true, bits: 32 },
        },
      ],
      result: { kind: 'void' },
      resultWritten: false,
      review: 'reviewed',
    },
  },
  739: {
    name: 'view.borderOffset',
    family: 'view',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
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
  740: {
    name: 'view.fullPositionCoordinates',
    family: 'view',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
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
  787: {
    name: 'view.drawingRectangle',
    family: 'view',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr first',
          name: 'first',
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
          description: 'VMptr second',
          name: 'second',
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
          description: 'VMptr third',
          name: 'third',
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
          description: 'VMptr fourth',
          name: 'fourth',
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
  848: {
    name: 'plane.setInputHoverEnabled',
    family: 'plane',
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
      review: 'declared',
    },
  },
  849: {
    name: 'plane.setInputDragEnabled',
    family: 'plane',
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
      review: 'declared',
    },
  },
  937: {
    name: 'input.resetWheel',
    family: 'input',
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
};
