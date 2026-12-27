// SPDX-License-Identifier: MPL-2.0
// Core system, task, clock, window, memory, and variable main-table semantics.
export const MAIN_CORE_SEMANTICS = {
  1: {
    name: 'debug.print',
    family: 'debug',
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
  2: {
    name: 'resource.registerCategory',
    family: 'resource',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 categoryIndex',
          name: 'categoryIndex',
          type: { bits: 32, kind: 'integer', signed: false },
        },
        {
          description: 'format* archiveName',
          name: 'archiveName',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: { encoding: 'unknown', kind: 'format-string' },
          },
        },
        {
          description: 'format* extension',
          name: 'extension',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: { encoding: 'unknown', kind: 'format-string' },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'reviewed',
    },
  },
  4: {
    name: 'clock.milliseconds',
    family: 'clock',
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
  5: {
    name: 'task.clock',
    family: 'task',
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
  6: {
    name: 'word.identity',
    family: 'word',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  7: {
    name: 'task.frameRate',
    family: 'task',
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
  9: {
    name: 'application.exit',
    family: 'application',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'bool closeWindow',
          name: 'closeWindow',
          type: {
            kind: 'boolean',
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
  10: {
    name: 'clipboard.copy',
    family: 'clipboard',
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
  11: {
    name: 'clock.localDate',
    family: 'clock',
    signature: {
      argumentWords: 7,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32* year',
          name: 'year',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32* month',
          name: 'month',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32* weekday',
          name: 'weekday',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32* day',
          name: 'day',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32* hour',
          name: 'hour',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32* minute',
          name: 'minute',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32* second',
          name: 'second',
          type: {
            addressSpace: 'vm',
            direction: 'out',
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
  27: {
    name: 'memory.allocate',
    family: 'memory',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bytes',
          name: 'bytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        addressSpace: 'vm',
        description: 'pointer',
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
  28: {
    name: 'memory.free',
    family: 'memory',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'pointer block',
          name: 'block',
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
  35: {
    name: 'memory.copy',
    family: 'memory',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'byte* destination',
          name: 'destination',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 8,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'byte* source',
          name: 'source',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 8,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32 bytes',
          name: 'bytes',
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
  36: {
    name: 'memory.fill',
    family: 'memory',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'byte* destination',
          name: 'destination',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 8,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32 byteValue',
          name: 'byteValue',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 bytes',
          name: 'bytes',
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
  65: {
    name: 'task.yield',
    family: 'task',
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
  66: {
    name: 'task.create',
    family: 'task',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 kind',
          name: 'kind',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'handle parent',
          name: 'parent',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
        description: 'handle',
        handleKind: 'unknown',
        kind: 'handle',
        ownership: 'unknown',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  67: {
    name: 'task.destroy',
    family: 'task',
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
  68: {
    name: 'task.current',
    family: 'task',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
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
  69: {
    name: 'task.send',
    family: 'task',
    signature: {
      argumentWords: 4,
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
          description: 'word message',
          name: 'message',
          type: {
            bits: 32,
            kind: 'bits',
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
        {
          description: 'word lParam',
          name: 'lParam',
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
  70: {
    name: 'task.post',
    family: 'task',
    signature: {
      argumentWords: 4,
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
          description: 'word message',
          name: 'message',
          type: {
            bits: 32,
            kind: 'bits',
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
        {
          description: 'word lParam',
          name: 'lParam',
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
  71: {
    name: 'task.waitMessage',
    family: 'task',
    signature: {
      argumentWords: 1,
      controlCodes: [4],
      parameters: [
        {
          description: 'word* fourWordBuffer',
          name: 'fourWordBuffer',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              bits: 32,
              kind: 'bits',
            },
          },
        },
      ],
      result: {
        completion: 'suspend',
        description: 'suspend void',
        kind: 'void',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  72: {
    name: 'task.readMemory',
    family: 'task',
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
          description: 'VMptr remote',
          name: 'remote',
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
          description: 'u32 bytes',
          name: 'bytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  73: {
    name: 'task.writeMemory',
    family: 'task',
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
          description: 'VMptr remote',
          name: 'remote',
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
          description: 'u32 bytes',
          name: 'bytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  74: {
    name: 'task.kind',
    family: 'task',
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
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  75: {
    name: 'task.child',
    family: 'task',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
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
  76: {
    name: 'task.parent',
    family: 'task',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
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
  77: {
    name: 'task.exists',
    family: 'task',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  140: {
    name: 'reserved.unwrittenWord',
    family: 'reserved',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: '...ignoredArguments',
          name: 'ignoredArguments',
          type: {
            elementType: {
              kind: 'ignored',
            },
            kind: 'variadic',
            role: 'ignored-arguments',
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
  142: {
    name: 'reserved.unwrittenWord',
    family: 'reserved',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: '...ignoredArguments',
          name: 'ignoredArguments',
          type: {
            elementType: {
              kind: 'ignored',
            },
            kind: 'variadic',
            role: 'ignored-arguments',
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
  208: {
    name: 'task.dumpTree',
    family: 'task',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  209: {
    name: 'variables.initialize',
    family: 'variables',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 capacity',
          name: 'capacity',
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
  210: {
    name: 'variables.get',
    family: 'variables',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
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
  211: {
    name: 'variables.set',
    family: 'variables',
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
  212: {
    name: 'variables.setContextValue',
    family: 'variables',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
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
  213: {
    name: 'variables.evaluate',
    family: 'variables',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'char* expression',
          name: 'expression',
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
        bits: 32,
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  237: {
    name: 'memory.freeVoid',
    family: 'memory',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'pointer block',
          name: 'block',
          type: {
            addressSpace: 'unknown',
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
  240: {
    name: 'variables.saveRange',
    family: 'variables',
    signature: {
      argumentWords: 5,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle globalFile',
          name: 'globalFile',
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
          description: 'u32 first',
          name: 'first',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  250: {
    name: 'variables.restoreRange',
    family: 'variables',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle globalFile',
          name: 'globalFile',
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
          description: 'u32 first',
          name: 'first',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  393: {
    name: 'environment.enableSettingsMenu',
    family: 'environment',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'bool enabled',
          name: 'enabled',
          type: {
            kind: 'boolean',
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
  444: {
    name: 'module.version',
    family: 'module',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr major',
          name: 'major',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              kind: 'integer',
              bits: 32,
              signed: false,
            },
          },
        },
        {
          description: 'VMptr minor',
          name: 'minor',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              kind: 'integer',
              bits: 32,
              signed: false,
            },
          },
        },
        {
          description: 'VMptr build',
          name: 'build',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              kind: 'integer',
              bits: 32,
              signed: false,
            },
          },
        },
        {
          description: 'VMptr revision',
          name: 'revision',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              kind: 'integer',
              bits: 32,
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
  445: {
    name: 'window.messageBox',
    family: 'window',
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
  539: {
    name: 'arguments.evaluate',
    family: 'arguments',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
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
          description: 'i32 capacity',
          name: 'capacity',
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
  540: {
    name: 'arguments.tokenOffset',
    family: 'arguments',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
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
        {
          description: 'u32 index',
          name: 'index',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  457: {
    name: 'configuration.openDialog',
    family: 'configuration',
    signature: {
      argumentWords: 0,
      controlCodes: [2],
      parameters: [],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'reviewed',
    },
  },
  600: {
    name: 'wallpaper.set',
    family: 'wallpaper',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: { handleKind: 'unknown', kind: 'handle', ownership: 'unknown' },
        },
        {
          description: 'format* path',
          name: 'path',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: { encoding: 'unknown', kind: 'format-string' },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'reviewed',
    },
  },
  601: {
    name: 'wallpaper.isComplete',
    family: 'wallpaper',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle task',
          name: 'task',
          type: { handleKind: 'unknown', kind: 'handle', ownership: 'unknown' },
        },
      ],
      result: { description: 'bool', kind: 'boolean' },
      resultWritten: true,
      review: 'reviewed',
    },
  },
  549: {
    name: 'reserved.unwrittenWord',
    family: 'reserved',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: '...ignoredArguments',
          name: 'ignoredArguments',
          type: {
            elementType: {
              kind: 'ignored',
            },
            kind: 'variadic',
            role: 'ignored-arguments',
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
  570: {
    name: 'task.message442',
    family: 'task',
    signature: {
      argumentWords: 1,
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  571: {
    name: 'task.message445',
    family: 'task',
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
          description: 'PEptr nullableWord',
          name: 'nullableWord',
          type: {
            addressSpace: 'pe',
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
  572: {
    name: 'task.message444',
    family: 'task',
    signature: {
      argumentWords: 1,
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  577: {
    name: 'task.setTopValue',
    family: 'task',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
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
  609: {
    name: 'variables.backup',
    family: 'variables',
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
  610: {
    name: 'variables.restore',
    family: 'variables',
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
  629: {
    name: 'window.openExternal',
    family: 'window',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: ['file', 'parameters', 'directory'].map((name) => ({
        name,
        description: 'Guest CP932 format for ShellExecute open ' + name,
        type: {
          kind: 'pointer',
          addressSpace: 'vm',
          direction: 'in',
          target: { kind: 'format-string', encoding: 'CP932' },
        },
      })),
      result: { kind: 'void', description: 'ShellExecute result is discarded' },
      resultWritten: false,
      review: 'declared',
    },
  },
  651: {
    name: 'task.resetExitCode',
    family: 'task',
    signature: {
      argumentWords: 1,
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  653: {
    name: 'task.message84',
    family: 'task',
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
  654: {
    name: 'task.message85',
    family: 'task',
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
          description: 'format* first',
          name: 'first',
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
          description: 'format* second',
          name: 'second',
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
  655: {
    name: 'task.message86',
    family: 'task',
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
          description: 'format* value',
          name: 'value',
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
  658: {
    name: 'variable.privateGet',
    family: 'variable',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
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
  659: {
    name: 'variable.privateSet',
    family: 'variable',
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
  694: {
    name: 'task.setUserValue',
    family: 'task',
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
  786: {
    name: 'calendar.weekday',
    family: 'calendar',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'i32 year',
          name: 'year',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 month',
          name: 'month',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 day',
          name: 'day',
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
  833: {
    name: 'hostMemory.allocate',
    family: 'hostMemory',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bytes',
          name: 'bytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        addressSpace: 'pe',
        description: 'PEptr',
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
  834: {
    name: 'hostMemory.free',
    family: 'hostMemory',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'PEptr block',
          name: 'block',
          type: {
            addressSpace: 'pe',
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
  845: {
    name: 'window.toggleDisplayMode',
    family: 'window',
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
  846: {
    name: 'window.minimize',
    family: 'window',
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
  847: {
    name: 'window.requestClose',
    family: 'window',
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
  1039: {
    name: 'clipboard.copyUTF8',
    family: 'clipboard',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'format* UTF8Text',
          name: 'UTF8Text',
          type: {
            addressSpace: 'vm',
            direction: 'in',
            kind: 'pointer',
            target: {
              decoderContract: 'native-permissive',
              encoding: 'UTF-8',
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
  1040: {
    name: 'log.writeUTF8',
    family: 'log',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'format* UTF8Text',
          name: 'UTF8Text',
          type: {
            addressSpace: 'vm',
            direction: 'in',
            kind: 'pointer',
            target: {
              decoderContract: 'native-permissive',
              encoding: 'UTF-8',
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
  1041: {
    name: 'steam.initialize',
    family: 'steam',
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
  1042: {
    name: 'steam.setAchievement',
    family: 'steam',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'format* achievement',
          name: 'achievement',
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
  1043: {
    name: 'steam.achievement',
    family: 'steam',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* achievement',
          name: 'achievement',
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
  1044: {
    name: 'steam.resetStatsUnwrittenWord',
    family: 'steam',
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
  1054: {
    name: 'window.postMessage468',
    family: 'window',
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
  1077: {
    name: 'configuration.setUseSceneSkip',
    family: 'configuration',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 enabled',
          name: 'enabled',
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
  1078: {
    name: 'configuration.getUseSceneSkip',
    family: 'configuration',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        bits: 32,
        description: 'u32 enabled',
        kind: 'integer',
        signed: false,
      },
      resultWritten: true,
      review: 'declared',
    },
  },
};
