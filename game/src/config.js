// Every tuning number, colour and driver in one place. The world is a fixed
// 4000x3200 logical area; the renderer follows the player car, so no rule
// below depends on the screen size.

export const STEP = 1 / 60;
export const VIEW = { width: 1280, height: 720 };

export const RACE = {
  laps: 3,
  cars: 6,
  // Pixels per second at full chat; the HUD shows speed * KMH_PER_PX.
  topSpeed: 640,
  kmhPerPx: 0.55,
  countdownStep: 0.85,
  bestLapKey: 'velocity-drift.best-lap-ms',
  bestTotalKey: 'velocity-drift.best-total-ms',
};

// Sunset Grand Prix: one closed loop with a shape you can recognise at a
// glance — a long main straight, a sweeping right-hander, a tight hairpin
// at the top, an S-bend through the middle and a curling left loop back
// home. Control points of the closed Catmull-Rom centreline, in world px.
// The start/finish line sits on the main straight at the first point.
export const TRACK_POINTS = [
  [700, 2600], [1500, 2620], [2300, 2580], [3000, 2450], [3500, 2150],
  [3720, 1700], [3600, 1200], [3250, 850], [2700, 700], [2150, 780],
  [1850, 1050], [1500, 950], [1100, 650], [650, 750], [380, 1150],
  [420, 1650], [700, 1950], [520, 2350],
];

export const TRACK = {
  halfWidth: 96,
  // Samples along the centreline; dense enough that the nearest-sample
  // lookup is smooth and cheap.
  samples: 2400,
  curbEvery: 2,
};

export const CAR = {
  length: 46,
  width: 22,
  radius: 24,
  accel: 430,
  brake: 780,
  reverseTop: 170,
  drag: 0.22,
  grassDrag: 1.6,
  steerRate: 2.9,
  grip: 8.5,
  driftGrip: 2.1,
  driftKick: 0.9,
};

// Six cars, six silhouettes and personalities. The player is YOU in crimson;
// the five rivals each have their own top speed, cornering nerve and
// aggression, so the field races differently every time.
export const DRIVERS = [
  { name: 'YOU', color: '#e63946', dark: '#8f1d27', number: '07', top: 1.0, nerve: 1.0, aggression: 0.5, spoiler: 'wing', isPlayer: true },
  { name: 'NOVA', color: '#f4a259', dark: '#9c5f1e', number: '12', top: 0.99, nerve: 0.94, aggression: 0.7, spoiler: 'wing', isPlayer: false },
  { name: 'KESTREL', color: '#2ec4b6', dark: '#14655e', number: '23', top: 0.97, nerve: 1.0, aggression: 0.45, spoiler: 'fin', isPlayer: false },
  { name: 'JUNO', color: '#9b5de5', dark: '#542a86', number: '34', top: 0.95, nerve: 0.88, aggression: 0.6, spoiler: 'wing', isPlayer: false },
  { name: 'ORION', color: '#a7c957', dark: '#5c7a24', number: '45', top: 0.93, nerve: 0.98, aggression: 0.35, spoiler: 'none', isPlayer: false },
  { name: 'VESPER', color: '#f15bb5', dark: '#8c2b66', number: '56', top: 0.91, nerve: 0.84, aggression: 0.8, spoiler: 'fin', isPlayer: false },
];

export const PALETTE = {
  grass: '#3f7a3a',
  grassDark: '#356b31',
  grassLight: '#44803d',
  asphalt: '#3a3f46',
  asphaltEdge: '#e8e8e8',
  curbRed: '#d7263d',
  curbWhite: '#f5f0e6',
  sand: '#c9a86a',
  water: '#2b6cb0',
  tree: '#1f4d1e',
  treeLight: '#2f6b2a',
  grandstand: '#5b6470',
  hudPanel: 'rgba(12, 16, 24, 0.78)',
  hudText: '#f5f1e6',
  hudMuted: '#aab3c0',
  hudAccent: '#ffd166',
  gold: '#ffd166',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const FONT_DISPLAY = '"Arial Black", "Segoe UI", system-ui, sans-serif';
