// SPDX-License-Identifier: MPL-2.0
// File, registry, global-file, configuration, resource, and gallery main-table semantics.
export const MAIN_STORAGE_SEMANTICS = {
  29: {
    name: 'file.open',
    family: 'file',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* path',
          name: 'path',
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
          description: 'format* mode',
          name: 'mode',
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
        handleKind: 'file',
        kind: 'handle',
        ownership: 'unknown',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  30: {
    name: 'file.read',
    family: 'file',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'byte* destination',
          name: 'destination',
          type: {
            addressSpace: 'vm',
            direction: 'out',
            kind: 'pointer',
            target: {
              bits: 8,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32 size',
          name: 'size',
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
        {
          description: 'handle file',
          name: 'file',
          type: {
            handleKind: 'file',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'u32',
        kind: 'integer',
        signed: false,
        unit: 'byte-count',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  31: {
    name: 'file.write',
    family: 'file',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'byte* source',
          name: 'source',
          type: {
            addressSpace: 'vm',
            direction: 'in',
            kind: 'pointer',
            target: {
              bits: 8,
              kind: 'integer',
              signed: false,
            },
          },
        },
        {
          description: 'u32 size',
          name: 'size',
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
        {
          description: 'handle file',
          name: 'file',
          type: {
            handleKind: 'file',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: {
        bits: 32,
        description: 'u32',
        kind: 'integer',
        signed: false,
        unit: 'byte-count',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  32: {
    name: 'file.close',
    family: 'file',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle file',
          name: 'file',
          type: {
            handleKind: 'file',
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
  192: {
    name: 'registry.queryExists',
    family: 'registry',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* softwarePath',
          name: 'softwarePath',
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
          description: 'format* valueName',
          name: 'valueName',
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
      resultWritten: null,
      review: 'declared',
    },
  },
  193: {
    name: 'registry.readBytes',
    family: 'registry',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* softwarePath',
          name: 'softwarePath',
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
          description: 'format* valueName',
          name: 'valueName',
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
          description: 'u32 byteCapacity',
          name: 'byteCapacity',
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
  194: {
    name: 'registry.writeDWORD',
    family: 'registry',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* softwarePath',
          name: 'softwarePath',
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
          description: 'format* valueName',
          name: 'valueName',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  195: {
    name: 'registry.writeNarrowString',
    family: 'registry',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* softwarePath',
          name: 'softwarePath',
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
          description: 'format* valueName',
          name: 'valueName',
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
          description: 'VMptr byteString',
          name: 'byteString',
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
  238: {
    name: 'globalFile.create',
    family: 'globalFile',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'word tag',
          name: 'tag',
          type: {
            bits: 32,
            kind: 'bits',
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
  242: {
    name: 'globalFile.saveNested',
    family: 'globalFile',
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
          description: 'handle childFile',
          name: 'childFile',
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
  244: {
    name: 'globalFile.saveBytes',
    family: 'globalFile',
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
          description: 'u32 bytes',
          name: 'bytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
      ],
      result: {
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  245: {
    name: 'globalFile.write',
    family: 'globalFile',
    signature: {
      argumentWords: 2,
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  246: {
    name: 'globalFile.close',
    family: 'globalFile',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  247: {
    name: 'globalFile.read',
    family: 'globalFile',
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
  248: {
    name: 'globalFile.tag',
    family: 'globalFile',
    signature: {
      argumentWords: 1,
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
  252: {
    name: 'globalFile.readNested',
    family: 'globalFile',
    signature: {
      argumentWords: 2,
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
  254: {
    name: 'globalFile.readBytes',
    family: 'globalFile',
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
        bits: 32,
        description: 'u32',
        kind: 'integer',
        signed: false,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  255: {
    name: 'globalFile.modifiedTime',
    family: 'globalFile',
    signature: {
      argumentWords: 6,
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
        {
          description: 'u32* year',
          name: 'year',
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
          description: 'u32* month',
          name: 'month',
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
          description: 'u32* day',
          name: 'day',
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
          description: 'u32* hour',
          name: 'hour',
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
          description: 'u32* minute',
          name: 'minute',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  359: {
    name: 'configuration.getBlocks',
    family: 'configuration',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'byte* voice',
          name: 'voice',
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
          description: 'byte* message',
          name: 'message',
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
          description: 'byte* effect',
          name: 'effect',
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
          description: 'byte* window',
          name: 'window',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  360: {
    name: 'configuration.setBlocks',
    family: 'configuration',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'byte* voice',
          name: 'voice',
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
          description: 'byte* message',
          name: 'message',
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
          description: 'byte* effect',
          name: 'effect',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  361: {
    name: 'configuration.savePreferences',
    family: 'configuration',
    signature: {
      argumentWords: 0,
      controlCodes: [2],
      parameters: [],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  389: {
    name: 'globalFile.clear',
    family: 'globalFile',
    signature: {
      argumentWords: 1,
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
  390: {
    name: 'globalFile.clone',
    family: 'globalFile',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle sourceGlobalFile',
          name: 'sourceGlobalFile',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  405: {
    name: 'galleryVariants.open',
    family: 'galleryVariants',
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
  406: {
    name: 'galleryVariants.close',
    family: 'galleryVariants',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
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
  407: {
    name: 'galleryVariants.groupCount',
    family: 'galleryVariants',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  408: {
    name: 'galleryVariants.fileCount',
    family: 'galleryVariants',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 group',
          name: 'group',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  409: {
    name: 'galleryVariants.firstChoiceCount',
    family: 'galleryVariants',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 group',
          name: 'group',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 file',
          name: 'file',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  410: {
    name: 'galleryVariants.secondChoiceCount',
    family: 'galleryVariants',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 group',
          name: 'group',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 file',
          name: 'file',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  411: {
    name: 'galleryVariants.reference',
    family: 'galleryVariants',
    signature: {
      argumentWords: 6,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 group',
          name: 'group',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 file',
          name: 'file',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
          description: 'u32 second',
          name: 'second',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  412: {
    name: 'galleryNames.open',
    family: 'galleryNames',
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
  413: {
    name: 'galleryNames.close',
    family: 'galleryNames',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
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
  414: {
    name: 'galleryNames.count',
    family: 'galleryNames',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  415: {
    name: 'galleryNames.contains',
    family: 'galleryNames',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 row',
          name: 'row',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'u32 column',
          name: 'column',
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
  416: {
    name: 'galleryNames.name',
    family: 'galleryNames',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle table',
          name: 'table',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 row',
          name: 'row',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'u32 column',
          name: 'column',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  419: {
    name: 'cg.create',
    family: 'cg',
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
  420: {
    name: 'cg.release',
    family: 'cg',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle registrations',
          name: 'registrations',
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
  421: {
    name: 'cg.clear',
    family: 'cg',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle registrations',
          name: 'registrations',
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
  422: {
    name: 'cg.register',
    family: 'cg',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle registrations',
          name: 'registrations',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'format* reference',
          name: 'reference',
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
  423: {
    name: 'cg.contains',
    family: 'cg',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle registrations',
          name: 'registrations',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'format* reference',
          name: 'reference',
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
      resultWritten: null,
      review: 'declared',
    },
  },
  424: {
    name: 'cg.save',
    family: 'cg',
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
          description: 'handle registrations',
          name: 'registrations',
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
  425: {
    name: 'cg.load',
    family: 'cg',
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
          description: 'handle registrations',
          name: 'registrations',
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
  458: {
    name: 'cg.loadList',
    family: 'cg',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle registrations',
          name: 'registrations',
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
  459: {
    name: 'cg.registerGroup',
    family: 'cg',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle registrations',
          name: 'registrations',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 index',
          name: 'index',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'format* reference',
          name: 'reference',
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
  465: {
    name: 'configuration.authorMode',
    family: 'configuration',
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
  469: {
    name: 'globalFile.removeEntry',
    family: 'globalFile',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  533: {
    name: 'configuration.requestRefresh',
    family: 'configuration',
    signature: {
      argumentWords: 0,
      controlCodes: [2],
      parameters: [],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  567: {
    name: 'file.writeFormattedLine',
    family: 'file',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr filename',
          name: 'filename',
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
          description: 'format* line',
          name: 'line',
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
  576: {
    name: 'globalFile.readOptionalTaskRecord',
    family: 'globalFile',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle globalFile',
          name: 'globalFile',
          type: {
            handleKind: 'global-file',
            kind: 'handle',
            ownership: 'borrowed',
          },
        },
        {
          description: 'u32 record',
          name: 'record',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'nativeID task',
          name: 'task',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  582: {
    name: 'configuration.systemVoiceEnabled',
    family: 'configuration',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'i32 index',
          name: 'index',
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
  583: {
    name: 'configuration.randomSystemVoice',
    family: 'configuration',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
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
  584: {
    name: 'configuration.setSystemVoiceEnabled',
    family: 'configuration',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'i32 index',
          name: 'index',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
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
  589: {
    name: 'configuration.words24D',
    family: 'configuration',
    signature: {
      argumentWords: 2,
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  598: {
    name: 'resource.baseName',
    family: 'resource',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* source',
          name: 'source',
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
      ],
      result: {
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  628: {
    name: 'configuration.setAuthorMode',
    family: 'configuration',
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
  674: {
    name: 'resources.categoryIndex',
    family: 'resources',
    signature: {
      argumentWords: 2,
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
        {
          description: 'format* category',
          name: 'category',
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
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  688: {
    name: 'globalFile.writeOptionalTaskTree',
    family: 'globalFile',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle globalFile',
          name: 'globalFile',
          type: {
            handleKind: 'global-file',
            kind: 'handle',
            ownership: 'borrowed',
          },
        },
        {
          description: 'u32 record',
          name: 'record',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'nativeID task',
          name: 'task',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  689: {
    name: 'globalFile.readOptionalTaskTree',
    family: 'globalFile',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle globalFile',
          name: 'globalFile',
          type: {
            handleKind: 'global-file',
            kind: 'handle',
            ownership: 'borrowed',
          },
        },
        {
          description: 'u32 record',
          name: 'record',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'nativeID task',
          name: 'task',
          type: {
            kind: 'object-id',
            objectKind: 'task',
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
  741: {
    name: 'configuration.multiWindowPosition',
    family: 'configuration',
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
  789: {
    name: 'configuration.variableCount',
    family: 'configuration',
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
  790: {
    name: 'configuration.variableRange',
    family: 'configuration',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'bool global',
          name: 'global',
          type: {
            kind: 'boolean',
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
          description: 'VMptr start',
          name: 'start',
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
          description: 'VMptr count',
          name: 'count',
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
  835: {
    name: 'globalFile.writeHostData',
    family: 'globalFile',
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
          description: 'u32 bytes',
          name: 'bytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'PEptr source',
          name: 'source',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  836: {
    name: 'globalFile.readHostData',
    family: 'globalFile',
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
          description: 'VMptr byteCount',
          name: 'byteCount',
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
  852: {
    name: 'configuration.staticLog',
    family: 'configuration',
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
  990: {
    name: 'globalFile.removeFile',
    family: 'globalFile',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  999: {
    name: 'configuration.sceneAutoSelect',
    family: 'configuration',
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
  1031: {
    name: 'globalFile.writePreservingTime',
    family: 'globalFile',
    signature: {
      argumentWords: 2,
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  1036: {
    name: 'configuration.languagePrefixes',
    family: 'configuration',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'VMptr mainPrefix',
          name: 'mainPrefix',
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
          description: 'VMptr subtitlePrefix',
          name: 'subtitlePrefix',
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
  1050: {
    name: 'configuration.sceneAnimation',
    family: 'configuration',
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
  1053: {
    name: 'configuration.setLanguage',
    family: 'configuration',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  1079: {
    name: 'language.getSelection',
    family: 'configuration',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 group',
          name: 'group',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'u32',
        kind: 'integer',
        signed: false,
      },
      resultWritten: true,
      review: 'declared',
    },
  },
};
