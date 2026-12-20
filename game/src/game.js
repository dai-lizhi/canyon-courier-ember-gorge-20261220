// Flight model and mission rules for Canyon Courier. The aeroplane is a
// forgiving vintage biplane: bank to turn, pitch trades speed for height,
// thermals over the mesa caps give free lift, and the day ends when the
// fuel, the light, or the terrain runs out.

import { ROUTES, RUNWAY, THERMALS, BALLOONS, terrainHeight } from "./world.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export class Game {
  constructor() {
    this.routeIndex = 0;
    this.mode = "title"; // title | flying | paused | landed | crashed
    this.reset(0);
    this.mode = "title";
    // The title screen flies itself down the gorge as a living backdrop.
    this.placeAirborne(420, 330, 620, 0.12);
    this.auto = true;
  }

  reset(routeIndex) {
    this.routeIndex = routeIndex;
    const route = ROUTES[routeIndex];
    this.rings = route.rings.map((r) => ({ ...r, done: false }));
    this.nextRing = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.fuel = route.fuel;
    this.timeLeft = route.time;
    this.elapsed = 0;
    this.message = "";
    this.messageT = 0;
    this.events = [];
    this.trail = [];
    this.puffs = [];
    this.shake = 0;
    this.result = null;
    this.auto = false;
    // On the strip at Riverbend, engine idling, nose north.
    this.pos = { x: RUNWAY.x, y: RUNWAY.elev + 3.2, z: RUNWAY.z + 250 };
    this.heading = 0;
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.throttle = 0;
    this.vs = 0;
    this.onGround = true;
    this.stalled = false;
    this.inThermal = false;
    this.windPhase = Math.random() * 10;
  }

  placeAirborne(x, y, z, heading) {
    this.pos = { x, y, z };
    this.heading = heading;
    this.pitch = 0.02;
    this.roll = 0;
    this.speed = 58;
    this.throttle = 0.62;
    this.onGround = false;
  }

  start(routeIndex) {
    this.reset(routeIndex);
    this.mode = "flying";
    this.say("Throttle up with Shift — rotate at 45 knots, thread the turquoise rings!");
  }

  say(text, seconds = 4.5) {
    this.message = text;
    this.messageT = seconds;
  }

  get route() {
    return ROUTES[this.routeIndex];
  }

  get target() {
    return this.nextRing < this.rings.length ? this.rings[this.nextRing] : null;
  }

  get altitudeFt() {
    return Math.max(0, Math.round((this.pos.y - 52) * 3.28));
  }

  get speedKt() {
    return Math.round(this.speed * 1.94);
  }

  get headingDeg() {
    return Math.round(((this.heading * 180) / Math.PI + 360) % 360);
  }

  // input: {pitch -1..1 (pull up positive), roll -1..1, throttleDelta, brake}
  step(dt, input) {
    if (this.mode !== "flying" && !this.auto) return;
    dt = Math.min(dt, 0.05);
    this.elapsed += dt;
    if (this.messageT > 0) this.messageT -= dt;
    this.windPhase += dt;

    if (this.auto) {
      // Gentle S-turns down the canyon for the title backdrop.
      input = {
        pitch: clamp((330 - this.pos.y) * 0.004, -0.4, 0.4),
        roll: Math.sin(this.elapsed * 0.16) * 0.55,
        throttleDelta: 0, brake: false,
      };
      if (this.pos.z < -3400) this.placeAirborne(420, 330, 620, 0.12);
    }

    this.throttle = clamp(this.throttle + input.throttleDelta * dt * 0.55, 0, 1);
    if (this.fuel <= 0) this.throttle = 0;

    const airborne = !this.onGround;
    const authority = clamp(this.speed / 46, 0, 1);

    // Roll banks the wings; bank turns the nose.
    const targetRoll = input.roll * 1.05 * authority;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 3.2);
    if (airborne) {
      this.heading = wrapAngle(this.heading + Math.tan(this.roll) * 0.42 * dt * authority);
    } else {
      this.heading = wrapAngle(this.heading + input.roll * 0.25 * dt * clamp(this.speed / 18, 0, 1));
    }

    // Pitch: elevator, trimmed toward level when hands off.
    const targetPitch = input.pitch * 0.42 * authority;
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 2.4);

    // Speed: thrust against drag, gravity along the flight path, brake.
    const thrust = this.throttle * 26;
    const drag = 0.0038 * this.speed * this.speed + (input.brake ? 7 : 0);
    const gravity = -Math.sin(this.pitch) * 22;
    this.speed = clamp(this.speed + (thrust - drag + gravity) * dt, 0, 118);

    this.stalled = airborne && this.speed < 30;
    if (this.stalled) this.pitch -= dt * 0.55; // nose drops on its own

    // Crosswind gusts push the aeroplane sideways, stronger on later routes.
    const gust = Math.sin(this.windPhase * 0.7) + Math.sin(this.windPhase * 1.9) * 0.5;
    const windX = gust * this.route.wind * 3.4;

    const vx = Math.sin(this.heading) * Math.cos(this.pitch) * this.speed + windX;
    const vz = -Math.cos(this.heading) * Math.cos(this.pitch) * this.speed;
    let vy = Math.sin(this.pitch) * this.speed;

    // Thermals over the mesa caps.
    this.inThermal = false;
    if (airborne) {
      for (const t of THERMALS) {
        const d = Math.hypot(this.pos.x - t.x, this.pos.z - t.z);
        if (d < t.r) {
          vy += t.lift * (1 - d / t.r);
          this.inThermal = true;
        }
      }
    }
    if (this.stalled) vy -= 13;

    const prev = { ...this.pos };
    this.pos.x += vx * dt;
    this.pos.z += vz * dt;
    this.pos.y += vy * dt;
    this.vs = vy;

    // Keep the flight inside Ember Gorge.
    this.pos.x = clamp(this.pos.x, -3400, 3400);
    this.pos.z = clamp(this.pos.z, -5600, 2400);
    this.pos.y = Math.min(this.pos.y, 1150);

    if (!this.auto) {
      this.fuel = Math.max(0, this.fuel - dt * (0.22 + this.throttle * 0.85));
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0 && this.mode === "flying") {
        this.say("The light is gone — bring her home to the strip, rings or no rings.", 6);
        this.timeLeft = 0.0001; // warn once; darkness is the real deadline
        this.duskWarned = true;
      }
    }

    // Exhaust puffs and the flown trail for the minimap.
    if (this.throttle > 0.08 && Math.random() < 0.75) {
      this.puffs.push({
        x: this.pos.x - Math.sin(this.heading) * 9, y: this.pos.y - 1,
        z: this.pos.z + Math.cos(this.heading) * 9, life: 0, s: 1.6 + Math.random(),
      });
    }
    for (const p of this.puffs) { p.life += dt; p.y += dt * 3.2; p.s += dt * 5; }
    this.puffs = this.puffs.filter((p) => p.life < 1.15);
    if (airborne && (this.trail.length === 0 ||
        Math.hypot(this.pos.x - this.trail[this.trail.length - 1].x,
                   this.pos.z - this.trail[this.trail.length - 1].z) > 55)) {
      this.trail.push({ x: this.pos.x, z: this.pos.z });
      if (this.trail.length > 420) this.trail.shift();
    }

    this.checkRings(prev);
    this.checkBalloons();
    this.checkGround(prev);
    this.shake = Math.max(0, this.shake - dt * 2.4);
  }

  checkRings(prev) {
    const ring = this.target;
    if (!ring || this.onGround || this.auto) return;
    // Threading = crossing the ring's plane within its radius.
    const nx = Math.sin(ring.heading), nz = -Math.cos(ring.heading);
    const before = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
    const after = (this.pos.x - ring.x) * nx + (this.pos.z - ring.z) * nz;
    const dist = Math.hypot(this.pos.x - ring.x, this.pos.y - ring.y, this.pos.z - ring.z);
    if (before <= 0 && after > 0) {
      const radial = Math.hypot(this.pos.x - ring.x, this.pos.y - ring.y, this.pos.z - ring.z);
      if (radial < ring.r) {
        ring.done = true;
        this.nextRing++;
        this.combo++;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        const centred = 1 - radial / ring.r;
        const points = Math.round(220 + centred * 260 + this.combo * 60);
        this.score += points;
        this.events.push({ type: "ring", combo: this.combo, points });
        if (this.nextRing >= this.rings.length) {
          this.say("Every parcel threaded! Now land her on the Riverbend strip.", 6);
        } else {
          this.say(`Ring ${this.nextRing} of ${this.rings.length} — +${points}${this.combo > 1 ? `  (combo ×${this.combo})` : ""}`, 3.2);
        }
        return;
      }
    }
    // Flying well past a ring without threading it breaks the combo.
    if (dist > 900 && after > 260) {
      if (this.combo > 0) this.say("Missed that ring — loop back, the parcel still waits.", 3.5);
      this.combo = 0;
    }
  }

  checkBalloons() {
    if (this.onGround || this.auto) return;
    for (const b of BALLOONS) {
      const by = b.y + Math.sin(this.elapsed * 0.24 + b.drift) * 14;
      const d = Math.hypot(this.pos.x - b.x, this.pos.y - by, this.pos.z - b.z);
      if (d < 46 && !b.bumped) {
        b.bumped = true;
        this.shake = 0.7;
        this.speed *= 0.82;
        this.combo = 0;
        this.events.push({ type: "bump" });
        this.say("You brushed a balloon envelope! Mind the sightseers.", 3.5);
        setTimeout(() => { b.bumped = false; }, 6000);
      }
    }
  }

  onStrip() {
    return Math.abs(this.pos.x - RUNWAY.x) < RUNWAY.width / 2 + 6 &&
      Math.abs(this.pos.z - RUNWAY.z) < RUNWAY.length / 2;
  }

  checkGround(prev) {
    const ground = terrainHeight(this.pos.x, this.pos.z);
    const floorY = (this.onStrip() ? RUNWAY.elev : ground) + 3.2;

    if (this.onGround) {
      this.pos.y = floorY;
      this.vs = 0;
      if (this.speed > 42 && this.pitch > 0.05) {
        this.onGround = false;
        this.events.push({ type: "takeoff" });
        if (!this.auto) this.say("Airborne! First ring is marked on your HUD.", 3.5);
      }
      return;
    }

    if (this.pos.y > floorY) return;

    // Touchdown or terrain strike.
    const sink = -Math.min(0, this.vs);
    const aligned = Math.abs(wrapAngle(this.heading)) < 0.22 ||
      Math.abs(wrapAngle(this.heading - Math.PI)) < 0.22;
    if (this.onStrip() && aligned && sink < 9 && this.speed < 74 && Math.abs(this.roll) < 0.4) {
      this.pos.y = floorY;
      this.onGround = true;
      this.pitch = 0;
      this.events.push({ type: "touchdown", sink });
      if (this.speed < 16 || this.nextRing >= this.rings.length) this.finishLanding(sink);
      else this.say("Touch and go! Roll on, or slow below 30 kt to finish.", 4);
      return;
    }
    if (this.auto) { // title backdrop never crashes
      this.pos.y = floorY + 40;
      return;
    }
    this.mode = "crashed";
    this.shake = 1;
    this.result = {
      title: this.onStrip() ? "A rough arrival" : "Down in the gorge",
      detail: this.onStrip()
        ? "Too fast, too steep, or crooked for the strip. The parcels survived; the undercarriage did not."
        : "The canyon walls are unforgiving. The courier walks home under a violet sky.",
      rings: this.nextRing, total: this.rings.length, score: this.score, stars: 0,
    };
    this.events.push({ type: "crash" });
  }

  finishLanding(sink) {
    if (this.mode !== "flying") return;
    // Wait until she has rolled to a near stop before scoring the day.
    if (this.speed > 14) return;
    const all = this.nextRing >= this.rings.length;
    const timeBonus = Math.round(this.timeLeft * 2);
    const fuelBonus = Math.round(this.fuel * 4);
    const feather = sink < 3.2;
    if (all) this.score += timeBonus + fuelBonus + (feather ? 300 : 120);
    this.mode = "landed";
    this.result = {
      title: all ? (feather ? "Feather landing — every parcel home" : "Delivered, with a bounce")
                 : "Home before dark",
      detail: all
        ? `Time bonus +${timeBonus}, fuel bonus +${fuelBonus}, landing +${feather ? 300 : 120}. Solace Flats lights its windows for you.`
        : `${this.nextRing} of ${this.rings.length} rings threaded. The rest keep until tomorrow's run.`,
      rings: this.nextRing, total: this.rings.length, score: this.score,
      stars: all ? (feather ? 3 : 2) : (this.nextRing > 0 ? 1 : 0),
    };
    this.events.push({ type: "landed" });
  }

  // Called each frame while rolling on the strip after a delivery.
  settleOnGround() {
    if (this.mode === "flying" && this.onGround && this.elapsed > 4 &&
        this.nextRing >= this.rings.length) {
      this.finishLanding(2);
    }
  }
}
