// Ember Gorge: a sunset canyon carved by the Serpent River. All geography is
// a deterministic height field plus hand-placed anchors, so every flight and
// every screenshot sees the same recognisable country: terraced mesas, a
// turquoise river ribbon, the adobe town of Solace Flats, cottonwood groves,
// a windmill, a water tower, hot-air balloons and the Riverbend strip.

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (t) => t * t * (3 - 2 * t);

// Value noise on an integer lattice, hashed so it needs no tables.
function lattice(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = lattice(ix, iz), b = lattice(ix + 1, iz);
  const c = lattice(ix, iz + 1), d = lattice(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
function fbm(x, z) {
  return noise(x, z) * 0.55 + noise(x * 2.13 + 7.3, z * 2.13 + 3.1) * 0.3
    + noise(x * 4.7 + 13.7, z * 4.7 + 9.2) * 0.15;
}

// The river snakes north-south; its centreline x for a given z.
export function riverX(z) {
  return Math.sin(z * 0.00042) * 620 + Math.sin(z * 0.0011 + 1.7) * 210;
}

// The Riverbend strip: a flat bench on the east bank, heading north (heading 0
// is -z in our convention, so the strip runs along z).
export const RUNWAY = { x: 420, z: 0, length: 620, width: 46, elev: 118 };

export function terrainHeight(x, z) {
  // Terraced mesas: quantise a broad fbm field into benches with soft lips.
  const broad = fbm(x * 0.00055 + 3.2, z * 0.00055 + 8.4);
  const steps = 7;
  const q = broad * steps;
  const bench = Math.floor(q);
  const lip = smooth(clamp((q - bench - 0.72) / 0.28, 0, 1));
  let h = 60 + (bench + lip) * 52;
  h += (fbm(x * 0.004, z * 0.004) - 0.5) * 26; // rubble detail

  // Canyon walls rise away from the river corridor.
  const dRiver = Math.abs(x - riverX(z));
  const corridor = smooth(clamp((dRiver - 260) / 900, 0, 1));
  h = 74 + (h - 74) * (0.25 + 0.75 * corridor) + corridor * corridor * 150;

  // Carve the river channel itself down to the water.
  const channel = smooth(clamp(1 - dRiver / 190, 0, 1));
  h = h * (1 - channel) + 52 * channel;

  // Flatten the bench the airstrip and town sit on.
  const dx = (x - RUNWAY.x) / 520, dz = z / 900;
  const benchD = Math.sqrt(dx * dx + dz * dz);
  const flat = smooth(clamp(1 - benchD, 0, 1));
  h = h * (1 - flat * 0.92) + RUNWAY.elev * flat * 0.92;
  return h;
}

export const WATER_Y = 56;

// Ring courses. Each ring: centre, radius, and the heading you should be on
// as you thread it (radians, 0 = north/-z, clockwise seen from above).
function ring(x, y, z, headingDeg, r = 34) {
  return { x, y, z, r, heading: (headingDeg * Math.PI) / 180, done: false };
}

export const ROUTES = [
  {
    name: "Ember Gorge Post",
    blurb: "5 rings down the river, home before the light goes",
    fuel: 100, time: 240, wind: 0.35,
    rings: [
      ring(300, 250, -780, 350), ring(60, 300, -1500, 330),
      ring(-330, 340, -2250, 315), ring(-140, 300, -3050, 10),
      ring(300, 260, -1500, 175),
    ],
  },
  {
    name: "Riverbend Circuit",
    blurb: "7 rings: mesas, the town, and a low pass over the water",
    fuel: 100, time: 300, wind: 0.6,
    rings: [
      ring(320, 280, -850, 345), ring(-80, 380, -1650, 320),
      ring(-620, 460, -2400, 285), ring(-900, 420, -1500, 180),
      ring(-420, 320, -700, 130), ring(40, 210, -350, 95),
      ring(360, 240, 700, 0),
    ],
  },
  {
    name: "Dusk Crown Express",
    blurb: "9 rings in a freshening crosswind, thermals over the caps",
    fuel: 100, time: 340, wind: 1.0,
    rings: [
      ring(300, 300, -900, 340), ring(-160, 440, -1750, 315),
      ring(-760, 560, -2550, 280), ring(-1250, 520, -1750, 205),
      ring(-1050, 430, -750, 150), ring(-350, 330, -150, 105),
      ring(500, 300, 250, 55), ring(950, 420, -650, 330),
      ring(620, 300, -1550, 215),
    ],
  },
];

// Scenery anchors, placed once with a seeded scatter that keeps clear of the
// river channel and the strip.
function scatter(count, seed, minH, maxH) {
  const rnd = mulberry(seed);
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 40) {
    const x = (rnd() - 0.5) * 5200;
    const z = (rnd() - 0.5) * 7600 - 900;
    if (Math.abs(x - riverX(z)) < 240) continue;
    if (Math.abs(x - RUNWAY.x) < 260 && Math.abs(z) < 560) continue;
    const h = terrainHeight(x, z);
    if (h < minH || h > maxH) continue;
    out.push({ x, z, h, s: 0.7 + rnd() * 0.9, rot: rnd() * Math.PI * 2, v: rnd() });
  }
  return out;
}

export const CACTI = scatter(240, 1103, 90, 330);
export const ROCKS = scatter(180, 2207, 80, 520);
export const PINES = scatter(160, 3313, 300, 640);
export const COTTONWOODS = (() => {
  const rnd = mulberry(4417);
  const out = [];
  for (let i = 0; i < 90; i++) {
    const z = (rnd() - 0.5) * 7000 - 900;
    const side = rnd() < 0.5 ? -1 : 1;
    const x = riverX(z) + side * (215 + rnd() * 130);
    out.push({ x, z, h: terrainHeight(x, z), s: 0.8 + rnd() * 0.8, rot: rnd() * 6.28, v: rnd() });
  }
  return out;
})();

// Solace Flats: adobe houses with lit windows east of the strip.
export const HOUSES = (() => {
  const rnd = mulberry(5519);
  const out = [];
  for (let i = 0; i < 46; i++) {
    const x = 640 + rnd() * 520;
    const z = -620 + rnd() * 1240;
    out.push({
      x, z, h: terrainHeight(x, z), w: 26 + rnd() * 30, d: 24 + rnd() * 26,
      ht: 13 + rnd() * 16, rot: (rnd() - 0.5) * 0.5, tone: rnd(),
    });
  }
  return out;
})();

export const BALLOONS = [
  { x: -520, y: 520, z: -1900, hue: 0, drift: 0.0 },
  { x: 780, y: 610, z: -2600, hue: 1, drift: 2.1 },
  { x: -1150, y: 660, z: -900, hue: 2, drift: 4.4 },
  { x: 240, y: 700, z: -3600, hue: 3, drift: 1.2 },
];

export const WINDMILL = { x: 585, z: -430, h: terrainHeight(585, -430) };
export const WATER_TOWER = { x: 700, z: 380, h: terrainHeight(700, 380) };
export const LIGHTHOUSE_ROCK = { x: -260, z: -2850, h: terrainHeight(-260, -2850) };

// Thermals: rising air over sun-baked mesa caps, marked by dust spirals.
export const THERMALS = [
  { x: -700, z: -2300, r: 210, lift: 9 },
  { x: 900, z: -900, r: 190, lift: 8 },
  { x: -1050, z: -700, r: 180, lift: 8 },
  { x: 150, z: -3300, r: 220, lift: 10 },
];

export const CLOUDS = (() => {
  const rnd = mulberry(6623);
  const out = [];
  for (let i = 0; i < 42; i++) {
    out.push({
      x: (rnd() - 0.5) * 9000, y: 780 + rnd() * 420,
      z: (rnd() - 0.5) * 11000 - 1200, s: 260 + rnd() * 520, v: rnd(),
    });
  }
  return out;
})();
