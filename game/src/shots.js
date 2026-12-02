// The screenshot scenes behind ?shot=start|play|end. Each one plays the
// real rules forward from a fresh grid for a fixed number of steps, with
// the autopilot driving the player car, so the frame is what a real race
// looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { autopilotPlayer } from './ai.js';
import { SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_RESULTS, stepRace } from './race.js';

const PLAY_SECONDS = 34;
const BATTLE_MIN_MS = 9000;
const BATTLE_MAX_SECONDS = 75;
const BATTLE_GAP_PX = 170;
const END_LIMIT_SECONDS = 600;

/**
 * Set `race` to the named scene (start, play or end; any other name is
 * start) and return the screen to draw over it.
 */
export function stageShot(name, race) {
  if (name === 'play') {
    race.screen = SCREEN_RACE;
    race.countdownMs = 0;
    race.goMs = 0;
    race.raceMs = 0;
    for (const car of race.cars) {
      car.lapStartS = car.trackS;
      car.lastLapStartMs = 0;
    }
    // A battle frame, not a lonely one: play forward until a rival is
    // right on the player's tail (or nose) at speed, so the frame shows a
    // fight, not a time trial. Falls back to the fixed time if the pack
    // never bunches up again.
    let staged = false;
    for (let i = 0; i < BATTLE_MAX_SECONDS / STEP; i += 1) {
      const control = autopilotPlayer(race.player, race.track, race.cars, race.rng, STEP);
      if (race.screen !== SCREEN_RACE) break;
      stepRace(race, control, STEP);
      if (race.raceMs < BATTLE_MIN_MS || Math.abs(race.player.speed) < 300) continue;
      let nearest = Infinity;
      for (const car of race.cars) {
        if (car === race.player) continue;
        const d = Math.hypot(car.x - race.player.x, car.y - race.player.y);
        if (d < nearest) nearest = d;
      }
      if (nearest < BATTLE_GAP_PX) {
        staged = true;
        break;
      }
    }
    if (!staged) {
      for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
        const control = autopilotPlayer(race.player, race.track, race.cars, race.rng, STEP);
        if (race.screen !== SCREEN_RACE) break;
        stepRace(race, control, STEP);
      }
    }
    return { screen: SCREEN_RACE };
  }
  if (name === 'end') {
    race.screen = SCREEN_RACE;
    race.countdownMs = 0;
    race.goMs = 0;
    race.raceMs = 0;
    for (const car of race.cars) {
      car.lapStartS = car.trackS;
      car.lastLapStartMs = 0;
    }
    for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
      const control = autopilotPlayer(race.player, race.track, race.cars, race.rng, STEP);
      if (race.screen !== SCREEN_RACE) break;
      stepRace(race, control, STEP);
    }
    return { screen: race.screen === SCREEN_RESULTS ? SCREEN_RESULTS : SCREEN_RACE };
  }
  // Start: the grid, the countdown showing 3, the whole field in frame.
  race.screen = SCREEN_COUNTDOWN;
  race.countdownMs = 2.6;
  race.lastCount = 4;
  return { screen: SCREEN_COUNTDOWN };
}
