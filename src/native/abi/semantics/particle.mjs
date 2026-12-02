// SPDX-License-Identifier: MPL-2.0
// Reviewed particle-v1 and particle-v2 semantics. Slots 0..43 are identical between both tables.
export const PARTICLE_V1_SEMANTICS = {
  0: {
    name: 'DbgMessage',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'char* mes',
          name: 'mes',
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
  1: {
    name: 'GetFrame',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'dword',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  2: {
    name: 'GetBeforeFrame',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'dword',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  3: {
    name: 'CalcFrame',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'dword frame',
          name: 'frame',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'dword',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  4: {
    name: 'GetFps',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'dword',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  5: {
    name: 'GetScreenSize',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'dword* x',
          name: 'x',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'dword* y',
          name: 'y',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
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
  6: {
    name: 'sin',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  7: {
    name: 'cos',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  8: {
    name: 'tan',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  9: {
    name: 'asin',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  10: {
    name: 'acos',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  11: {
    name: 'atan',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  12: {
    name: 'atan2',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'float x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  13: {
    name: 'ceil',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  14: {
    name: 'fabs',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  15: {
    name: 'floor',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  16: {
    name: 'fmod',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'float a',
          name: 'a',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float b',
          name: 'b',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  17: {
    name: 'sqrt',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  18: {
    name: 'pow',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'float a',
          name: 'a',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float b',
          name: 'b',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  19: {
    name: 'Deg2Rad',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float d',
          name: 'd',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  20: {
    name: 'Rad2Deg',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  21: {
    name: 'abs',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'long r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'long',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  22: {
    name: 'rotate_x',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* v',
          name: 'v',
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
          description: 'float r',
          name: 'r',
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
    name: 'rotate_y',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* v',
          name: 'v',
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
          description: 'float r',
          name: 'r',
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
    name: 'rotate_z',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* v',
          name: 'v',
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
          description: 'float r',
          name: 'r',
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
    name: 'trans',
    family: 'particle',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* v',
          name: 'v',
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
          description: 'float x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float z',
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
    name: 'scale',
    family: 'particle',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* v',
          name: 'v',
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
          description: 'float x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float z',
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
  27: {
    name: 'SetPos',
    family: 'particle',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'float x',
          name: 'x',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float y',
          name: 'y',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float z',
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
  28: {
    name: 'GetPos',
    family: 'particle',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* x',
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
          description: 'float* y',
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
          description: 'float* z',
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
    name: 'SetTex',
    family: 'particle',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'long x1',
          name: 'x1',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'long y1',
          name: 'y1',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'long x2',
          name: 'x2',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'long y2',
          name: 'y2',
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
  30: {
    name: 'GetBox',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* v',
          name: 'v',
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
  31: {
    name: 'SetBox',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* v',
          name: 'v',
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
  32: {
    name: 'exit',
    family: 'particle',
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
  33: {
    name: 'rand',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'dword',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  34: {
    name: 'frand',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  35: {
    name: 'GetReg',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* reg',
          name: 'reg',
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
  36: {
    name: 'GetNow',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'dword',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  37: {
    name: 'GetDistance',
    family: 'particle',
    signature: {
      argumentWords: 6,
      controlCodes: [1],
      parameters: [
        {
          description: 'float x1',
          name: 'x1',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float y1',
          name: 'y1',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float z1',
          name: 'z1',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float x2',
          name: 'x2',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float y2',
          name: 'y2',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float z2',
          name: 'z2',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  38: {
    name: 'ParsScreen',
    family: 'particle',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'float z',
          name: 'z',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float* x1',
          name: 'x1',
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
          description: 'float* y1',
          name: 'y1',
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
          description: 'float* x2',
          name: 'x2',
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
          description: 'float* y2',
          name: 'y2',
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
  39: {
    name: 'SetShow',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'dword no',
          name: 'no',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'long show',
          name: 'show',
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
  40: {
    name: 'GetMax',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'dword',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  41: {
    name: 'LinearInt',
    family: 'particle',
    signature: {
      argumentWords: 5,
      controlCodes: [1],
      parameters: [
        {
          description: 'float as',
          name: 'as',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float ae',
          name: 'ae',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float ns',
          name: 'ns',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float ne',
          name: 'ne',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float n',
          name: 'n',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  42: {
    name: 'round',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'long',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  43: {
    name: 'triwave',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'float a',
          name: 'a',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'float r',
          name: 'r',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'float',
        kind: 'float',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
};

const PARTICLE_V2_ADDITIONS = {
  44: {
    name: 'ResetVertex',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'long no',
          name: 'no',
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
  45: {
    name: 'BackupVertex',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'long no',
          name: 'no',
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
  46: {
    name: 'GetAttach',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'long',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  47: {
    name: 'GetAttachShow',
    family: 'particle',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'long',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  48: {
    name: 'GetAttachBase',
    family: 'particle',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* x',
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
          description: 'float* y',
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
      ],
      result: {
        bits: 32,
        description: 'long',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  49: {
    name: 'GetAttachPos',
    family: 'particle',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'float* x',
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
          description: 'float* y',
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
          description: 'float* z',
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
      ],
      result: {
        bits: 32,
        description: 'long',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  50: {
    name: 'SetBlendMode',
    family: 'particle',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'long mode',
          name: 'mode',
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

export const PARTICLE_V2_SEMANTICS = {
  ...structuredClone(PARTICLE_V1_SEMANTICS),
  ...PARTICLE_V2_ADDITIONS,
};
