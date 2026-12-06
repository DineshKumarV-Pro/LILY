import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOTANICAL_PALETTES,
  PALETTE_ORDER,
  TAU,
  computeDualKeyLight,
  computeProjectedScale,
  createCallaSpatheSurface,
  createCampanulaBellSurface,
  createFrame,
  createPetalSurface,
  createRng,
  evaluateQuadraticBezier,
  mix3,
  nearestTurnTarget,
  norm3,
  smoothstep,
} from './bouquetMath';

test('deterministic PRNG produces identical sequences for identical seeds', () => {
  const a = createRng(20261110);
  const b = createRng(20261110);
  for (let i = 0; i < 20; i++) {
    assert.equal(a(), b());
  }
});

test('norm3 normalizes vectors to unit length and handles zero vector safely', () => {
  const u = norm3([3, 4, 0]);
  assert.ok(Math.abs(Math.hypot(u[0], u[1], u[2]) - 1) < 1e-6);
  const z = norm3([0, 0, 0]);
  assert.deepEqual(z, [0, 0, 0]);
});

test('createFrame transforms points and preserves orthogonality', () => {
  const fr = createFrame([1, 2, 3], [0, 0, 1]);
  const origin = fr.pt([0, 0, 0]);
  assert.deepEqual(origin, [1, 2, 3]);
  const d1 = fr.dir([1, 0, 0]);
  const d2 = fr.dir([0, 1, 0]);
  const dot = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2];
  assert.ok(Math.abs(dot) < 1e-6);
});

test('createPetalSurface produces finite coordinates and zero width at base/tip', () => {
  const surf = createPetalSurface({
    L: 1.2,
    W: 0.25,
    az: 0.5,
    phi0: 0.8,
    a1: 1.0,
    a2: 1.5,
    tw: 0.2,
    bend: 0.1,
    k: 0.3,
    ruf: 0.2,
    fr: 20,
    ph: 1.0,
  });

  assert.equal(surf.width(0), 0);
  assert.ok(surf.width(0.5) > 0.1);
  assert.ok(Math.abs(surf.width(1)) < 1e-6);

  const tip = surf.pos(1, 0);
  assert.ok(tip.every((n) => Number.isFinite(n)));
});

test('createCallaSpatheSurface flares open cleanly and produces finite coordinates', () => {
  const closed = createCallaSpatheSurface({ L: 0.9, flare: 0.36, openAmt: 0.28, twist: 0.9 });
  const open = createCallaSpatheSurface({ L: 0.9, flare: 0.36, openAmt: 1.0, twist: 0.9 });

  const cLip = closed.pos(0.9, 0.4);
  const oLip = open.pos(0.9, 0.4);
  assert.ok(cLip.every((n) => Number.isFinite(n)));
  assert.ok(oLip.every((n) => Number.isFinite(n)));
  assert.ok(Math.hypot(oLip[0], oLip[1]) > Math.hypot(cLip[0], cLip[1]));
});

test('createCampanulaBellSurface preserves 5-lobed radial symmetry and finite outputs', () => {
  const bell = createCampanulaBellSurface({ L: 0.34, R: 0.18, openAmt: 1.0, lobes: 5 });
  const p0 = bell.pos(0.85, 0);
  const p72 = bell.pos(0.85, (Math.PI * 2) / 5);
  assert.ok(p0.every((n) => Number.isFinite(n)));
  assert.ok(Math.abs(Math.hypot(p0[0], p0[1]) - Math.hypot(p72[0], p72[1])) < 1e-6);
  assert.ok(p0[2] > 0.2);
});

test('evaluateQuadraticBezier hits exact endpoints and curved midpoint', () => {
  const a: [number, number, number] = [0, 0, 0];
  const ctrl: [number, number, number] = [0.5, 1, 0];
  const b: [number, number, number] = [1, 0, 0];
  assert.deepEqual(evaluateQuadraticBezier(a, ctrl, b, 0), a);
  assert.deepEqual(evaluateQuadraticBezier(a, ctrl, b, 1), b);
  assert.deepEqual(evaluateQuadraticBezier(a, ctrl, b, 0.5), [0.5, 0.5, 0]);
});

test('smoothstep and mix3 interpolate cleanly within bounds', () => {
  assert.equal(smoothstep(0.2, 0.8, 0.1), 0);
  assert.equal(smoothstep(0.2, 0.8, 0.9), 1);
  assert.ok(Math.abs(smoothstep(0.2, 0.8, 0.5) - 0.5) < 1e-12);
  assert.deepEqual(mix3([0, 0, 0], [1, 0.5, 0.2], 0.5), [0.5, 0.25, 0.1]);
});

test('all palettes are well-formed and match PALETTE_ORDER', () => {
  assert.equal(PALETTE_ORDER.length, 4);
  for (const key of PALETTE_ORDER) {
    const p = BOTANICAL_PALETTES[key];
    assert.equal(p.id, key);
    assert.ok(p.name.length > 0);
    assert.ok(p.accentHex.startsWith('#'));
    assert.equal(p.backdropOuter, '#000000');
  }
});

test('computeProjectedScale produces mobile-friendly portrait and desktop projection parameters', () => {
  const desktop = computeProjectedScale(1440, 900);
  const mobile = computeProjectedScale(390, 844);
  assert.ok(desktop.aspect > 1);
  assert.ok(mobile.aspect < 1);
  assert.ok(mobile.fovScale > 1.2 && mobile.fovScale <= 3.0);
  assert.ok(desktop.pointSize >= 1.9 && mobile.pointSize >= 1.9);
});

test('computeDualKeyLight illuminates both front and 360-degree rear normals', () => {
  const key = norm3([-0.35, 0.55, 0.78]);
  const rim = norm3([0.45, 0.42, -0.78]);
  const frontShade = computeDualKeyLight([0, 0, 1], key, rim);
  const rearShade = computeDualKeyLight([0, 0, -1], key, rim);
  assert.ok(frontShade > 0.8);
  assert.ok(rearShade > 0.65);
});

test('nearestTurnTarget snaps yaw to nearest full 360-degree revolution', () => {
  assert.equal(nearestTurnTarget(0.2), 0);
  assert.ok(Math.abs(nearestTurnTarget(TAU + 0.4) - TAU) < 1e-6);
  assert.ok(Math.abs(nearestTurnTarget(-TAU - 0.3) + TAU) < 1e-6);
});

test('buildLilyScene populates finite unit normals on flower petals for shader lighting', async () => {
  const { buildLilyScene, VERTEX_FLOATS } = await import('./lilyGeometry');
  const scene = buildLilyScene(BOTANICAL_PALETTES.stargazer);
  assert.ok(scene.ptsCount > 50000);
  let nonZeroNormals = 0;
  for (let i = 0; i < Math.min(scene.ptsCount, 4000); i++) {
    const base = i * VERTEX_FLOATS;
    const nx = scene.pts[base + 9];
    const ny = scene.pts[base + 10];
    const nz = scene.pts[base + 11];
    const mag = Math.hypot(nx, ny, nz);
    assert.ok(Number.isFinite(mag));
    if (mag > 0.9) nonZeroNormals++;
  }
  assert.ok(nonZeroNormals > 3000);
});
