// The race itself: menu, countdown, racing, results. It owns the six
// cars, the clock, the lap counting and the standings — the renderer only
// paints what this module says, and the audio only plays what it reports.

import { CAR, DRIVERS, RACE, STEP, TRACK } from './config.js';
import { createCar, collideCars, stepCar, EVENT_BUMP, EVENT_DRIFT, EVENT_GRASS, EVENT_WALL } from './physics.js';
import { autopilotPlayer, driveCar } from './ai.js';
import { pointAt } from './track.js';

export const SCREEN_MENU = 'menu';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_RESULTS = 'results';
export const SCREEN_PAUSED = 'paused';

export const EVENT_LAP = 16;
export const EVENT_FINISH = 32;
export const EVENT_COUNT = 64;
export const EVENT_GO = 128;

const GO_HOLD = 0.7;

/** Grid slots: two columns, three rows, behind the start/finish line. */
function gridSlot(index, track) {
  const row = Math.floor(index / 2);
  const col = index % 2;
  const s = track.length - (46 + row * 62);
  const p = pointAt(track, s);
  const side = col === 0 ? -42 : 42;
  return {
    x: p.x - Math.sin(p.heading) * side,
    y: p.y + Math.cos(p.heading) * side,
    heading: p.heading,
    s,
  };
}

export function createRace(track, rng) {
  const race = {
    track,
    rng,
    screen: SCREEN_MENU,
    cars: [],
    raceMs: 0,
    countdownMs: 0,
    goMs: 0,
    lastCount: 4,
    player: null,
    particles: [],
    standings: [],
    bestLapMs: 0,
    bestTotalMs: 0,
    message: '',
    messageMs: 0,
  };
  resetGrid(race);
  return race;
}

/** Put all six cars on the grid and clear the clock. */
export function resetGrid(race) {
  const { track, rng } = race;
  race.cars = DRIVERS.map((driver, index) => {
    const slot = gridSlot(index, track);
    const car = createCar(driver, slot.x, slot.y, slot.heading);
    car.trackS = slot.s;
    car.sample = 0;
    car.prevArc = slot.s;
    car.lapStartS = slot.s;
    car.lap = 0;
    // Each rival picks its own racing line for the race.
    car.driver = { ...driver, lineOffset: driver.isPlayer ? 0 : rng.range(-46, 46) };
    return car;
  });
  race.player = race.cars[0];
  race.raceMs = 0;
  race.countdownMs = RACE.countdownStep * 3;
  race.goMs = 0;
  race.lastCount = 4;
  race.particles = [];
  race.standings = [];
  race.message = '';
  race.messageMs = 0;
}

/** Read a saved best time (ms) from this browser, or 0 when there is none. */
export function readBest(key) {
  try {
    return Number.parseInt(window.localStorage.getItem(key) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

export function saveBest(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Storage can be off: the best then lasts this visit only.
  }
}

function formatMs(ms) {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export { formatMs };

/** Live position of a car: 1 is first. Ties break by who is further along. */
export function positionOf(race, car) {
  let position = 1;
  for (const other of race.cars) {
    if (other !== car && other.trackS > car.trackS) position += 1;
  }
  return position;
}

/** Current lap of a car, 1-based and capped at the race length. */
export function lapOf(car) {
  return Math.min(RACE.laps, car.lap + 1);
}

/** Advance every car's progress along the track after its physics step. */
function updateProgress(race, car, dt) {
  const track = race.track;
  const arc = track.arc[car.sample];
  let delta = arc - car.prevArc;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  // A jump bigger than the car actually drove is a nearest-sample
  // artefact (cutting a corner across the grass): ignore the excess, so
  // a shortcut can never buy progress.
  const maxStep = Math.abs(car.speed) * dt + 8;
  if (delta > maxStep) delta = maxStep;
  if (delta < -maxStep) delta = -maxStep;
  car.prevArc = arc;
  car.trackS += delta;
}

function spawnSparks(race, car, count) {
  for (let i = 0; i < count; i += 1) {
    const a = race.rng.next() * Math.PI * 2;
    const sp = 120 + race.rng.next() * 260;
    race.particles.push({
      kind: 'spark', x: car.x, y: car.y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.35 + race.rng.next() * 0.25, maxLife: 0.6,
    });
  }
}

function spawnSmoke(race, car) {
  race.particles.push({
    kind: 'smoke', x: car.x - Math.cos(car.angle) * 18, y: car.y - Math.sin(car.angle) * 18,
    vx: -Math.cos(car.angle) * 30 + race.rng.range(-20, 20),
    vy: -Math.sin(car.angle) * 30 + race.rng.range(-20, 20),
    life: 0.7, maxLife: 0.7,
  });
}

function stepParticles(race, dt) {
  for (let i = race.particles.length - 1; i >= 0; i -= 1) {
    const p = race.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 2.4 * dt;
    p.vy *= 1 - 2.4 * dt;
    if (p.life <= 0) race.particles.splice(i, 1);
  }
  if (race.particles.length > 420) race.particles.splice(0, race.particles.length - 420);
}

/** Start the countdown from the menu. */
export function startRace(race) {
  resetGrid(race);
  race.screen = SCREEN_COUNTDOWN;
  race.lastCount = 4;
  race.bestLapMs = readBest(RACE.bestLapKey);
  race.bestTotalMs = readBest(RACE.bestTotalKey);
}

/** Build the final standings once the player crosses the line. */
function buildStandings(race) {
  const leader = race.cars.reduce((best, car) => (car.trackS > best.trackS ? car : best), race.cars[0]);
  race.standings = [...race.cars]
    .sort((a, b) => b.trackS - a.trackS)
    .map((car) => ({
      name: car.driver.name,
      color: car.driver.color,
      number: car.driver.number,
      isPlayer: car.driver.isPlayer,
      finished: car.finished,
      timeMs: car.finished ? car.finishMs : 0,
      gapMs: car.finished ? 0 : Math.round(((leader.trackS - car.trackS) / (RACE.topSpeed * 0.8)) * 1000),
      laps: car.lap,
      bestLapMs: car.bestLapMs,
    }));
  const player = race.player;
  if (!race.bestTotalMs || player.finishMs < race.bestTotalMs) {
    race.bestTotalMs = player.finishMs;
    saveBest(RACE.bestTotalKey, player.finishMs);
  }
  if (player.bestLapMs && (!race.bestLapMs || player.bestLapMs < race.bestLapMs)) {
    race.bestLapMs = player.bestLapMs;
    saveBest(RACE.bestLapKey, player.bestLapMs);
  }
}

/**
 * Advance the race one fixed step. `control` is the player's input (or
 * null while the countdown holds the cars). Returns event flags for audio
 * and particles: wall, bump, drift, grass, lap, finish, countdown, go.
 */
export function stepRace(race, control, dt) {
  let events = 0;
  const track = race.track;

  if (race.screen === SCREEN_COUNTDOWN) {
    race.countdownMs -= dt;
    const count = Math.ceil(race.countdownMs / RACE.countdownStep);
    if (count < race.lastCount && count >= 1) {
      race.lastCount = count;
      events |= EVENT_COUNT;
    }
    if (race.countdownMs <= 0) {
      race.screen = SCREEN_RACE;
      race.goMs = GO_HOLD;
      race.raceMs = 0;
      for (const car of race.cars) {
        car.lapStartS = car.trackS;
        car.lastLapStartMs = 0;
        car.lap = 0;
      }
      events |= EVENT_GO;
    }
    return events;
  }
  if (race.screen !== SCREEN_RACE) return events;

  if (race.goMs > 0) race.goMs -= dt;
  race.raceMs += dt * 1000;
  const playerS = race.player.trackS;

  for (const car of race.cars) {
    const input = car.driver.isPlayer
      ? (control ?? { steer: 0, throttle: 0, brake: 0, drift: false })
      : driveCar(car, track, playerS, race.cars, race.rng, dt);
    const carEvents = stepCar(car, input, track, dt);
    updateProgress(race, car, dt);
    if (carEvents & EVENT_WALL) {
      events |= EVENT_WALL;
      spawnSparks(race, car, 10);
    }
    if (carEvents & EVENT_BUMP) {
      events |= EVENT_BUMP;
      spawnSparks(race, car, 6);
    }
    if (carEvents & EVENT_DRIFT) {
      events |= EVENT_DRIFT;
      if (race.rng.next() < 0.5) spawnSmoke(race, car);
    }
    if (carEvents & EVENT_GRASS) events |= EVENT_GRASS;
    // A lap completes only after a full circuit from the start line —
    // the short roll from the grid to the line is not a lap.
    const sinceLapStart = car.trackS - car.lapStartS;
    if (sinceLapStart >= track.length && !car.finished) {
      car.lapStartS += track.length;
      const lapMs = race.raceMs - car.lastLapStartMs;
      car.lastLapStartMs = race.raceMs;
      if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lap += 1;
      if (car.driver.isPlayer) {
        events |= EVENT_LAP;
        race.message = car.lap >= RACE.laps ? 'FINISH!' : car.lap === RACE.laps - 1 ? 'FINAL LAP' : `LAP ${car.lap + 1}`;
        race.messageMs = 1.6;
      }
      if (car.lap >= RACE.laps) {
        car.finished = true;
        car.finishMs = race.raceMs;
        if (car.driver.isPlayer) {
          events |= EVENT_FINISH;
          buildStandings(race);
          race.screen = SCREEN_RESULTS;
          return events;
        }
      }
    }
  }
  collideCars(race.cars);
  stepParticles(race, dt);
  if (race.messageMs > 0) race.messageMs -= dt;
  return events;
}
