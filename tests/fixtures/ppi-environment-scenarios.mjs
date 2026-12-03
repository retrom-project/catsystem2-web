// SPDX-License-Identifier: MPL-2.0
const frames = (count) => Array.from({ length: count }, (_, frame) => ({ frame }));
export const PPI_ENVIRONMENT_SCENARIOS = [
  {
    name: 'paper',
    label: 'resolved scene shape, warm leaders without tails',
    pluginSHA256: 'eb024cd6f8a5775ee30f974912d374a9755a04c03ba91fcfebedf07ffa49bcd8',
    options: { count: 75, width: 64, height: 32, registers: [1, 1000, 10, 50, 1, 1, 1] },
    actions: [
      ...frames(4),
      { frame: 90 },
      { frame: 900 },
      { frame: 1100 },
      { frame: 1101 },
      { stop: true },
    ],
  },
  {
    name: 'paper',
    label: 'grouped tails, retirement, reuse and CRT continuation across restart',
    pluginSHA256: 'eb024cd6f8a5775ee30f974912d374a9755a04c03ba91fcfebedf07ffa49bcd8',
    options: { count: 10, width: 31, height: 81, registers: [2, 30, 20, 50, 1, 1, 1] },
    actions: [...frames(81), { stop: true }, { start: true }, { frame: 0 }, { frame: 3 }],
  },
  {
    name: 'paper',
    label: 'completed finite groups retain records without respawn',
    pluginSHA256: 'eb024cd6f8a5775ee30f974912d374a9755a04c03ba91fcfebedf07ffa49bcd8',
    options: { count: 15, width: 32, height: 32, registers: [3, 5, 10, 60, 3, 0, 0] },
    actions: [...frames(24), { frame: 30 }, { stop: true }],
  },
  {
    name: 'paper',
    label: 'live registers remain Init-cached, same frame still advances rotation and tails',
    pluginSHA256: 'eb024cd6f8a5775ee30f974912d374a9755a04c03ba91fcfebedf07ffa49bcd8',
    options: { count: 12, width: 64, height: 32, registers: [3, 20, 15, 50, 2, 1, 1] },
    actions: [
      { frame: 0 },
      { frame: 1 },
      { frame: 1, registers: [1, 1, -10, 0, 1, 0, 0] },
      { frame: 7 },
      { frame: 30 },
      { frame: 31 },
      { frame: 31 },
      { stop: true },
    ],
  },
  {
    name: 'paper',
    label: 'zero particles still consume the Exec emission draw',
    pluginSHA256: 'eb024cd6f8a5775ee30f974912d374a9755a04c03ba91fcfebedf07ffa49bcd8',
    options: { count: 0, width: 0, height: 0, registers: [0, 5, 10, 60, 1, 0, 0] },
    actions: [{ frame: 0 }, { frame: 1 }, { frame: 10 }, { stop: true }],
  },
];
export const environmentPPIOptions = (scenario) => ({
  name: scenario.name + '.ppi',
  screenWidth: 1280,
  screenHeight: 720,
  ...scenario.options,
});
