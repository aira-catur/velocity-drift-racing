// The circuit: a closed Catmull-Rom spline through the control points,
// sampled densely once at boot. Everything the race needs — where a car is
// on the track, how far along it has travelled, how sharp the road ahead
// is — comes from these samples, never from a picture of the track.

import { TRACK, TRACK_POINTS } from './config.js';

/** One Catmull-Rom segment between p1 and p2, with p0 and p3 as neighbours. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centreline: points, headings, arc lengths, curvature. */
export function buildTrack() {
  const n = TRACK_POINTS.length;
  const count = TRACK.samples;
  const points = [];
  const headings = [];
  const arc = [0];
  for (let i = 0; i < count; i += 1) {
    const u = (i / count) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p = catmullRom(
      TRACK_POINTS[(seg - 1 + n) % n],
      TRACK_POINTS[seg],
      TRACK_POINTS[(seg + 1) % n],
      TRACK_POINTS[(seg + 2) % n],
      t,
    );
    points.push(p);
    if (i > 0) {
      const dx = p[0] - points[i - 1][0];
      const dy = p[1] - points[i - 1][1];
      arc.push(arc[i - 1] + Math.hypot(dx, dy));
    }
  }
  const dx0 = points[0][0] - points[count - 1][0];
  const dy0 = points[0][1] - points[count - 1][1];
  const length = arc[count - 1] + Math.hypot(dx0, dy0);
  for (let i = 0; i < count; i += 1) {
    const a = points[(i + 1) % count];
    const b = points[(i - 1 + count) % count];
    headings.push(Math.atan2(a[1] - b[1], a[0] - b[0]));
  }
  // Curvature from the heading change over a short window; the AI brakes
  // for it and the renderer paints kerbs where it is high.
  const curvature = [];
  const window = 14;
  for (let i = 0; i < count; i += 1) {
    let turn = headings[(i + window) % count] - headings[(i - window + count) % count];
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const span = arc[(i + window) % count] - arc[(i - window + count) % count];
    curvature.push(Math.abs(turn) / Math.max(1, Math.abs(span) || 1));
  }
  return { points, headings, arc, curvature, length, count };
}

/** World bounds of the centreline, for the camera clamp and the menu map. */
export function trackBounds(track) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p[0]);
    minY = Math.min(minY, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  }
  return { minX, minY, maxX, maxY };
}

/** Index of the sample nearest (x, y); `hint` starts the search nearby. */
export function nearestSample(track, x, y, hint) {
  const { points, count } = track;
  let best = hint ?? 0;
  let bestDist = Infinity;
  // A local window around the hint is enough for a car that moves a little
  // each step; a full sweep runs only when no hint is given (first frame).
  if (hint === undefined || hint === null) {
    for (let i = 0; i < count; i += 1) {
      const dx = points[i][0] - x;
      const dy = points[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }
  const span = 90;
  for (let k = -span; k <= span; k += 1) {
    const i = (((hint + k) % count) + count) % count;
    const dx = points[i][0] - x;
    const dy = points[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/**
 * Signed distance from (x, y) to the centreline, and how far along the
 * track that nearest point sits. Positive distance means left of the road
 * direction; the sign only matters for drawing kerbs and the racing line.
 */
export function trackQuery(track, x, y, hint) {
  const index = nearestSample(track, x, y, hint);
  const p = track.points[index];
  const heading = track.headings[index];
  const dx = x - p[0];
  const dy = y - p[1];
  const along = dx * Math.cos(heading) + dy * Math.sin(heading);
  const side = -dx * Math.sin(heading) + dy * Math.cos(heading);
  return { index, distance: Math.abs(side), side, along, arc: track.arc[index] };
}

/** Centreline point, heading and curvature at arc distance `s` (wraps). */
export function pointAt(track, s) {
  const wrapped = ((s % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = track.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.arc[mid] <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const j = (i + 1) % track.count;
  const span = (track.arc[j] > track.arc[i] ? track.arc[j] - track.arc[i] : track.length - track.arc[i]);
  const t = span > 0 ? (wrapped - track.arc[i]) / span : 0;
  const x = track.points[i][0] + (track.points[j][0] - track.points[i][0]) * t;
  const y = track.points[i][1] + (track.points[j][1] - track.points[i][1]) * t;
  return { x, y, heading: track.headings[i], curvature: track.curvature[i], index: i };
}

/** Sharpest curvature within `ahead` px of arc distance `s`. */
export function maxCurvatureAhead(track, s, ahead) {
  let worst = 0;
  const steps = 10;
  for (let k = 0; k <= steps; k += 1) {
    const c = pointAt(track, s + (ahead * k) / steps).curvature;
    if (c > worst) worst = c;
  }
  return worst;
}

/** Smallest signed angle from `from` to `to`, in (-PI, PI]. */
export function angleDifference(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}
