// The rivals — and the autopilot that drives the player car for the
// staged screenshots. Every driver chases a point ahead on the centreline
// and brakes for the sharpest corner it can see coming; each has its own
// top speed, nerve and racing line, and a gentle rubber band keeps the
// field close for a whole race instead of spreading out.

import { RACE } from './config.js';
import { angleDifference, maxCurvatureAhead, pointAt } from './track.js';

// Lateral acceleration a car can hold through a corner: the target speed
// for a corner of curvature c is sqrt(LAT_ACCEL / c), so a sharp hairpin
// (radius ~114 px on this circuit) rewards braking early and a sweeper
// rewards carrying speed.
const LAT_ACCEL = 700;
const LOOKAHEAD_BASE = 110;

/** The control input for one car this step: steer, throttle, brake, drift. */
export function driveCar(car, track, playerS, allCars, rng, dt) {
  const driver = car.driver;
  const speed = Math.abs(car.speed);

  // Rubber band: a rival behind the player finds a little extra pace, a
  // rival ahead gives a little back. Capped, so it stays close, never fake.
  let band = 1;
  if (!driver.isPlayer && playerS !== null) {
    const gap = (playerS - car.trackS) / track.length;
    band = 1 + Math.max(-0.06, Math.min(0.09, gap * 0.55));
  }
  const top = RACE.topSpeed * driver.top * band;

  // Corner speed: look ahead, find the sharpest bend coming, brake for it.
  const lookSpeed = 150 + speed * 0.55;
  const worst = maxCurvatureAhead(track, car.trackS, lookSpeed);
  const cornerSpeed = Math.sqrt(LAT_ACCEL / Math.max(worst, 0.00012)) * driver.nerve;
  const targetSpeed = Math.min(top, cornerSpeed);

  // Aim at a point ahead on the centreline, offset onto this driver's own
  // racing line — and off it to slip past a slower car directly ahead.
  const lookahead = LOOKAHEAD_BASE + speed * 0.28;
  const aim = pointAt(track, car.trackS + lookahead);
  let offset = driver.lineOffset ?? 0;
  const ahead = carAhead(car, allCars);
  if (ahead && ahead.gap < 110 && ahead.speed < speed) {
    offset = ahead.side > 0 ? -52 : 52;
  }
  const tx = aim.x - Math.sin(aim.heading) * offset;
  const ty = aim.y + Math.cos(aim.heading) * offset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let steer = angleDifference(car.angle, wantAngle) * 2.4;
  steer = Math.max(-1, Math.min(1, steer));

  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed * 1.06 ? 1 : 0;
  // A nervous driver lifts instead of braking; an aggressive one dives in
  // late and leans on the handbrake through medium corners — never through
  // the hairpin, where a slide runs wide into the wall.
  const drift = driver.aggression > 0.6 && worst > 0.0009 && worst < 0.0022 && car.speed > 380 && Math.abs(steer) > 0.7;
  return { steer, throttle, brake, drift };
}

/** The nearest car directly ahead of `car` on the track, if any. */
function carAhead(car, allCars) {
  let best = null;
  for (const other of allCars) {
    if (other === car) continue;
    const gap = other.trackS - car.trackS;
    if (gap <= 0 || gap > 320) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const forward = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    if (forward < 0) continue;
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (best === null || gap < best.gap) {
      best = { gap, side, speed: other.speed };
    }
  }
  return best;
}

/**
 * The screenshot autopilot: drives the player car with the same rules as
 * the best rival, so a staged frame is a frame a real race produces.
 */
export function autopilotPlayer(car, track, allCars, rng, dt) {
  const standIn = { ...car.driver, isPlayer: false, top: 1.0, nerve: 0.97, aggression: 0.5, lineOffset: 0 };
  const ghost = { ...car, driver: standIn };
  return driveCar(ghost, track, null, allCars, rng, dt);
}
