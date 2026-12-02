// SPDX-License-Identifier: MPL-2.0
// Motion and particle main-table semantics.
export const MAIN_MOTION_SEMANTICS = {
  271: {
    name: 'particle.loadScript',
    family: 'particle',
    signature: {
      argumentWords: 6,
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
          description: 'format* program',
          name: 'program',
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
          description: 'format* texture',
          name: 'texture',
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
        {
          description: 'f32 priority',
          name: 'priority',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'VMptr registers32',
          name: 'registers32',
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
  272: {
    name: 'particle.start',
    family: 'particle',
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
  273: {
    name: 'particle.stop',
    family: 'particle',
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
  274: {
    name: 'particle.isActive',
    family: 'particle',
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
  275: {
    name: 'particle.setRegisters',
    family: 'particle',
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
          description: 'VMptr registers32',
          name: 'registers32',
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
  294: {
    name: 'motion.createManager',
    family: 'motion',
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
  295: {
    name: 'motion.deleteManager',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
  296: {
    name: 'motion.clear',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
  297: {
    name: 'motion.remove',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'handle motion',
          name: 'motion',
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
  298: {
    name: 'motion.removeGroup',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word group',
          name: 'group',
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
  299: {
    name: 'motion.setBase',
    family: 'motion',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'vec3* base',
          name: 'base',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* position',
          name: 'position',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vram',
          name: 'vram',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'matrix4* rotation',
          name: 'rotation',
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
          description: 'vec3* scale',
          name: 'scale',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word color',
          name: 'color',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'vec3* size',
          name: 'size',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vramSize',
          name: 'vramSize',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word display',
          name: 'display',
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
  300: {
    name: 'motion.getBase',
    family: 'motion',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'vec3* base',
          name: 'base',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* position',
          name: 'position',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vram',
          name: 'vram',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'matrix4* rotation',
          name: 'rotation',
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
          description: 'vec3* scale',
          name: 'scale',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word* color',
          name: 'color',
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
        {
          description: 'vec3* size',
          name: 'size',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vramSize',
          name: 'vramSize',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word* display',
          name: 'display',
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  301: {
    name: 'motion.setWorking',
    family: 'motion',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'vec3* base',
          name: 'base',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* position',
          name: 'position',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vram',
          name: 'vram',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'matrix4* rotation',
          name: 'rotation',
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
          description: 'vec3* scale',
          name: 'scale',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word color',
          name: 'color',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'vec3* size',
          name: 'size',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vramSize',
          name: 'vramSize',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word display',
          name: 'display',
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
  302: {
    name: 'motion.getWorking',
    family: 'motion',
    signature: {
      argumentWords: 10,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'vec3* base',
          name: 'base',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* position',
          name: 'position',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vram',
          name: 'vram',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'matrix4* rotation',
          name: 'rotation',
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
          description: 'vec3* scale',
          name: 'scale',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word* color',
          name: 'color',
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
        {
          description: 'vec3* size',
          name: 'size',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'vec3* vramSize',
          name: 'vramSize',
          type: {
            addressSpace: 'unknown',
            direction: 'unknown',
            kind: 'pointer',
            target: {
              kind: 'record',
              name: 'vec3',
            },
          },
        },
        {
          description: 'word* optionalDisplay',
          name: 'optionalDisplay',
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
        description: 'void',
        kind: 'void',
      },
      resultWritten: false,
      review: 'declared',
    },
  },
  303: {
    name: 'motion.commitWorking',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
  304: {
    name: 'motion.add',
    family: 'motion',
    signature: {
      argumentWords: 7,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
        {
          description: 'word* registers',
          name: 'registers',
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
          description: 'byte* extra',
          name: 'extra',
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
          description: 'u32 extraBytes',
          name: 'extraBytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word group',
          name: 'group',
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
  305: {
    name: 'motion.setStartFrame',
    family: 'motion',
    signature: {
      argumentWords: 3,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'handle motionOrAll',
          name: 'motionOrAll',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 frame',
          name: 'frame',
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
  306: {
    name: 'motion.setRegisters',
    family: 'motion',
    signature: {
      argumentWords: 4,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'handle motion',
          name: 'motion',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word* registers',
          name: 'registers',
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
  307: {
    name: 'motion.update',
    family: 'motion',
    signature: {
      argumentWords: 3,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 frame',
          name: 'frame',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'bool skip',
          name: 'skip',
          type: {
            kind: 'boolean',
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
  308: {
    name: 'motion.setSpeed',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'f32 speed',
          name: 'speed',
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
  309: {
    name: 'motion.isActive',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'handle motion',
          name: 'motion',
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
  310: {
    name: 'motion.isGroupActive',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word group',
          name: 'group',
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
  311: {
    name: 'motion.isAnyActive',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
  312: {
    name: 'motion.skip',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'handle motion',
          name: 'motion',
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
  313: {
    name: 'motion.skipGroup',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word group',
          name: 'group',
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
  314: {
    name: 'motion.skipAll',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
  315: {
    name: 'motion.createCheckpoint',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 frame',
          name: 'frame',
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
  316: {
    name: 'motion.refreshCheckpoint',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle checkpoint',
          name: 'checkpoint',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'u32 frame',
          name: 'frame',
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
  317: {
    name: 'motion.freeCheckpoint',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle checkpoint',
          name: 'checkpoint',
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
  387: {
    name: 'motion.saveCheckpointEntry',
    family: 'motion',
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
          description: 'handle motionCheckpoint',
          name: 'motionCheckpoint',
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
  388: {
    name: 'motion.loadCheckpointEntry',
    family: 'motion',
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
          description: 'handle nullableMotionManager',
          name: 'nullableMotionManager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
          },
        },
        {
          description: 'word restoreFlags',
          name: 'restoreFlags',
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
  426: {
    name: 'particle.setAlpha',
    family: 'particle',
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
          description: 'i32 alpha',
          name: 'alpha',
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
  427: {
    name: 'particle.attachGraph',
    family: 'particle',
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
          description: 'word graphID',
          name: 'graphID',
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
  440: {
    name: 'motion.finish',
    family: 'motion',
    signature: {
      argumentWords: 1,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
  514: {
    name: 'motion.hasFilename',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
  535: {
    name: 'motion.addDelayed',
    family: 'motion',
    signature: {
      argumentWords: 8,
      controlCodes: [1],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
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
        {
          description: 'word* registers',
          name: 'registers',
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
          description: 'byte* extra',
          name: 'extra',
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
          description: 'u32 extraBytes',
          name: 'extraBytes',
          type: {
            bits: 32,
            kind: 'integer',
            signed: false,
          },
        },
        {
          description: 'word group',
          name: 'group',
          type: {
            bits: 32,
            kind: 'bits',
          },
        },
        {
          description: 'u32 delay',
          name: 'delay',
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
  586: {
    name: 'motion.setDefaultFlags',
    family: 'motion',
    signature: {
      argumentWords: 2,
      controlCodes: [2],
      parameters: [
        {
          description: 'handle manager',
          name: 'manager',
          type: {
            handleKind: 'unknown',
            kind: 'handle',
            ownership: 'unknown',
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
  669: {
    name: 'particle.loadExternalScript',
    family: 'particle',
    signature: {
      argumentWords: 6,
      controlCodes: [1],
      parameters: [
        {
          name: 'task',
          description: 'Particle or reviewed Base task ID',
          type: { kind: 'object-id', objectKind: 'Particle' },
        },
        {
          name: 'program',
          description: 'CP932 formatted PTCL resource name',
          type: {
            kind: 'pointer',
            addressSpace: 'vm',
            direction: 'in',
            target: { kind: 'format-string', encoding: 'CP932' },
          },
        },
        {
          name: 'texture',
          description: 'CP932 formatted image resource name',
          type: {
            kind: 'pointer',
            addressSpace: 'vm',
            direction: 'in',
            target: { kind: 'format-string', encoding: 'CP932' },
          },
        },
        {
          name: 'count',
          description: 'Unsigned particle count',
          type: { kind: 'integer', bits: 32, signed: false },
        },
        {
          name: 'registers32',
          description: 'VM pointer to32 copied register words',
          type: {
            kind: 'pointer',
            addressSpace: 'vm',
            direction: 'in',
            target: { kind: 'record', name: '32 floating-point register words' },
          },
        },
        {
          name: 'extraName',
          description: 'Owned CP932 formatted external packet name',
          type: {
            kind: 'pointer',
            addressSpace: 'vm',
            direction: 'in',
            target: { kind: 'format-string', encoding: 'CP932' },
          },
        },
      ],
      result: { description: 'Wrapper constant1', kind: 'integer', bits: 32, signed: false },
      resultWritten: true,
      review: 'declared',
    },
  },
  693: {
    name: 'particle.loadPlugin',
    family: 'particle',
    signature: {
      argumentWords: 6,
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
          description: 'format* program',
          name: 'program',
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
          description: 'format* texture',
          name: 'texture',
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
        {
          description: 'f32 priority',
          name: 'priority',
          type: {
            bits: 32,
            kind: 'float',
          },
        },
        {
          description: 'VMptr registers32',
          name: 'registers32',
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
};
