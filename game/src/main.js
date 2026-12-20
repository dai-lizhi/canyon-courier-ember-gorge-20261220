// Canyon Courier entry point: input (keyboard + mouse), the main loop,
// screen flow, and staged screenshot scenes (?shot=1..4) that pose the real
// game — ring approach, title, final approach, delivered ledger.

import { Game } from "./game.js";
import { Renderer } from "./render.js";
import { Sound } from "./audio.js";
import { RUNWAY } from "./world.js";

const canvas = document.getElementById("game");
const status = document.getElementById("status");
const renderer = new Renderer(canvas);
const game = new Game();
const sound = new Sound();
const ui = { selectedRoute: 0, muted: false };

const keys = new Set();
const mouse = { x: 0, y: 0, down: false, active: false };
let stallBeepAt = 0;

function announce(text) {
  status.textContent = text;
}

function resize() {
  renderer.resize();
}
window.addEventListener("resize", resize);
resize();

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  keys.add(k);
  sound.ensure();

  if (k >= "1" && k <= "3") {
    ui.selectedRoute = Number(k) - 1;
    if (game.mode === "landed" || game.mode === "crashed") game.start(ui.selectedRoute);
  }
  if (k === "enter") {
    if (game.mode === "title" || game.mode === "landed" || game.mode === "crashed") {
      game.start(ui.selectedRoute);
      announce(`${game.route.name}: throttle up with Shift, rotate at 45 knots.`);
    }
  }
  if (k === "t" && (game.mode === "landed" || game.mode === "crashed")) {
    game.mode = "title";
    game.auto = true;
    game.placeAirborne(420, 330, 620, 0.12);
  }
  if (k === "p") {
    if (game.mode === "flying") game.mode = "paused";
    else if (game.mode === "paused") game.mode = "flying";
  }
  if (k === "r" && game.mode !== "title") game.start(ui.selectedRoute);
  if (k === "m") {
    ui.muted = !ui.muted;
    sound.setMuted(ui.muted);
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener("pointermove", (e) => {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
  mouse.active = true;
});
canvas.addEventListener("pointerdown", (e) => {
  mouse.down = true;
  sound.ensure();
  if (game.mode === "title") {
    // Clicking a route card picks it; clicking elsewhere takes off.
    const cardY = window.innerHeight * 0.585;
    if (e.clientY > cardY && e.clientY < cardY + 92) {
      const cardW = Math.min(300, window.innerWidth * 0.28);
      const totalW = cardW * 3 + 36;
      const rel = e.clientX - (window.innerWidth / 2 - totalW / 2);
      const idx = Math.floor(rel / (cardW + 18));
      if (idx >= 0 && idx <= 2) ui.selectedRoute = idx;
    } else {
      game.start(ui.selectedRoute);
    }
  }
});
window.addEventListener("pointerup", () => { mouse.down = false; });

function readInput() {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys.has("arrowup") || keys.has("w")) pitch -= 1; // stick forward: nose down
  if (keys.has("arrowdown") || keys.has("s")) pitch += 1; // pull back: climb
  if (keys.has("arrowleft") || keys.has("a")) roll -= 1;
  if (keys.has("arrowright") || keys.has("d")) roll += 1;
  if (keys.has("shift") || keys.has("e")) throttleDelta += 1;
  if (keys.has("control") || keys.has("q")) throttleDelta -= 1;
  // Mouse: offset from centre banks and pitches, hold button for power.
  if (mouse.active && roll === 0 && Math.abs(mouse.x) > 0.08) {
    roll = Math.max(-1, Math.min(1, mouse.x * 1.5));
  }
  if (mouse.active && pitch === 0 && Math.abs(mouse.y) > 0.1) {
    pitch = Math.max(-1, Math.min(1, mouse.y * 1.4));
  }
  if (mouse.down && game.mode === "flying") throttleDelta += 0.8;
  return { pitch, roll, throttleDelta, brake: keys.has(" ") };
}

function handleEvents() {
  for (const ev of game.events.splice(0)) {
    if (ev.type === "ring") { sound.ring(ev.combo); announce(`Ring threaded, plus ${ev.points}.`); }
    if (ev.type === "touchdown") { sound.thump(ev.sink > 5); announce("Touchdown."); }
    if (ev.type === "crash") { sound.thump(true); announce(game.result?.title ?? "Crashed."); }
    if (ev.type === "landed") { sound.fanfare(); announce(game.result?.title ?? "Landed."); }
    if (ev.type === "bump") sound.thump(false);
    if (ev.type === "takeoff") announce("Airborne.");
  }
}

// Staged scenes for screenshots: the real game, posed mid-story.
function stageShot(n) {
  if (n === 2) {
    game.mode = "title";
    game.auto = true;
    game.placeAirborne(150, 360, -650, -0.34);
    game.roll = 0.34;
    game.elapsed = 9;
    ui.selectedRoute = 1;
    return;
  }
  game.start(0);
  game.auto = false;
  if (n === 1) {
    // Banking toward the first turquoise ring over the river bend.
    const ring = game.rings[0];
    game.placeAirborne(ring.x + 138, ring.y - 18, ring.z + 335, -0.38);
    game.roll = -0.42;
    game.pitch = 0.04;
    game.speed = 53;
    game.throttle = 0.68;
    game.score = 0;
    game.say("Ring 1 of 5 — thread the turquoise hoop!", 99);
    game.trail = [
      { x: 420, z: 250 }, { x: 415, z: -120 }, { x: 450, z: -420 },
      { x: 470, z: -700 }, { x: 450, z: -350 },
    ];
  } else if (n === 3) {
    // Final approach: strip ahead with edge lights, town to the right.
    game.rings.forEach((r) => { r.done = true; });
    game.nextRing = game.rings.length;
    game.placeAirborne(RUNWAY.x - 255, RUNWAY.elev + 112, RUNWAY.z + 780, 0.1);
    game.roll = 0.1;
    game.pitch = -0.07;
    game.speed = 47;
    game.throttle = 0.3;
    game.score = 2380;
    game.combo = 5;
    game.bestCombo = 5;
    game.fuel = 46;
    game.say("Every parcel threaded! Now land her on the Riverbend strip.", 99);
  } else if (n === 4) {
    game.rings.forEach((r) => { r.done = true; });
    game.nextRing = game.rings.length;
    game.placeAirborne(RUNWAY.x, RUNWAY.elev + 3.2, RUNWAY.z - 60, 0);
    game.onGround = true;
    game.speed = 0;
    game.throttle = 0;
    game.score = 3420;
    game.bestCombo = 5;
    game.fuel = 41;
    game.mode = "landed";
    game.messageT = 0;
    game.result = {
      title: "Feather landing — every parcel home",
      detail: "Time bonus +312, fuel bonus +164, landing +300. Solace Flats lights its windows for you.",
      rings: 5, total: 5, score: 3420, stars: 3,
    };
  }
}

const params = new URLSearchParams(window.location.search);
const shot = Number(params.get("shot"));
if (shot >= 1 && shot <= 4) stageShot(shot);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game.mode === "flying" || game.auto) {
    game.step(dt, readInput());
    game.settleOnGround();
  }
  handleEvents();
  if (game.stalled && now - stallBeepAt > 900) {
    stallBeepAt = now;
    sound.stallWarn();
  }
  sound.update(game.throttle, game.speed, game.mode === "flying" || game.auto);
  renderer.draw(game, ui);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for automated play-testing.
window.canyonCourier = { game, ui };
