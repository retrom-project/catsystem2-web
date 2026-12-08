// SPDX-License-Identifier: MPL-2.0
// Area-effect and screen-effect main-table semantics.
export const MAIN_EFFECTS_SEMANTICS = {
  196: {
    name: 'areaEffect.initialize',
    family: 'areaEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'VMptr kindSpecificPacket',
          name: 'kindSpecificPacket',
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
  197: {
    name: 'areaEffect.start',
    family: 'areaEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
  198: {
    name: 'areaEffect.finish',
    family: 'areaEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
  199: {
    name: 'areaEffect.sendMatrix',
    family: 'areaEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'VMptr matrix64',
          name: 'matrix64',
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
  200: {
    name: 'areaEffect.active',
    family: 'areaEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
  201: {
    name: 'areaEffect.updateRaster',
    family: 'areaEffect',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
        {
          description: 'VMptr parameters',
          name: 'parameters',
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
  202: {
    name: 'areaEffect.replaceSources',
    family: 'areaEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'VMptr sourcePair',
          name: 'sourcePair',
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
  203: {
    name: 'areaEffect.finishActive',
    family: 'areaEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
  520: {
    name: 'screenEffect.command208',
    family: 'screenEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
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
  521: {
    name: 'screenEffect.command209',
    family: 'screenEffect',
    signature: {
      argumentWords: 8,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument5',
          name: 'argument5',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument6',
          name: 'argument6',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument7',
          name: 'argument7',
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
  522: {
    name: 'screenEffect.command20A',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  523: {
    name: 'screenEffect.command20B',
    family: 'screenEffect',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument5',
          name: 'argument5',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument6',
          name: 'argument6',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument7',
          name: 'argument7',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument8',
          name: 'argument8',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument9',
          name: 'argument9',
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
  524: {
    name: 'screenEffect.command20C',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  525: {
    name: 'screenEffect.command20D',
    family: 'screenEffect',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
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
  526: {
    name: 'screenEffect.command20E',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  527: {
    name: 'screenEffect.command20F',
    family: 'screenEffect',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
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
  528: {
    name: 'screenEffect.command210',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  529: {
    name: 'screenEffect.command211',
    family: 'screenEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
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
  530: {
    name: 'screenEffect.command212',
    family: 'screenEffect',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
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
  531: {
    name: 'screenEffect.command213',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  532: {
    name: 'screenEffect.command214',
    family: 'screenEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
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
  568: {
    name: 'screenEffect.command238',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  853: {
    name: 'screenEffect.command355',
    family: 'screenEffect',
    signature: {
      argumentWords: 6,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument5',
          name: 'argument5',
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
  854: {
    name: 'screenEffect.command356',
    family: 'screenEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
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
  855: {
    name: 'screenEffect.command357',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  856: {
    name: 'screenEffect.command358',
    family: 'screenEffect',
    signature: {
      argumentWords: 7,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument5',
          name: 'argument5',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument6',
          name: 'argument6',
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
  857: {
    name: 'screenEffect.command359',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  858: {
    name: 'screenEffect.command35A',
    family: 'screenEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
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
  859: {
    name: 'screenEffect.command35B',
    family: 'screenEffect',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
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
  860: {
    name: 'screenEffect.command35C',
    family: 'screenEffect',
    signature: {
      argumentWords: 8,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument5',
          name: 'argument5',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument6',
          name: 'argument6',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument7',
          name: 'argument7',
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
  861: {
    name: 'screenEffect.command35D',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  905: {
    name: 'screenEffect.command389',
    family: 'screenEffect',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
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
  967: {
    name: 'screenEffect.command3C7',
    family: 'screenEffect',
    signature: {
      argumentWords: 7,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument5',
          name: 'argument5',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument6',
          name: 'argument6',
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
  968: {
    name: 'screenEffect.command3C8',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  969: {
    name: 'screenEffect.command3C9',
    family: 'screenEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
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
  970: {
    name: 'screenEffect.command3CA',
    family: 'screenEffect',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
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
  971: {
    name: 'screenEffect.command3CB',
    family: 'screenEffect',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument2',
          name: 'argument2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument3',
          name: 'argument3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument4',
          name: 'argument4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument5',
          name: 'argument5',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument6',
          name: 'argument6',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument7',
          name: 'argument7',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument8',
          name: 'argument8',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument9',
          name: 'argument9',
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
  972: {
    name: 'screenEffect.command3CC',
    family: 'screenEffect',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word argument0',
          name: 'argument0',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word argument1',
          name: 'argument1',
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
  1014: {
    name: 'effekseer.load',
    family: 'effekseer',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
  1015: {
    name: 'effekseer.unload',
    family: 'effekseer',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
  1016: {
    name: 'effekseer.play',
    family: 'effekseer',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word parameter',
          name: 'parameter',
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
  1017: {
    name: 'effekseer.stop',
    family: 'effekseer',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word task',
          name: 'task',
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
