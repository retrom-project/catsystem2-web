// SPDX-License-Identifier: MPL-2.0
// Scalar math, RNG, vector/matrix geometry, rectangle, and graph main-table semantics.
export const MAIN_MATH_SEMANTICS = {
  33: {
    name: 'random.integer',
    family: 'random',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'u32',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  34: {
    name: 'random.float',
    family: 'random',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'f32',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  50: {
    name: 'math.sin',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 radians',
          name: 'radians',
          type: {
            bits: 32,
            kind: 'float',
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
  51: {
    name: 'math.cos',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 radians',
          name: 'radians',
          type: {
            bits: 32,
            kind: 'float',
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
  52: {
    name: 'math.tan',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 radians',
          name: 'radians',
          type: {
            bits: 32,
            kind: 'float',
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
  53: {
    name: 'math.asin',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  54: {
    name: 'math.acos',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  55: {
    name: 'math.atan',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  56: {
    name: 'math.ceil',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  57: {
    name: 'math.abs',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  58: {
    name: 'math.floor',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  59: {
    name: 'math.fmod',
    family: 'math',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 numerator',
          name: 'numerator',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 denominator',
          name: 'denominator',
          type: {
            bits: 32,
            kind: 'float',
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
  60: {
    name: 'math.sqrt',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  61: {
    name: 'math.pow',
    family: 'math',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 power',
          name: 'power',
          type: {
            bits: 32,
            kind: 'float',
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
  62: {
    name: 'math.degreeToRadian',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 degrees',
          name: 'degrees',
          type: {
            bits: 32,
            kind: 'float',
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
  63: {
    name: 'math.radianToDegree',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 radians',
          name: 'radians',
          type: {
            bits: 32,
            kind: 'float',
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
  64: {
    name: 'math.integerAbs',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'i32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'u32',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  204: {
    name: 'matrix.rotateXYZ',
    family: 'matrix',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr matrixOrGlobal',
          name: 'matrixOrGlobal',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  205: {
    name: 'matrix.translate',
    family: 'matrix',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr matrixOrGlobal',
          name: 'matrixOrGlobal',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  206: {
    name: 'matrix.scale',
    family: 'matrix',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr matrixOrGlobal',
          name: 'matrixOrGlobal',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  207: {
    name: 'matrix.identity',
    family: 'matrix',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr matrixOrGlobal',
          name: 'matrixOrGlobal',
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
  214: {
    name: 'rectangle.clear',
    family: 'rectangle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  215: {
    name: 'rectangle.union',
    family: 'rectangle',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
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
          description: 'VMptr source',
          name: 'source',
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
  216: {
    name: 'rectangle.unionBitmap',
    family: 'rectangle',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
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
          description: 'handle nullableBitmap',
          name: 'nullableBitmap',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  217: {
    name: 'rectangle.isEmpty',
    family: 'rectangle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  218: {
    name: 'rectangle.intersect',
    family: 'rectangle',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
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
          description: 'i32 left',
          name: 'left',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 top',
          name: 'top',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 right',
          name: 'right',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 bottom',
          name: 'bottom',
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
  318: {
    name: 'math.linearInterpolate',
    family: 'math',
    signature: {
      argumentWords: 5,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 areaMin',
          name: 'areaMin',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 areaMax',
          name: 'areaMax',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 inputMin',
          name: 'inputMin',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 inputMax',
          name: 'inputMax',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  319: {
    name: 'math.roundInteger',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  320: {
    name: 'math.prepareSpline',
    family: 'math',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'fiveFloatRecord* records',
          name: 'records',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'fiveFloatRecord',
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
  321: {
    name: 'math.triangleWave',
    family: 'math',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 phase',
          name: 'phase',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 period',
          name: 'period',
          type: {
            bits: 32,
            kind: 'float',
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
  343: {
    name: 'graph.size',
    family: 'graph',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task id',
          name: 'id',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  344: {
    name: 'graph.matrix',
    family: 'graph',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task id',
          name: 'id',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'VMptr matrix',
          name: 'matrix',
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
          description: 'word textureTransform',
          name: 'textureTransform',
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
  345: {
    name: 'graph.bounds',
    family: 'graph',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'task id',
          name: 'id',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'VMptr minX',
          name: 'minX',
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
          description: 'VMptr minY',
          name: 'minY',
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
          description: 'VMptr maxX',
          name: 'maxX',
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
          description: 'VMptr maxY',
          name: 'maxY',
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
  350: {
    name: 'matrix.inverse',
    family: 'matrix',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr nullableMatrix4',
          name: 'nullableMatrix4',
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
  351: {
    name: 'matrix.copy',
    family: 'matrix',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr destinationMatrix4',
          name: 'destinationMatrix4',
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
          description: 'VMptr sourceMatrix4',
          name: 'sourceMatrix4',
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
  352: {
    name: 'vector4.normalize',
    family: 'vector4',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr inOut',
          name: 'inOut',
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
  353: {
    name: 'vector4.add',
    family: 'vector4',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr inOut',
          name: 'inOut',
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
          description: 'VMptr right',
          name: 'right',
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
  354: {
    name: 'vector4.subtract',
    family: 'vector4',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr inOut',
          name: 'inOut',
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
          description: 'VMptr right',
          name: 'right',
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
  355: {
    name: 'vector4.length',
    family: 'vector4',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'VMptr vector',
          name: 'vector',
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
        bits: 32,
        description: 'f32',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  356: {
    name: 'vector4.lengthSquared',
    family: 'vector4',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'VMptr vector',
          name: 'vector',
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
        bits: 32,
        description: 'f32',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  357: {
    name: 'vector4.scale',
    family: 'vector4',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr inOut',
          name: 'inOut',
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
          description: 'VMptr scaleFloat',
          name: 'scaleFloat',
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
  358: {
    name: 'vector4.transform',
    family: 'vector4',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr inOut',
          name: 'inOut',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  397: {
    name: 'math.atan2',
    family: 'math',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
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
  402: {
    name: 'graph.blend',
    family: 'graph',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task id',
          name: 'id',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  461: {
    name: 'math.log10',
    family: 'math',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 value',
          name: 'value',
          type: {
            bits: 32,
            kind: 'float',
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
  662: {
    name: 'matrix.setYawPitchRoll',
    family: 'matrix',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr matrix4 destination',
          name: 'destination',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: { kind: 'record', name: 'matrix4' },
          },
        },
        ...['yaw', 'pitch', 'roll'].map((name) => ({
          description: `f32 ${name}`,
          name,
          type: { bits: 32, kind: 'float' },
        })),
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  874: {
    name: 'math.packWords',
    family: 'math',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'word low',
          name: 'low',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word high',
          name: 'high',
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
  875: {
    name: 'math.unpackWords',
    family: 'math',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'word packed',
          name: 'packed',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'VMptr lowSigned',
          name: 'lowSigned',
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
          description: 'VMptr highSigned',
          name: 'highSigned',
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
};
