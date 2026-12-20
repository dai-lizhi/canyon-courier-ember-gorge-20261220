// Chase-view renderer for Canyon Courier. Everything is drawn in code on a
// 2D canvas: a projected height-field canyon with terraced mesas and a river
// ribbon, hand-placed scenery, glowing parcel rings, the Riverbend strip,
// a detailed biplane in frame, a lit instrument panel and a full HUD.

import {
  terrainHeight, riverX, RUNWAY, CACTI, ROCKS, PINES, COTTONWOODS, HOUSES,
  BALLOONS, WINDMILL, WATER_TOWER, THERMALS, CLOUDS, ROUTES,
} from "./world.js";
import { wrapAngle } from "./game.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mix(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Sunset palette: violet zenith, ember horizon, rust mesas, turquoise river.
const SKY_TOP = [43, 32, 84], SKY_MID = [146, 64, 92], SKY_LOW = [248, 150, 84];
const HAZE = [238, 154, 102];
const ROCK_LOW = [122, 62, 44], ROCK_MID = [176, 92, 56], ROCK_HIGH = [214, 138, 86];
const SAND = [226, 176, 116], SCRUB = [110, 104, 58], PINE = [52, 84, 56];
const WATER = [38, 150, 156], WATER_LIT = [112, 216, 204];

function terrainColor(x, z, h, slope) {
  const dRiver = Math.abs(x - riverX(z));
  if (h < 68 && dRiver < 215) {
    const sparkle = 0.5 + 0.5 * Math.sin(x * 0.11 + z * 0.07);
    return mix(WATER, WATER_LIT, sparkle * 0.45);
  }
  if (dRiver < 265 && h < 100) return mix(SAND, SCRUB, 0.25);
  let c;
  if (h < 150) c = mix(SAND, ROCK_LOW, clamp((h - 80) / 70, 0, 1));
  else if (h < 320) c = mix(ROCK_LOW, ROCK_MID, (h - 150) / 170);
  else if (h < 500) c = mix(ROCK_MID, ROCK_HIGH, (h - 320) / 180);
  else c = mix(ROCK_HIGH, PINE, clamp((h - 500) / 160, 0, 0.75));
  // Strata bands and slope shading give the terraces their read.
  const band = 0.92 + 0.08 * Math.sin(h * 0.16);
  const shade = clamp(1.12 - slope * 1.5, 0.55, 1.14) * band;
  if (h > 130 && h < 300 && slope < 0.16) c = mix(c, SCRUB, 0.34);
  return [clamp(c[0] * shade, 0, 255), clamp(c[1] * shade, 0, 255), clamp(c[2] * shade, 0, 255)];
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = 1280;
    this.h = 720;
    this.time = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Camera basis from the aeroplane's attitude.
  setCamera(game) {
    const H = game.heading, P = game.pitch * 0.55;
    this.fwd = [Math.sin(H) * Math.cos(P), Math.sin(P), -Math.cos(H) * Math.cos(P)];
    this.right = [Math.cos(H), 0, Math.sin(H)];
    const f = this.fwd, r = this.right;
    this.up = [
      r[1] * f[2] - r[2] * f[1],
      r[2] * f[0] - r[0] * f[2],
      r[0] * f[1] - r[1] * f[0],
    ];
    const shakeX = game.shake ? (Math.random() - 0.5) * game.shake * 14 : 0;
    const shakeY = game.shake ? (Math.random() - 0.5) * game.shake * 10 : 0;
    this.cam = [
      game.pos.x - f[0] * 46 + shakeX * 0.1,
      game.pos.y - f[1] * 46 + 15 + shakeY * 0.1,
      game.pos.z - f[2] * 46,
    ];
    this.focal = this.h * 1.12;
    this.cx = this.w / 2 + shakeX;
    this.cy = this.h * 0.455 + shakeY;
  }

  project(x, y, z) {
    const dx = x - this.cam[0], dy = y - this.cam[1], dz = z - this.cam[2];
    const cz = dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2];
    if (cz < 3) return null;
    const cx = dx * this.right[0] + dy * this.right[1] + dz * this.right[2];
    const cy = dx * this.up[0] + dy * this.up[1] + dz * this.up[2];
    const s = this.focal / cz;
    return { x: this.cx + cx * s, y: this.cy - cy * s, z: cz, s };
  }

  poly(points, fill, stroke) {
    const ctx = this.ctx;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  draw(game, ui) {
    this.time += 1 / 60;
    const ctx = this.ctx;
    this.setCamera(game);
    this.drawSky(game);
    this.drawTerrain(game);
    this.drawRunway(game);
    this.drawScenery(game);
    this.drawRings(game);
    this.drawPuffs(game);
    this.drawPlane(game);
    this.drawPanel(game);
    if (game.mode !== "title") this.drawHud(game, ui);
    if (game.mode === "title") this.drawTitle(game, ui);
    if (game.mode === "paused") this.overlay("Paused", ["P to resume · M sound · R restart route"]);
    if (game.mode === "landed" || game.mode === "crashed") this.drawResult(game);
  }

  drawSky(game) {
    const ctx = this.ctx, { w, h } = this;
    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    grad.addColorStop(0, rgb(SKY_TOP));
    grad.addColorStop(0.45, rgb(SKY_MID));
    grad.addColorStop(0.78, rgb(SKY_LOW));
    grad.addColorStop(1, rgb(HAZE));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Sun low in the west, with a halo; it swings as you turn.
    const sunBearing = wrapAngle(-Math.PI / 2 - game.heading);
    const sunX = this.cx + Math.tan(clamp(sunBearing, -1.2, 1.2)) * this.focal;
    const sunY = this.cy - (0.10 - game.pitch * 0.5) * this.focal;
    if (Math.abs(sunBearing) < 1.25) {
      const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, h * 0.42);
      halo.addColorStop(0, "rgba(255,226,160,0.95)");
      halo.addColorStop(0.12, "rgba(255,178,102,0.55)");
      halo.addColorStop(1, "rgba(255,140,80,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h * 0.8);
      ctx.fillStyle = "#ffe9b0";
      ctx.beginPath();
      ctx.arc(sunX, sunY, h * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }

    // Early stars up top.
    ctx.fillStyle = "rgba(255,244,214,0.8)";
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 173.3 - game.heading * 260) % w + w) % w;
      const sy = (i * 97.7) % (h * 0.3);
      ctx.globalAlpha = 0.25 + 0.55 * ((i * 37) % 10) / 10;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;

    // Distant mesa silhouettes on the horizon.
    for (const [dist, col, seed] of [[1, [122, 58, 74], 3], [0, [92, 44, 62], 7]]) {
      ctx.fillStyle = rgb(col, 0.85);
      ctx.beginPath();
      ctx.moveTo(0, this.cy + h * 0.06);
      for (let x = 0; x <= w; x += 32) {
        const a = game.heading + (x / w - 0.5) * 1.5;
        const ridge = Math.abs(Math.sin(a * 3.1 + seed)) * 0.5
          + Math.abs(Math.sin(a * 7.3 + seed * 2)) * 0.3;
        const y = this.cy + h * 0.055 - ridge * h * (0.16 - dist * 0.045);
        ctx.lineTo(x, y);
        ctx.lineTo(x + 32, y);
      }
      ctx.lineTo(w, this.cy + h * 0.06);
      ctx.closePath();
      ctx.fill();
    }

    // Clouds: flat-bottomed sunset puffs.
    for (const c of CLOUDS) {
      const p = this.project(c.x, c.y, c.z);
      if (!p || p.z > 9000) continue;
      const s = c.s * p.s;
      if (s < 6) continue;
      const warm = mix([255, 183, 140], [150, 92, 130], c.v);
      ctx.fillStyle = rgb(warm, clamp(1.6 - p.z / 6000, 0.25, 0.9));
      for (const [ox, oy, r] of [[-0.5, 0.06, 0.42], [0, -0.1, 0.55], [0.5, 0.05, 0.4], [0.18, 0.12, 0.46]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.4, r * s, r * s * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawTerrain(game) {
    const ctx = this.ctx;
    const N = 46, STEP = 92;
    const span = N * STEP;
    const ox = Math.round(game.pos.x / STEP) * STEP - span / 2;
    const oz = Math.round(game.pos.z / STEP) * STEP - span / 2;
    const pts = [];
    for (let j = 0; j <= N; j++) {
      pts.push([]);
      for (let i = 0; i <= N; i++) {
        const x = ox + i * STEP, z = oz + j * STEP;
        const hgt = terrainHeight(x, z);
        pts[j].push({ x, z, h: hgt, p: this.project(x, hgt, z) });
      }
    }
    const tris = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i], d = pts[j + 1][i + 1];
        if (!a.p || !b.p || !c.p || !d.p) continue;
        const depth = (a.p.z + b.p.z + c.p.z + d.p.z) / 4;
        if (depth > 4600) continue;
        const slope = Math.abs(b.h - a.h) / STEP + Math.abs(c.h - a.h) / STEP;
        tris.push({ a, b, c, d, depth, slope });
      }
    }
    tris.sort((p, q) => q.depth - p.depth);
    for (const t of tris) {
      const midH = (t.a.h + t.b.h + t.c.h + t.d.h) / 4;
      let col = terrainColor((t.a.x + t.d.x) / 2, (t.a.z + t.d.z) / 2, midH, t.slope);
      col = mix(col, HAZE, clamp((t.depth - 1500) / 3200, 0, 0.82));
      ctx.fillStyle = rgb(col);
      ctx.beginPath();
      ctx.moveTo(t.a.p.x, t.a.p.y);
      ctx.lineTo(t.b.p.x, t.b.p.y);
      ctx.lineTo(t.d.p.x, t.d.p.y);
      ctx.lineTo(t.c.p.x, t.c.p.y);
      ctx.closePath();
      ctx.fill();
    }
    // Haze band where the mesh ends.
    const grad = ctx.createLinearGradient(0, this.cy - this.h * 0.1, 0, this.cy + this.h * 0.16);
    grad.addColorStop(0, "rgba(238,154,102,0)");
    grad.addColorStop(0.55, "rgba(238,154,102,0.34)");
    grad.addColorStop(1, "rgba(238,154,102,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, this.cy - this.h * 0.1, this.w, this.h * 0.26);
  }

  drawRunway(game) {
    const ctx = this.ctx;
    const { x, z, length, width, elev } = RUNWAY;
    const corners = [
      [x - width / 2, z - length / 2], [x + width / 2, z - length / 2],
      [x + width / 2, z + length / 2], [x - width / 2, z + length / 2],
    ].map(([px, pz]) => this.project(px, elev + 0.6, pz));
    if (corners.some((p) => !p)) return;
    this.poly(corners, "#4a3a34");
    // Centreline dashes and threshold bars.
    ctx.fillStyle = "#f4e3bb";
    for (let i = 0; i < 11; i++) {
      const zz = z - length / 2 + 40 + i * 54;
      const p1 = this.project(x - 1.6, elev + 0.9, zz);
      const p2 = this.project(x + 1.6, elev + 0.9, zz);
      const p3 = this.project(x + 1.6, elev + 0.9, zz + 26);
      const p4 = this.project(x - 1.6, elev + 0.9, zz + 26);
      if (p1 && p2 && p3 && p4) this.poly([p1, p2, p3, p4], "#f4e3bb");
    }
    for (const end of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        const bx = x + i * 8, bz = z + end * (length / 2 - 18);
        const p1 = this.project(bx - 2.2, elev + 0.9, bz);
        const p2 = this.project(bx + 2.2, elev + 0.9, bz);
        const p3 = this.project(bx + 2.2, elev + 0.9, bz - end * 30);
        const p4 = this.project(bx - 2.2, elev + 0.9, bz - end * 30);
        if (p1 && p2 && p3 && p4) this.poly([p1, p2, p3, p4], "#f4e3bb");
      }
    }
    // Edge lights, lit for dusk.
    for (let i = 0; i <= 12; i++) {
      const zz = z - length / 2 + (i * length) / 12;
      for (const side of [-1, 1]) {
        const p = this.project(x + side * (width / 2 + 3), elev + 2.4, zz);
        if (!p) continue;
        const r = clamp(2.6 * p.s * 0.14, 1.2, 5);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
        glow.addColorStop(0, "rgba(255,214,130,0.95)");
        glow.addColorStop(1, "rgba(255,180,90,0)");
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffe6ae";
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Windsock.
    const base = this.project(x + width / 2 + 26, elev, z + 120);
    const top = this.project(x + width / 2 + 26, elev + 26, z + 120);
    if (base && top) {
      ctx.strokeStyle = "#e8dcc4";
      ctx.lineWidth = Math.max(1, top.s * 0.35);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      const wave = Math.sin(this.time * 3.2) * 0.18;
      ctx.fillStyle = "#e4572e";
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x + 20 * top.s, top.y + (2.4 + wave * 5) * top.s);
      ctx.lineTo(top.x, top.y + 5.5 * top.s);
      ctx.closePath(); ctx.fill();
    }
  }

  drawScenery(game) {
    const ctx = this.ctx;
    const items = [];
    const collect = (list, kind, maxD) => {
      for (const it of list) {
        const d = Math.hypot(it.x - game.pos.x, it.z - game.pos.z);
        if (d < maxD) items.push({ it, kind, d });
      }
    };
    collect(CACTI, "cactus", 1700);
    collect(ROCKS, "rock", 2100);
    collect(PINES, "pine", 2300);
    collect(COTTONWOODS, "tree", 2100);
    collect(HOUSES, "house", 2600);
    items.sort((a, b) => b.d - a.d);

    for (const { it, kind } of items) {
      const base = this.project(it.x, it.h, it.z);
      if (!base) continue;
      const s = base.s;
      if (kind === "cactus") {
        const hgt = 13 * it.s * s;
        if (hgt < 2) continue;
        ctx.strokeStyle = "#2e6b46";
        ctx.lineWidth = Math.max(1.4, hgt * 0.16);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(base.x, base.y - hgt);
        ctx.moveTo(base.x, base.y - hgt * 0.55);
        ctx.lineTo(base.x - hgt * 0.34, base.y - hgt * 0.55);
        ctx.lineTo(base.x - hgt * 0.34, base.y - hgt * 0.85);
        ctx.moveTo(base.x, base.y - hgt * 0.42);
        ctx.lineTo(base.x + hgt * 0.32, base.y - hgt * 0.42);
        ctx.lineTo(base.x + hgt * 0.32, base.y - hgt * 0.72);
        ctx.stroke();
      } else if (kind === "pine" || kind === "tree") {
        const hgt = (kind === "pine" ? 32 : 27) * it.s * s;
        if (hgt < 2.5) continue;
        ctx.strokeStyle = "#5a3d28";
        ctx.lineWidth = Math.max(1, hgt * 0.07);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - hgt * 0.4); ctx.stroke();
        ctx.fillStyle = kind === "pine" ? "#2c5a3c" : "#7d8f3a";
        if (kind === "pine") {
          for (let i = 0; i < 3; i++) {
            const ww = hgt * (0.42 - i * 0.1), yy = base.y - hgt * (0.32 + i * 0.24);
            ctx.beginPath();
            ctx.moveTo(base.x - ww / 2, yy);
            ctx.lineTo(base.x + ww / 2, yy);
            ctx.lineTo(base.x, yy - hgt * 0.34);
            ctx.closePath(); ctx.fill();
          }
        } else {
          for (const [ox, oy, r] of [[-0.22, 0.62, 0.3], [0.2, 0.68, 0.34], [0, 0.86, 0.38]]) {
            ctx.beginPath();
            ctx.arc(base.x + ox * hgt, base.y - oy * hgt, r * hgt, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (kind === "rock") {
        const wdt = 22 * it.s * s;
        if (wdt < 2) continue;
        ctx.fillStyle = it.v < 0.5 ? "#8a4f36" : "#a05f3c";
        ctx.beginPath();
        ctx.moveTo(base.x - wdt / 2, base.y);
        ctx.lineTo(base.x - wdt * 0.28, base.y - wdt * 0.52);
        ctx.lineTo(base.x + wdt * 0.16, base.y - wdt * 0.66);
        ctx.lineTo(base.x + wdt / 2, base.y - wdt * 0.2);
        ctx.lineTo(base.x + wdt / 2, base.y);
        ctx.closePath(); ctx.fill();
      } else if (kind === "house") {
        this.drawHouse(it);
      }
    }

    this.drawWindmill();
    this.drawWaterTower();
    this.drawThermals(game);
    for (const b of BALLOONS) this.drawBalloon(game, b);
  }

  drawHouse(it) {
    const ctx = this.ctx;
    const cos = Math.cos(it.rot), sin = Math.sin(it.rot);
    const corner = (dx, dy, dz) => this.project(
      it.x + dx * cos - dz * sin, it.h + dy, it.z + dx * sin + dz * cos);
    const w = it.w / 2, d = it.d / 2, ht = it.ht;
    const p = [
      corner(-w, 0, -d), corner(w, 0, -d), corner(w, 0, d), corner(-w, 0, d),
      corner(-w, ht, -d), corner(w, ht, -d), corner(w, ht, d), corner(-w, ht, d),
    ];
    if (p.some((q) => !q)) return;
    const wall = mix([222, 178, 132], [196, 128, 92], it.tone);
    this.poly([p[3], p[2], p[6], p[7]], rgb(mix(wall, [90, 50, 40], 0.18)));
    this.poly([p[1], p[2], p[6], p[5]], rgb(mix(wall, [90, 50, 40], 0.36)));
    this.poly([p[4], p[5], p[6], p[7]], rgb(mix(wall, [255, 214, 160], 0.35)));
    // Lit windows: Solace Flats at dusk.
    const win = corner(0, ht * 0.55, d + 0.4);
    if (win && win.s > 0.05) {
      ctx.fillStyle = "rgba(255,206,110,0.95)";
      const ww = clamp(5 * win.s, 1, 9);
      ctx.fillRect(win.x - ww / 2, win.y - ww / 2, ww, ww * 1.25);
    }
  }

  drawWindmill() {
    const ctx = this.ctx;
    const base = this.project(WINDMILL.x, WINDMILL.h, WINDMILL.z);
    const top = this.project(WINDMILL.x, WINDMILL.h + 44, WINDMILL.z);
    if (!base || !top) return;
    ctx.strokeStyle = "#6e5138";
    ctx.lineWidth = Math.max(1, top.s * 0.3);
    ctx.beginPath();
    ctx.moveTo(base.x - 8 * base.s, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + 8 * base.s, base.y);
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    const r = 17 * top.s;
    ctx.strokeStyle = "#d9c9a8";
    for (let i = 0; i < 8; i++) {
      const a = this.time * 1.4 + (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x + Math.cos(a) * r, top.y + Math.sin(a) * r);
      ctx.stroke();
    }
  }

  drawWaterTower() {
    const ctx = this.ctx;
    const base = this.project(WATER_TOWER.x, WATER_TOWER.h, WATER_TOWER.z);
    const top = this.project(WATER_TOWER.x, WATER_TOWER.h + 58, WATER_TOWER.z);
    if (!base || !top) return;
    ctx.strokeStyle = "#5f4630";
    ctx.lineWidth = Math.max(1, top.s * 0.34);
    for (const dx of [-13, 13]) {
      ctx.beginPath();
      ctx.moveTo(base.x + dx * base.s, base.y);
      ctx.lineTo(top.x + dx * 0.55 * top.s, top.y);
      ctx.stroke();
    }
    const r = 20 * top.s;
    ctx.fillStyle = "#9a5a3a";
    ctx.beginPath();
    ctx.ellipse(top.x, top.y - r * 0.4, r, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7c452c";
    ctx.beginPath();
    ctx.moveTo(top.x - r, top.y - r * 0.75);
    ctx.lineTo(top.x, top.y - r * 1.55);
    ctx.lineTo(top.x + r, top.y - r * 0.75);
    ctx.closePath(); ctx.fill();
  }

  drawThermals(game) {
    const ctx = this.ctx;
    for (const t of THERMALS) {
      const d = Math.hypot(t.x - game.pos.x, t.z - game.pos.z);
      if (d > 2600) continue;
      const ground = terrainHeight(t.x, t.z);
      ctx.strokeStyle = "rgba(255,220,170,0.5)";
      for (let i = 0; i < 3; i++) {
        const phase = (this.time * 0.35 + i / 3) % 1;
        const y = ground + 20 + phase * 300;
        const p = this.project(t.x, y, t.z);
        if (!p) continue;
        const r = (26 + phase * 66) * p.s;
        ctx.lineWidth = Math.max(1, 1.6 * p.s);
        ctx.globalAlpha = 0.55 * (1 - phase);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, r * 0.3, 0, 0.3, Math.PI * 1.75);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  drawBalloon(game, b) {
    const ctx = this.ctx;
    const y = b.y + Math.sin(game.elapsed * 0.24 + b.drift) * 14;
    const p = this.project(b.x, y, b.z);
    if (!p || p.z > 5200) return;
    const r = 27 * p.s;
    if (r < 3) return;
    const palettes = [
      ["#e4572e", "#f2c14e"], ["#2a9d8f", "#f4e3bb"],
      ["#7b4b94", "#e88ca0"], ["#26547c", "#ef476f"],
    ][b.hue];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = palettes[i % 2];
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * Math.abs(Math.cos((i / 6) * Math.PI)) * 0.92 + r * 0.08,
        r * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(60,36,24,0.8)";
    ctx.lineWidth = Math.max(0.7, r * 0.03);
    for (const dx of [-0.45, 0.45]) {
      ctx.beginPath();
      ctx.moveTo(p.x + dx * r, p.y + r * 0.95);
      ctx.lineTo(p.x + dx * r * 0.4, p.y + r * 1.5);
      ctx.stroke();
    }
    ctx.fillStyle = "#7a4a2a";
    ctx.fillRect(p.x - r * 0.24, p.y + r * 1.5, r * 0.48, r * 0.36);
  }

  drawRings(game) {
    const ctx = this.ctx;
    // Far rings first so the target ring draws on top.
    const ordered = game.rings
      .map((ring, i) => ({ ring, i, d: Math.hypot(ring.x - game.pos.x, ring.z - game.pos.z) }))
      .sort((a, b) => b.d - a.d);
    for (const { ring, i } of ordered) {
      if (ring.done) continue;
      const isTarget = i === game.nextRing;
      const nx = Math.sin(ring.heading), nz = -Math.cos(ring.heading);
      const rx = Math.cos(ring.heading), rz = Math.sin(ring.heading);
      const pts = [];
      let ok = true;
      for (let k = 0; k <= 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        const px = ring.x + rx * Math.cos(a) * ring.r;
        const py = ring.y + Math.sin(a) * ring.r;
        const pz = ring.z + rz * Math.cos(a) * ring.r;
        const p = this.project(px, py, pz);
        if (!p) { ok = false; break; }
        pts.push(p);
      }
      if (!ok) continue;
      const centre = this.project(ring.x, ring.y, ring.z);
      if (!centre) continue;
      const pulse = isTarget ? 0.75 + 0.25 * Math.sin(this.time * 4) : 0.4;
      // Glow pass, then the bright hoop, then pennant flags.
      for (const [widthMul, alpha, col] of [
        [3.4, 0.16 * pulse, "64,224,208"], [1.5, 0.4 * pulse, "64,224,208"],
        [0.62, 0.98, isTarget ? "150,255,240" : "110,210,200"],
      ]) {
        ctx.strokeStyle = `rgba(${col},${alpha})`;
        ctx.lineWidth = clamp(centre.s * 1.9 * widthMul, 1, 30);
        ctx.beginPath();
        pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }
      for (let k = 0; k < 8; k++) {
        const p = pts[k * 4 + 2];
        const s = clamp(centre.s * 7, 3, 24);
        ctx.fillStyle = k % 2 ? "#f2c14e" : "#e4572e";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + s, p.y + s * 0.34);
        ctx.lineTo(p.x, p.y + s * 0.68);
        ctx.closePath(); ctx.fill();
      }
      // Parcel crate swinging at the heart of the target ring.
      if (isTarget) {
        const s = clamp(centre.s * 10, 6, 46);
        const sway = Math.sin(this.time * 1.7) * s * 0.16;
        ctx.strokeStyle = "rgba(244,227,187,0.85)";
        ctx.lineWidth = Math.max(1, s * 0.06);
        ctx.beginPath();
        ctx.moveTo(centre.x, centre.y - ring.r * centre.s);
        ctx.lineTo(centre.x + sway, centre.y - s * 0.4);
        ctx.stroke();
        ctx.fillStyle = "#a9743f";
        ctx.fillRect(centre.x + sway - s / 2, centre.y - s * 0.4, s, s * 0.8);
        ctx.strokeStyle = "#6e4525";
        ctx.strokeRect(centre.x + sway - s / 2, centre.y - s * 0.4, s, s * 0.8);
        ctx.beginPath();
        ctx.moveTo(centre.x + sway - s / 2, centre.y);
        ctx.lineTo(centre.x + sway + s / 2, centre.y);
        ctx.stroke();
        ctx.fillStyle = "#fff3d6";
        ctx.font = `700 ${Math.max(9, s * 0.42)}px Georgia, serif`;
        ctx.textAlign = "center";
        ctx.fillText(String(i + 1), centre.x + sway, centre.y + s * 0.16);
      }
      void nx; void nz;
    }
  }

  drawPuffs(game) {
    const ctx = this.ctx;
    for (const p of game.puffs) {
      const q = this.project(p.x, p.y, p.z);
      if (!q) continue;
      const r = p.s * q.s;
      ctx.fillStyle = `rgba(250,230,205,${0.34 * (1 - p.life / 1.15)})`;
      ctx.beginPath();
      ctx.arc(q.x, q.y, Math.max(1, r), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawPlane(game) {
    const ctx = this.ctx;
    const { w, h } = this;
    const px = w / 2;
    const py = (game.mode === "title" ? h * 0.52 : h * 0.615) + game.pitch * h * 0.05;
    const S = (Math.min(w, h) / 720) * (game.mode === "title" ? 0.8 : 1); // scale unit
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-game.roll * 0.72);
    ctx.scale(S, S);

    // Soft shadow blob is skipped in the air; exhaust handled by puffs.
    const wing = (y, span, chord, col, tipCol) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-span / 2, y);
      ctx.quadraticCurveTo(-span / 2 - 6, y + chord * 0.5, -span / 2 + 14, y + chord);
      ctx.lineTo(span / 2 - 14, y + chord);
      ctx.quadraticCurveTo(span / 2 + 6, y + chord * 0.5, span / 2, y);
      ctx.quadraticCurveTo(0, y - chord * 0.42, -span / 2, y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = tipCol;
      ctx.fillRect(-span / 2, y + chord * 0.08, 34, chord * 0.72);
      ctx.fillRect(span / 2 - 34, y + chord * 0.08, 34, chord * 0.72);
      // Rib stitching.
      ctx.strokeStyle = "rgba(90,40,30,0.35)";
      ctx.lineWidth = 1.4;
      for (let x = -span / 2 + 26; x < span / 2 - 10; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x, y + 2);
        ctx.lineTo(x, y + chord - 2);
        ctx.stroke();
      }
    };

    // Lower wing, interplane struts, upper wing (cream with ember tips).
    wing(26, 330, 30, "#e8d9b8", "#c94f30");
    ctx.strokeStyle = "#6e4525";
    ctx.lineWidth = 4;
    for (const sx of [-118, -52, 52, 118]) {
      ctx.beginPath();
      ctx.moveTo(sx, 30);
      ctx.lineTo(sx * 1.06, -34);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(60,40,30,0.55)";
    ctx.lineWidth = 1.2;
    for (const sx of [-118, 52]) {
      ctx.beginPath();
      ctx.moveTo(sx, 30); ctx.lineTo(sx + 66, -34);
      ctx.moveTo(sx + 66, 30); ctx.lineTo(sx, -34);
      ctx.stroke();
    }
    wing(-62, 392, 34, "#f2e4c4", "#c94f30");

    // Fuselage tapering to the tail, seen from behind-above.
    const fus = ctx.createLinearGradient(-30, 0, 30, 0);
    fus.addColorStop(0, "#8e3b28");
    fus.addColorStop(0.5, "#c94f30");
    fus.addColorStop(1, "#8e3b28");
    ctx.fillStyle = fus;
    ctx.beginPath();
    ctx.moveTo(-27, -44);
    ctx.quadraticCurveTo(-30, 30, -13, 92);
    ctx.lineTo(13, 92);
    ctx.quadraticCurveTo(30, 30, 27, -44);
    ctx.quadraticCurveTo(0, -58, -27, -44);
    ctx.closePath(); ctx.fill();
    // Cream cheatline and parcel panniers.
    ctx.fillStyle = "#f2e4c4";
    ctx.fillRect(-27, 6, 54, 7);
    for (const sx of [-1, 1]) {
      ctx.fillStyle = "#a9743f";
      ctx.fillRect(sx * 30 - (sx < 0 ? 26 : 0), 22, 26, 30);
      ctx.strokeStyle = "#6e4525";
      ctx.lineWidth = 2;
      ctx.strokeRect(sx * 30 - (sx < 0 ? 26 : 0), 22, 26, 30);
    }

    // Cockpit, pilot and fluttering scarf.
    ctx.fillStyle = "#3a2418";
    ctx.beginPath();
    ctx.ellipse(0, -26, 17, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e8b48c";
    ctx.beginPath(); ctx.arc(0, -34, 10.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#5a3d28"; // leather helmet
    ctx.beginPath(); ctx.arc(0, -37, 11, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.fillRect(-11, -39, 22, 5);
    const flutter = Math.sin(this.time * 13) * 5;
    ctx.fillStyle = "#2a9d8f";
    ctx.beginPath();
    ctx.moveTo(-6, -24);
    ctx.quadraticCurveTo(-26, -14 + flutter, -44, -2 + flutter * 1.6);
    ctx.quadraticCurveTo(-24, -4, -6, -14);
    ctx.closePath(); ctx.fill();

    // Tailplane and fin.
    wing(84, 150, 22, "#e8d9b8", "#c94f30");
    ctx.fillStyle = "#c94f30";
    ctx.beginPath();
    ctx.moveTo(-4, 62);
    ctx.quadraticCurveTo(0, 30, 5, 60);
    ctx.lineTo(6, 104);
    ctx.lineTo(-6, 104);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f2e4c4";
    ctx.font = "700 13px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("CC", 0, 92);

    // Landing gear with spatted wheels.
    ctx.strokeStyle = "#4a3423";
    ctx.lineWidth = 5;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 14, 44);
      ctx.lineTo(sx * 52, 84);
      ctx.stroke();
      ctx.fillStyle = "#2c2c30";
      ctx.beginPath();
      ctx.ellipse(sx * 56, 92, 11, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c94f30";
      ctx.beginPath();
      ctx.ellipse(sx * 56, 86, 12, 9, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }

    // Propeller blur disc ahead of the nose (peeking past the wings).
    const propR = 74;
    const blur = ctx.createRadialGradient(0, -52, 8, 0, -52, propR);
    blur.addColorStop(0, "rgba(70,44,30,0)");
    blur.addColorStop(0.78, "rgba(70,44,30,0.10)");
    blur.addColorStop(0.97, "rgba(70,44,30,0.34)");
    blur.addColorStop(1, "rgba(70,44,30,0)");
    ctx.fillStyle = blur;
    ctx.beginPath();
    ctx.ellipse(0, -52, propR, propR * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawPanel(game) {
    const ctx = this.ctx;
    const { w, h } = this;
    const panelH = Math.min(132, h * 0.185);
    const top = h - panelH;
    // Leather-and-brass coaming.
    const grad = ctx.createLinearGradient(0, top, 0, h);
    grad.addColorStop(0, "#4a2c1e");
    grad.addColorStop(0.14, "#38200f");
    grad.addColorStop(1, "#241207");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, top + 26);
    ctx.quadraticCurveTo(w / 2, top - 30, w, top + 26);
    ctx.lineTo(w, h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(242,193,78,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, top + 26);
    ctx.quadraticCurveTo(w / 2, top - 30, w, top + 26);
    ctx.stroke();

    const cy = top + panelH * 0.56;
    const r = panelH * 0.34;
    const cx = w / 2;
    const gauges = [
      { label: "ALT", value: game.altitudeFt / 4000, text: `${game.altitudeFt}` },
      { label: "SPD", value: game.speedKt / 200, text: `${game.speedKt}` },
      { label: "HDG", value: game.headingDeg / 360, text: `${String(game.headingDeg).padStart(3, "0")}°` },
      { label: "FUEL", value: game.fuel / 100, text: `${Math.round(game.fuel)}%` },
    ];
    gauges.forEach((g, i) => {
      const gx = cx + (i - 1.5) * r * 2.55;
      this.gauge(gx, cy, r, g.label, clamp(g.value, 0, 1), g.text);
    });
    // Attitude ball in the middle, above the gauge row.
    this.attitude(cx, top + panelH * 0.3, r * 0.62, game);

    // Throttle quadrant on the right, warning lamps on the left.
    const tx = cx + r * 5.6;
    if (tx < w - 70) {
      ctx.fillStyle = "#1c0f06";
      this.roundRect(tx, cy - r, 34, r * 2, 8); ctx.fill();
      ctx.strokeStyle = "rgba(242,193,78,0.55)";
      ctx.stroke();
      const leverY = cy + r - game.throttle * r * 2;
      ctx.strokeStyle = "#d9c9a8";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(tx + 17, cy + r - 4); ctx.lineTo(tx + 17, leverY); ctx.stroke();
      ctx.fillStyle = "#c94f30";
      ctx.beginPath(); ctx.arc(tx + 17, leverY, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f4e3bb";
      ctx.font = "700 10px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("THR", tx + 17, cy - r - 8);
    }
    const lamps = [
      { label: "STALL", on: game.stalled, col: "#ff5340" },
      { label: "MAIL", on: game.nextRing >= game.rings.length, col: "#64e0d0" },
      { label: "THERMAL", on: game.inThermal, col: "#f2c14e" },
    ];
    lamps.forEach((lamp, i) => {
      const lx = Math.max(56, w * 0.09) + i * 66;
      if (lx < 40) return;
      ctx.fillStyle = lamp.on ? lamp.col : "#3a2a1c";
      if (lamp.on) { ctx.shadowColor = lamp.col; ctx.shadowBlur = 12; }
      ctx.beginPath(); ctx.arc(lx, cy - 12, 9, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#f4e3bb";
      ctx.font = "700 9px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(lamp.label, lx, cy + 12);
    });
  }

  gauge(x, y, r, label, frac, text) {
    const ctx = this.ctx;
    ctx.fillStyle = "#120a05";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#b08a4a";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    const face = ctx.createRadialGradient(x, y - r * 0.3, 2, x, y, r);
    face.addColorStop(0, "rgba(255,214,150,0.30)");
    face.addColorStop(1, "rgba(255,180,90,0.04)");
    ctx.fillStyle = face;
    ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#e8d9b8";
    ctx.lineWidth = 1.6;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
      ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const na = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = "#ffcf7a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
    ctx.stroke();
    ctx.fillStyle = "#f4e3bb";
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = `700 ${Math.max(9, r * 0.3)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.fillText(label, x, y + r * 0.52);
    ctx.font = `700 ${Math.max(10, r * 0.36)}px Georgia, serif`;
    ctx.fillStyle = "#ffe6ae";
    ctx.fillText(text, x, y - r * 0.34);
  }

  attitude(x, y, r, game) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(x, y);
    ctx.rotate(-game.roll);
    const pitchOff = game.pitch * r * 1.6;
    ctx.fillStyle = "#7fb2c9";
    ctx.fillRect(-r * 1.6, -r * 1.6 + pitchOff, r * 3.2, r * 1.6);
    ctx.fillStyle = "#a05f3c";
    ctx.fillRect(-r * 1.6, pitchOff, r * 3.2, r * 1.6);
    ctx.strokeStyle = "#fff3d6";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchOff); ctx.lineTo(r * 1.6, pitchOff); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "#b08a4a";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "#ffe6ae";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.55, y); ctx.lineTo(x - r * 0.18, y);
    ctx.lineTo(x, y + r * 0.16); ctx.lineTo(x + r * 0.18, y);
    ctx.lineTo(x + r * 0.55, y);
    ctx.stroke();
  }

  roundRect(x, y, w, h, r) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  drawHud(game, ui) {
    const ctx = this.ctx;
    const { w, h } = this;

    // Compass tape across the top.
    const tapeW = Math.min(560, w * 0.52);
    const tx = w / 2 - tapeW / 2;
    ctx.fillStyle = "rgba(24,12,20,0.55)";
    this.roundRect(tx, 14, tapeW, 40, 10); ctx.fill();
    ctx.strokeStyle = "rgba(242,193,78,0.45)";
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    this.roundRect(tx, 14, tapeW, 40, 10);
    ctx.clip();
    const pxPerDeg = tapeW / 110;
    for (let deg = 0; deg < 360; deg += 5) {
      const d = ((deg - game.headingDeg + 540) % 360) - 180;
      if (Math.abs(d) > 62) continue;
      const x = w / 2 + d * pxPerDeg;
      const major = deg % 30 === 0;
      ctx.strokeStyle = "rgba(244,227,187,0.85)";
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 44);
      ctx.lineTo(x, major ? 32 : 38);
      ctx.stroke();
      if (major) {
        const label = { 0: "N", 90: "E", 180: "S", 270: "W" }[deg] ?? String(deg / 10);
        ctx.fillStyle = deg === 0 ? "#64e0d0" : "#f4e3bb";
        ctx.font = "700 14px Georgia, serif";
        ctx.textAlign = "center";
        ctx.fillText(label, x, 28);
      }
    }
    ctx.restore();
    ctx.fillStyle = "#64e0d0";
    ctx.beginPath();
    ctx.moveTo(w / 2 - 7, 14); ctx.lineTo(w / 2 + 7, 14); ctx.lineTo(w / 2, 24);
    ctx.closePath(); ctx.fill();

    // Left readouts: ALT / SPD / HDG / V-S, always on.
    const rows = [
      ["ALT", `${game.altitudeFt} ft`],
      ["SPD", `${game.speedKt} kt`],
      ["HDG", `${String(game.headingDeg).padStart(3, "0")}°`],
      ["V/S", `${game.vs >= 0 ? "+" : ""}${Math.round(game.vs * 197)} fpm`],
    ];
    ctx.fillStyle = "rgba(24,12,20,0.55)";
    this.roundRect(16, 14, 148, 118, 12); ctx.fill();
    ctx.strokeStyle = "rgba(242,193,78,0.45)"; ctx.stroke();
    rows.forEach(([label, value], i) => {
      const y = 42 + i * 27;
      ctx.fillStyle = "#f2c14e";
      ctx.font = "700 13px Georgia, serif";
      ctx.textAlign = "left";
      ctx.fillText(label, 30, y);
      ctx.fillStyle = "#fff3d6";
      ctx.font = "700 16px Georgia, serif";
      ctx.textAlign = "right";
      ctx.fillText(value, 150, y);
    });

    // Mission card + minimap on the right.
    const cardW = 208, cardX = w - cardW - 16;
    ctx.fillStyle = "rgba(24,12,20,0.55)";
    this.roundRect(cardX, 14, cardW, 196, 12); ctx.fill();
    ctx.strokeStyle = "rgba(242,193,78,0.45)"; ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#f2c14e";
    ctx.font = "700 14px Georgia, serif";
    ctx.fillText(game.route.name.toUpperCase(), cardX + 14, 38);
    ctx.fillStyle = "#fff3d6";
    ctx.font = "700 15px Georgia, serif";
    const target = game.target;
    if (target) {
      const dist = Math.round(Math.hypot(target.x - game.pos.x, target.z - game.pos.z));
      ctx.fillText(`Ring ${game.nextRing + 1} / ${game.rings.length} · ${dist} m`, cardX + 14, 62);
    } else {
      ctx.fillText("Land at Riverbend strip", cardX + 14, 62);
    }
    ctx.font = "14px Georgia, serif";
    ctx.fillText(`Score ${game.score}${game.combo > 1 ? `   combo ×${game.combo}` : ""}`, cardX + 14, 84);
    // Fuel and daylight bars.
    const bar = (y, label, frac, col) => {
      ctx.fillStyle = "#f2c14e";
      ctx.font = "700 11px Georgia, serif";
      ctx.fillText(label, cardX + 14, y + 4);
      ctx.fillStyle = "rgba(244,227,187,0.22)";
      this.roundRect(cardX + 58, y - 6, cardW - 72, 10, 5); ctx.fill();
      ctx.fillStyle = col;
      this.roundRect(cardX + 58, y - 6, Math.max(4, (cardW - 72) * clamp(frac, 0, 1)), 10, 5);
      ctx.fill();
    };
    bar(104, "FUEL", game.fuel / 100, game.fuel < 22 ? "#ff5340" : "#f2c14e");
    bar(126, "LIGHT", game.timeLeft / game.route.time, "#e88ca0");
    this.drawMinimap(game, cardX + 14, 140, cardW - 28, 60);

    // Target marker projected on the world, clamped to the screen edge.
    const goal = target ?? { x: RUNWAY.x, y: RUNWAY.elev + 30, z: RUNWAY.z };
    const p = this.project(goal.x, goal.y, goal.z);
    const bearing = Math.atan2(goal.x - game.pos.x, -(goal.z - game.pos.z));
    const rel = wrapAngle(bearing - game.heading);
    let mx, my;
    if (p && Math.abs(rel) < 1.1) {
      mx = clamp(p.x, 60, w - 60);
      my = clamp(p.y, 80, h - 190);
    } else {
      mx = w / 2 + clamp(Math.sin(rel), -1, 1) * (w / 2 - 90);
      my = h * 0.34;
    }
    const distM = Math.round(Math.hypot(goal.x - game.pos.x, goal.z - game.pos.z));
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = "#64e0d0";
    ctx.lineWidth = 3;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    ctx.fillStyle = "#a8fff2";
    ctx.font = "700 13px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(target ? `RING ${game.nextRing + 1} · ${distM}m` : `STRIP · ${distM}m`, mx, my - 22);

    // Centre message and stall warning.
    if (game.messageT > 0 && game.message) {
      ctx.font = "700 19px Georgia, serif";
      const tw = ctx.measureText(game.message).width;
      ctx.fillStyle = "rgba(24,12,20,0.62)";
      this.roundRect(w / 2 - tw / 2 - 18, 66, tw + 36, 38, 12); ctx.fill();
      ctx.fillStyle = "#fff3d6";
      ctx.textAlign = "center";
      ctx.fillText(game.message, w / 2, 91);
    }
    if (game.stalled) {
      ctx.fillStyle = Math.sin(this.time * 9) > 0 ? "#ff5340" : "#ffb0a0";
      ctx.font = "700 26px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText("STALL — nose down, add power", w / 2, h * 0.3);
    }
    if (ui.muted) {
      ctx.fillStyle = "rgba(244,227,187,0.8)";
      ctx.font = "13px Georgia, serif";
      ctx.textAlign = "right";
      ctx.fillText("muted (M)", w - 18, h - Math.min(132, h * 0.185) - 12);
    }
  }

  drawMinimap(game, x, y, w, h) {
    const ctx = this.ctx;
    ctx.save();
    this.roundRect(x, y, w, h, 8);
    ctx.clip();
    ctx.fillStyle = "#7a4630";
    ctx.fillRect(x, y, w, h);
    const mapX = (wx) => x + ((wx + 1900) / 3800) * w;
    const mapY = (wz) => y + ((wz + 4200) / 5600) * h;
    // River ribbon.
    ctx.strokeStyle = "#2a9d8f";
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let z = -4200; z <= 1400; z += 160) {
      const px = mapX(riverX(z)), py = mapY(z);
      if (z === -4200) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    // Strip.
    ctx.fillStyle = "#f4e3bb";
    ctx.fillRect(mapX(RUNWAY.x) - 2, mapY(RUNWAY.z) - 8, 4, 16);
    // Rings.
    game.rings.forEach((ring, i) => {
      ctx.fillStyle = ring.done ? "#8a7a5a" : i === game.nextRing ? "#64e0d0" : "#f2c14e";
      ctx.beginPath();
      ctx.arc(mapX(ring.x), mapY(ring.z), i === game.nextRing ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    });
    // Flown trail and the aeroplane.
    ctx.strokeStyle = "rgba(255,243,214,0.75)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    game.trail.forEach((t, i) => {
      if (i === 0) ctx.moveTo(mapX(t.x), mapY(t.z));
      else ctx.lineTo(mapX(t.x), mapY(t.z));
    });
    ctx.stroke();
    ctx.save();
    ctx.translate(mapX(game.pos.x), mapY(game.pos.z));
    ctx.rotate(game.heading);
    ctx.fillStyle = "#fff3d6";
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.strokeStyle = "rgba(242,193,78,0.4)";
    this.roundRect(x, y, w, h, 8);
    ctx.stroke();
  }

  drawTitle(game, ui) {
    const ctx = this.ctx;
    const { w, h } = this;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(20,10,28,0.42)");
    grad.addColorStop(0.55, "rgba(20,10,28,0.05)");
    grad.addColorStop(1, "rgba(20,10,28,0.45)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.textAlign = "center";
    ctx.fillStyle = "#f2c14e";
    ctx.font = `700 ${Math.min(21, w * 0.02)}px Georgia, serif`;
    ctx.fillText("· SOLACE FLATS AIR POST · EST. 1927 ·", w / 2, h * 0.13);
    ctx.fillStyle = "#fff3d6";
    ctx.shadowColor = "rgba(120,40,20,0.8)";
    ctx.shadowBlur = 18;
    ctx.font = `700 ${Math.min(84, w * 0.072)}px Georgia, serif`;
    ctx.fillText("CANYON COURIER", w / 2, h * 0.13 + Math.min(84, w * 0.072));
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ffd9a0";
    ctx.font = `italic ${Math.min(26, w * 0.024)}px Georgia, serif`;
    ctx.fillText("— Ember Gorge Run —", w / 2, h * 0.13 + Math.min(84, w * 0.072) + 40);

    // Route cards.
    const cardW = Math.min(300, w * 0.28), cardH = 92;
    const totalW = cardW * 3 + 36;
    ROUTES.forEach((route, i) => {
      const x = w / 2 - totalW / 2 + i * (cardW + 18);
      const y = h * 0.585;
      const selected = i === ui.selectedRoute;
      ctx.fillStyle = selected ? "rgba(64,224,208,0.2)" : "rgba(24,12,20,0.62)";
      this.roundRect(x, y, cardW, cardH, 14); ctx.fill();
      ctx.strokeStyle = selected ? "#64e0d0" : "rgba(242,193,78,0.5)";
      ctx.lineWidth = selected ? 3 : 1.5;
      ctx.stroke();
      ctx.fillStyle = "#f2c14e";
      ctx.font = "700 13px Georgia, serif";
      ctx.fillText(`ROUTE ${i + 1}  ·  ${route.rings.length} RINGS`, x + cardW / 2, y + 26);
      ctx.fillStyle = "#fff3d6";
      ctx.font = "700 19px Georgia, serif";
      ctx.fillText(route.name, x + cardW / 2, y + 52);
      ctx.fillStyle = "rgba(255,243,214,0.85)";
      ctx.font = "13px Georgia, serif";
      ctx.fillText(route.blurb, x + cardW / 2, y + 74);
    });

    ctx.fillStyle = "#fff3d6";
    ctx.font = "700 19px Georgia, serif";
    ctx.fillText("Press ENTER to take off", w / 2, h * 0.585 + cardH + 38);
    ctx.font = "15px Georgia, serif";
    ctx.fillStyle = "rgba(255,243,214,0.9)";
    ctx.fillText(
      "Arrows / WASD or mouse steer · Shift/Ctrl throttle · Space brake · P pause · M mute · 1–3 route",
      w / 2, h * 0.585 + cardH + 64);
    void game;
  }

  overlay(title, lines) {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(20,10,28,0.55)";
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff3d6";
    ctx.font = "700 52px Georgia, serif";
    ctx.fillText(title, this.w / 2, this.h * 0.42);
    ctx.font = "18px Georgia, serif";
    lines.forEach((line, i) => ctx.fillText(line, this.w / 2, this.h * 0.42 + 46 + i * 28));
  }

  drawResult(game) {
    const ctx = this.ctx;
    const r = game.result;
    if (!r) return;
    const { w, h } = this;
    ctx.fillStyle = "rgba(20,10,28,0.48)";
    ctx.fillRect(0, 0, w, h);
    const cardW = Math.min(620, w * 0.72), cardH = 300;
    const x = w / 2 - cardW / 2, y = h * 0.5 - cardH / 2 - 30;
    ctx.fillStyle = "rgba(38,20,26,0.92)";
    this.roundRect(x, y, cardW, cardH, 20); ctx.fill();
    ctx.strokeStyle = "#f2c14e";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#f2c14e";
    ctx.font = "700 15px Georgia, serif";
    ctx.fillText("· SOLACE FLATS AIR POST · DAY'S LEDGER ·", w / 2, y + 42);
    ctx.fillStyle = "#fff3d6";
    ctx.font = "700 34px Georgia, serif";
    ctx.fillText(r.title, w / 2, y + 88);
    // Stars.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < r.stars ? "#f2c14e" : "rgba(244,227,187,0.28)";
      ctx.font = "40px Georgia, serif";
      ctx.fillText("★", w / 2 + (i - 1) * 56, y + 140);
    }
    ctx.font = "17px Georgia, serif";
    ctx.fillStyle = "rgba(255,243,214,0.94)";
    this.wrapText(r.detail, w / 2, y + 178, cardW - 80, 24);
    ctx.font = "700 22px Georgia, serif";
    ctx.fillStyle = "#a8fff2";
    ctx.fillText(`Rings ${r.rings}/${r.total}    Score ${r.score}    Best combo ×${game.bestCombo}`,
      w / 2, y + cardH - 62);
    ctx.font = "16px Georgia, serif";
    ctx.fillStyle = "#fff3d6";
    ctx.fillText("ENTER fly again · 1–3 change route · T title", w / 2, y + cardH - 28);
  }

  wrapText(text, cx, y, maxW, lineH) {
    const ctx = this.ctx;
    const words = text.split(" ");
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, cx, y);
        y += lineH;
        line = word;
      } else line = test;
    }
    if (line) ctx.fillText(line, cx, y);
  }
}
