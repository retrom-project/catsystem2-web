// SPDX-License-Identifier: MPL-2.0
// Tile-game main-table semantics.
export const MAIN_TILE_GAME_SEMANTICS = {
  470: {
    name: 'tileGame.create',
    family: 'tileGame',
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
  471: {
    name: 'tileGame.release',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  472: {
    name: 'tileGame.start',
    family: 'tileGame',
    signature: {
      argumentWords: 9,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'i32 players',
          name: 'players',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'word option1',
          name: 'option1',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word option2',
          name: 'option2',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word option3',
          name: 'option3',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word option4',
          name: 'option4',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word option5',
          name: 'option5',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'VMptr opponentOptions',
          name: 'opponentOptions',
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
          description: 'VMptr scoreOptions4',
          name: 'scoreOptions4',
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
  473: {
    name: 'tileGame.pollEvent',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  474: {
    name: 'tileGame.command10006',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word selection',
          name: 'selection',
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
  475: {
    name: 'tileGame.playerCount',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  476: {
    name: 'tileGame.currentPlayer',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  477: {
    name: 'tileGame.query5',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word player',
          name: 'player',
          type: {
            bits: 32,
            kind: 'bits',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  478: {
    name: 'tileGame.query6',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word player',
          name: 'player',
          type: {
            bits: 32,
            kind: 'bits',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  479: {
    name: 'tileGame.query7',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word player',
          name: 'player',
          type: {
            bits: 32,
            kind: 'bits',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  480: {
    name: 'tileGame.eventArgument',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  481: {
    name: 'tileGame.eventArgumentCount',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  482: {
    name: 'tileGame.decodeReference',
    family: 'tileGame',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word reference',
          name: 'reference',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'VMptr type',
          name: 'type',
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
          description: 'VMptr player',
          name: 'player',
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
          description: 'VMptr index',
          name: 'index',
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
  483: {
    name: 'tileGame.command10004',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word firstDie',
          name: 'firstDie',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word secondDie',
          name: 'secondDie',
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
  484: {
    name: 'tileGame.query3',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  485: {
    name: 'tileGame.command10008',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word selection',
          name: 'selection',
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
  486: {
    name: 'tileGame.cachedAction',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
          description: 'VMptr fourWords',
          name: 'fourWords',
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
  487: {
    name: 'tileGame.query4Action',
    family: 'tileGame',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word player',
          name: 'player',
          type: {
            bits: 32,
            kind: 'bits',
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
          description: 'VMptr fourWords',
          name: 'fourWords',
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
  488: {
    name: 'tileGame.command10007',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word selection',
          name: 'selection',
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
  489: {
    name: 'tileGame.command10005',
    family: 'tileGame',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word first',
          name: 'first',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word player',
          name: 'player',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word third',
          name: 'third',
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
  490: {
    name: 'tileGame.cachedResult',
    family: 'tileGame',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  491: {
    name: 'tileGame.query11Element',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
          description: 'word selector',
          name: 'selector',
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
  492: {
    name: 'tileGame.query23',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  493: {
    name: 'tileGame.query26',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  494: {
    name: 'tileGame.query16',
    family: 'tileGame',
    signature: {
      argumentWords: 7,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
        {
          description: 'VMptr fifth',
          name: 'fifth',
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
  495: {
    name: 'tileGame.query18',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  496: {
    name: 'tileGame.roundAndSeats',
    family: 'tileGame',
    signature: {
      argumentWords: 5,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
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
          description: 'VMptr seats4',
          name: 'seats4',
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
  497: {
    name: 'tileGame.query14',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
        description: 'bool',
        kind: 'boolean',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  498: {
    name: 'tileGame.query17',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
        bits: 32,
        description: 'word',
        kind: 'bits',
      },
      resultWritten: null,
      review: 'declared',
    },
  },
  499: {
    name: 'tileGame.query24',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  500: {
    name: 'tileGame.query25',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  501: {
    name: 'tileGame.cacheEvent',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  502: {
    name: 'tileGame.query19',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr fourWords',
          name: 'fourWords',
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
  503: {
    name: 'tileGame.command10009',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr playerWords',
          name: 'playerWords',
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
  504: {
    name: 'tileGame.query12',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  505: {
    name: 'tileGame.command',
    family: 'tileGame',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word command',
          name: 'command',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'i32 wordCount',
          name: 'wordCount',
          type: {
            bits: 32,
            kind: 'integer',
            signed: true,
          },
        },
        {
          description: 'VMptr words',
          name: 'words',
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
  506: {
    name: 'tileGame.cachedChoice',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  507: {
    name: 'tileGame.command10014',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word selection',
          name: 'selection',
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
  508: {
    name: 'tileGame.query28',
    family: 'tileGame',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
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
  509: {
    name: 'tileGame.command10014Result',
    family: 'tileGame',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word first',
          name: 'first',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'word second',
          name: 'second',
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
  510: {
    name: 'tileGame.query29Action',
    family: 'tileGame',
    signature: {
      argumentWords: 4,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word player',
          name: 'player',
          type: {
            bits: 32,
            kind: 'bits',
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
          description: 'VMptr fourWords',
          name: 'fourWords',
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
  511: {
    name: 'tileGame.command10012',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word selection',
          name: 'selection',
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
  512: {
    name: 'tileGame.query11List',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'VMptr fourteenWords',
          name: 'fourteenWords',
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
  513: {
    name: 'tileGame.query4First',
    family: 'tileGame',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle context',
          name: 'context',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word player',
          name: 'player',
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
};
