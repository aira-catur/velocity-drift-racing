// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), the
// engine hum follows the car, and the renderer paints what is there. The
// game moves between five screens: menu, countdown, race, results, paused.
//
// ?seed=N fixes the race. ?shot=start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?harness=1 runs a full headless
// race in the browser and writes its result into #test-result, for the
// automated play test.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRace, EVENT_COUNT, EVENT_FINISH, EVENT_GO, EVENT_LAP, lapOf, SCREEN_COUNTDOWN, SCREEN_MENU, SCREEN_PAUSED, SCREEN_RACE, SCREEN_RESULTS, startRace, stepRace } from './race.js';
import { EVENT_BUMP, EVENT_WALL } from './physics.js';
import { createRenderer } from './render.js';
import { autopilotPlayer } from './ai.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const harness = params.get('harness') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
canvas.width = 1280;
canvas.height = 720;
const status = document.getElementById('status');
const track = buildTrack();
const race = createRace(track, createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
race.bestLapMs = 0;
race.bestTotalMs = 0;

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** Headless play test: drive a whole race with the autopilot, report it. */
function runHarness() {
  const result = document.getElementById('test-result');
  const log = [];
  let frames = 0;
  let errors = 0;
  try {
    startRace(race);
    const limit = 60 * 60 * 8;
    for (let i = 0; i < limit; i += 1) {
      const control = autopilotPlayer(race.player, track, race.cars, race.rng, STEP);
      const events = stepRace(race, control, STEP);
      frames += 1;
      for (const car of race.cars) {
        if (!Number.isFinite(car.x) || !Number.isFinite(car.y) || !Number.isFinite(car.trackS)) {
          throw new Error(`non-finite state for ${car.driver.name} at frame ${frames}`);
        }
      }
      if (events & EVENT_LAP) log.push(`lap ${frames}`);
      if (race.screen === SCREEN_RESULTS) break;
    }
    const standings = race.standings.map((s) => `${s.name}:${s.finished ? 'F' : 'DNF'}`).join(',');
    result.textContent = JSON.stringify({
      ok: race.screen === SCREEN_RESULTS,
      frames,
      errors,
      screen: race.screen,
      playerFinishMs: race.player.finishMs,
      playerBestLapMs: race.player.bestLapMs,
      standings,
      log,
    });
  } catch (err) {
    errors += 1;
    result.textContent = JSON.stringify({ ok: false, frames, errors, error: String(err && err.message ? err.message : err) });
  }
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_MENU;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_MENU || screen === SCREEN_RESULTS) {
        startRace(race);
        screen = SCREEN_COUNTDOWN;
        announce('Countdown. Three, two, one.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Racing.');
      }
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_RESULTS || screen === SCREEN_RACE || screen === SCREEN_PAUSED)) {
      startRace(race);
      screen = SCREEN_COUNTDOWN;
      announce('Restarted. Countdown.');
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_RACE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Racing.');
      }
    }
  }

  function handleEvents(events) {
    if (events & EVENT_COUNT) audio.countBeep();
    if (events & EVENT_GO) audio.goBeep();
    if (events & EVENT_LAP) {
      audio.lapBeep();
      announce(`Lap ${lapOf(race.player)} of 3.`);
    }
    if (events & EVENT_WALL) audio.wallHit(true);
    if (events & EVENT_BUMP) audio.bump();
    if (events & EVENT_FINISH) {
      audio.finish();
      announce('Finished.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    audio.musicTick(1 / 60, screen === SCREEN_MENU);
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE)) {
        const control = screen === SCREEN_RACE
          ? { steer: input.steer(), throttle: input.throttle(), brake: input.brake(), drift: input.drifting() }
          : null;
        const events = stepRace(race, control, STEP);
        handleEvents(events);
        accumulator -= STEP;
        if (race.screen === SCREEN_RESULTS) screen = SCREEN_RESULTS;
        if (race.screen === SCREEN_RACE && screen === SCREEN_COUNTDOWN) screen = SCREEN_RACE;
      }
    } else {
      accumulator = 0;
    }
    const player = race.player;
    audio.engine(Math.abs(player.speed) / 640, input.throttle() === 1, player.drifting, screen === SCREEN_RACE);
    renderer.draw(race, screen);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RACE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Velocity Drift. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (harness) runHarness();
else if (shot) runShot(shot);
else runGame();
