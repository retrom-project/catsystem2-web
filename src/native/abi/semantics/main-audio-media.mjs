// SPDX-License-Identifier: MPL-2.0
// Sound, legacy sound, movie, and preload main-table semantics.
export const MAIN_AUDIO_MEDIA_SEMANTICS = {
  155: {
    name: 'sound.loadBank',
    family: 'sound',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word unused',
          name: 'unused',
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
        {
          description: 'u32 loadType',
          name: 'loadType',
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
  156: {
    name: 'sound.releaseBank',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  157: {
    name: 'sound.playBank',
    family: 'sound',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 loopCount',
          name: 'loopCount',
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
  158: {
    name: 'sound.pauseBank',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  159: {
    name: 'sound.stopBank',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  160: {
    name: 'sound.bankIsPlaying',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  161: {
    name: 'sound.setBankVolume',
    family: 'sound',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'i32 volume',
          name: 'volume',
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
  162: {
    name: 'sound.bankVolume',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  163: {
    name: 'sound.fadeBankVolume',
    family: 'sound',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u16 targetVolume',
          name: 'targetVolume',
          type: {
            bits: 16,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u16 frames',
          name: 'frames',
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
  164: {
    name: 'sound.setBankPan',
    family: 'sound',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'i32 pan',
          name: 'pan',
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
  165: {
    name: 'sound.bankPan',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  166: {
    name: 'sound.fadeBankPan',
    family: 'sound',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'i16 targetPan',
          name: 'targetPan',
          type: {
            bits: 16,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'u16 frames',
          name: 'frames',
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
  167: {
    name: 'sound.setBankDistances',
    family: 'sound',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'f32 ignored',
          name: 'ignored',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'f32 maximumDistance',
          name: 'maximumDistance',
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
  168: {
    name: 'sound.setBankPosition',
    family: 'sound',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  265: {
    name: 'movie.open',
    family: 'movie',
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
  266: {
    name: 'movie.play',
    family: 'movie',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 repeatCount',
          name: 'repeatCount',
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
  267: {
    name: 'movie.stop',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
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
  268: {
    name: 'movie.close',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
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
  269: {
    name: 'movie.playing',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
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
  270: {
    name: 'movie.redraw',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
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
  284: {
    name: 'sound.fileExists',
    family: 'sound',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'word unused',
          name: 'unused',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  347: {
    name: 'sound.setBankVelocity',
    family: 'sound',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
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
  348: {
    name: 'sound.setBankDoppler',
    family: 'sound',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'f32 factor',
          name: 'factor',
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
  349: {
    name: 'sound.volumeFadePending',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  400: {
    name: 'sound.readLoopPointTable',
    family: 'sound',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word unused',
          name: 'unused',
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
  417: {
    name: 'movie.volume',
    family: 'movie',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 volume',
          name: 'volume',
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
  434: {
    name: 'preload.clear',
    family: 'preload',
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
  435: {
    name: 'preload.queue',
    family: 'preload',
    signature: {
      argumentWords: 3,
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
        {
          description: 'word lifetime',
          name: 'lifetime',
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
  436: {
    name: 'preload.start',
    family: 'preload',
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
  437: {
    name: 'preload.complete',
    family: 'preload',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'i32 threshold',
          name: 'threshold',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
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
  438: {
    name: 'preload.age',
    family: 'preload',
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
  569: {
    name: 'sound.decoderLength',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'u32 codecDependentUnit',
        kind: 'integer',
        signed: false,
        unit: 'codec-dependent',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  587: {
    name: 'sound.staticCompletionCount',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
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
  588: {
    name: 'sound.readLoopStartUndefinedResult',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'uninitialized word',
        initialization: 'uninitialized',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  602: {
    name: 'sound.registerGroup',
    family: 'sound',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'word id',
          name: 'id',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word typeCode',
          name: 'typeCode',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'i32 minimumBank',
          name: 'minimumBank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'i32 maximumBank',
          name: 'maximumBank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'word volume',
          name: 'volume',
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
  603: {
    name: 'sound.unregisterGroup',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'word id',
          name: 'id',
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
  604: {
    name: 'sound.loadGroup',
    family: 'sound',
    signature: {
      argumentWords: 5,
      controlCodes: [1],
      parameters: [
        {
          description: 'word selector',
          name: 'selector',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word unused',
          name: 'unused',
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
        {
          description: 'bool byId',
          name: 'byId',
          type: {
            kind: 'boolean',
          },
        },
        {
          description: 'u32 loadType',
          name: 'loadType',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'i32 bank',
        kind: 'integer',
        meaning: 'bank-index',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  605: {
    name: 'legacySound.groupGain',
    family: 'legacySound',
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
  606: {
    name: 'legacySound.playWord',
    family: 'legacySound',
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
  607: {
    name: 'legacySound.masterVolume',
    family: 'legacySound',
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
  701: {
    name: 'movie.planeLoad',
    family: 'movie',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word planeTask',
          name: 'planeTask',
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
  702: {
    name: 'movie.planeBorrow',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'word planeTask',
          name: 'planeTask',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'borrowed handle',
        handleKind: 'unknown',
        kind: 'handle',
        ownership: 'borrowed',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  788: {
    name: 'movie.rectangle',
    family: 'movie',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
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
      ],
      result: {
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  844: {
    name: 'legacySound.rowIndex',
    family: 'legacySound',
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
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  903: {
    name: 'sound.tagValue',
    family: 'sound',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'i32 bankOrAll',
          name: 'bankOrAll',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'format* tag',
          name: 'tag',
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
  935: {
    name: 'sound.loadBankWithOption',
    family: 'sound',
    signature: {
      argumentWords: 5,
      controlCodes: [1],
      parameters: [
        {
          description: 'u32 bank',
          name: 'bank',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word unused',
          name: 'unused',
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
        {
          description: 'u32 loadType',
          name: 'loadType',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 framesOption',
          name: 'framesOption',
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
  936: {
    name: 'sound.loadGroupWithOption',
    family: 'sound',
    signature: {
      argumentWords: 6,
      controlCodes: [1],
      parameters: [
        {
          description: 'word selector',
          name: 'selector',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word unused',
          name: 'unused',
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
        {
          description: 'bool byId',
          name: 'byId',
          type: {
            kind: 'boolean',
          },
        },
        {
          description: 'u32 loadType',
          name: 'loadType',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'u32 framesOption',
          name: 'framesOption',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: {
        bits: 32,
        description: 'i32 bank',
        kind: 'integer',
        meaning: 'bank-index',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  938: {
    name: 'sound.configurationLoaded',
    family: 'sound',
    signature: {
      argumentWords: 0,
      controlCodes: [1],
      parameters: [],
      result: {
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  939: {
    name: 'sound.master.volume',
    family: 'sound',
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
  940: {
    name: 'sound.master.play',
    family: 'sound',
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
  941: {
    name: 'sound.master.sysplay',
    family: 'sound',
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
  942: {
    name: 'sound.master.mute',
    family: 'sound',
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
  943: {
    name: 'sound.filename.volume',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  944: {
    name: 'sound.filename.play',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  945: {
    name: 'sound.filename.sysplay',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  946: {
    name: 'sound.filename.mastervol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  947: {
    name: 'sound.filename.voicevol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  948: {
    name: 'sound.filename.skipvol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  949: {
    name: 'sound.filename.mute',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  950: {
    name: 'sound.type.volume',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  951: {
    name: 'sound.type.play',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  952: {
    name: 'sound.type.sysplay',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  953: {
    name: 'sound.type.mastervol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  954: {
    name: 'sound.type.voicevol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  955: {
    name: 'sound.type.skipvol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  956: {
    name: 'sound.type.mute',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  957: {
    name: 'sound.key.volume',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  958: {
    name: 'sound.key.play',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  959: {
    name: 'sound.key.sysplay',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  960: {
    name: 'sound.key.mastervol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  961: {
    name: 'sound.key.voicevol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  962: {
    name: 'sound.key.skipvol',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  963: {
    name: 'sound.key.mute',
    family: 'sound',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'format* selector',
          name: 'selector',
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
  964: {
    name: 'sound.effectiveVolume',
    family: 'sound',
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
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  988: {
    name: 'movie.planeEffectLoad',
    family: 'movie',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'word planeTask',
          name: 'planeTask',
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
  989: {
    name: 'movie.planeEffectBorrow',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'word planeTask',
          name: 'planeTask',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
      ],
      result: {
        description: 'borrowed handle',
        handleKind: 'unknown',
        kind: 'handle',
        ownership: 'borrowed',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  995: {
    name: 'sound.effectiveVoiceVolume',
    family: 'sound',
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
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  996: {
    name: 'movie.mode',
    family: 'movie',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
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
  997: {
    name: 'movie.renderGate',
    family: 'movie',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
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
  998: {
    name: 'movie.positionMilliseconds',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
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
  1000: {
    name: 'sound.sameIdForFilename',
    family: 'sound',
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
  1001: {
    name: 'sound.idForFilename',
    family: 'sound',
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
        description: 'i32',
        kind: 'integer',
        signed: true,
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  1062: {
    name: 'language.expandPlaceholder',
    family: 'language',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'i32 mode (0 = %LANG% UI prefix, 1 = %LANG_M% main prefix)',
          name: 'mode',
          type: { bits: 32, kind: 'integer', signed: true },
        },
        {
          description: 'char* inOutBuf (in-place NUL-terminated narrow string)',
          name: 'inOutBuf',
          type: {
            addressSpace: 'vm',
            direction: 'inout',
            kind: 'pointer',
            target: {
              bits: 8,
              encoding: 'bytes',
              kind: 'character',
            },
          },
        },
      ],
      result: { description: 'void', kind: 'void' },
      resultWritten: false,
      review: 'declared',
    },
  },
  1070: {
    name: 'sound.loadBankStream',
    family: 'sound',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: Array.from({ length: 4 }, (_, index) => ({
        description: `u32 arg${index}`,
        name: `arg${index}`,
        type: { bits: 32, kind: 'integer', signed: false },
      })),
      result: { description: 'u32 result', kind: 'integer', bits: 32, signed: false },
      resultWritten: true,
      review: 'declared',
    },
  },
  1071: {
    name: 'sound.loadGroupStream',
    family: 'sound',
    signature: {
      argumentWords: 5,
      controlCodes: [1],
      parameters: Array.from({ length: 5 }, (_, index) => ({
        description: `u32 arg${index}`,
        name: `arg${index}`,
        type: { bits: 32, kind: 'integer', signed: false },
      })),
      result: { description: 'u32 bank', kind: 'integer', bits: 32, signed: false },
      resultWritten: true,
      review: 'declared',
    },
  },
  1072: {
    name: 'sound.loadBankStreamWithOption',
    family: 'sound',
    signature: {
      argumentWords: 5,
      controlCodes: [1],
      parameters: Array.from({ length: 5 }, (_, index) => ({
        description: `u32 arg${index}`,
        name: `arg${index}`,
        type: { bits: 32, kind: 'integer', signed: false },
      })),
      result: { description: 'u32 result', kind: 'integer', bits: 32, signed: false },
      resultWritten: true,
      review: 'declared',
    },
  },
  1073: {
    name: 'sound.loadGroupStreamWithOption',
    family: 'sound',
    signature: {
      argumentWords: 6,
      controlCodes: [1],
      parameters: Array.from({ length: 6 }, (_, index) => ({
        description: `u32 arg${index}`,
        name: `arg${index}`,
        type: { bits: 32, kind: 'integer', signed: false },
      })),
      result: { description: 'u32 bank', kind: 'integer', bits: 32, signed: false },
      resultWritten: true,
      review: 'declared',
    },
  },
  1083: {
    name: 'movie.pause',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: { description: 'bool paused', kind: 'boolean' },
      resultWritten: true,
      review: 'declared',
    },
  },
  1084: {
    name: 'movie.resume',
    family: 'movie',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
      ],
      result: { description: 'bool resumed', kind: 'boolean' },
      resultWritten: true,
      review: 'declared',
    },
  },
  1085: {
    name: 'movie.setRate',
    family: 'movie',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle movie',
          name: 'movie',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 percentRate',
          name: 'percentRate',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
      ],
      result: { description: 'bool updated', kind: 'boolean' },
      resultWritten: true,
      review: 'declared',
    },
  },
};
