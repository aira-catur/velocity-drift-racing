// The car: a velocity vector split into forward speed and lateral slip,
// so a hard steer at speed slides the tail out instead of turning on a
// rail. Walls, grass and other cars all push back through the same step.

import { CAR, RACE, TRACK } from './config.js';
import { trackQuery } from './track.js';

export const EVENT_WALL = 1;
export const EVENT_BUMP = 2;
export const EVENT_DRIFT = 4;
export const EVENT_GRASS = 8;

/** A fresh car on the grid: `s` is its arc distance along the track. */
export function createCar(driver, x, y, heading) {
  return {
    driver,
    x, y,
    angle: heading,
    vx: 0, vy: 0,
    speed: 0,
    slip: 0,
    sample: 0,
    trackS: 0,
    lap: 0,
    finished: false,
    finishMs: 0,
    bestLapMs: 0,
    lastLapStartMs: 0,
    lapStartS: 0,
    offTrack: false,
    drifting: false,
    wallHits: 0,
    wallCooldown: 0,
    bumpCooldown: 0,
    lapStartS: 0,
  };
}

/** Forward speed along the car's nose, from its velocity vector. */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

/** Sideways speed across the car's nose: large when the tail is out. */
export function lateralSpeed(car) {
  return -car.vx * Math.sin(car.angle) + car.vy * Math.cos(car.angle);
}

/**
 * Advance one car a fixed step. `control` is { steer (-1..1), throttle
 * 0/1, brake 0/1, drift bool }. Returns event flags for sound and sparks.
 */
export function stepCar(car, control, track, dt) {
  let events = 0;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let forward = forwardSpeed(car);
  let lateral = lateralSpeed(car);

  // Throttle, brake and reverse, with drag that grows on grass.
  const query = trackQuery(track, car.x, car.y, car.sample);
  car.sample = query.index;
  const onRoad = query.distance < TRACK.halfWidth;
  car.offTrack = !onRoad;
  if (control.throttle) forward += CAR.accel * dt;
  if (control.brake) {
    forward -= (forward > 20 ? CAR.brake : CAR.accel * 0.6) * dt;
    if (forward < -CAR.reverseTop) forward = -CAR.reverseTop;
  }
  const drag = CAR.drag + (onRoad ? 0 : CAR.grassDrag);
  forward -= forward * drag * dt;
  const top = RACE.topSpeed * car.driver.top;
  if (forward > top) forward = top;
  if (Math.abs(forward) < 4 && !control.throttle && !control.brake) forward = 0;

  // Steering bites less the faster you go, and a handbrake (or a hard
  // steer at speed) loosens the rear grip so the car drifts.
  const steerAuthority = 1 / (1 + Math.abs(forward) / 850);
  const steer = control.steer * CAR.steerRate * steerAuthority * Math.sign(forward || 1);
  car.angle += steer * dt;
  const wantDrift = control.drift || (Math.abs(control.steer) > 0.85 && Math.abs(forward) > 380);
  car.drifting = wantDrift && Math.abs(forward) > 120;
  if (car.drifting) {
    lateral += steer * CAR.driftKick * Math.abs(forward) * dt * 2.4;
    events |= EVENT_DRIFT;
  }
  const grip = car.drifting ? CAR.driftGrip : CAR.grip;
  lateral *= Math.exp(-grip * dt);
  if (car.drifting && Math.abs(lateral) > 60) events |= EVENT_DRIFT;

  // Rebuild the velocity from forward + lateral and move.
  const nx = Math.cos(car.angle);
  const ny = Math.sin(car.angle);
  car.vx = nx * forward - ny * lateral;
  car.vy = ny * forward + nx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = forward;
  car.slip = lateral;
  if (car.bumpCooldown > 0) car.bumpCooldown -= dt;
  if (car.wallCooldown > 0) car.wallCooldown -= dt;

  // Walls: the road edge is a hard line. Cross it and the car is pushed
  // back, its outward velocity is reflected, and it loses speed.
  const after = trackQuery(track, car.x, car.y, car.sample);
  car.sample = after.index;
  const limit = TRACK.halfWidth - CAR.width / 2 + 4;
  if (after.distance > limit) {
    const p = track.points[after.index];
    const heading = track.headings[after.index];
    const sideSign = after.side >= 0 ? 1 : -1;
    const nx2 = -Math.sin(heading) * sideSign;
    const ny2 = Math.cos(heading) * sideSign;
    car.x = p[0] + nx2 * limit;
    car.y = p[1] + ny2 * limit;
    const outward = car.vx * nx2 + car.vy * ny2;
    if (outward > 0) {
      car.vx -= nx2 * outward * 1.35;
      car.vy -= ny2 * outward * 1.35;
      car.vx *= 0.82;
      car.vy *= 0.82;
      if (outward > 120 && car.wallCooldown <= 0) {
        events |= EVENT_WALL;
        car.wallHits += 1;
        car.wallCooldown = 0.5;
      }
    }
    car.speed = forwardSpeed(car);
  }
  if (!onRoad) events |= EVENT_GRASS;
  return events;
}

/**
 * Car-to-car contact: circles push apart and trade velocity along the
 * line between them, so a tap spins nobody out but a shunt costs speed.
 */
export function collideCars(cars) {
  let events = 0;
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = CAR.radius * 2 - 4;
      if (dist >= min || dist === 0) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (min - dist) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.55;
        a.vx -= nx * impulse;
        a.vy -= ny * impulse;
        b.vx += nx * impulse;
        b.vy += ny * impulse;
        if (rel < -140 && a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
          events |= EVENT_BUMP;
          a.bumpCooldown = 0.4;
          b.bumpCooldown = 0.4;
        }
      }
    }
  }
  return events;
}
