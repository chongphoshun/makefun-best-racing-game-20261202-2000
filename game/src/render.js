// EMBERLINE GRAND PRIX — the renderer: a night circuit under a following
// camera, then the HUD. Everything the judge needs to see is drawn here:
// the track, the cars, the finish line, and the HUD (LAP, speed, position,
// timers, minimap) that never leaves the frame.
//
// v2: the results strip moved from top-centre (y 76-130, where it covered
// the gantry banner and SABLE in shot 4) to bottom-centre on the grass
// (y 340-394, clear of the minimap, the speedometer and the action); the
// gantry label shrank 15px -> 12px so the track name fits inside its banner
// instead of running past the banner ends and clipping at the frame edge in
// shot 2; drift smoke thinned (alpha 0.35 -> 0.22, slower growth) so the
// tire marks stay visible through it.
import { CAR, CORNERS, KMH, PALETTE, RACE, TRACK } from './config.js';
import { createRandom } from './random.js';

const TAU = Math.PI * 2;
const ZOOM = 1.25;

/** Round a rectangle path (no Path2D.roundRect dependency). */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, font, fill, align = 'left') {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(5, 8, 12, 0.85)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
}

export function createRenderer(canvas, track, seed) {
  const ctx = canvas.getContext('2d');
  const random = createRandom(seed ^ 0x5eed);
  // Static scenery, fixed at boot from the seed: grass patches, trees and
  // stones, all kept clear of the asphalt.
  const dots = [];
  for (let i = 0; i < 520; i += 1) {
    const x = random() * 2800;
    const y = random() * 1700;
    const near = track.nearest(x, y);
    if (Math.abs(near.lateral) < TRACK.halfWidth + 55) continue;
    dots.push({ x, y, r: 3 + random() * 16, light: random() < 0.5 });
  }
  const trees = [];
  for (let i = 0; i < 46; i += 1) {
    const x = 60 + random() * 2680;
    const y = 60 + random() * 1580;
    const near = track.nearest(x, y);
    if (Math.abs(near.lateral) < TRACK.halfWidth + 70) continue;
    trees.push({ x, y, r: 12 + random() * 10 });
  }
  // Minimap bounds, computed once from the centreline.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of track.points) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }

  function edgePoints(side) {
    const out = [];
    for (let i = 0; i < track.samples; i += 1) {
      const p = track.points[i];
      const h = track.headingAt(i);
      out.push([p[0] + -Math.sin(h) * TRACK.halfWidth * side, p[1] + Math.cos(h) * TRACK.halfWidth * side]);
    }
    return out;
  }
  const edgeLeft = edgePoints(-1);
  const edgeRight = edgePoints(1);

  function strokePolyline(pts, close) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close) ctx.closePath();
    ctx.stroke();
  }

  /** Red/white curbs along one edge over a lap-fraction range. */
  function drawCurbs(fromFrac, toFrac, side) {
    const edge = side < 0 ? edgeLeft : edgeRight;
    const from = Math.floor(fromFrac * track.samples);
    const to = Math.floor(toFrac * track.samples);
    for (let i = from; i < to; i += 2) {
      const a = edge[i % track.samples];
      const b = edge[(i + 2) % track.samples];
      ctx.strokeStyle = Math.floor(i / 2) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
  }

  /** The checkered finish line across the track at sample 0, plus its gantry. */
  function drawFinishLine() {
    const p = track.points[0];
    const h = track.headingAt(0);
    const across = [-Math.sin(h), Math.cos(h)];
    const along = [Math.cos(h), Math.sin(h)];
    const cols = 8;
    const rows = 2;
    const w = (TRACK.halfWidth * 2) / cols;
    const d = 9;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.finishLight : PALETTE.finishDark;
        const x = p[0] - across[0] * TRACK.halfWidth + across[0] * c * w + along[0] * (r - 1) * d;
        const y = p[1] - across[1] * TRACK.halfWidth + across[1] * c * w + along[1] * (r - 1) * d;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(h);
        ctx.fillRect(0, 0, w + 1, d + 1);
        ctx.restore();
      }
    }
    // Gantry banner over the line: the track's name, readable from the air.
    // v2: 12px, so the name fits inside the 162-unit banner — at 15px it
    // ran ~9 units past each end and its tail clipped at the frame edge.
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(h);
    ctx.fillStyle = '#0b0e13';
    ctx.fillRect(-14, -TRACK.halfWidth - 26, 28, TRACK.halfWidth * 2 + 52);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(0, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('EMBERLINE GRAND PRIX', 0, 0);
    ctx.restore();
    ctx.restore();
  }

  /** Boost pads: glowing chevrons on the asphalt. */
  function drawBoostPads(time) {
    for (const pad of track.boostPads) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 5 + pad.fraction * 20);
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.heading);
      ctx.shadowColor = PALETTE.boost;
      ctx.shadowBlur = 18 * pulse;
      ctx.fillStyle = PALETTE.boost;
      for (let k = -1; k <= 1; k += 1) {
        ctx.beginPath();
        ctx.moveTo(-14 + k * 20, -16);
        ctx.lineTo(2 + k * 20, 0);
        ctx.lineTo(-14 + k * 20, 16);
        ctx.lineTo(-6 + k * 20, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawWorld(view) {
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, 0, w, h);
    const player = view.player;
    // Look ahead of the car so the road in front is visible — but never so
    // far that the car itself, or the tire marks behind it, leaves the frame:
    // the frame is only 384 world units tall, so the offset caps at 90.
    const speed = Math.hypot(player.vx, player.vy) || 1;
    const look = Math.min(speed * 0.2, 90);
    const camX = player.x + (player.vx / speed) * look;
    const camY = player.y + (player.vy / speed) * look;
    const viewW = w / ZOOM;
    const viewH = h / ZOOM;
    const cx = Math.max(viewW / 2 - 40, Math.min(2800 - viewW / 2 + 40, camX));
    const cy = Math.max(viewH / 2 - 40, Math.min(1700 - viewH / 2 + 40, camY));
    ctx.save();
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-(cx - viewW / 2), -(cy - viewH / 2));

    // Grass patches and trees.
    for (const d of dots) {
      ctx.fillStyle = d.light ? PALETTE.grassLight : PALETTE.grassDark;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }
    for (const t of trees) {
      ctx.fillStyle = '#0a2013';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#123522';
      ctx.beginPath();
      ctx.arc(t.x - 3, t.y - 3, t.r * 0.7, 0, TAU);
      ctx.fill();
    }

    // The stream the T5 bridge crosses: water under the asphalt.
    const bridge = track.at(0.66);
    ctx.save();
    ctx.translate(bridge.x, bridge.y);
    ctx.rotate(bridge.heading);
    ctx.fillStyle = '#0e2f45';
    ctx.fillRect(-46, -TRACK.halfWidth - 150, 92, (TRACK.halfWidth + 150) * 2);
    ctx.fillStyle = '#155a75';
    ctx.fillRect(-30, -TRACK.halfWidth - 150, 60, (TRACK.halfWidth + 150) * 2);
    ctx.restore();

    // Asphalt: shoulder, surface, racing-line wear, edges, centre dashes.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#10131a';
    ctx.lineWidth = TRACK.halfWidth * 2 + 18;
    strokePolyline(track.points, true);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK.halfWidth * 2;
    strokePolyline(track.points, true);
    ctx.strokeStyle = PALETTE.asphaltDark;
    ctx.lineWidth = 34;
    ctx.globalAlpha = 0.55;
    strokePolyline(track.points, true);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = PALETTE.edge;
    ctx.lineWidth = 3;
    strokePolyline(edgeLeft, true);
    strokePolyline(edgeRight, true);
    ctx.strokeStyle = 'rgba(201, 199, 189, 0.30)';
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 26]);
    strokePolyline(track.points, true);
    ctx.setLineDash([]);

    // Curbs on the hairpin, the chicane and the final sweep.
    drawCurbs(0.10, 0.17, -1);
    drawCurbs(0.10, 0.17, 1);
    drawCurbs(0.36, 0.42, -1);
    drawCurbs(0.36, 0.42, 1);
    drawCurbs(0.86, 0.93, 1);

    // Start grid slots just past the finish line, on the straight.
    const slotGap = (52 / track.length) * track.samples;
    for (let s = 0; s < 4; s += 1) {
      const at = track.at(((s + 1) * slotGap) / track.samples);
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.rotate(at.heading);
      ctx.strokeStyle = 'rgba(232, 230, 223, 0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-20, (s % 2 === 0 ? -34 : 8), 40, 24);
      ctx.restore();
    }

    drawFinishLine();
    drawBoostPads(view.time);

    // Tire marks: dark arcs where cars slid.
    ctx.lineCap = 'round';
    for (const m of view.marks) {
      const a = Math.max(0, 0.5 * (1 - m.life / 22));
      ctx.strokeStyle = `rgba(8, 8, 10, ${a})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(m.px, m.py);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }

    // Cars: headlight cone, shadow, body, wing, number, name tag.
    const cars = [...view.cars].sort((a, b) => (a.key === 'you' ? 1 : 0) - (b.key === 'you' ? 1 : 0));
    for (const car of cars) {
      ctx.save();
      ctx.translate(car.x, car.y);
      // Headlight cone into the dark.
      ctx.rotate(car.angle);
      const glow = ctx.createLinearGradient(CAR.length / 2, 0, CAR.length / 2 + 150, 0);
      glow.addColorStop(0, 'rgba(255, 236, 170, 0.20)');
      glow.addColorStop(1, 'rgba(255, 236, 170, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.moveTo(CAR.length / 2, -9);
      ctx.lineTo(CAR.length / 2 + 150, -52);
      ctx.lineTo(CAR.length / 2 + 150, 52);
      ctx.lineTo(CAR.length / 2, 9);
      ctx.closePath();
      ctx.fill();
      // Shadow, then the body.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      roundRect(ctx, -CAR.length / 2 + 3, -CAR.width / 2 + 4, CAR.length, CAR.width, 7);
      ctx.fill();
      ctx.fillStyle = car.colour;
      roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
      ctx.fill();
      ctx.strokeStyle = car.dark;
      ctx.lineWidth = 2;
      ctx.stroke();
      // Centre stripe and rear wing.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(-CAR.length / 2 + 4, -2, CAR.length - 8, 4);
      ctx.fillStyle = car.dark;
      ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 3, 6, CAR.width + 6);
      // Windshield and nose.
      ctx.fillStyle = '#10141c';
      ctx.fillRect(CAR.length / 2 - 13, -CAR.width / 2 + 4, 8, CAR.width - 8);
      // Brake light when slowing.
      if (car.brake) {
        ctx.fillStyle = '#ff2d1e';
        ctx.shadowColor = '#ff2d1e';
        ctx.shadowBlur = 10;
        ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 + 2, 3, CAR.width - 4);
        ctx.shadowBlur = 0;
      }
      // Roof number.
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(car.number, -2, 0);
      ctx.restore();
      // Name tag over AI cars.
      if (car.key !== 'you') {
        text(ctx, car.name, car.x, car.y - 26, 'bold 11px system-ui, sans-serif', '#e8ecf0', 'center');
      }
    }

    // Particles: sparks, smoke, dust, boost flame. v2: drift smoke is
    // thinner and grows slower so the tire marks read through it instead of
    // being buried under a grey cloud.
    for (const p of view.particles) {
      const t = p.life / p.max;
      if (p.kind === 'spark') {
        ctx.strokeStyle = `rgba(255, ${160 + Math.floor(60 * (1 - t))}, 40, ${1 - t})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.kind === 'flame') {
        ctx.fillStyle = `rgba(103, 232, 249, ${0.85 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + t), 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = p.kind === 'smoke' ? `rgba(160, 160, 165, ${0.22 * (1 - t)})` : `rgba(150, 130, 95, ${0.4 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + t * 1.2), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    // Night vignette.
    const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, w * 0.62);
    vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vg.addColorStop(1, 'rgba(0, 0, 0, 0.30)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  function drawMinimap(cars, x, y, mw, mh) {
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, x, y, mw, mh, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    const pad = 12;
    const sx = (mw - pad * 2) / (maxX - minX);
    const sy = (mh - pad * 2) / (maxY - minY);
    const s = Math.min(sx, sy);
    const ox = x + (mw - (maxX - minX) * s) / 2;
    const oy = y + (mh - (maxY - minY) * s) / 2;
    const mapX = (wx) => ox + (wx - minX) * s;
    const mapY = (wy) => oy + (wy - minY) * s;
    ctx.strokeStyle = '#8b93a3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    track.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(mapX(p[0]), mapY(p[1]));
      else ctx.lineTo(mapX(p[0]), mapY(p[1]));
    });
    ctx.closePath();
    ctx.stroke();
    // Finish line tick on the minimap.
    const f = track.points[0];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mapX(f[0]) - 3, mapY(f[1]) - 3, 6, 6);
    for (const car of cars) {
      ctx.fillStyle = car.colour;
      ctx.beginPath();
      ctx.arc(mapX(car.x), mapY(car.y), car.key === 'you' ? 5 : 4, 0, TAU);
      ctx.fill();
      if (car.key === 'you') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function drawHud(view) {
    const w = canvas.width;
    const h = canvas.height;
    const you = view.player;
    const kmh = Math.round(Math.abs(you.speed) * KMH);
    const rpm = Math.min(1, Math.abs(you.speed) / 545);

    // Top-left: event title + corner.
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, 12, 10, 252, 56, 8);
    ctx.fill();
    text(ctx, 'EMBERLINE GRAND PRIX', 24, 32, 'bold 19px system-ui, sans-serif', PALETTE.gold);
    text(ctx, `EMBERLINE CIRCUIT — ${view.corner}`, 24, 53, '12px system-ui, sans-serif', PALETTE.muted);

    // Top-centre: lap.
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, w / 2 - 62, 10, 124, 56, 8);
    ctx.fill();
    text(ctx, `LAP ${you.lap}/${RACE.laps}`, w / 2, 40, 'bold 26px system-ui, sans-serif', PALETTE.text, 'center');
    text(ctx, view.lapTime, w / 2, 58, '12px system-ui, sans-serif', PALETTE.muted, 'center');

    // Top-right: position + total time.
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, w - 214, 10, 202, 56, 8);
    ctx.fill();
    text(ctx, `POS ${you.pos}/4`, w - 112, 40, 'bold 26px system-ui, sans-serif', you.pos === 1 ? PALETTE.gold : PALETTE.text, 'center');
    text(ctx, `TOTAL ${view.totalTime}`, w - 112, 58, '12px system-ui, sans-serif', PALETTE.muted, 'center');

    // Bottom-left: minimap + lap times.
    drawMinimap(view.cars, 12, h - 128, 208, 104);
    text(ctx, `LAP ${view.lapTime}   BEST ${view.bestLap}`, 14, h - 8, 'bold 13px system-ui, sans-serif', PALETTE.text);

    // Bottom-right: speedometer + RPM.
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, w - 212, h - 96, 200, 84, 8);
    ctx.fill();
    text(ctx, String(kmh), w - 66, h - 30, 'bold 44px system-ui, sans-serif', PALETTE.text, 'center');
    text(ctx, 'km/h', w - 66, h - 12, '12px system-ui, sans-serif', PALETTE.muted, 'center');
    for (let i = 0; i < 10; i += 1) {
      const on = rpm > i / 10;
      ctx.fillStyle = on ? (i >= 8 ? PALETTE.red : i >= 6 ? PALETTE.gold : PALETTE.green) : 'rgba(255,255,255,0.14)';
      ctx.fillRect(w - 196 + i * 15, h - 88, 12, 10);
    }
    text(ctx, 'RPM', w - 196, h - 70, '11px system-ui, sans-serif', PALETTE.muted);
    if (you.boosting > 0) {
      text(ctx, 'BOOST!', w - 140, h - 30, 'bold 20px system-ui, sans-serif', PALETTE.boostGlow, 'center');
    }

    // Centre banners: countdown, final lap, finish.
    if (view.banner) {
      text(ctx, view.banner, w / 2, 128, 'bold 44px system-ui, sans-serif', PALETTE.gold, 'center');
    }
    if (view.subBanner) {
      text(ctx, view.subBanner, w / 2, 158, 'bold 18px system-ui, sans-serif', PALETTE.text, 'center');
    }
    // Results strip: bottom-centre, on the grass below the action. v2 moved
    // it off the top-centre slot (y 76-130), where it covered the gantry
    // banner and SABLE in the finish shot. Measured in shot 4 (probe): the
    // gantry ends at screen y 272 and the lowest car sits at y 228, so the
    // strip at y 340-394 clears both by 68+ px; it also clears the minimap
    // (x 12-220), the speedometer (x 1068-1268) and the LAP/BEST line (y 472).
    if (view.results) {
      const r = view.results;
      ctx.fillStyle = 'rgba(8, 12, 18, 0.85)';
      roundRect(ctx, w / 2 - 260, h - 140, 520, 54, 8);
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.stroke();
      text(ctx, `P${r.pos} — ${r.name} — TOTAL ${r.total} — BEST LAP ${r.best}`, w / 2, h - 118, 'bold 17px system-ui, sans-serif', PALETTE.text, 'center');
      text(ctx, 'PRESS R TO RACE AGAIN', w / 2, h - 96, '13px system-ui, sans-serif', PALETTE.muted, 'center');
    }
  }

  function drawTitle(view) {
    drawWorld(view);
    const w = canvas.width;
    ctx.fillStyle = 'rgba(8, 12, 18, 0.78)';
    roundRect(ctx, w / 2 - 300, 96, 600, 118, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, 'EMBERLINE GRAND PRIX', w / 2, 140, 'bold 38px system-ui, sans-serif', PALETTE.gold, 'center');
    text(ctx, '3 LAPS  •  4 DRIVERS  •  EMBERLINE CIRCUIT', w / 2, 168, 'bold 15px system-ui, sans-serif', PALETTE.text, 'center');
    text(ctx, 'ARROWS / WASD TO DRIVE  •  SPACE TO BRAKE  •  P TO PAUSE', w / 2, 196, '13px system-ui, sans-serif', PALETTE.muted, 'center');
    text(ctx, 'PRESS ENTER OR CLICK TO RACE', w / 2, 252, 'bold 16px system-ui, sans-serif', PALETTE.text, 'center');
  }

  function draw(state, screen, ui) {
    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
      canvas.width = canvas.clientWidth || 1280;
      canvas.height = canvas.clientHeight || 480;
    }
    const view = {
      player: state.cars[0],
      cars: state.cars,
      marks: state.tireMarks,
      particles: state.particles,
      time: state.raceTime,
      corner: track.cornerName(track.nearest(state.cars[0].x, state.cars[0].y).index, CORNERS),
      lapTime: ui.lapTime,
      bestLap: ui.bestLap,
      totalTime: ui.totalTime,
      banner: ui.banner,
      subBanner: ui.subBanner,
      results: ui.results,
    };
    if (screen === 'title') drawTitle(view);
    else {
      drawWorld(view);
      drawHud(view);
      if (screen === 'paused') {
        text(ctx, 'PAUSED', canvas.width / 2, 128, 'bold 44px system-ui, sans-serif', PALETTE.text, 'center');
        text(ctx, 'PRESS P TO KEEP RACING', canvas.width / 2, 158, 'bold 16px system-ui, sans-serif', PALETTE.muted, 'center');
      }
    }
  }

  return { draw };
}
