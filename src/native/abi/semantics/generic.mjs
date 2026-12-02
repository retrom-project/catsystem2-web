// SPDX-License-Identifier: MPL-2.0
// Reviewed generic-table semantics.
export const GENERIC_SEMANTICS = {
  0: {
    name: 'debug.print',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'format* text',
          name: 'text',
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
  1: {
    name: 'math.sin',
    family: 'motion',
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
  2: {
    name: 'math.cos',
    family: 'motion',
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
  3: {
    name: 'math.tan',
    family: 'motion',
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
  4: {
    name: 'math.asin',
    family: 'motion',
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
  5: {
    name: 'math.acos',
    family: 'motion',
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
  6: {
    name: 'math.atan',
    family: 'motion',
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
  7: {
    name: 'math.atan2',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 first',
          name: 'first',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 second',
          name: 'second',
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
  8: {
    name: 'math.ceil',
    family: 'motion',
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
  9: {
    name: 'math.abs',
    family: 'motion',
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
  10: {
    name: 'math.floor',
    family: 'motion',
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
  11: {
    name: 'math.fmod',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 first',
          name: 'first',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 second',
          name: 'second',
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
  12: {
    name: 'math.sqrt',
    family: 'motion',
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
  13: {
    name: 'math.pow',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'f32 first',
          name: 'first',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 second',
          name: 'second',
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
  14: {
    name: 'math.degreeToRadian',
    family: 'motion',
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
  15: {
    name: 'math.radianToDegree',
    family: 'motion',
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
  16: {
    name: 'math.integerAbs',
    family: 'motion',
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
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  17: {
    name: 'math.roundInteger',
    family: 'motion',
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
  18: {
    name: 'vector.rotateX',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'f32* x',
          name: 'x',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* y',
          name: 'y',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* z',
          name: 'z',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  19: {
    name: 'vector.rotateY',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'f32* x',
          name: 'x',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* y',
          name: 'y',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* z',
          name: 'z',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  20: {
    name: 'vector.rotateZ',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'f32* x',
          name: 'x',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* y',
          name: 'y',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* z',
          name: 'z',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  21: {
    name: 'vector.translate',
    family: 'motion',
    signature: {
      argumentWords: 6,
      controlCodes: [2],
      parameters: [
        {
          description: 'f32* x',
          name: 'x',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* y',
          name: 'y',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* z',
          name: 'z',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32 dx',
          name: 'dx',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 dy',
          name: 'dy',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 dz',
          name: 'dz',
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
  22: {
    name: 'vector.scale',
    family: 'motion',
    signature: {
      argumentWords: 6,
      controlCodes: [2],
      parameters: [
        {
          description: 'f32* x',
          name: 'x',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* y',
          name: 'y',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32* z',
          name: 'z',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
            },
          },
        },
        {
          description: 'f32 sx',
          name: 'sx',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 sy',
          name: 'sy',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 sz',
          name: 'sz',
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
  23: {
    name: 'matrix.rotateXYZ',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  24: {
    name: 'matrix.translate',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  25: {
    name: 'matrix.scale',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  26: {
    name: 'matrix.identity',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  27: {
    name: 'matrix.inverse',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  28: {
    name: 'matrix.copy',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* destination',
          name: 'destination',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
            },
          },
        },
        {
          description: 'matrix4* source',
          name: 'source',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  29: {
    name: 'matrix.multiply',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
            },
          },
        },
        {
          description: 'matrix4* right',
          name: 'right',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  30: {
    name: 'matrix.subtract',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
            },
          },
        },
        {
          description: 'matrix4* right',
          name: 'right',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  31: {
    name: 'vector4.normalize',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'vector4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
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
  32: {
    name: 'vector4.add',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'vector4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
            },
          },
        },
        {
          description: 'vector4* right',
          name: 'right',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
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
  33: {
    name: 'vector4.subtract',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'vector4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
            },
          },
        },
        {
          description: 'vector4* right',
          name: 'right',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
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
  34: {
    name: 'vector4.length',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'vector4* value',
          name: 'value',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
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
  35: {
    name: 'vector4.lengthSquared',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'vector4* value',
          name: 'value',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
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
  36: {
    name: 'vector4.scale',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'vector4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
            },
          },
        },
        {
          description: 'f32* scale',
          name: 'scale',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'float',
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
  37: {
    name: 'vector4.transform',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'vector4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector4',
            },
          },
        },
        {
          description: 'matrix4* matrix',
          name: 'matrix',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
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
  38: {
    name: 'motion.exit',
    family: 'motion',
    signature: {
      argumentWords: 0,
      controlCodes: [4],
      parameters: [],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  39: {
    name: 'random.integer',
    family: 'motion',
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
  40: {
    name: 'random.float',
    family: 'motion',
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
  41: {
    name: 'math.linearInterpolate',
    family: 'motion',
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
  42: {
    name: 'math.triangleWave',
    family: 'motion',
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
  43: {
    name: 'matrix.rotateYawPitchRoll',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
            },
          },
        },
        {
          description: 'f32 yaw',
          name: 'yaw',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 pitch',
          name: 'pitch',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 roll',
          name: 'roll',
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
  44: {
    name: 'matrix.rotateRelative',
    family: 'motion',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'matrix4* inOut',
          name: 'inOut',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
            },
          },
        },
        {
          description: 'matrix4* reference',
          name: 'reference',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'matrix4',
            },
          },
        },
        {
          description: 'vector3* radians',
          name: 'radians',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vector3',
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
