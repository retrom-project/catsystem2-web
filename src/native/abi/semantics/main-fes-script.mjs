// SPDX-License-Identifier: MPL-2.0
// FES and embedded JavaScript main-table semantics.
export const MAIN_FES_SCRIPT_SEMANTICS = {
  447: {
    name: 'fes.start',
    family: 'fes',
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
  448: {
    name: 'fes.update',
    family: 'fes',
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
  449: {
    name: 'fes.bindSurface',
    family: 'fes',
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
  450: {
    name: 'fes.jump',
    family: 'fes',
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
          description: 'format* label',
          name: 'label',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: true,
      review: 'declared',
    },
  },
  451: {
    name: 'fes.setSaveObject',
    family: 'fes',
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
          description: 'handle globalFile',
          name: 'globalFile',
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
  452: {
    name: 'fes.exitCode',
    family: 'fes',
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
      resultWritten: true,
      review: 'declared',
    },
  },
  453: {
    name: 'fes.setCurrentExitCode',
    family: 'fes',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  454: {
    name: 'fes.contextName',
    family: 'fes',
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
  630: {
    name: 'fes.notifyObject',
    family: 'fes',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'format* event',
          name: 'event',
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
          description: 'format* object',
          name: 'object',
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
          description: 'word index',
          name: 'index',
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
  631: {
    name: 'fes.createObject',
    family: 'fes',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 type',
          name: 'type',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  632: {
    name: 'fes.initializeObjects',
    family: 'fes',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'format* columns',
          name: 'columns',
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
          description: 'format* row',
          name: 'row',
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
  645: {
    name: 'fes.setLocal',
    family: 'fes',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  646: {
    name: 'fes.getLocal',
    family: 'fes',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  647: {
    name: 'fes.sleep',
    family: 'fes',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  649: {
    name: 'fes.saveLocalBank',
    family: 'fes',
    signature: {
      argumentWords: 3,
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
          description: 'nativeID fes',
          name: 'fes',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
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
  650: {
    name: 'fes.loadLocalBank',
    family: 'fes',
    signature: {
      argumentWords: 3,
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
          description: 'nativeID fes',
          name: 'fes',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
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
  664: {
    name: 'fes.setNamedLocal',
    family: 'fes',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
  665: {
    name: 'fes.copyPrivateFromCaller',
    family: 'fes',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
  666: {
    name: 'fes.copyPrivateToCaller',
    family: 'fes',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
  667: {
    name: 'fes.result',
    family: 'fes',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
  668: {
    name: 'fes.clearResult',
    family: 'fes',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
  738: {
    name: 'fes.setObjectImageData',
    family: 'fes',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
        {
          description: 'handle nativeImageData',
          name: 'nativeImageData',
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
  882: {
    name: 'fes.setNamed',
    family: 'fes',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
  883: {
    name: 'fes.getNamed',
    family: 'fes',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle fes',
          name: 'fes',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  974: {
    name: 'javascript.linkScript',
    family: 'javascript',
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
          description: 'nativeID script',
          name: 'script',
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
  975: {
    name: 'javascript.load',
    family: 'javascript',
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
  976: {
    name: 'javascript.call',
    family: 'javascript',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'nativeID targetOrParent',
          name: 'targetOrParent',
          type: {
            kind: 'object-id',
            objectKind: 'unknown',
          },
        },
        {
          description: 'format* functionName',
          name: 'functionName',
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
          description: 'u32 firstString',
          name: 'firstString',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'i32 count',
          name: 'count',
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
  1006: {
    name: 'javascript.setOption',
    family: 'javascript',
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
          description: 'word option',
          name: 'option',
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
