// Snowman on His First Beach Job: The Melting Ice Cream Seller.
// A fully procedural 1024x1024 picture drawn with a tiny software rasterizer
// (2x supersampling) and a hand-rolled PNG encoder. Node stdlib only.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SIZE = 1024;
const SS = 2;
const W = SIZE * SS;
const H = SIZE * SS;
const buf = new Uint8ClampedArray(W * H * 4);

type RGB = [number, number, number];
const hex = (s: string): RGB => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const INK = hex("#17324f");
const WHITE = hex("#ffffff");
const SNOW_SHADOW = hex("#c9e7ff");
const WATER = hex("#37b6ff");
const WATER_LIGHT = hex("#aee6ff");

function px(x: number, y: number, c: RGB, alpha = 1): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  if (alpha >= 1) {
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
  } else {
    buf[i] = buf[i] * (1 - alpha) + c[0] * alpha;
    buf[i + 1] = buf[i + 1] * (1 - alpha) + c[1] * alpha;
    buf[i + 2] = buf[i + 2] * (1 - alpha) + c[2] * alpha;
    buf[i + 3] = 255;
  }
}

// All drawing helpers take coordinates in the 1024 design space.
function rect(x: number, y: number, w: number, h: number, c: RGB, alpha = 1): void {
  const x0 = Math.round(x * SS), y0 = Math.round(y * SS);
  const x1 = Math.round((x + w) * SS), y1 = Math.round((y + h) * SS);
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) px(xx, yy, c, alpha);
}

function gradRect(x: number, y: number, w: number, h: number, top: RGB, bottom: RGB): void {
  const y0 = Math.round(y * SS), y1 = Math.round((y + h) * SS);
  for (let yy = y0; yy < y1; yy++) {
    const c = mix(top, bottom, (yy - y0) / Math.max(1, y1 - y0 - 1));
    const x0 = Math.round(x * SS), x1 = Math.round((x + w) * SS);
    for (let xx = x0; xx < x1; xx++) px(xx, yy, c);
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, alpha = 1): void {
  const x0 = Math.floor((cx - rx) * SS), x1 = Math.ceil((cx + rx) * SS);
  const y0 = Math.floor((cy - ry) * SS), y1 = Math.ceil((cy + ry) * SS);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = (yy / SS - cy) / ry;
    if (dy * dy > 1) continue;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = (xx / SS - cx) / rx;
      if (dx * dx + dy * dy <= 1) px(xx, yy, c, alpha);
    }
  }
}

function ellipseO(cx: number, cy: number, rx: number, ry: number, c: RGB, ow = 7): void {
  ellipse(cx, cy, rx, ry, INK);
  ellipse(cx, cy, rx - ow, ry - ow, c);
}

const circle = (cx: number, cy: number, r: number, c: RGB, alpha = 1) =>
  ellipse(cx, cy, r, r, c, alpha);
const circleO = (cx: number, cy: number, r: number, c: RGB, ow = 7) =>
  ellipseO(cx, cy, r, r, c, ow);

function poly(points: Array<[number, number]>, c: RGB, alpha = 1): void {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const x0 = Math.floor(minX * SS), x1 = Math.ceil(maxX * SS);
  const y0 = Math.floor(minY * SS), y1 = Math.ceil(maxY * SS);
  const n = points.length;
  for (let yy = y0; yy <= y1; yy++) {
    const py = yy / SS;
    for (let xx = x0; xx <= x1; xx++) {
      const pxx = xx / SS;
      let inside = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > py !== yj > py && pxx < ((xj - xi) * (py - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
      if (inside) px(xx, yy, c, alpha);
    }
  }
}

function line(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, alpha = 1): void {
  const r = w / 2;
  const minX = Math.min(x1, x2) - r, maxX = Math.max(x1, x2) + r;
  const minY = Math.min(y1, y2) - r, maxY = Math.max(y1, y2) + r;
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  for (let yy = Math.floor(minY * SS); yy <= Math.ceil(maxY * SS); yy++) {
    const py = yy / SS;
    for (let xx = Math.floor(minX * SS); xx <= Math.ceil(maxX * SS); xx++) {
      const pxx = xx / SS;
      let t = ((pxx - x1) * dx + (py - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const ex = x1 + t * dx - pxx, ey = y1 + t * dy - py;
      if (ex * ex + ey * ey <= r * r) px(xx, yy, c, alpha);
    }
  }
}

function polyO(points: Array<[number, number]>, c: RGB, ow = 7): void {
  poly(points, c);
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    line(a[0], a[1], b[0], b[1], ow, INK);
  }
}

function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, w: number, c: RGB): void {
  const steps = 48;
  let prev: [number, number] = [cx + rx * Math.cos(a0), cy + ry * Math.sin(a0)];
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const cur: [number, number] = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    line(prev[0], prev[1], cur[0], cur[1], w, c);
    prev = cur;
  }
}

function wedge(cx: number, cy: number, r: number, a0: number, a1: number, c: RGB): void {
  const pts: Array<[number, number]> = [[cx, cy]];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  poly(pts, c);
}

function teardrop(cx: number, cy: number, size: number, angle: number, c: RGB): void {
  // Point at the top, round belly at the bottom, rotated by angle (radians).
  const local: Array<[number, number]> = [];
  for (let i = 0; i <= 28; i++) {
    const t = (i / 28) * Math.PI * 2;
    const r = size * (0.62 + 0.38 * Math.sin(t));
    local.push([Math.cos(t) * r * 0.72, -Math.sin(t) * r - size * 0.25]);
  }
  local.push([0, -size * 1.55]);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const pts = local.map(([x, y]): [number, number] => [
    cx + x * cos - y * sin,
    cy + x * sin + y * cos,
  ]);
  poly(pts, c);
  circle(cx + size * 0.22 * cos, cy - size * 0.1, size * 0.2, WHITE, 0.85);
}

function drip(x: number, y: number, len: number, w: number, c: RGB): void {
  line(x, y, x, y + len, w, c);
  circle(x, y + len, w * 0.72, c);
}

function star(cx: number, cy: number, r: number, c: RGB, rot = -Math.PI / 2): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.48;
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  polyO(pts, c, 5);
}

function cloud(cx: number, cy: number, s: number): void {
  ellipse(cx, cy, 95 * s, 42 * s, WHITE, 0.95);
  circle(cx - 55 * s, cy + 8 * s, 42 * s, WHITE, 0.95);
  circle(cx + 58 * s, cy + 10 * s, 46 * s, WHITE, 0.95);
  circle(cx - 8 * s, cy - 26 * s, 52 * s, WHITE, 0.95);
}

// ---------- sky, sun, sea, sand ----------
gradRect(0, 0, SIZE, 560, hex("#1fa8f5"), hex("#bdefff"));

// sun with rays, top right, grinning behind sunglasses
const sunX = 872, sunY = 142;
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2 + 0.26;
  const r1 = 104, r2 = i % 2 === 0 ? 168 : 138;
  line(sunX + r1 * Math.cos(a), sunY + r1 * Math.sin(a),
       sunX + r2 * Math.cos(a), sunY + r2 * Math.sin(a), 17, hex("#ff9d1c"));
}
circleO(sunX, sunY, 96, hex("#ffd21f"), 8);
circle(sunX - 30, sunY - 34, 34, hex("#ffe873"));
rect(sunX - 78, sunY - 34, 66, 42, INK);
rect(sunX + 12, sunY - 34, 66, 42, INK);
line(sunX - 12, sunY - 24, sunX + 12, sunY - 24, 10, INK);
line(sunX - 62, sunY - 26, sunX - 34, sunY - 2, 9, WHITE, 0.75);
line(sunX + 28, sunY - 26, sunX + 56, sunY - 2, 9, WHITE, 0.75);
arc(sunX, sunY + 16, 42, 34, 0.25, Math.PI - 0.25, 11, hex("#b85c00"));
ellipse(sunX - 58, sunY + 30, 17, 11, hex("#ff9d5c"));
ellipse(sunX + 58, sunY + 30, 17, 11, hex("#ff9d5c"));

cloud(168, 108, 1.0);
cloud(430, 66, 0.72);
cloud(660, 150, 0.6);
// gulls
for (const [gx, gy, gs] of [[300, 210, 1], [560, 250, 0.8], [120, 300, 0.7]] as const) {
  arc(gx - 24 * gs, gy, 26 * gs, 16 * gs, Math.PI * 1.08, Math.PI * 1.92, 7, INK);
  arc(gx + 24 * gs, gy, 26 * gs, 16 * gs, Math.PI * 1.08, Math.PI * 1.92, 7, INK);
}

// sea
gradRect(0, 498, SIZE, 215, hex("#12b5c9"), hex("#63e2d8"));
for (let i = 0; i < 9; i++) {
  const wy = 545 + i * 19;
  const off = (i % 2) * 70;
  for (let wx = -40 + off; wx < SIZE; wx += 175)
    arc(wx + 45, wy, 46, 15, Math.PI * 1.12, Math.PI * 1.88, 7, WHITE);
}
ellipse(120, 560, 130, 16, WHITE, 0.5);
ellipse(905, 600, 150, 18, WHITE, 0.45);

// sand with a wavy shoreline
const sandPts: Array<[number, number]> = [];
for (let x = 0; x <= SIZE; x += 32)
  sandPts.push([x, 692 + Math.sin(x / 95) * 17]);
sandPts.push([SIZE, SIZE], [0, SIZE]);
poly(sandPts, hex("#ffdf8e"));
const foamPts: Array<[number, number]> = [];
for (let x = 0; x <= SIZE; x += 32)
  foamPts.push([x, 688 + Math.sin(x / 95) * 17]);
for (let i = 0; i < foamPts.length - 1; i++)
  line(foamPts[i][0], foamPts[i][1], foamPts[i + 1][0], foamPts[i + 1][1], 13, WHITE);
gradRect(0, 800, SIZE, 224, hex("#ffe29a"), hex("#ffc65c"));
// re-cover the gradient's straight top edge with sand colour above 800
for (let x = 0; x < SIZE; x += 8) {
  const top = 692 + Math.sin(x / 95) * 17;
  rect(x, top + 6, 9, 800 - top, hex("#ffdf8e"));
}
for (const [sx, sy] of [[90, 820], [210, 760], [820, 790], [950, 860], [60, 950], [700, 960], [330, 985]] as const)
  ellipse(sx, sy, 16, 6, hex("#eda93f"), 0.65);

// ---------- beach umbrella (left, behind the snowman) ----------
line(258, 352, 332, 772, 15, hex("#8a5a2b"));
line(258, 352, 332, 772, 6, hex("#c98d4b"));
const umbX = 264, umbY = 356, umbR = 214;
for (let i = 0; i < 8; i++) {
  const a0 = Math.PI + (i * Math.PI) / 8;
  const a1 = Math.PI + ((i + 1) * Math.PI) / 8;
  wedge(umbX, umbY, umbR, a0, a1, i % 2 === 0 ? hex("#ff4757") : WHITE);
}
arc(umbX, umbY, umbR, umbR, Math.PI, Math.PI * 2, 9, INK);
for (let i = 0; i <= 8; i++) {
  const a = Math.PI + (i * Math.PI) / 8;
  line(umbX, umbY, umbX + umbR * Math.cos(a), umbY + umbR * Math.sin(a), 5, INK);
}
for (let i = 0; i < 8; i++) {
  const a = Math.PI + ((i + 0.5) * Math.PI) / 8;
  circleO(umbX + umbR * Math.cos(a), umbY + 6, 27, i % 2 === 0 ? WHITE : hex("#ff4757"), 6);
}
circleO(umbX, umbY - umbR - 4, 17, hex("#ffd21f"), 6);

// ---------- ice cream cart (right) ----------
const cartX = 742, cartY = 688;
line(cartX + 196, cartY + 96, cartX + 248, cartY + 60, 13, INK); // handle
// canopy
for (let i = 0; i < 6; i++)
  rect(cartX - 16 + i * 42, cartY - 118, 42, 52, i % 2 === 0 ? hex("#ff6b9d") : WHITE);
line(cartX - 16, cartY - 118, cartX + 236, cartY - 118, 9, INK);
line(cartX - 16, cartY - 118, cartX - 16, cartY - 66, 8, INK);
line(cartX + 236, cartY - 118, cartX + 236, cartY - 66, 8, INK);
for (let i = 0; i < 6; i++)
  circleO(cartX + 5 + i * 42, cartY - 62, 21, i % 2 === 0 ? WHITE : hex("#ff6b9d"), 5);
line(cartX + 6, cartY - 66, cartX + 6, cartY + 6, 11, INK);
line(cartX + 214, cartY - 66, cartX + 214, cartY + 6, 11, INK);
// scoops on the counter
for (const [sx, sc] of [[cartX + 48, "#ff8fb5"], [cartX + 110, "#8ff0c8"], [cartX + 172, "#ffe066"]] as const) {
  circleO(sx, cartY - 22, 34, hex(sc), 6);
  circle(sx - 11, cartY - 34, 10, WHITE, 0.8);
}
// body with stripes
rect(cartX, cartY, 220, 158, WHITE);
for (let i = 0; i < 5; i++)
  rect(cartX + 8 + i * 44, cartY + 8, 22, 142, hex("#ff6b9d"));
rect(cartX, cartY, 220, 14, hex("#12b5c9"));
line(cartX, cartY, cartX + 220, cartY, 9, INK);
line(cartX, cartY + 158, cartX + 220, cartY + 158, 9, INK);
line(cartX, cartY, cartX, cartY + 158, 9, INK);
line(cartX + 220, cartY, cartX + 220, cartY + 158, 9, INK);
// a big cone emblem on the cart front (no text anywhere)
polyO([[cartX + 82, cartY + 92], [cartX + 138, cartY + 92], [cartX + 110, cartY + 146]], hex("#e8a34c"), 6);
circleO(cartX + 110, cartY + 74, 31, hex("#ff8fb5"), 6);
circle(cartX + 110, cartY + 40, 11, hex("#e8263d"));
// wheels
circleO(cartX + 52, cartY + 182, 34, hex("#33506e"), 7);
circle(cartX + 52, cartY + 182, 13, hex("#ffd21f"));
circleO(cartX + 176, cartY + 182, 34, hex("#33506e"), 7);
circle(cartX + 176, cartY + 182, 13, hex("#ffd21f"));

// ---------- melting puddle under the snowman ----------
ellipse(462, 948, 292, 56, hex("#2f9be8"));
ellipse(462, 940, 268, 47, hex("#57c1ff"));
ellipse(340, 930, 92, 15, WATER_LIGHT, 0.9);
ellipse(590, 956, 70, 11, WATER_LIGHT, 0.8);
for (const [dx, dy, dr] of [[150, 972, 17], [790, 966, 14], [700, 992, 11], [215, 995, 12]] as const)
  ellipse(dx, dy, dr, dr * 0.45, hex("#57c1ff"));

// ---------- snowman arms (behind the body) ----------
const BROWN = hex("#7a4a21");
line(352, 612, 196, 478, 21, BROWN); // waving arm
line(196, 478, 150, 420, 13, BROWN);
line(196, 478, 196, 408, 13, BROWN);
line(196, 478, 244, 424, 13, BROWN);
line(592, 606, 742, 512, 21, BROWN); // serving arm
line(742, 512, 716, 462, 12, BROWN);
line(742, 512, 770, 458, 12, BROWN);
// striped towel draped over the waving arm
polyO([[262, 512], [316, 552], [282, 648], [232, 606]], hex("#12b5c9"), 6);
line(248, 552, 300, 592, 13, WHITE);
line(240, 582, 290, 622, 13, hex("#ffd21f"));

// ---------- snowman body: three sagging balls ----------
function snowBall(cx: number, cy: number, rx: number, ry: number): void {
  ellipse(cx, cy, rx, ry, INK);
  ellipse(cx, cy, rx - 8, ry - 8, SNOW_SHADOW);
  ellipse(cx - rx * 0.09, cy - ry * 0.11, rx * 0.88, ry * 0.86, WHITE);
  ellipse(cx - rx * 0.34, cy - ry * 0.42, rx * 0.3, ry * 0.2, WHITE, 0.9);
}
snowBall(462, 798, 208, 162); // bottom, wide and slumping
snowBall(468, 598, 158, 142); // middle
snowBall(452, 392, 132, 126); // head, tilted toward the sun side

// melting sag: white drips sliding down the sunny (right) side
for (const [dx, dy, len, w] of [
  [566, 428, 66, 30], [612, 616, 84, 34], [640, 792, 46, 34], [520, 500, 44, 24],
] as const) {
  drip(dx, dy, len, w + 9, SNOW_SHADOW);
  drip(dx, dy, len, w, WHITE);
  drip(dx + w * 0.28, dy + 8, len - 14, 7, WATER_LIGHT);
}
// water droplets running off him
teardrop(588, 520, 21, 0.15, WATER);
teardrop(636, 716, 24, -0.1, WATER);
teardrop(540, 896, 20, 0.1, WATER);
teardrop(330, 700, 17, -0.2, WATER);

// ---------- apron, bow tie, buttons ----------
polyO([[398, 540], [534, 540], [570, 828], [364, 828]], WHITE, 8);
poly([[534, 540], [570, 828], [528, 828], [500, 540]], hex("#e3f2ff"));
poly([[392, 540], [540, 540], [552, 616], [380, 616]], hex("#ff6b9d"));
line(404, 540, 428, 486, 12, hex("#ff6b9d")); // straps
line(528, 540, 502, 486, 12, hex("#ff6b9d"));
rect(420, 726, 96, 84, hex("#ffe3ee"));
line(420, 726, 516, 726, 7, hex("#ff6b9d"));
line(420, 726, 420, 810, 7, hex("#ff6b9d"));
line(516, 726, 516, 810, 7, hex("#ff6b9d"));
line(420, 810, 516, 810, 7, hex("#ff6b9d"));
// heart on the apron pocket
circle(452, 756, 17, hex("#ff4757"));
circle(484, 756, 17, hex("#ff4757"));
poly([[436, 762], [500, 762], [468, 800]], hex("#ff4757"));
// bow tie at the neck
polyO([[466, 500], [408, 472], [408, 528]], hex("#e8263d"), 6);
polyO([[466, 500], [524, 472], [524, 528]], hex("#e8263d"), 6);
circleO(466, 500, 17, hex("#b3122a"), 5);
// coal buttons peeking beside the apron
circle(352, 660, 13, INK);
circle(340, 748, 13, INK);

// ---------- face: brave, sweating, "I'm fine!" ----------
ellipse(372, 448, 30, 19, hex("#ffb3c7")); // cheeks
ellipse(540, 440, 30, 19, hex("#ffb3c7"));
// eyes glancing up at the sun
ellipseO(408, 386, 27, 34, WHITE, 6);
ellipseO(498, 380, 27, 34, WHITE, 6);
circle(418, 374, 13, INK);
circle(508, 368, 13, INK);
circle(423, 368, 5, WHITE);
circle(513, 362, 5, WHITE);
// raised, worried-but-brave eyebrows
arc(406, 344, 34, 22, Math.PI * 1.12, Math.PI * 1.88, 10, INK);
arc(500, 338, 34, 22, Math.PI * 1.12, Math.PI * 1.88, 10, INK);
// carrot nose
polyO([[452, 404], [566, 436], [450, 438]], hex("#ff7b1c"), 6);
line(492, 416, 490, 430, 6, hex("#c65300"));
line(524, 426, 522, 436, 6, hex("#c65300"));
// huge nervous grin: dark open mouth, a band of teeth, tongue below
ellipse(452, 470, 64, 42, hex("#7a1f2b"));
ellipse(452, 470, 64, 42, hex("#000000"), 0);
arc(452, 470, 64, 42, 0, Math.PI * 2, 8, INK);
ellipse(452, 450, 48, 15, WHITE); // teeth band across the top
rect(412, 450, 80, 9, WHITE);
line(428, 440, 428, 459, 5, hex("#cfd8e3"));
line(452, 438, 452, 459, 5, hex("#cfd8e3"));
line(476, 440, 476, 459, 5, hex("#cfd8e3"));
line(412, 459, 492, 459, 5, hex("#cfd8e3"));
ellipse(452, 494, 32, 16, hex("#ff7d9c")); // tongue
arc(452, 470, 64, 42, 0.15, Math.PI - 0.15, 8, INK);
// sweat flying off his head
teardrop(292, 322, 30, -0.85, WATER);
teardrop(624, 300, 32, 0.85, WATER);
teardrop(660, 402, 25, 1.15, WATER);
teardrop(262, 438, 24, -1.15, WATER);
// heat squiggles rising off the sunny side of his head
for (const hx of [618, 664]) {
  arc(hx, 486, 17, 30, Math.PI * 0.55, Math.PI * 1.45, 8, hex("#ff9d1c"));
  arc(hx, 552, 17, 30, Math.PI * -0.45, Math.PI * 0.45, 8, hex("#ff9d1c"));
}

// ---------- seller cap, tilting as he melts ----------
const capPts: Array<[number, number]> = [];
for (let i = 0; i <= 24; i++) {
  const a = Math.PI + (i / 24) * Math.PI;
  capPts.push([448 + 118 * Math.cos(a), 322 + 74 * Math.sin(a) - (i / 24) * 20]);
}
polyO(capPts, hex("#12b5c9"), 7);
arc(448, 318, 104, 62, Math.PI * 1.08, Math.PI * 1.92, 17, WHITE);
arc(448, 312, 118, 74, Math.PI * 1.02, Math.PI * 1.98, 7, INK);
line(338, 320, 556, 300, 13, hex("#ff6b9d"));
ellipseO(566, 306, 66, 20, hex("#12b5c9"), 7); // brim
circleO(448, 240, 16, hex("#ffd21f"), 6); // button
drip(548, 322, 40, 20, WATER); // meltwater pouring off the brim

// ---------- the melting cone in his serving hand ----------
const coneX = 752, coneY = 470;
polyO([[coneX - 52, coneY], [coneX + 52, coneY], [coneX, coneY + 138]], hex("#e8a34c"), 7);
line(coneX - 38, coneY + 34, coneX + 30, coneY + 96, 6, hex("#b97a26"));
line(coneX + 38, coneY + 34, coneX - 30, coneY + 96, 6, hex("#b97a26"));
line(coneX - 24, coneY + 74, coneX + 16, coneY + 118, 6, hex("#b97a26"));
line(coneX + 24, coneY + 74, coneX - 16, coneY + 118, 6, hex("#b97a26"));
// scoops, slumping and dripping
circleO(coneX, coneY - 34, 62, hex("#ff8fb5"), 8);
circle(coneX - 24, coneY - 58, 18, WHITE, 0.85);
drip(coneX - 44, coneY + 2, 46, 24, hex("#ff8fb5"));
drip(coneX + 40, coneY + 6, 62, 22, hex("#ff8fb5"));
drip(coneX - 2, coneY + 18, 36, 20, hex("#ffb3c7"));
circleO(coneX + 6, coneY - 104, 42, hex("#8ff0c8"), 7);
circle(coneX - 10, coneY - 120, 12, WHITE, 0.85);
drip(coneX + 38, coneY - 84, 52, 18, hex("#8ff0c8"));
circleO(coneX + 8, coneY - 152, 17, hex("#e8263d"), 5); // cherry
arc(coneX + 8, coneY - 168, 16, 20, Math.PI * 1.15, Math.PI * 1.95, 6, hex("#2e8b3a"));
teardrop(coneX + 66, coneY + 128, 16, 0.2, hex("#ff8fb5"));

// ---------- beach props ----------
star(128, 888, 42, hex("#ff8c42"), -Math.PI / 2 + 0.4);
circle(128, 888, 8, hex("#ffd21f"));
// bucket and spade
polyO([[196, 916], [268, 916], [256, 990], [208, 990]], hex("#ff4757"), 7);
rect(192, 904, 80, 20, hex("#ffd21f"));
arc(232, 906, 38, 30, Math.PI, Math.PI * 2, 7, INK);
line(292, 976, 330, 922, 12, hex("#12b5c9"));
ellipseO(340, 906, 20, 28, hex("#ffd21f"), 6);
// beach ball bottom right of the puddle
circleO(884, 952, 52, WHITE, 7);
wedge(884, 952, 46, -Math.PI / 2, Math.PI / 6, hex("#ff4757"));
wedge(884, 952, 46, Math.PI / 6, Math.PI * 0.83, hex("#ffd21f"));
wedge(884, 952, 46, Math.PI * 0.83, Math.PI * 1.5, hex("#12b5c9"));
circle(884, 952, 13, WHITE);
// sparkles of heat and joy
star(676, 210, 20, hex("#ffd21f"));
star(96, 520, 17, WHITE);
star(700, 330, 15, WHITE);

// ---------- downsample 2x and encode PNG ----------
const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  const rowOff = y * (1 + SIZE * 4);
  raw[rowOff] = 0; // filter: none
  for (let x = 0; x < SIZE; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++)
      for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * W + x * SS + dx) * 4;
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
      }
    const o = rowOff + 1 + x * 4;
    raw[o] = Math.round(r / (SS * SS));
    raw[o + 1] = Math.round(g / (SS * SS));
    raw[o + 2] = Math.round(b / (SS * SS));
    raw[o + 3] = 255;
  }
}

const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++)
    c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // colour type RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log(`wrote ${join(outDir, "entry.png")} (${png.length} bytes, ${SIZE}x${SIZE})`);
