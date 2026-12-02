// SPDX-License-Identifier: MPL-2.0
// E-mote main-table semantics.
export const MAIN_EMOTE_SEMANTICS = {
  906: {
    name: 'emote.message524',
    family: 'emote',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* model',
          name: 'model',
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
  907: {
    name: 'emote.message526',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  908: {
    name: 'emote.message527',
    family: 'emote',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  909: {
    name: 'emote.message528',
    family: 'emote',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  910: {
    name: 'emote.message529',
    family: 'emote',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
        {
          description: 'VMptr outA',
          name: 'outA',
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
          description: 'VMptr outB',
          name: 'outB',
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
          description: 'VMptr outC',
          name: 'outC',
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
  911: {
    name: 'emote.message530Default',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  912: {
    name: 'emote.message530Named',
    family: 'emote',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
          description: 'f32 value',
          name: 'value',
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
  913: {
    name: 'emote.message530Dictionary',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'handle dictionary',
          name: 'dictionary',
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
  914: {
    name: 'emote.message532Default',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  915: {
    name: 'emote.message532Named',
    family: 'emote',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
          description: 'f32 value',
          name: 'value',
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
  916: {
    name: 'emote.message532Dictionary',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'handle dictionary',
          name: 'dictionary',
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
  917: {
    name: 'emote.message533',
    family: 'emote',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
  918: {
    name: 'emote.message535',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  919: {
    name: 'emote.message536',
    family: 'emote',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
          description: 'word z',
          name: 'z',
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
  920: {
    name: 'emote.message538',
    family: 'emote',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
          description: 'f32 value',
          name: 'value',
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
  921: {
    name: 'emote.message538Dictionary',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'handle dictionary',
          name: 'dictionary',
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
  922: {
    name: 'emote.globalCommand39A',
    family: 'emote',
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
  923: {
    name: 'emote.globalCommand39B',
    family: 'emote',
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
  924: {
    name: 'emote.message540',
    family: 'emote',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  925: {
    name: 'emote.constantOne',
    family: 'emote',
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
  926: {
    name: 'emote.message534',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  927: {
    name: 'emote.message541',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  928: {
    name: 'emote.message542',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  929: {
    name: 'emote.message543',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
  930: {
    name: 'emote.message544',
    family: 'emote',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  931: {
    name: 'emote.message545',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  932: {
    name: 'emote.globalCommand3A4',
    family: 'emote',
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
  933: {
    name: 'emote.globalCommand3A5',
    family: 'emote',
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
  965: {
    name: 'emote.message547',
    family: 'emote',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
          description: 'word valueA',
          name: 'valueA',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word valueB',
          name: 'valueB',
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
  966: {
    name: 'emote.message531Dictionary',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'handle dictionary',
          name: 'dictionary',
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
  1025: {
    name: 'emote.selectMessage548Or549',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  1027: {
    name: 'emote.message551',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  1028: {
    name: 'emote.message553',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* unusedName',
          name: 'unusedName',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  1029: {
    name: 'emote.message554Count',
    family: 'emote',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  1030: {
    name: 'emote.message554Item',
    family: 'emote',
    signature: {
      argumentWords: 6,
      controlCodes: [1],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
          description: 'word index',
          name: 'index',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'VMptr nameA',
          name: 'nameA',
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
          description: 'VMptr nameB',
          name: 'nameB',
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
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  1047: {
    name: 'emote.message552',
    family: 'emote',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  1048: {
    name: 'emote.message550',
    family: 'emote',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  1055: {
    name: 'emodef.load',
    family: 'emote',
    signature: {
      argumentWords: 0,
      controlCodes: [2],
      parameters: [],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  1056: {
    name: 'emodef.resolve',
    family: 'emote',
    signature: {
      argumentWords: 8,
      controlCodes: [2],
      parameters: Array.from({ length: 8 }, (_, index) => ({
        description: `u32 arg${index}`,
        name: `arg${index}`,
        type: { bits: 32, kind: 'integer', signed: false },
      })),
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  1057: {
    name: 'emodef.count',
    family: 'emote',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: { bits: 32, description: 'u32', kind: 'integer', signed: false },
      resultWritten: true,
      review: 'declared',
    },
  },
  1058: {
    name: 'emodef.getKey',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 index',
          name: 'index',
          type: { bits: 32, kind: 'integer', signed: false },
        },
        {
          description: 'VMptr destination',
          name: 'destination',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: { kind: 'unknown' },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  1059: {
    name: 'emodef.getName',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 index',
          name: 'index',
          type: { bits: 32, kind: 'integer', signed: false },
        },
        {
          description: 'VMptr destination',
          name: 'destination',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: { kind: 'unknown' },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  1060: {
    name: 'emodef.getDefault',
    family: 'emote',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr destination',
          name: 'destination',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: { kind: 'unknown' },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  1061: {
    name: 'emodef.getMetric',
    family: 'emote',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: Array.from({ length: 5 }, (_, index) => ({
        description: `u32 arg${index}`,
        name: `arg${index}`,
        type: { bits: 32, kind: 'integer', signed: false },
      })),
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  1080: {
    name: 'emote.message555',
    family: 'emote',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'task target',
          name: 'target',
          type: {
            kind: 'object-id',
            objectKind: 'task',
          },
        },
        {
          description: 'format* name',
          name: 'name',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: true,
      review: 'declared',
    },
  },
};
