// Dimensions in metres. The snout faces +X; the visible eye faces +Z.
// Each trunk station gives X, dorsal height, keel height, half-beam and lip height.
const trunk = [
  [-7.28, .95, .95, 0, 0],
  [-6.84, .89, .37, .19, 0],
  [-6.1, .68, -.24, .30, 0],
  [-5.0, .63, -.77, .38, 0],
  [-4.0, .79, -1.04, .54, 0],
  [-3.0, 1.09, -1.27, .77, 0],
  [-2.0, 1.40, -1.48, 1.03, -.94],
  [-.5, 1.68, -1.77, 1.43, -1.09],
  [1.0, 1.81, -1.88, 1.72, -.93],
  [2.2, 1.85, -1.84, 1.81, -.64],
  [3.5, 1.78, -1.68, 1.84, -.34],
  [4.7, 1.68, -1.42, 1.73, -.16],
  [5.2, 1.62, -1.30, 1.69, -.07],
  [6.1, 1.53, -1.04, 1.56, .39],
  [7.0, 1.48, -.78, 1.40, .78],
  [7.9, 1.45, -.40, 1.12, .94],
  [8.54, 1.36, .006, .77, .91],
  [8.88, 1.16, .40, .43, .84],
  [8.975, .98, .65, .19, .83],
  [9, .83, .83, 0, .83],
];

const { sin, cos, PI, sqrt, abs, min, max, acos } = Math;
const tau = 2 * PI;
const clamp = x => max(0, min(1, x));
const pulse = x => Math.exp(-x * x);

// Nonuniform cubic Hermite interpolation keeps the delicate tips smooth.
function station(rows, x) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] < x) ++i;
  const a = rows[max(i - 1, 0)], b = rows[i], c = rows[i + 1], d = rows[min(i + 2, rows.length - 1)];
  const h = c[0] - b[0], f = clamp((x - b[0]) / h), g = 1 - f;
  const result = [x];
  for (let j = 1; j < b.length; ++j) {
    const m = h * (c[j] - a[j]) / (c[0] - a[0]);
    const n = h * (d[j] - b[j]) / (d[0] - b[0]);
    result.push(b[j] + (c[j] - b[j]) * f * f * (1 + 2 * g) + f * g * (g * m - f * n));
  }
  return result;
}

function body(x) {
  const [, top, base, beam, lip] = station(trunk, x);
  const cy = (top + base) * .5, ry = (top - base) * .5;
  const front = clamp((x - 3.8) / 1.55) * clamp((9 - x) / .38);
  const groove = acos(clamp(((lip - .11 - cy) / max(.001, ry) + 1) * .5) * 2 - 1);
  function skin(a) {
    const v = cos(a), u = sin(a);
    const y = cy + v * ry;
    const edge = abs(y - lip);
    const lowerLip = .043 * pulse((y - lip + .085) / .072);
    const width = beam * (1 + front * (.23 * v * v - .075 * v)) + front * lowerLip;
    let tint = .70 + .18 * v + .25 * abs(v) ** 4;
    if (x > -.8 && v < -.2) tint += .10;
    if (x > 4.83 && edge < .05) tint = .45;
    return [x, y, u * width, tint];
  }
  return { cy, ry, lip, groove, skin };
}

// The fins have distinct poses. Each station stores the centreline, half
// chord and foil thickness. The nearer flipper reaches towards the viewer.
const near = [
  [0, 2.67, -.42, 1.67, .08, .045],
  [.085, 2.65, -.73, 1.76, .42, .20],
  [.17, 2.55, -1.07, 1.95, .55, .24],
  [.36, 2.04, -1.96, 2.60, .69, .19],
  [.57, 1.32, -2.74, 3.30, .60, .13],
  [.80, .20, -3.39, 3.94, .38, .094],
  [.95, -.72, -3.58, 4.22, .19, .052],
  [1, -1.06, -3.58, 4.30, 0, 0]
];
const far = [
  [0, 2.67, -.42, -1.67, .08, .045],
  [.085, 2.65, -.73, -1.77, .42, .20],
  [.25, 2.57, -1.18, -2.34, .62, .22],
  [.50, 2.26, -1.99, -3.43, .68, .15],
  [.78, 1.55, -2.71, -4.58, .45, .10],
  [.94, .98, -2.97, -5.18, .21, .05],
  [1, .64, -3.03, -5.40, 0, 0]
];

function flipper(rows, t) {
  const [, x, y, z, r, h] = station(rows, t);
  const bend = .32 + t * 1.04;
  const lumps = .11 * (.5 + .5 * cos(11 * tau * t + 2 * sin(7 * t))) ** 3 * sin(PI * t);
  return a => {
    const u = cos(a), v = sin(a);
    const along = r * u + lumps * max(0, u) ** 4;
    const normal = h * v * (1 + .26 * u);
    return [x + along * cos(bend), y - along * sin(bend),
      z + normal, .85 + .40 * u * u + .17 * u];
  };
}

// Roll the flukes so their fork is readable even directly from the side.
const tail = [
  [0, -5.72, -7.14, .24],
  [.10, -6.04, -7.61, .21],
  [.28, -6.18, -7.69, .19],
  [.5, -6.47, -7.76, .16],
  [.72, -7.06, -8.03, .113],
  [.90, -8.05, -8.53, .07],
  [1, -9, -9, 0]
];
function fluke(t, side) {
  const [, leading, trailing, h] = station(tail, t);
  const scallop = .045 * sin(PI * t) * sin(11 * tau * t);
  return a => {
    const u = .5 + .5 * cos(a), v = sin(a);
    const x = (trailing + scallop) * (1 - u) + leading * u;
    const rise = .46 - .18 * (x + 6.2) - .15 * sin(PI * t);
    const n = side * v * h;
    return [x, rise + side * 2.80 * t + .56 * n, side * 1.90 * t - .83 * n,
      .77 + .40 * u * u + .15 * (1 - abs(v))];
  };
}

function dorsal(t) {
  const [, back, front, h] = station([
    [0, -3.38, -.62, .39], [.27, -2.97, -1.31, .27],
    [.52, -2.68, -1.96, .15], [.82, -2.74, -2.34, .08],
    [1, -2.82, -2.82, 0]
  ], t);
  return a => [back + (front - back) * (.5 + .5 * cos(a)), .88 + t * 1.21,
    -h * sin(a), .78 + .31 * t];
}

export function createWhale(count = 50000, seed = 19) {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Invalid point count');
  const positions = new Float32Array(3 * count), normals = new Float32Array(3 * count);
  const tint = new Float32Array(count);
  const eye = [4.7, .12, body(4.7).skin(PI / 2)[2]];
  let index = 0;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function put(x, y, z, nx, ny, nz, brightness) {
    const i = index * 3;
    const length = sqrt(nx * nx + ny * ny + nz * nz);
    positions[i] = x; positions[i + 1] = y; positions[i + 2] = z;
    normals[i] = length ? nx / length : 0;
    normals[i + 1] = length ? ny / length : 1;
    normals[i + 2] = length ? nz / length : 0;
    tint[index++] = max(.45, min(1.5, brightness * (.8 + .4 * random())));
  }

  // Use the actual surface area of each patch to distribute particles.
  // This prevents pinching where the radius of a cross-section approaches zero.
  function shell(end, rows, cols, ring, isBody = false) {
    const points = [], areas = [];
    let sum = 0;
    for (let j = 0; j <= rows; j++) {
      const at = ring(j / rows);
      for (let k = 0; k <= cols; k++) {
        const i = points.length, p = at(k / cols * tau);
        points.push(p);
        if (!j || !k) continue;
        const q = points[i - cols - 2], a = points[i - cols - 1], b = points[i - 1];
        const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
        const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
        const nx = dy * ez - dz * ey, ny = dz * ex - dx * ez, nz = dx * ey - dy * ex;
        sum += sqrt(nx * nx + ny * ny + nz * nz);
        areas.push(sum);
      }
    }
    const qty = end - index;
    for (let n = 0, patch = 0; n < qty; ++n) {
      const pick = (n + random()) / qty * sum;
      while (pick > areas[patch]) ++patch;
      const i = patch + Math.floor(patch / cols);
      const a = points[i], b = points[i + 1], c = points[i + cols + 1], d = points[i + cols + 2];
      const u = random(), v = random();
      const k0 = (1 - u) * (1 - v), k1 = u * (1 - v), k2 = (1 - u) * v, k3 = u * v;
      let x = k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0];
      let y = k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1];
      const z = k0 * a[2] + k1 * b[2] + k2 * c[2] + k3 * d[2];
      const light = k0 * a[3] + k1 * b[3] + k2 * c[3] + k3 * d[3];
      const dx = b[0] - a[0] + v * (a[0] + d[0] - b[0] - c[0]);
      const dy = b[1] - a[1] + v * (a[1] + d[1] - b[1] - c[1]);
      const dz = b[2] - a[2] + v * (a[2] + d[2] - b[2] - c[2]);
      const ex = c[0] - a[0] + u * (a[0] + d[0] - b[0] - c[0]);
      const ey = c[1] - a[1] + u * (a[1] + d[1] - b[1] - c[1]);
      const ez = c[2] - a[2] + u * (a[2] + d[2] - b[2] - c[2]);
      if (isBody && abs(x - eye[0]) < .24 && abs(y - eye[1]) < .18) {
        const r = ((x - eye[0]) / .22) ** 2 + ((y - eye[1]) / .16) ** 2;
        if (r < 1) {
          const t = tau * random();
          x = eye[0] + .22 * cos(t); y = eye[1] + .16 * sin(t);
        }
      }
      put(x, y, z, dy * ez - dz * ey, dz * ex - dx * ez, dx * ey - dy * ex, light);
    }
  }
  const amount = f => Math.floor(count * f);
  shell(amount(.635), 168, 92, t => body(-7.28 + 16.28 * sin(t * PI * .5)).skin, true);
  shell(amount(.715), 84, 24, t => flipper(near, t));
  shell(amount(.780), 84, 24, t => flipper(far, t));
  shell(amount(.826), 78, 24, t => fluke(t, 1));
  shell(amount(.872), 78, 24, t => fluke(t, -1));
  shell(amount(.882), 32, 24, dorsal);

  // Ventral pleats fan out from the chin, wrapping rather than crossing the throat.
  while (index < amount(.962)) {
    const q = (Math.floor(random() * 12) + .5) / 12;
    const start = 2.7 - q * 3.3;
    const x = start + random() * (8.81 - start);
    const s = body(x), a = s.groove + (PI - s.groove) * q + .012 * (random() - .5);
    const side = random() < .5 ? -1 : 1;
    const [, y, z] = s.skin(a);
    put(x, y, z * side, .24, cos(a), side * sin(a), 1.20);
  }
  // Paired jaw ridges on either side of the curved mouth.
  while (index < amount(.984)) {
    const x = 4.76 + random() * 4.19, s = body(x), side = random() < .5 ? -1 : 1;
    const y = s.lip + (random() < .68 ? -.067 : .053) + .024 * (random() - .5);
    const a = acos(min(1, max(-1, (y - s.cy) / s.ry)));
    put(x, y, side * s.skin(a)[2], .35, cos(a), side * sin(a), 1.48);
  }
  // Sensory tubercles in staggered rows along the rostrum.
  while (index < amount(.995)) {
    const j = Math.floor(random() * 10);
    const x = 5.59 + .344 * j + .07 * sin(2.1 * j);
    const s = body(x), side = random() < .5 ? -1 : 1;
    const a = random() < .43 ? .045 : .78 + .19 * sin(j * 2.7);
    const [, y, z] = s.skin(a);
    const r = .074 + .032 * cos(j * 2.9);
    const v = random() * 2 - 1, u = sqrt(1 - v * v), phi = tau * random();
    const dx = u * cos(phi), dz = u * sin(phi);
    put(x + r * dx, y + r * v, z * side + r * dz, dx, v, dz, 1.12);
  }
  while (index < count) {
    const a = tau * random(), side = random() < .5 ? -1 : 1;
    const x = eye[0] + .248 * cos(a), y = eye[1] + .155 * sin(a) + .03 * cos(a);
    const s = body(x), z = s.skin(acos((y - s.cy) / s.ry))[2];
    put(x, y, side * (z + .02 * random()), .25 * cos(a), .25 * sin(a), side, 1.16);
  }
  // Interleave anatomical features, allowing a cheaper draw range on mobile.
  for (let i = count - 1; i > 0; --i) {
    const j = Math.floor(random() * (i + 1));
    const light = tint[i]; tint[i] = tint[j]; tint[j] = light;
    for (let k = 0; k < 3; k++) {
      const a = 3 * i + k, b = 3 * j + k;
      const p = positions[a], n = normals[a];
      positions[a] = positions[b]; positions[b] = p;
      normals[a] = normals[b]; normals[b] = n;
    }
  }
  return { positions, normals, tint, eye };
}
