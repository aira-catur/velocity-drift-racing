// The painter: a top-down camera that follows the player car, the sunset
// circuit with kerbs and a chequered start line, six cars told apart by
// colour and silhouette, particles, speed lines, and a HUD that stays off
// the road. All drawing is vector shapes on one canvas — no images.

import { CAR, FONT, FONT_DISPLAY, PALETTE, RACE, TRACK, VIEW } from './config.js';
import { formatMs, lapOf, positionOf, SCREEN_COUNTDOWN, SCREEN_MENU, SCREEN_PAUSED, SCREEN_RACE, SCREEN_RESULTS } from './race.js';
import { trackBounds } from './track.js';

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const decorations = buildDecorations();
  const marks = [];

  /** Trees, a lake, grandstands and tyre stacks placed off the road. */
  function buildDecorations() {
    const items = [];
    let seed = 1234567;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    return { items, rand };
  }

  // Decorations are placed lazily once the track exists (first draw).
  let placed = false;
  function placeDecorations(track) {
    if (placed) return;
    placed = true;
    const { items, rand } = decorations;
    const bounds = trackBounds(track);
    // A lake in the infield's open ground, bottom-left of the circuit.
    items.push({ kind: 'lake', x: 1050, y: 1750, rx: 330, ry: 210 });
    items.push({ kind: 'lake', x: 3050, y: 1350, rx: 240, ry: 150 });
    // Grandstands along the main straight.
    for (let i = 0; i < 5; i += 1) {
      items.push({ kind: 'stand', x: 900 + i * 330, y: 2760, w: 260, h: 70 });
    }
    // Trees scattered where the road is not.
    for (let i = 0; i < 260; i += 1) {
      const x = bounds.minX - 120 + rand() * (bounds.maxX - bounds.minX + 240);
      const y = bounds.minY - 120 + rand() * (bounds.maxY - bounds.minY + 240);
      let clear = true;
      for (let s = 0; s < track.count; s += 12) {
        const dx = track.points[s][0] - x;
        const dy = track.points[s][1] - y;
        if (dx * dx + dy * dy < (TRACK.halfWidth + 70) * (TRACK.halfWidth + 70)) {
          clear = false;
          break;
        }
      }
      if (clear) items.push({ kind: 'tree', x, y, r: 16 + rand() * 22 });
    }
    // Tyre stacks guarding the hairpin's outside.
    for (let i = 0; i < 8; i += 1) {
      const a = -0.6 + i * 0.35;
      items.push({ kind: 'tyres', x: 3560 + Math.cos(a) * 190, y: 1180 + Math.sin(a) * 190 });
    }
  }

  function drawTrack(ctx2, track, camera) {
    const { points, count } = track;
    ctx2.lineJoin = 'round';
    ctx2.lineCap = 'round';
    // Grass base for the visible window.
    ctx2.fillStyle = PALETTE.grass;
    ctx2.fillRect(camera.x, camera.y, camera.w, camera.h);
    // Mown stripes across the grass, for texture at speed.
    ctx2.fillStyle = PALETTE.grassLight;
    const stripe = 260;
    const startStripe = Math.floor(camera.y / stripe) * stripe;
    for (let y = startStripe; y < camera.y + camera.h; y += stripe * 2) {
      ctx2.fillRect(camera.x, y, camera.w, stripe);
    }
    // Decorations in view.
    for (const item of decorations.items) {
      if (item.x < camera.x - 400 || item.x > camera.x + camera.w + 400
        || item.y < camera.y - 400 || item.y > camera.y + camera.h + 400) continue;
      if (item.kind === 'lake') {
        ctx2.fillStyle = PALETTE.water;
        ctx2.beginPath();
        ctx2.ellipse(item.x, item.y, item.rx, item.ry, 0, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.strokeStyle = PALETTE.sand;
        ctx2.lineWidth = 10;
        ctx2.stroke();
      } else if (item.kind === 'stand') {
        ctx2.fillStyle = PALETTE.grandstand;
        ctx2.fillRect(item.x, item.y, item.w, item.h);
        ctx2.fillStyle = '#7d8794';
        for (let r = 0; r < 3; r += 1) ctx2.fillRect(item.x + 8, item.y + 8 + r * 20, item.w - 16, 10);
      } else if (item.kind === 'tree') {
        ctx2.fillStyle = PALETTE.tree;
        ctx2.beginPath();
        ctx2.arc(item.x, item.y, item.r, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = PALETTE.treeLight;
        ctx2.beginPath();
        ctx2.arc(item.x - item.r * 0.25, item.y - item.r * 0.25, item.r * 0.55, 0, Math.PI * 2);
        ctx2.fill();
      } else if (item.kind === 'tyres') {
        ctx2.fillStyle = '#22252a';
        ctx2.beginPath();
        ctx2.arc(item.x, item.y, 20, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = '#3a3f46';
        ctx2.beginPath();
        ctx2.arc(item.x, item.y, 11, 0, Math.PI * 2);
        ctx2.fill();
      }
    }
    // The road: pale edge, asphalt, then a dashed centre line.
    const path = new Path2D();
    path.moveTo(points[0][0], points[0][1]);
    for (let i = 2; i <= count; i += 2) {
      const p = points[i % count];
      path.lineTo(p[0], p[1]);
    }
    path.closePath();
    ctx2.strokeStyle = PALETTE.asphaltEdge;
    ctx2.lineWidth = TRACK.halfWidth * 2 + 10;
    ctx2.stroke(path);
    ctx2.strokeStyle = PALETTE.asphalt;
    ctx2.lineWidth = TRACK.halfWidth * 2;
    ctx2.stroke(path);
    ctx2.strokeStyle = 'rgba(232, 232, 232, 0.55)';
    ctx2.lineWidth = 4;
    ctx2.setLineDash([26, 34]);
    ctx2.stroke(path);
    ctx2.setLineDash([]);
    // Red-and-white kerbs where the road bends hardest.
    for (let i = 0; i < count; i += 16) {
      if (track.curvature[i] < 0.0009) continue;
      const p = points[i];
      const h = track.headings[i];
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      for (const side of [-1, 1]) {
        ctx2.fillStyle = (Math.floor(i / 16) % 2 === 0) ? PALETTE.curbRed : PALETTE.curbWhite;
        ctx2.save();
        ctx2.translate(p[0] + nx * side * (TRACK.halfWidth - 4), p[1] + ny * side * (TRACK.halfWidth - 4));
        ctx2.rotate(h);
        ctx2.fillRect(-14, -7, 28, 14);
        ctx2.restore();
      }
    }
    // The chequered start/finish line across the main straight.
    const p0 = points[0];
    const h0 = track.headings[0];
    ctx2.save();
    ctx2.translate(p0[0], p0[1]);
    ctx2.rotate(h0);
    const cell = 14;
    for (let r = -5; r < 5; r += 1) {
      for (let c = 0; c < 2; c += 1) {
        ctx2.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f0e6';
        ctx2.fillRect(c * cell - cell, r * (TRACK.halfWidth * 2 / 10), cell, TRACK.halfWidth * 2 / 10 + 1);
      }
    }
    ctx2.restore();
  }

  /** One car, drawn top-down: body, cabin, spoiler, number, wheels. */
  function drawCar(car) {
    const d = car.driver;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Wheels.
    ctx.fillStyle = '#14161a';
    const w = CAR.width / 2;
    const l = CAR.length / 2;
    ctx.fillRect(-l + 4, -w - 3, 12, 6);
    ctx.fillRect(-l + 4, w - 3, 12, 6);
    ctx.fillRect(l - 16, -w - 3, 12, 6);
    ctx.fillRect(l - 16, w - 3, 12, 6);
    // Body with a pointed nose.
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.moveTo(l + 4, 0);
    ctx.lineTo(l - 8, -w);
    ctx.lineTo(-l, -w);
    ctx.lineTo(-l, w);
    ctx.lineTo(l - 8, w);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = d.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Cabin and windshield.
    ctx.fillStyle = 'rgba(16, 20, 28, 0.92)';
    ctx.beginPath();
    ctx.roundRect(-6, -w + 5, 18, CAR.width - 10, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(180, 220, 255, 0.85)';
    ctx.fillRect(8, -w + 7, 4, CAR.width - 14);
    // Spoiler or fin, by silhouette.
    if (d.spoiler === 'wing') {
      ctx.fillStyle = d.dark;
      ctx.fillRect(-l - 3, -w - 2, 6, CAR.width + 4);
    } else if (d.spoiler === 'fin') {
      ctx.fillStyle = d.dark;
      ctx.beginPath();
      ctx.moveTo(-l + 2, 0);
      ctx.lineTo(-l - 8, -6);
      ctx.lineTo(-l - 8, 6);
      ctx.closePath();
      ctx.fill();
    }
    // Race number on the roof, always upright so it reads at a glance
    // whichever way the car points: white with a dark edge for contrast.
    ctx.restore();
    ctx.save();
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.9)';
    ctx.strokeText(d.number, car.x, car.y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(d.number, car.x, car.y);
    ctx.restore();
    // The player gets a marker so the eye finds them instantly.
    if (d.isPlayer) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.moveTo(0, -CAR.length - 6);
      ctx.lineTo(-9, -CAR.length - 20);
      ctx.lineTo(9, -CAR.length - 20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of arguments[0]) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        ctx.fillStyle = `rgba(255, 209, 102, ${a})`;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      } else {
        ctx.fillStyle = `rgba(220, 220, 220, ${a * 0.45})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8 + (1 - a) * 14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawSpeedLines(player) {
    const speed = Math.abs(player.speed);
    if (speed < 430) return;
    const strength = Math.min(1, (speed - 430) / 220);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 * strength})`;
    ctx.lineWidth = 3;
    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const r1 = 300 + (i % 3) * 40;
      const r2 = r1 + 50 + strength * 60;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function drawHud(race) {
    const player = race.player;
    const track = race.track;
    const lap = lapOf(player);
    const pos = positionOf(race, player);
    // Top-left: lap and position, big enough to read at 300 px wide.
    panel(16, 14, 250, 92);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = `900 34px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`LAP ${lap}/${RACE.laps}`, 32, 52);
    ctx.fillStyle = pos === 1 ? PALETTE.gold : PALETTE.hudText;
    ctx.fillText(ORDINALS[pos - 1], 32, 92);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(`of ${RACE.cars}`, 128, 90);
    // Top-centre: race clock and best lap.
    panel(VIEW.width / 2 - 130, 14, 260, 62);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 30px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(formatMs(race.raceMs), VIEW.width / 2, 48);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 14px ${FONT}`;
    ctx.fillText(`BEST LAP ${race.bestLapMs ? formatMs(race.bestLapMs) : '--:--.---'}`, VIEW.width / 2, 68);
    // Top-right: speed, the biggest number on screen.
    panel(VIEW.width - 206, 14, 190, 92);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `900 56px ${FONT_DISPLAY}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(Math.abs(player.speed) * RACE.kmhPerPx)), VIEW.width - 32, 66);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `700 16px ${FONT}`;
    ctx.fillText('km/h', VIEW.width - 32, 92);
    // Flash message (lap changes, final lap).
    if (race.messageMs > 0 && race.message) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, race.messageMs);
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `900 44px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.fillText(race.message, VIEW.width / 2, 190);
      ctx.restore();
    }
    // Controls hint, bottom-left.
    ctx.fillStyle = 'rgba(245, 241, 230, 0.85)';
    ctx.font = `600 14px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('WASD / ARROWS drive  ·  SPACE drift  ·  P pause  ·  M mute', 18, VIEW.height - 16);
    drawMinimap(race);
  }

  /** The whole circuit, shrunk into the bottom-right corner. */
  function drawMinimap(race) {
    const track = race.track;
    const bounds = trackBounds(track);
    const w = 210;
    const h = 150;
    const x = VIEW.width - w - 16;
    const y = VIEW.height - h - 16;
    panel(x - 8, y - 8, w + 16, h + 16);
    const scale = Math.min(w / (bounds.maxX - bounds.minX), h / (bounds.maxY - bounds.minY));
    const ox = x + (w - (bounds.maxX - bounds.minX) * scale) / 2;
    const oy = y + (h - (bounds.maxY - bounds.minY) * scale) / 2;
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= track.count; i += 8) {
      const p = track.points[i % track.count];
      const px = ox + (p[0] - bounds.minX) * scale;
      const py = oy + (p[1] - bounds.minY) * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      const px = ox + (car.x - bounds.minX) * scale;
      const py = oy + (car.y - bounds.minY) * scale;
      ctx.fillStyle = car.driver.color;
      ctx.beginPath();
      ctx.arc(px, py, car.driver.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.driver.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function drawCountdown(race) {
    const step = RACE.countdownStep;
    const left = race.countdownMs;
    const text = left > step * 2 ? '3' : left > step ? '2' : '1';
    ctx.save();
    ctx.fillStyle = 'rgba(12, 16, 24, 0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 150px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, VIEW.width / 2, VIEW.height / 2 - 40);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText('GET READY', VIEW.width / 2, VIEW.height / 2 + 70);
    ctx.restore();
  }

  function drawGo(race) {
    ctx.save();
    ctx.fillStyle = '#7ee787';
    ctx.font = `900 120px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GO!', VIEW.width / 2, VIEW.height / 2 - 40);
    ctx.restore();
  }

  function drawMenu(race) {
    const track = race.track;
    const bounds = trackBounds(track);
    // The whole circuit as the backdrop, fitted to the screen.
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const scale = Math.min((VIEW.width - 120) / (bounds.maxX - bounds.minX), (VIEW.height - 300) / (bounds.maxY - bounds.minY));
    const ox = (VIEW.width - (bounds.maxX - bounds.minX) * scale) / 2;
    const oy = 210 + ((VIEW.height - 300) - (bounds.maxY - bounds.minY) * scale) / 2;
    ctx.save();
    ctx.translate(ox - bounds.minX * scale, oy - bounds.minY * scale);
    ctx.scale(scale, scale);
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = TRACK.halfWidth * 2 + 10;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= track.count; i += 4) {
      const p = track.points[i % track.count];
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK.halfWidth * 2;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.driver.color;
      ctx.beginPath();
      ctx.arc(car.x, car.y, 26 / scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 / scale;
      ctx.stroke();
    }
    ctx.restore();
    // Title block.
    ctx.fillStyle = 'rgba(12, 16, 24, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, 200);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 84px ${FONT_DISPLAY}`;
    ctx.fillText('VELOCITY DRIFT', VIEW.width / 2, 96);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText('SUNSET GRAND PRIX  •  3 LAPS  •  6 CARS', VIEW.width / 2, 148);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Brake early for the hairpin. Drift the S-bends. Beat five rivals home.', VIEW.width / 2, 182);
    // Controls + best times.
    panel(VIEW.width / 2 - 330, VIEW.height - 118, 660, 100);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText('WASD / ARROWS drive    •    SPACE drift    •    P pause    •    M mute', VIEW.width / 2, VIEW.height - 84);
    const best = race.bestTotalMs ? formatMs(race.bestTotalMs) : '--:--.---';
    const bestLap = race.bestLapMs ? formatMs(race.bestLapMs) : '--:--.---';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText(`BEST RACE ${best}      BEST LAP ${bestLap}`, VIEW.width / 2, VIEW.height - 52);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 26px ${FONT_DISPLAY}`;
    const blink = Math.floor(performance.now() / 500) % 2 === 0;
    if (blink) ctx.fillText('PRESS ENTER OR CLICK TO RACE', VIEW.width / 2, VIEW.height - 18 + 6);
  }

  function drawResults(race) {
    ctx.fillStyle = 'rgba(12, 16, 24, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const panelW = 620;
    const panelH = 480;
    const px = (VIEW.width - panelW) / 2;
    const py = (VIEW.height - panelH) / 2;
    panel(px, py, panelW, panelH);
    const playerRow = race.standings.findIndex((s) => s.isPlayer);
    const title = playerRow === 0 ? 'YOU WIN!' : `P${playerRow + 1} — RACE OVER`;
    ctx.textAlign = 'center';
    ctx.fillStyle = playerRow === 0 ? PALETTE.gold : PALETTE.hudText;
    ctx.font = `900 52px ${FONT_DISPLAY}`;
    ctx.fillText(title, VIEW.width / 2, py + 66);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText('SUNSET GRAND PRIX — FINAL STANDINGS', VIEW.width / 2, py + 100);
    ctx.textAlign = 'left';
    const rows = race.standings;
    rows.forEach((row, i) => {
      const y = py + 140 + i * 44;
      if (row.isPlayer) {
        ctx.fillStyle = 'rgba(255, 209, 102, 0.16)';
        ctx.fillRect(px + 16, y - 28, panelW - 32, 38);
      }
      ctx.fillStyle = row.color;
      ctx.beginPath();
      ctx.arc(px + 44, y - 12, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = `800 24px ${FONT}`;
      ctx.fillText(`${i + 1}.  ${row.name}  #${row.number}`, px + 66, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = row.finished ? PALETTE.hudText : PALETTE.hudMuted;
      ctx.font = `700 22px ${FONT}`;
      ctx.fillText(row.finished ? formatMs(row.timeMs) : `+${(row.gapMs / 1000).toFixed(1)}s`, px + panelW - 30, y);
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 19px ${FONT}`;
    ctx.fillText(`YOUR BEST LAP ${race.player.bestLapMs ? formatMs(race.player.bestLapMs) : '--'}    •    BEST RACE ${race.bestTotalMs ? formatMs(race.bestTotalMs) : '--'}`, VIEW.width / 2, py + panelH - 56);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 24px ${FONT_DISPLAY}`;
    const blink = Math.floor(performance.now() / 500) % 2 === 0;
    if (blink) ctx.fillText('PRESS R TO RACE AGAIN', VIEW.width / 2, py + panelH - 20);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(12, 16, 24, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `900 64px ${FONT_DISPLAY}`;
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 10);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText('Press P or Enter to keep racing', VIEW.width / 2, VIEW.height / 2 + 34);
  }

  function cameraFor(race) {
    const player = race.player;
    const bounds = trackBounds(race.track);
    const margin = 260;
    const minX = bounds.minX - margin;
    const minY = bounds.minY - margin;
    const maxX = bounds.maxX + margin;
    const maxY = bounds.maxY + margin;
    let x = player.x - VIEW.width / 2;
    let y = player.y - VIEW.height / 2;
    x = Math.max(minX, Math.min(maxX - VIEW.width, x));
    y = Math.max(minY, Math.min(maxY - VIEW.height, y));
    return { x, y, w: VIEW.width, h: VIEW.height };
  }

  /** Paint one frame. `screen` is the race screen; menu/results paint over the world. */
  function draw(race, screen) {
    placeDecorations(race.track);
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    if (screen === SCREEN_MENU) {
      drawMenu(race);
      return;
    }
    const camera = cameraFor(race);
    ctx.save();
    ctx.translate(-camera.x, -camera.y);
    drawTrack(ctx, race.track, camera);
    // Skid marks left by drifting cars, fading with age.
    for (let i = marks.length - 1; i >= 0; i -= 1) {
      const m = marks[i];
      m.life -= 1 / 60;
      if (m.life <= 0) {
        marks.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(20, 20, 20, ${m.life * 0.5})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
    for (const car of race.cars) {
      if (car.drifting && Math.abs(car.speed) > 120) {
        const bx = car.x - Math.cos(car.angle) * 14;
        const by = car.y - Math.sin(car.angle) * 14;
        const px = Math.cos(car.angle);
        const py = Math.sin(car.angle);
        marks.push({
          x1: bx - -py * 8, y1: by - px * 8,
          x2: bx - -py * 8 - car.vx * 0.05, y2: by - px * 8 - car.vy * 0.05,
          life: 1.6,
        });
        if (marks.length > 400) marks.splice(0, marks.length - 400);
      }
    }
    // Cars furthest back first, so the leader never hides under a rival.
    const ordered = [...race.cars].sort((a, b) => a.trackS - b.trackS);
    for (const car of ordered) drawCar(car);
    drawParticles(race.particles);
    ctx.restore();
    drawSpeedLines(race.player);
    if (screen === SCREEN_COUNTDOWN) drawCountdown(race);
    else if (screen === SCREEN_RACE && race.goMs > 0) drawGo(race);
    if (screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PAUSED) drawHud(race);
    if (screen === SCREEN_RESULTS) drawResults(race);
    if (screen === SCREEN_PAUSED) drawPaused();
  }

  return { draw };
}
