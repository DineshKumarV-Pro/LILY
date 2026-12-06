import type {
  BellOptions,
  BotanicalPalette,
  CallaOptions,
  PaletteId,
  PetalOptions,
  Vec3,
} from '../types/lily';

export const TAU = Math.PI * 2;

export function createRng(seed = 20261110): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function clamp(x: number, a = 0, b = 1): number {
  return x < a ? a : x > b ? b : x;
}

export function smoothstep(a: number, b: number, x: number): number {
  if (a === b) return x >= b ? 1 : 0;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mix3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function evaluateQuadraticBezier(a: Vec3, ctrl: Vec3, b: Vec3, t: number): Vec3 {
  const tc = clamp(t, 0, 1);
  const m = 1 - tc;
  return [
    m * m * a[0] + 2 * m * tc * ctrl[0] + tc * tc * b[0],
    m * m * a[1] + 2 * m * tc * ctrl[1] + tc * tc * b[1],
    m * m * a[2] + 2 * m * tc * ctrl[2] + tc * tc * b[2],
  ];
}

export function computeDualKeyLight(n: Vec3, keyLight: Vec3, rimLight: Vec3): number {
  const key = Math.max(0, n[0] * keyLight[0] + n[1] * keyLight[1] + n[2] * keyLight[2]);
  const rim = Math.max(0, n[0] * rimLight[0] + n[1] * rimLight[1] + n[2] * rimLight[2]);
  return 0.36 + 0.76 * key + 0.44 * rim;
}

export function nearestTurnTarget(currentYaw: number): number {
  return Math.round(currentYaw / TAU) * TAU;
}

export interface LocalFrame {
  pt: (p: Vec3) => Vec3;
  dir: (p: Vec3) => Vec3;
}

export function createFrame(center: Vec3, axis: Vec3): LocalFrame {
  const Z = norm3(axis);
  let X = cross3([0, 1, 0], Z);
  if (Math.hypot(X[0], X[1], X[2]) < 1e-3) X = [1, 0, 0];
  X = norm3(X);
  const Y = cross3(Z, X);
  return {
    pt: (p: Vec3) => [
      center[0] + X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2],
      center[1] + X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2],
      center[2] + X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2],
    ],
    dir: (p: Vec3) => [
      X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2],
      X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2],
      X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2],
    ],
  };
}

export function createPetalSurface(o: PetalOptions) {
  const N = 140;
  const R = new Float32Array(N + 1);
  const Zt = new Float32Array(N + 1);
  const PH = new Float32Array(N + 1);
  let r = 0.03 * o.L;
  let z = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const ph = o.phi0 + o.a1 * u + o.a2 * u * u * u;
    R[i] = r;
    Zt[i] = z;
    PH[i] = ph;
    r += (Math.sin(ph) * o.L) / N;
    z += (Math.cos(ph) * o.L) / N;
  }
  const ca = Math.cos(o.az);
  const sa = Math.sin(o.az);
  const width = (u: number) =>
    o.W * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.78)), 0.72);

  function pos(u: number, v: number): Vec3 {
    const uc = clamp(u, 0, 1);
    const f = uc * N;
    const i = Math.min(N - 1, f | 0);
    const t = f - i;
    const rr = R[i] + (R[i + 1] - R[i]) * t;
    const zz = Zt[i] + (Zt[i + 1] - Zt[i]) * t;
    const ph = PH[i] + (PH[i + 1] - PH[i]) * t;
    const w = width(uc);
    const nr = -Math.cos(ph);
    const nz = Math.sin(ph);
    const tw = o.tw * uc;
    const ct = Math.cos(tw);
    const st = Math.sin(tw);
    const off =
      w *
      (-o.k * v * v +
        o.ruf * Math.sin(uc * o.fr + o.ph + v * 1.3) * v * v * smoothstep(0.15, 0.6, uc) +
        o.ruf *
          0.5 *
          Math.sin(uc * o.fr * 2.3 + o.ph * 2 - v * 2.0) *
          Math.abs(v) *
          v *
          v *
          uc -
        0.1 * Math.exp(-(v * v) / 0.02));
    const sv = v * w;
    const sideAmt = sv * ct - off * st;
    const nAmt = sv * st + off * ct;
    const rad = rr + nr * nAmt;
    const zloc = zz + nz * nAmt;
    const tang = sideAmt + o.bend * uc * uc * o.L;
    return [ca * rad - sa * tang, sa * rad + ca * tang, zloc];
  }

  function inner(u: number): Vec3 {
    const i = Math.round(clamp(u, 0, 1) * N);
    const ph = PH[i];
    return [-Math.cos(ph) * ca, -Math.cos(ph) * sa, Math.sin(ph)];
  }

  return { pos, width, inner };
}

/**
 * Spiraled Calla spathe chalice parametrized by height u in [0, 1] and
 * wrap parameter v in [-1, 1] (v = 0 is the tall pointed dorsal hood).
 */
export function createCallaSpatheSurface(o: CallaOptions) {
  function pos(u: number, v: number): Vec3 {
    const uc = clamp(u, 0, 1);
    const vc = clamp(v, -1, 1);
    const theta = vc * Math.PI * (0.9 + 0.12 * uc) + o.twist * uc;
    const wrapScale = 1 + 0.24 * (vc + 1) * 0.5;
    const hoodLift = Math.pow(clamp(1 - Math.abs(vc), 0, 1), 1.35);
    const lipCut = 0.52 + 0.48 * hoodLift;
    const z = uc * o.L * (0.64 + 0.42 * lipCut);

    const openFlare =
      o.flare *
      o.openAmt *
      (0.06 + 0.94 * Math.pow(uc, 1.38)) *
      (0.74 + 0.3 * Math.pow(Math.abs(vc), 1.15));
    const flute = 1 + 0.048 * Math.cos(theta * 5) * smoothstep(0.28, 0.9, uc);
    const r = (0.028 * o.L + openFlare) * wrapScale * flute;

    // Graceful outward curl near the lip and pointed dorsal hood tip
    const lipCurl = o.openAmt * smoothstep(0.62, 1.0, uc) * 0.18 * o.L;
    const x = r * Math.cos(theta) + lipCurl * (0.28 + 0.72 * hoodLift);
    const y = r * Math.sin(theta) * 0.86;
    const tipTaper = 1 - 0.62 * smoothstep(0.8, 1.0, uc) * (1 - 0.55 * hoodLift);

    return [x * tipTaper, y * tipTaper, z];
  }

  return { pos };
}

/**
 * 5-lobed fluted campanula / bell-orchid blossom parametrized by
 * length u in [0, 1] and azimuth theta in [0, TAU].
 */
export function createCampanulaBellSurface(o: BellOptions) {
  function pos(u: number, theta: number): Vec3 {
    const uc = clamp(u, 0, 1);
    const lobeWave = Math.cos(o.lobes * theta);
    const lobeCut = 0.78 + 0.22 * Math.max(0, lobeWave);
    const flute = 1 + 0.11 * lobeWave * smoothstep(0.28, 0.92, uc);

    const profile =
      0.16 +
      0.84 * Math.pow(Math.sin(Math.PI * 0.55 * uc), 0.78) +
      o.openAmt * 0.42 * Math.pow(smoothstep(0.55, 1.0, uc), 1.4);

    const r = o.R * profile * flute * (0.45 + 0.55 * o.openAmt);
    const z = uc * o.L * (0.82 + 0.18 * lobeCut);
    return [r * Math.cos(theta), r * Math.sin(theta), z];
  }

  return { pos };
}

export const BOTANICAL_PALETTES: Record<PaletteId, BotanicalPalette> = {
  stargazer: {
    id: 'stargazer',
    name: 'Stargazer',
    subtitle: 'Crimson, blush petal & gold nectar',
    accentHex: '#e85d85',
    backdropInner: '#000000',
    backdropOuter: '#000000',
    crimson: [0.85, 0.08, 0.29],
    pink: [0.97, 0.36, 0.55],
    pale: [1.0, 0.89, 0.93],
    deep: [0.46, 0.01, 0.14],
    nectar: [0.93, 0.85, 0.24],
    backPink: [0.82, 0.44, 0.57],
    backGreen: [0.66, 0.72, 0.35],
    wiltY: [0.88, 0.76, 0.26],
    wiltP: [0.74, 0.4, 0.5],
    leafD: [0.1, 0.27, 0.09],
    leafL: [0.33, 0.54, 0.19],
    pollen: [0.99, 0.86, 0.48],
    hairBase: [0.98, 0.82, 0.88],
    hairTip: [1.0, 0.97, 0.98],
    callaOuter: [0.98, 0.94, 0.92],
    callaInner: [0.94, 0.62, 0.74],
    spadix: [0.98, 0.83, 0.26],
    bellBase: [0.78, 0.34, 0.68],
    bellTip: [0.99, 0.86, 0.95],
    starCore: [0.98, 0.9, 0.62],
    starTip: [1.0, 0.96, 0.98],
  },
  ivory: {
    id: 'ivory',
    name: 'Moonlit Ivory',
    subtitle: 'Pearl silk, champagne & silver mist',
    accentHex: '#e9d5b5',
    backdropInner: '#000000',
    backdropOuter: '#000000',
    crimson: [0.9, 0.85, 0.79],
    pink: [0.97, 0.94, 0.9],
    pale: [1.0, 0.99, 0.98],
    deep: [0.76, 0.58, 0.5],
    nectar: [0.95, 0.85, 0.46],
    backPink: [0.78, 0.76, 0.72],
    backGreen: [0.58, 0.68, 0.52],
    wiltY: [0.88, 0.79, 0.52],
    wiltP: [0.76, 0.69, 0.65],
    leafD: [0.11, 0.24, 0.16],
    leafL: [0.32, 0.48, 0.34],
    pollen: [1.0, 0.91, 0.66],
    hairBase: [0.94, 0.91, 0.88],
    hairTip: [1.0, 0.99, 0.97],
    callaOuter: [0.99, 0.98, 0.95],
    callaInner: [0.88, 0.81, 0.66],
    spadix: [0.97, 0.83, 0.42],
    bellBase: [0.76, 0.78, 0.84],
    bellTip: [0.99, 0.98, 0.96],
    starCore: [1.0, 0.92, 0.7],
    starTip: [0.98, 0.98, 1.0],
  },
  rose: {
    id: 'rose',
    name: 'Velvet Rose',
    subtitle: 'Burgundy wine, dusty rose & amber',
    accentHex: '#d97b74',
    backdropInner: '#000000',
    backdropOuter: '#000000',
    crimson: [0.68, 0.09, 0.21],
    pink: [0.89, 0.43, 0.47],
    pale: [0.99, 0.84, 0.8],
    deep: [0.32, 0.02, 0.09],
    nectar: [0.95, 0.74, 0.32],
    backPink: [0.72, 0.38, 0.42],
    backGreen: [0.56, 0.54, 0.32],
    wiltY: [0.85, 0.64, 0.32],
    wiltP: [0.68, 0.34, 0.38],
    leafD: [0.12, 0.22, 0.1],
    leafL: [0.34, 0.46, 0.21],
    pollen: [0.98, 0.78, 0.46],
    hairBase: [0.95, 0.74, 0.74],
    hairTip: [1.0, 0.9, 0.88],
    callaOuter: [0.98, 0.88, 0.84],
    callaInner: [0.76, 0.22, 0.3],
    spadix: [0.98, 0.76, 0.3],
    bellBase: [0.72, 0.28, 0.36],
    bellTip: [0.99, 0.84, 0.78],
    starCore: [0.99, 0.82, 0.48],
    starTip: [1.0, 0.91, 0.89],
  },
  lavender: {
    id: 'lavender',
    name: 'Twilight Orchid',
    subtitle: 'Violet plum, soft lilac & warm honey',
    accentHex: '#c08ae8',
    backdropInner: '#000000',
    backdropOuter: '#000000',
    crimson: [0.54, 0.19, 0.7],
    pink: [0.8, 0.52, 0.94],
    pale: [0.96, 0.92, 1.0],
    deep: [0.24, 0.05, 0.38],
    nectar: [0.96, 0.82, 0.38],
    backPink: [0.64, 0.46, 0.76],
    backGreen: [0.52, 0.66, 0.46],
    wiltY: [0.84, 0.72, 0.42],
    wiltP: [0.62, 0.45, 0.72],
    leafD: [0.1, 0.24, 0.16],
    leafL: [0.28, 0.48, 0.32],
    pollen: [0.98, 0.88, 0.56],
    hairBase: [0.88, 0.78, 0.97],
    hairTip: [0.98, 0.95, 1.0],
    callaOuter: [0.95, 0.91, 0.99],
    callaInner: [0.66, 0.36, 0.84],
    spadix: [0.98, 0.86, 0.44],
    bellBase: [0.52, 0.36, 0.82],
    bellTip: [0.95, 0.88, 1.0],
    starCore: [0.98, 0.88, 0.58],
    starTip: [0.97, 0.94, 1.0],
  },
};

export const PALETTE_ORDER: PaletteId[] = ['stargazer', 'ivory', 'rose', 'lavender'];

export function computeProjectedScale(width: number, height: number): {
  aspect: number;
  fovScale: number;
  pointSize: number;
} {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;
  const horizontalTarget = aspect < 0.85 ? 1.62 : 1.92;
  const fovScale = Math.min(6 / 2.1, (6 * aspect) / horizontalTarget);
  const pointSize = Math.max(1.9, (Math.min(safeH, safeW * 1.22) / 860) * 2.55);
  return { aspect, fovScale, pointSize };
}
