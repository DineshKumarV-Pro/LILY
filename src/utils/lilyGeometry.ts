import type { BotanicalPalette, PetalOptions, Vec3 } from '../types/lily';
import {
  TAU,
  clamp,
  computeDualKeyLight,
  createCallaSpatheSurface,
  createCampanulaBellSurface,
  createFrame,
  createPetalSurface,
  createRng,
  cross3,
  evaluateQuadraticBezier,
  mix3,
  norm3,
  smoothstep,
} from './bouquetMath';

const LIGHT: Vec3 = norm3([-0.35, 0.55, 0.78]);
const RIM_LIGHT: Vec3 = norm3([0.45, 0.42, -0.78]);

// Stride = 14 floats:
// 0..2: openPos (x,y,z)
// 3..5: closedPos (x,y,z)
// 6..8: color (r,g,b)
// 9..11: hairVec (vx,vy,vz)
// 12..13: seed, flag
export const VERTEX_FLOATS = 14;
export const VERTEX_STRIDE_BYTES = VERTEX_FLOATS * 4;

export interface LilySceneBuffers {
  pts: Float32Array;
  ptsCount: number;
  hair: Float32Array;
  hairCount: number;
  conn: Float32Array;
  connCount: number;
  pollen: Float32Array;
  pollenCount: number;
}

function pushVertex(
  arr: number[],
  openPos: Vec3,
  closedPos: Vec3,
  col: Vec3,
  vec: Vec3,
  seed: number,
  flag: number,
) {
  arr.push(
    openPos[0],
    openPos[1],
    openPos[2],
    closedPos[0],
    closedPos[1],
    closedPos[2],
    col[0],
    col[1],
    col[2],
    vec[0],
    vec[1],
    vec[2],
    seed,
    flag,
  );
}

export function buildLilyScene(palette: BotanicalPalette): LilySceneBuffers {
  const rand = createRng(20261110);
  const rnd = (a: number, b: number) => a + rand() * (b - a);

  const PTS: number[] = [];
  const HAIR: number[] = [];
  const CONN: number[] = [];
  const POLLEN: number[] = [];
  const surfSamples: Vec3[] = [];
  const surfClosedSamples: Vec3[] = [];

  function addPetal(
    fr: ReturnType<typeof createFrame>,
    o: PetalOptions,
    mode: 'lily' | 'wilt' | 'leaf',
    nPts: number,
    nHair: number,
  ) {
    const openSurf = createPetalSurface(o);
    const closedOpts: PetalOptions =
      mode === 'leaf'
        ? o
        : {
            ...o,
            phi0: 0.11,
            a1: 0.24,
            a2: 0.12,
            k: 0.56,
            ruf: o.ruf * 0.25,
            bend: o.bend * 0.2,
          };
    const closedSurf = mode === 'leaf' ? openSurf : createPetalSurface(closedOpts);

    const spots: Array<[number, number, number]> = [];
    if (mode !== 'leaf') {
      const count = mode === 'lily' ? 110 : 40;
      for (let i = 0; i < count; i++) {
        spots.push([
          0.07 + 0.62 * Math.pow(rand(), 1.25),
          rnd(-0.8, 0.8),
          rnd(0.004, 0.011) * o.L,
        ]);
      }
    }

    // Structured longitudinal vein tracks for architectural point-line ribbing
    const veinTracks = [-0.94, -0.68, -0.36, 0, 0.36, 0.68, 0.94];

    for (let i = 0; i < nPts; i++) {
      const u = Math.pow(rand(), 0.84);
      let v: number;
      const structureRoll = rand();
      if (mode === 'lily' && structureRoll < 0.24) {
        const track = veinTracks[(rand() * veinTracks.length) | 0];
        v = clamp(track + rnd(-0.025, 0.025), -1, 1);
      } else {
        v = rnd(-1, 1);
      }
      const av = Math.abs(v);
      const P = openSurf.pos(u, v);
      const PClosed = mode === 'leaf' ? P : closedSurf.pos(u, v);
      const e = 0.004;
      const Pu = openSurf.pos(u + e, v);
      const Pv = openSurf.pos(u, v + e);

      let nl = norm3(
        cross3(
          [Pu[0] - P[0], Pu[1] - P[1], Pu[2] - P[2]],
          [Pv[0] - P[0], Pv[1] - P[1], Pv[2] - P[2]],
        ),
      );
      const ni = openSurf.inner(u);
      if (nl[0] * ni[0] + nl[1] * ni[1] + nl[2] * ni[2] < 0) {
        nl = [-nl[0], -nl[1], -nl[2]];
      }
      const axisWorld = fr.dir([0, 0, 1]);
      let n = fr.dir(nl);
      const W = fr.pt(P);
      const WClosed = mode === 'leaf' ? W : fr.pt(PClosed);
      const front = n[0] * axisWorld[0] + n[1] * axisWorld[1] + n[2] * axisWorld[2] > 0;
      if (!front) n = [-n[0], -n[1], -n[2]];

      let c: Vec3;
      if (mode === 'leaf') {
        c = mix3(palette.leafD, palette.leafL, 0.25 + 0.5 * rand() * u);
        if (av < 0.06) c = mix3(c, palette.leafL, 0.65);
      } else if (mode === 'wilt') {
        c = mix3(
          palette.wiltY,
          palette.wiltP,
          smoothstep(0.25, 0.9, av) * 0.8 + 0.15 * Math.sin(u * 9 + v * 3),
        );
        c = mix3(c, palette.pale, smoothstep(0.86, 1, av) * 0.8);
      } else if (front) {
        c = mix3(palette.crimson, palette.pink, smoothstep(0.3, 0.85, av));
        if (av < 0.1 && u > 0.22) c = mix3(c, palette.deep, 0.42 * (1 - av / 0.1));
        c = mix3(
          c,
          palette.pale,
          Math.max(smoothstep(0.8, 1.0, av), smoothstep(0.86, 1, u) * 0.65),
        );
        const nect =
          (1 - smoothstep(0.12, 0.5, u)) *
          (1 - smoothstep(0.08, 0.3 + 0.2 * (1 - u), av));
        c = mix3(c, palette.nectar, nect);
      } else {
        c = mix3(palette.backPink, palette.backGreen, (1 - smoothstep(0.0, 0.35, av)) * 0.75);
        c = mix3(c, palette.pale, smoothstep(0.8, 1, av) * 0.7);
      }

      if (mode !== 'leaf' && (front || mode === 'wilt')) {
        const w = openSurf.width(u);
        for (let s = 0; s < spots.length; s++) {
          const sp = spots[s];
          const du = (u - sp[0]) * o.L;
          const dv = (v - sp[1]) * w;
          if (du * du * 0.5 + dv * dv < sp[2] * sp[2]) {
            c = mix3(c, palette.deep, mode === 'lily' ? 0.9 : 0.5);
            break;
          }
        }
      }

      let sh =
        computeDualKeyLight(n, LIGHT, RIM_LIGHT) *
        (0.55 + 0.45 * smoothstep(0, 0.3, u)) *
        (0.84 + 0.3 * rand());
      if (mode === 'lily' && av > 0.91) sh *= 1.15;
      const sparkle = rand() < 0.045;
      if (sparkle) sh *= 1.5;

      c = [Math.min(1, c[0] * sh), Math.min(1, c[1] * sh), Math.min(1, c[2] * sh)];
      pushVertex(PTS, W, WClosed, c, n, rand(), sparkle ? 1 : 0);
      if (i % 14 === 0) {
        surfSamples.push(W);
        surfClosedSamples.push(WClosed);
      }
    }

    for (let i = 0; i < nHair; i++) {
      const isMidribHair = mode === 'lily' && i % 10 === 0;
      const u = 0.06 + 0.94 * Math.pow(rand(), 0.8);
      const v = isMidribHair ? rnd(-0.04, 0.04) : rand() < 0.5 ? -1 : 1;
      const P = openSurf.pos(u, v);
      const PClosed = mode === 'leaf' ? P : closedSurf.pos(u, v);
      const Q = openSurf.pos(
        Math.min(1.02, u + 0.03 * rnd(-1, 2)),
        isMidribHair ? v + rnd(-0.12, 0.12) : v * 1.3,
      );
      let d = norm3([Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]]);
      d = norm3([d[0] + rnd(-0.45, 0.45), d[1] + rnd(-0.45, 0.45), d[2] + rnd(-0.45, 0.45)]);
      const len =
        o.L *
        rnd(0.025, 0.078) *
        (rand() < 0.09 ? 2.2 : 1) *
        (mode === 'leaf' ? 0.6 : isMidribHair ? 0.48 : 1);
      const W = fr.pt(P);
      const WClosed = mode === 'leaf' ? W : fr.pt(PClosed);
      const dWorld = fr.dir(d);
      const V: Vec3 = [dWorld[0] * len, dWorld[1] * len, dWorld[2] * len];

      const base: Vec3 =
        mode === 'leaf' ? [0.45, 0.6, 0.3] : mode === 'wilt' ? [0.95, 0.88, 0.6] : palette.hairBase;
      const tip: Vec3 = mode === 'leaf' ? [0.7, 0.8, 0.55] : palette.hairTip;
      const seed = rand();
      pushVertex(HAIR, W, WClosed, base, V, seed, 0);
      pushVertex(HAIR, W, WClosed, tip, V, seed, 1);
    }
  }

  function petalOpts(L: number, az: number, inner: boolean, droop: boolean): PetalOptions {
    return {
      L: L * rnd(0.9, 1.06),
      W: L * (inner ? rnd(0.2, 0.235) : rnd(0.15, 0.18)),
      az,
      phi0: droop ? rnd(0.05, 0.25) : rnd(0.7, 0.9),
      a1: droop ? rnd(0.3, 0.7) : rnd(0.9, 1.25),
      a2: droop ? rnd(0.2, 1.2) : rnd(1.2, 2.3),
      tw: rnd(-1.0, 1.0),
      bend: rnd(-0.18, 0.18),
      k: rnd(0.22, 0.4),
      ruf: rnd(0.16, 0.3),
      fr: rnd(16, 26),
      ph: rnd(0, TAU),
    };
  }

  function addStamens(fr: ReturnType<typeof createFrame>, L: number) {
    const base = rnd(0, TAU);
    for (let i = 0; i < 7; i++) {
      const pist = i === 6;
      const a = pist ? rnd(0, TAU) : base + (i * TAU) / 6 + rnd(-0.22, 0.22);
      const len = L * (pist ? 0.8 : rnd(0.55, 0.68));
      const spread = pist ? 0.12 : rnd(0.28, 0.42);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const at = (t: number, sp: number): Vec3 => {
        const r = sp * len * t * t;
        const z = len * t * (1 - 0.15 * t);
        return [ca * r, sa * r, z];
      };
      for (let k = 0; k < 480; k++) {
        const t = rand();
        const p = at(t, spread);
        const pClosed = at(t, spread * 0.22);
        const j = 0.007 * L;
        const jx = rnd(-j, j);
        const jy = rnd(-j, j);
        const jz = rnd(-j, j);
        const c = pist
          ? ([0.72, 0.8, 0.42] as Vec3)
          : mix3([0.8, 0.86, 0.36], [0.97, 0.8, 0.2], t);
        const sh = rnd(0.7, 1.15);
        pushVertex(
          PTS,
          fr.pt([p[0] + jx, p[1] + jy, p[2] + jz]),
          fr.pt([pClosed[0] + jx * 0.4, pClosed[1] + jy * 0.4, pClosed[2] + jz * 0.4]),
          [Math.min(1, c[0] * sh), Math.min(1, c[1] * sh), Math.min(1, c[2] * sh)],
          [0, 0, 0],
          rand(),
          0,
        );
      }

      const tip = at(1, spread);
      const tipClosed = at(1, spread * 0.22);
      const t0 = at(0.96, spread);
      const ax = norm3([tip[0] - t0[0], tip[1] - t0[1], tip[2] - t0[2]]);
      const side = norm3(cross3(ax, [ca, sa, 0.3]));

      if (pist) {
        // Improved tri-lobed stigma crown
        for (let lobe = 0; lobe < 3; lobe++) {
          const la = (lobe * TAU) / 3 + a;
          const dirLobe = norm3([
            Math.cos(la) * side[0] + Math.sin(la) * cross3(ax, side)[0] + ax[0] * 0.5,
            Math.cos(la) * side[1] + Math.sin(la) * cross3(ax, side)[1] + ax[1] * 0.5,
            Math.cos(la) * side[2] + Math.sin(la) * cross3(ax, side)[2] + ax[2] * 0.5,
          ]);
          for (let k = 0; k < 85; k++) {
            const d = rnd(0, 0.036 * L);
            const r = rnd(0, 0.012 * L);
            const th = rnd(0, TAU);
            const px = tip[0] + dirLobe[0] * d + Math.cos(th) * r;
            const py = tip[1] + dirLobe[1] * d + Math.sin(th) * r;
            const pz = tip[2] + dirLobe[2] * d;
            pushVertex(
              PTS,
              fr.pt([px, py, pz]),
              fr.pt([tipClosed[0] + dirLobe[0] * d * 0.5, tipClosed[1] + dirLobe[1] * d * 0.5, tipClosed[2] + dirLobe[2] * d * 0.5]),
              [0.54, 0.62, 0.26],
              [0, 0, 0],
              rand(),
              0,
            );
          }
        }
      } else {
        for (let k = 0; k < 390; k++) {
          const s = rnd(-1, 1);
          const th = rnd(0, TAU);
          const rr = 0.02 * L * Math.sqrt(1 - s * s);
          const o2 = cross3(side, ax);
          const hl = 0.075 * L;
          const dx = side[0] * s * hl + (o2[0] * Math.cos(th) + ax[0] * Math.sin(th)) * rr;
          const dy = side[1] * s * hl + (o2[1] * Math.cos(th) + ax[1] * Math.sin(th)) * rr;
          const dz = side[2] * s * hl + (o2[2] * Math.cos(th) + ax[2] * Math.sin(th)) * rr;

          const c = mix3([0.55, 0.2, 0.05], [0.92, 0.54, 0.16], rand());
          pushVertex(
            PTS,
            fr.pt([tip[0] + dx, tip[1] + dy, tip[2] + dz]),
            fr.pt([tipClosed[0] + dx * 0.6, tipClosed[1] + dy * 0.6, tipClosed[2] + dz * 0.6]),
            c,
            [0, 0, 0],
            rand(),
            0.5,
          );
        }
      }
    }
  }

  function addLily(center: Vec3, axis: Vec3, L: number, opts: { wilt?: boolean; n?: number } = {}) {
    const fr = createFrame(center, axis);
    const base = rnd(0, TAU);
    const droop = !!opts.wilt;
    const n = opts.n || 11800;
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 3; i++) {
        const az = base + (i * TAU) / 3 + (k ? TAU / 6 : 0) + rnd(-0.12, 0.12);
        addPetal(
          fr,
          petalOpts(L, az, k === 1, droop),
          droop ? 'wilt' : 'lily',
          k ? n : (n * 0.8) | 0,
          droop ? 340 : 620,
        );
      }
    }
    if (!droop) addStamens(fr, L);
  }

  /**
   * NEW FLOWER 1: Architectural Calla Lily Trumpet
   * Spiraled sculpted spathe chalice + radiant stippled spadix + delicate lip cilia.
   */
  function addCalla(center: Vec3, axis: Vec3, L: number) {
    const fr = createFrame(center, axis);
    const openSurf = createCallaSpatheSurface({ L, flare: L * 0.34, openAmt: 1.0, twist: 0.95 });
    const closedSurf = createCallaSpatheSurface({ L, flare: L * 0.34, openAmt: 0.26, twist: 0.95 });

    // Spathe chalice points (including architectural spiral ribs)
    for (let i = 0; i < 7200; i++) {
      const u = Math.pow(rand(), 0.72);
      const isRib = rand() < 0.22;
      const v = isRib
        ? clamp(((Math.round(rnd(-4, 4)) / 4) + rnd(-0.02, 0.02)), -1, 1)
        : rnd(-1, 1);

      const p = openSurf.pos(u, v);
      const pClosed = closedSurf.pos(u, v);
      const pu = openSurf.pos(Math.min(1, u + 0.008), v);
      const pv = openSurf.pos(u, clamp(v + 0.012, -1, 1));
      let n = fr.dir(
        norm3(
          cross3(
            [pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]],
            [pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]],
          ),
        ),
      );
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];

      const W = fr.pt(p);
      const WClosed = fr.pt(pClosed);

      let c = mix3(palette.callaInner, palette.callaOuter, smoothstep(0.18, 0.86, u));
      c = mix3(c, palette.backGreen, (1 - smoothstep(0.0, 0.24, u)) * 0.65);
      if (u > 0.85 || Math.abs(v) > 0.86) c = mix3(c, palette.pale, 0.55);

      const sh = (computeDualKeyLight(n, LIGHT, RIM_LIGHT) + 0.04) * rnd(0.86, 1.14);
      const col: Vec3 = [Math.min(1, c[0] * sh), Math.min(1, c[1] * sh), Math.min(1, c[2] * sh)];

      pushVertex(PTS, W, WClosed, col, n, rand(), rand() < 0.04 ? 1 : 0);
      if (i % 14 === 0) {
        surfSamples.push(W);
        surfClosedSamples.push(WClosed);
      }
    }

    // Lip & hood edge cilia hairs
    for (let i = 0; i < 420; i++) {
      const isEdge = rand() < 0.45;
      const u = isEdge ? rnd(0.28, 0.99) : rnd(0.78, 1.0);
      const v = isEdge ? (rand() < 0.5 ? -1 : 1) : rnd(-0.95, 0.95);
      const p = openSurf.pos(u, v);
      const pClosed = closedSurf.pos(u, v);
      const dirLocal = norm3([p[0] + rnd(-0.15, 0.15), p[1] + rnd(-0.15, 0.15), 0.35 + rnd(-0.2, 0.4)]);
      const len = L * rnd(0.028, 0.072) * (rand() < 0.12 ? 1.9 : 1);
      const dWorld = fr.dir(dirLocal);
      const V: Vec3 = [dWorld[0] * len, dWorld[1] * len, dWorld[2] * len];
      const W = fr.pt(p);
      const WClosed = fr.pt(pClosed);
      const seed = rand();
      pushVertex(HAIR, W, WClosed, palette.hairBase, V, seed, 0);
      pushVertex(HAIR, W, WClosed, palette.hairTip, V, seed, 1);
    }

    // Golden central spadix column rising cleanly out of the chalice throat
    for (let i = 0; i < 2200; i++) {
      const s = rand();
      const th = rnd(0, TAU);
      const rad = 0.036 * L * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.62)), 0.5);
      const z = L * (0.18 + 0.64 * s);
      const xOffset = 0.03 * L * Math.sin(s * 2.1);
      const p = fr.pt([xOffset + rad * Math.cos(th), rad * Math.sin(th), z]);
      const pClosed = fr.pt([xOffset * 0.5 + rad * 0.7 * Math.cos(th), rad * 0.7 * Math.sin(th), z * 0.88]);
      const c = mix3(palette.nectar, palette.spadix, smoothstep(0.08, 0.78, s));
      const sh = rnd(0.82, 1.24);
      pushVertex(
        PTS,
        p,
        pClosed,
        [Math.min(1, c[0] * sh), Math.min(1, c[1] * sh), Math.min(1, c[2] * sh)],
        [0, 0, 0],
        rand(),
        0,
      );
      if (i % 40 === 0) {
        const dWorld = fr.dir(norm3([Math.cos(th), Math.sin(th), 0.35]));
        const len = L * rnd(0.018, 0.038);
        const V: Vec3 = [dWorld[0] * len, dWorld[1] * len, dWorld[2] * len];
        const seed = rand();
        pushVertex(HAIR, p, pClosed, palette.spadix, V, seed, 0);
        pushVertex(HAIR, p, pClosed, palette.hairTip, V, seed, 1);
      }
    }
  }

  /**
   * NEW FLOWER 2: Arching 5-Lobed Bell-Blossom Spire (Campanula Raceme)
   * Slender curved stem bearing 4 fluted star-bell blossoms tapering skyward.
   */
  function addBellSpire(base: Vec3, ctrl: Vec3, tip: Vec3) {
    addStem(base, ctrl, tip, 0.018, 2200);
    const placements = [
      { t: 0.5, scale: 0.35, side: -1, dir: [-0.82, -0.35, 0.45] as Vec3 },
      { t: 0.68, scale: 0.31, side: -1, dir: [-0.62, -0.22, 0.75] as Vec3 },
      { t: 0.83, scale: 0.27, side: 1, dir: [0.32, -0.18, 0.93] as Vec3 },
      { t: 0.96, scale: 0.22, side: -1, dir: [-0.36, 0.28, 0.89] as Vec3 },
    ];

    for (const pl of placements) {
      const stemPt = evaluateQuadraticBezier(base, ctrl, tip, pl.t);
      const bellOrigin: Vec3 = [
        stemPt[0] + pl.side * 0.09,
        stemPt[1] - 0.03,
        stemPt[2] + 0.06,
      ];
      addStem(stemPt, [stemPt[0] + pl.side * 0.05, stemPt[1] + 0.02, stemPt[2] + 0.03], bellOrigin, 0.009, 320);

      const fr = createFrame(bellOrigin, pl.dir);
      const openBell = createCampanulaBellSurface({
        L: pl.scale,
        R: pl.scale * 0.58,
        openAmt: 1.0,
        lobes: 5,
      });
      const closedBell = createCampanulaBellSurface({
        L: pl.scale,
        R: pl.scale * 0.58,
        openAmt: 0.32,
        lobes: 5,
      });

      for (let i = 0; i < 1900; i++) {
        const u = Math.pow(rand(), 0.76);
        const onRidge = rand() < 0.25;
        const theta = onRidge
          ? ((Math.floor(rand() * 5) * TAU) / 5 + rnd(-0.04, 0.04))
          : rnd(0, TAU);
        const p = openBell.pos(u, theta);
        const pClosed = closedBell.pos(u, theta);
        const W = fr.pt(p);
        const WClosed = fr.pt(pClosed);

        let c = mix3(palette.bellBase, palette.bellTip, smoothstep(0.15, 0.92, u));
        if (Math.cos(5 * theta) > 0.78 && u > 0.65) {
          c = mix3(c, palette.pale, 0.48);
        }
        const sh = (0.48 + 0.65 * smoothstep(0, 0.85, u)) * rnd(0.84, 1.16);
        const bellNorm = fr.dir(norm3([Math.cos(theta), Math.sin(theta), 0.35]));
        pushVertex(
          PTS,
          W,
          WClosed,
          [Math.min(1, c[0] * sh), Math.min(1, c[1] * sh), Math.min(1, c[2] * sh)],
          bellNorm,
          rand(),
          rand() < 0.05 ? 1 : 0,
        );
        if (i % 16 === 0) {
          surfSamples.push(W);
          surfClosedSamples.push(WClosed);
        }
      }

      // Bell rim cilia hairs
      for (let i = 0; i < 95; i++) {
        const u = rnd(0.66, 0.99);
        const theta = rnd(0, TAU);
        const p = openBell.pos(u, theta);
        const pClosed = closedBell.pos(u, theta);
        const W = fr.pt(p);
        const WClosed = fr.pt(pClosed);
        const dWorld = fr.dir(norm3([Math.cos(theta), Math.sin(theta), 0.7]));
        const len = pl.scale * rnd(0.05, 0.14);
        const V: Vec3 = [dWorld[0] * len, dWorld[1] * len, dWorld[2] * len];
        const seed = rand();
        pushVertex(HAIR, W, WClosed, palette.bellTip, V, seed, 0);
        pushVertex(HAIR, W, WClosed, palette.hairTip, V, seed, 1);
      }

      // Delicate golden inner bell pistil
      for (let k = 0; k < 120; k++) {
        const s = rand();
        const r = 0.018 * pl.scale;
        const th = rnd(0, TAU);
        const p = fr.pt([r * Math.cos(th), r * Math.sin(th), s * pl.scale * 0.78]);
        const pClosed = fr.pt([r * 0.6 * Math.cos(th), r * 0.6 * Math.sin(th), s * pl.scale * 0.72]);
        pushVertex(PTS, p, pClosed, palette.spadix, [0, 0, 0], rand(), 0);
      }
    }
  }

  /**
   * NEW FLOWER 3: Astrantia / Star-Floret Constellation Sprigs
   * Fine branching pedicels capped with luminous geometric star florets & radiating cilia bursts.
   */
  function addStarSprig(origin: Vec3, axis: Vec3, span: number, count: number) {
    const fr = createFrame(origin, axis);
    for (let f = 0; f < count; f++) {
      const a = (f * TAU) / count + rnd(-0.3, 0.3);
      const r = span * rnd(0.38, 0.92);
      const z = span * rnd(0.55, 1.05);
      const headLocal: Vec3 = [Math.cos(a) * r, Math.sin(a) * r, z];
      const headClosed: Vec3 = [headLocal[0] * 0.45, headLocal[1] * 0.45, headLocal[2] * 0.92];
      const headWorld = fr.pt(headLocal);
      const headClosedWorld = fr.pt(headClosed);

      // Fine hair-like pedicel connecting sprig origin to floret head
      const pedVec: Vec3 = [
        headWorld[0] - origin[0],
        headWorld[1] - origin[1],
        headWorld[2] - origin[2],
      ];
      for (let s = 0; s < 55; s++) {
        const t = rand();
        const pt: Vec3 = [
          origin[0] + pedVec[0] * t,
          origin[1] + pedVec[1] * t,
          origin[2] + pedVec[2] * t,
        ];
        const ptC: Vec3 = [
          origin[0] + (headClosedWorld[0] - origin[0]) * t,
          origin[1] + (headClosedWorld[1] - origin[1]) * t,
          origin[2] + (headClosedWorld[2] - origin[2]) * t,
        ];
        pushVertex(PTS, pt, ptC, [0.34, 0.56, 0.24], [0, 0, 0], rand(), 0);
      }

      // 8-ray geometric star bract + glowing center
      const floretFrame = createFrame(headWorld, norm3([headWorld[0] - origin[0], headWorld[1] - origin[1], headWorld[2] - origin[2] + 0.4]));
      const floretFrameC = createFrame(headClosedWorld, norm3([headClosedWorld[0] - origin[0], headClosedWorld[1] - origin[1], headClosedWorld[2] - origin[2] + 0.4]));
      const starR = span * rnd(0.24, 0.34);

      for (let ray = 0; ray < 8; ray++) {
        const ra = (ray * TAU) / 8 + rnd(-0.08, 0.08);
        const ca = Math.cos(ra);
        const sa = Math.sin(ra);
        for (let k = 0; k < 28; k++) {
          const u = rand();
          const spread = (1 - u) * 0.018 * span;
          const localP: Vec3 = [
            ca * starR * u + rnd(-spread, spread),
            sa * starR * u + rnd(-spread, spread),
            u * 0.04 * span,
          ];
          const localC: Vec3 = [
            ca * starR * 0.36 * u,
            sa * starR * 0.36 * u,
            u * 0.09 * span,
          ];
          const W = floretFrame.pt(localP);
          const WClosed = floretFrameC.pt(localC);
          const col = mix3(palette.starCore, palette.starTip, smoothstep(0.15, 0.9, u));
          pushVertex(PTS, W, WClosed, col, [0, 0, 0], rand(), u > 0.7 ? 1 : 0);
          if (k === 14 && ray % 2 === 0) {
            surfSamples.push(W);
            surfClosedSamples.push(WClosed);
          }
        }

        // Radiating starburst hair filament
        const tipP = floretFrame.pt([ca * starR * 0.85, sa * starR * 0.85, 0.03 * span]);
        const tipPC = floretFrameC.pt([ca * starR * 0.32, sa * starR * 0.32, 0.08 * span]);
        const dWorld = floretFrame.dir(norm3([ca, sa, 0.28]));
        const hLen = starR * rnd(0.22, 0.48);
        const V: Vec3 = [dWorld[0] * hLen, dWorld[1] * hLen, dWorld[2] * hLen];
        const seed = rand();
        pushVertex(HAIR, tipP, tipPC, palette.starCore, V, seed, 0);
        pushVertex(HAIR, tipP, tipPC, palette.starTip, V, seed, 1);
      }

      for (let k = 0; k < 55; k++) {
        const th = rnd(0, TAU);
        const rr = rnd(0, 0.025 * span);
        const W = floretFrame.pt([rr * Math.cos(th), rr * Math.sin(th), rnd(0, 0.02 * span)]);
        const WClosed = floretFrameC.pt([rr * 0.6 * Math.cos(th), rr * 0.6 * Math.sin(th), rnd(0, 0.02 * span)]);
        pushVertex(PTS, W, WClosed, palette.spadix, [0, 0, 0], rand(), 0);
      }
    }
  }

  function addLeaf(origin: Vec3, axis: Vec3, az: number, L: number) {
    const fr = createFrame(origin, axis);
    addPetal(
      fr,
      {
        L,
        W: L * 0.13,
        az,
        phi0: rnd(0.9, 1.3),
        a1: rnd(0.2, 0.6),
        a2: rnd(0, 0.5),
        tw: rnd(-0.5, 0.5),
        bend: rnd(-0.1, 0.1),
        k: 0.5,
        ruf: 0.05,
        fr: 9,
        ph: rnd(0, TAU),
      },
      'leaf',
      5200,
      140,
    );
  }

  function addBud(center: Vec3, axis: Vec3, L: number) {
    const fr = createFrame(center, axis);
    for (let i = 0; i < 6500; i++) {
      const s = rand();
      const th = rnd(0, TAU);
      const rib = Math.cos(3 * th);
      const rad =
        0.17 * L * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.8) * (1 + 0.1 * rib);
      const p = fr.pt([rad * Math.cos(th), rad * Math.sin(th), s * L]);
      let n = fr.dir(norm3([Math.cos(th), Math.sin(th), 0.25 - s * 0.5]));
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      let c = mix3(
        [0.28, 0.46, 0.14],
        mix3([0.88, 0.84, 0.3], palette.pink, 0.28),
        smoothstep(0.05, 0.55, s),
      );
      if (rib < -0.75) c = mix3(c, [0.3, 0.4, 0.1], 0.6);
      const sh =
        (0.32 + 0.8 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])) *
        rnd(0.85, 1.15);
      pushVertex(
        PTS,
        p,
        p,
        [Math.min(1, c[0] * sh), Math.min(1, c[1] * sh), Math.min(1, c[2] * sh)],
        n,
        rand(),
        0,
      );
      if (i % 14 === 0) {
        surfSamples.push(p);
        surfClosedSamples.push(p);
      }
      if (i % 22 === 0) {
        const dv = fr.dir(
          norm3([Math.cos(th) + rnd(-0.4, 0.4), Math.sin(th) + rnd(-0.4, 0.4), rnd(-0.3, 0.5)]),
        );
        const len = L * rnd(0.02, 0.05);
        const d: Vec3 = [dv[0] * len, dv[1] * len, dv[2] * len];
        const seed = rand();
        pushVertex(HAIR, p, p, [0.9, 0.88, 0.5], d, seed, 0);
        pushVertex(HAIR, p, p, [1, 1, 0.85], d, seed, 1);
      }
    }
  }

  function addStem(a: Vec3, ctrl: Vec3, b: Vec3, rad: number, count = 3400) {
    for (let i = 0; i < count; i++) {
      const t = rand();
      const th = rnd(0, TAU);
      const c = evaluateQuadraticBezier(a, ctrl, b, t);
      const n: Vec3 = [Math.cos(th), 0, Math.sin(th)];
      const p: Vec3 = [c[0] + n[0] * rad, c[1], c[2] + n[2] * rad];
      const sh =
        (0.25 + 0.75 * Math.max(0, n[0] * LIGHT[0] + Math.abs(n[2]) * LIGHT[2])) *
        rnd(0.8, 1.15);
      pushVertex(PTS, p, p, [0.22 * sh, 0.42 * sh, 0.13 * sh], n, rand(), 0);
      if (i % 38 === 0) {
        surfSamples.push(p);
        surfClosedSamples.push(p);
      }
    }
  }

  const root: Vec3 = [0.02, -2.35, -0.02];
  const blooms: Array<{ c: Vec3; a: Vec3; L: number; n?: number }> = [
    { c: [-0.48, 0.68, 0.18], a: [-0.66, 0.28, 0.69], L: 1.06 },
    { c: [0.46, 0.08, 0.32], a: [0.38, 0.06, 0.92], L: 1.12 },
    { c: [-0.5, -0.8, 0.2], a: [-0.48, -0.44, 0.76], L: 1.06 },
    { c: [0.16, 0.24, -0.46], a: [0.24, 0.22, -0.94], L: 1.02, n: 9800 },
  ];
  const wilt = { c: [0.68, -0.82, 0.04] as Vec3, a: [0.34, -0.92, 0.2] as Vec3, L: 0.86 };
  const bud = { c: [0.06, 1.24, -0.14] as Vec3, a: [0.1, 0.98, 0.16] as Vec3, L: 0.68 };
  const calla = { c: [0.5, 0.88, 0.08] as Vec3, a: [0.24, 0.78, 0.58] as Vec3, L: 0.92 };
  const callaRear = { c: [-0.36, 0.76, -0.44] as Vec3, a: [-0.32, 0.76, -0.56] as Vec3, L: 0.84 };

  for (const f of [...blooms, wilt, bud, calla, callaRear]) {
    const ax = norm3(f.a);
    const back: Vec3 = [f.c[0] - ax[0] * 0.7, f.c[1] - ax[1] * 0.7 - 0.3, f.c[2] - ax[2] * 0.7];
    addStem(f.c, back, root, 0.028);
  }

  // Sculpted foliage blades wrapping around 360 degrees
  addLeaf([0.04, 0.72, -0.22], [0.2, 0.9, 0.3], 0.3, 0.86);
  addLeaf([0.08, -0.2, -0.22], [-0.1, 0.9, 0.3], 2.6, 0.82);
  addLeaf([0.18, -0.5, -0.26], [0.5, 0.7, 0.3], 0.0, 0.9);
  addLeaf([0.08, -1.35, -0.2], [-0.5, 0.6, 0.4], 3.3, 0.78);
  addLeaf([-0.08, -0.35, 0.24], [-0.28, 0.82, -0.5], 1.1, 0.8);
  addLeaf([0.38, 0.82, -0.3], [0.6, 0.6, -0.35], 0.4, 0.7);

  // Classic bud & golden dusk lily
  addBud(bud.c, bud.a, bud.L);
  addLily(wilt.c, wilt.a, wilt.L, { wilt: true, n: 7200 });

  // Hero stargazer lilies (360-degree balanced around the central bouquet axis)
  for (const f of blooms) addLily(f.c, f.a, f.L, { n: f.n });

  // NEW: Calla lily trumpets, arching Bell-Blossom spire, and Star-Floret sprigs
  addCalla(calla.c, calla.a, calla.L);
  addCalla(callaRear.c, callaRear.a, callaRear.L);
  addBellSpire(root, [-0.88, 0.62, -0.02], [-0.34, 1.54, 0.06]);
  addStarSprig([-0.02, 0.36, 0.16], [0.08, 0.82, 0.56], 0.34, 4);
  addStarSprig([0.74, 0.48, 0.06], [0.55, 0.62, 0.55], 0.32, 4);
  addStarSprig([0.08, -1.32, 0.16], [0.06, 0.48, 0.86], 0.28, 4);
  addStarSprig([-0.14, -0.52, -0.34], [-0.18, 0.52, -0.82], 0.32, 4);

  // Architectural horizontal gossamer threads weaving across 360-degree depth
  const bins = new Map<number, number[]>();
  const bh = 0.022;
  for (let i = 0; i < surfSamples.length; i++) {
    const k = Math.floor(surfSamples[i][1] / bh);
    let bucket = bins.get(k);
    if (!bucket) {
      bucket = [];
      bins.set(k, bucket);
    }
    bucket.push(i);
  }

  let made = 0;
  let guard = 0;
  while (made < 6000 && guard++ < 190000) {
    const idxA = (rand() * surfSamples.length) | 0;
    const a = surfSamples[idxA];
    const ac = surfClosedSamples[idxA];
    const row = bins.get(Math.floor(a[1] / bh) + ((rand() * 3) | 0) - 1);
    if (!row) continue;
    const idxB = row[(rand() * row.length) | 0];
    const b = surfSamples[idxB];
    const bc = surfClosedSamples[idxB];
    const dx = Math.abs(a[0] - b[0]);
    const dz = Math.abs(a[2] - b[2]);
    if (dx + dz * 0.5 < 0.24 || dx > 1.32) continue;
    const zOffset = rnd(-0.26, 0.26);
    const z = (a[2] + b[2]) * 0.5 + zOffset;
    const zc = (ac[2] + bc[2]) * 0.5 + zOffset;
    const g = rnd(0.32, 0.92);
    const col: Vec3 = [g, g * 0.95, g * 0.93];
    pushVertex(CONN, [a[0], a[1], z], [ac[0], ac[1], zc], col, [0, 0, 0], rand(), 0);
    pushVertex(CONN, [b[0], b[1], z], [bc[0], bc[1], zc], col, [0, 0, 0], rand(), 0);
    made++;
  }

  // Crisp micro-spark dust motes (rendered as sharp point grains, not blurry bokeh)
  for (let i = 0; i < 280; i++) {
    const angle = rnd(0, TAU);
    const radius = rnd(0.38, 2.25);
    const y = rnd(-2.05, 1.95);
    const p: Vec3 = [Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.65 - 0.1];
    const c = mix3(palette.pollen, palette.pale, rand() * 0.45);
    const drift: Vec3 = [rnd(-0.22, 0.22), rnd(0.18, 0.52), rnd(-0.18, 0.18)];
    pushVertex(POLLEN, p, p, c, drift, rand(), rnd(0.35, 0.9));
  }

  return {
    pts: new Float32Array(PTS),
    ptsCount: PTS.length / VERTEX_FLOATS,
    hair: new Float32Array(HAIR),
    hairCount: HAIR.length / VERTEX_FLOATS,
    conn: new Float32Array(CONN),
    connCount: CONN.length / VERTEX_FLOATS,
    pollen: new Float32Array(POLLEN),
    pollenCount: POLLEN.length / VERTEX_FLOATS,
  };
}
