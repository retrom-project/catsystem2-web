// SPDX-License-Identifier: MPL-2.0
// Authored public host inputs, without game script or texture data.
const options = {
  name: 'happy.ppi',
  width: 96,
  height: 192,
  screenWidth: 960,
  screenHeight: 540,
  registers: [300, 200, 80, 300, 40, 10, 40, 100],
  attachPlane: 12,
};
const dense = Array.from({ length: 181 }, (_, frame) => ({
  frame,
  capture: [0, 1, 2, 15, 30, 50, 80, 100, 120, 150, 180].includes(frame),
}));
export const HAPPY_SCENARIOS = [
  {
    name: 'emission-and-respawn',
    options: { ...options, count: 4 },
    actions: dense,
  },
  {
    name: 'irregular-calls-and-restart',
    options: { ...options, count: 3, width: 47, height: 83 },
    actions: [
      ...[0, 0, 7, 15, 15, 30, 75, 130, 131, 150, 180, 200].map((frame) => ({
        frame,
        capture: true,
      })),
      { stop: true, capture: true },
      { start: true, registers: [140, 360, 125, -140, -3, 1, 2, 3], capture: true },
      ...[0, 1, 2, 3, 4, 5, 8, 15, 22].map((frame) => ({ frame, capture: true })),
    ],
  },
  {
    name: 'suppress-respawn',
    options: { ...options, count: 2, registers: [200, 100, 100, 80, 10, 2, 3, 4] },
    actions: dense.map((action) =>
      action.frame === 30 ? { ...action, registers: [-9999, 900, 50, 30, 20, 7, 10, 20] } : action,
    ),
  },
  {
    name: 'unsigned-delta-and-zero-durations',
    options: { ...options, count: 1, registers: [0, 0, 0, 0, 0, 0, 0, 0] },
    actions: [
      ...dense.slice(0, 31),
      ...[31, 31, 37, 0xffffffff, 0, 7, 7, 60].map((frame) => ({ frame, capture: true })),
    ],
  },
  { name: 'zero-particles', options: { ...options, count: 0 }, actions: dense.slice(0, 31) },
];
