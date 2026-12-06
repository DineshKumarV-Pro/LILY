import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import type { PaletteId } from '../types/lily';
import {
  BOTANICAL_PALETTES,
  computeProjectedScale,
  nearestTurnTarget,
} from '../utils/bouquetMath';
import { VERTEX_STRIDE_BYTES, buildLilyScene } from '../utils/lilyGeometry';

export interface LilyCanvasHandle {
  capturePortrait: () => string | null;
  resetOrbit: () => void;
}

interface LilyCanvasProps {
  paletteId: PaletteId;
  bloomLevel: number;
  paused: boolean;
  auto360: boolean;
  onUserInteract?: () => void;
  onOrbitChange?: (orbited: boolean) => void;
}

const SCENE_VS = `
precision highp float;
attribute vec3 aOpenPos;
attribute vec3 aClosedPos;
attribute vec3 aCol;
attribute vec3 aVec;
attribute vec2 aSF;

uniform mat3 uR;
uniform vec3 uTarget;
uniform float uZoom;
uniform float uT;
uniform float uF;
uniform float uAsp;
uniform float uPs;
uniform float uAlpha;
uniform float uBias;
uniform float uHair;
uniform float uBloom;
uniform mediump float uMode;
uniform vec2 uPointer;
uniform float uPointerEnergy;

varying mediump vec4 vC;

vec3 flow(vec3 p, float t) {
  return vec3(
    sin(p.y * 1.9 + t * 0.55) + 0.6 * sin(p.z * 3.1 + p.x * 1.3 + t * 0.37),
    sin(p.x * 2.2 + t * 0.47 + 1.7) + 0.6 * sin(p.z * 2.7 - t * 0.41 + p.y * 0.9),
    sin(p.x * 2.9 + p.y * 1.1 + t * 0.43) + 0.6 * sin(p.y * 2.5 - t * 0.52)
  );
}

void main() {
  float s = aSF.x;
  float flag = aSF.y;
  vec3 p = mix(aClosedPos, aOpenPos, uBloom);

  if (uMode > 1.5) {
    p.y = mod(p.y + aVec.y * uT * 0.42 + 2.2, 4.4) - 2.2;
    p.x += sin(uT * 0.55 + s * 25.0) * 0.14 + aVec.x * sin(uT * 0.3 + s * 10.0);
    p.z += cos(uT * 0.48 + s * 19.0) * 0.12;
  } else {
    p += 0.044 * flow(p, uT);
    p += 0.012 * flow(p * 3.7 + 4.0, uT * 1.9);
    p += 0.0034 * vec3(
      sin(uT * 2.3 + s * 90.0),
      cos(uT * 2.9 + s * 70.0),
      sin(uT * 1.7 + s * 50.0)
    );

    if (uMode > 0.5) {
      vec3 hv = aVec * uHair * (0.7 + 0.5 * sin(uT * 1.4 + s * 40.0));
      hv += length(aVec) * 0.4 * vec3(
        sin(uT * 2.1 + s * 61.0),
        cos(uT * 1.7 + s * 47.0),
        sin(uT * 1.3 + s * 29.0)
      );
      p += flag * hv;
    }
  }

  vec3 preQ = uR * (p - uTarget);
  float preW = max(1.4, 6.0 - preQ.z);
  vec2 ndcApprox = vec2(preQ.x * uF * uZoom / uAsp, preQ.y * uF * uZoom) / preW;
  vec2 delta = ndcApprox - uPointer;
  delta.x *= uAsp;
  float dist = length(delta);
  float breeze = uPointerEnergy * smoothstep(0.55, 0.0, dist);
  vec2 pushDir = dist > 0.001 ? normalize(delta) : vec2(0.0, 1.0);
  p.x += pushDir.x * breeze * 0.10;
  p.y += (pushDir.y * 0.08 + 0.035 * sin(uT * 3.0 + s * 12.0)) * breeze;
  p.z += breeze * 0.07;

  vec3 q = uR * (p - uTarget);
  float w = 6.0 - q.z;
  gl_Position = vec4(
    q.x * uF * uZoom / uAsp,
    q.y * uF * uZoom,
    (-q.z * 0.15 - uBias) * w,
    w
  );

  float zoomBoost = 1.0 + clamp(uZoom - 1.0, 0.0, 1.5) * 0.35;
  float sparkleBoost = (uMode < 0.5 && flag > 0.75) ? 1.25 : 1.0;
  float pollenScale = uMode > 1.5 ? (0.68 + 0.35 * flag) : 1.0;
  gl_PointSize = uPs * (6.0 / max(1.2, w)) * zoomBoost * sparkleBoost * pollenScale;

  float shimmer = uMode > 1.5 ? (0.38 + 0.62 * sin(uT * 1.8 + s * 37.0)) : 1.0;

  // Subtle time-based rotating and pulsating light source for dynamic petal highlights
  float lightAngle = uT * 0.65;
  vec3 dynLight = normalize(vec3(
    cos(lightAngle) * 0.78,
    0.52 + 0.24 * sin(uT * 0.45),
    sin(lightAngle) * 0.78
  ));
  float lightPulse = 0.84 + 0.16 * sin(uT * 1.35);
  float bloomSheenScale = 0.4 + 0.6 * smoothstep(0.15, 1.0, uBloom);

  vec3 dynHighlight = vec3(0.0);
  if (uMode < 0.5 && dot(aVec, aVec) > 0.05) {
    vec3 Nv = normalize(uR * aVec);
    vec3 Lv = normalize(uR * dynLight);
    vec3 Hv = normalize(Lv + vec3(0.0, 0.0, 1.0));
    float diffSweep = max(0.0, dot(Nv, Lv));
    float specSheen = pow(max(0.0, dot(Nv, Hv)), 14.0);
    float sheenWeight = (0.14 * diffSweep + 0.34 * specSheen) * lightPulse * bloomSheenScale;
    vec3 petalTint = mix(aCol, vec3(1.0, 0.94, 0.97), 0.45);
    dynHighlight = petalTint * sheenWeight;
  } else if (uMode > 0.5 && uMode < 1.5) {
    dynHighlight = aCol * (0.06 * lightPulse * bloomSheenScale);
  }

  vec3 finalCol = aCol + dynHighlight + vec3(0.12, 0.08, 0.10) * breeze;
  float alphaOut = uAlpha * shimmer * (uMode > 0.5 && uMode < 1.5 ? (1.0 - 0.45 * flag) : 1.0);
  vC = vec4(min(vec3(1.0), finalCol), alphaOut);
}`;

const SCENE_FS = `
precision mediump float;
varying vec4 vC;
uniform float uMode;

void main() {
  gl_FragColor = vC;
}`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to create shader');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function linkProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const prog = gl.createProgram();
  if (!prog) throw new Error('Unable to create program');
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

export const LilyCanvas = forwardRef<LilyCanvasHandle, LilyCanvasProps>(function LilyCanvas(
  { paletteId, bloomLevel, paused, auto360, onUserInteract, onOrbitChange },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const stateRef = useRef({
    paletteId,
    bloomTarget: bloomLevel,
    paused,
    auto360,
    onUserInteract,
    onOrbitChange,
  });
  stateRef.current.paletteId = paletteId;
  stateRef.current.bloomTarget = bloomLevel;
  stateRef.current.paused = paused;
  stateRef.current.auto360 = auto360;
  stateRef.current.onUserInteract = onUserInteract;
  stateRef.current.onOrbitChange = onOrbitChange;

  const orbitRef = useRef({
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    zoomMul: 1,
    targetZoomMul: 1,
    dragging: false,
    lastX: 0,
    lastY: 0,
    manualOrbited: false,
    reportedOrbited: false,
  });

  const renderApiRef = useRef<{
    rebuildPalette: (id: PaletteId) => void;
    drawFrameNow: () => void;
  } | null>(null);

  useEffect(() => {
    renderApiRef.current?.rebuildPalette(paletteId);
  }, [paletteId]);

  const syncOrbitedFlag = (manualAction = false) => {
    const o = orbitRef.current;
    if (manualAction) o.manualOrbited = true;
    const isOrbited =
      o.manualOrbited ||
      Math.abs(o.targetPitch) > 0.02 ||
      Math.abs(o.targetZoomMul - 1) > 0.03;
    if (isOrbited !== o.reportedOrbited) {
      o.reportedOrbited = isOrbited;
      stateRef.current.onOrbitChange?.(isOrbited);
    }
  };

  useImperativeHandle(ref, () => ({
    capturePortrait: () => {
      const cv = canvasRef.current;
      if (!cv) return null;
      renderApiRef.current?.drawFrameNow();
      return cv.toDataURL('image/png');
    },
    resetOrbit: () => {
      const o = orbitRef.current;
      o.manualOrbited = false;
      o.targetYaw = stateRef.current.auto360 ? nearestTurnTarget(o.yaw) : 0;
      o.targetPitch = 0;
      o.targetZoomMul = 1;
      syncOrbitedFlag(false);
    },
  }));

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;

    const glCtx =
      (cv.getContext('webgl2', {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      }) as WebGL2RenderingContext | null) ||
      (cv.getContext('webgl', {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      }) as WebGLRenderingContext | null);

    if (!glCtx) {
      setContextLost(true);
      return;
    }

    const gl = glCtx;
    const isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

    const isSoftwareGl = (() => {
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    let prog: WebGLProgram;
    try {
      prog = linkProgram(gl, SCENE_VS, SCENE_FS);
    } catch {
      setContextLost(true);
      return;
    }

    const loc = {
      aOpenPos: gl.getAttribLocation(prog, 'aOpenPos'),
      aClosedPos: gl.getAttribLocation(prog, 'aClosedPos'),
      aCol: gl.getAttribLocation(prog, 'aCol'),
      aVec: gl.getAttribLocation(prog, 'aVec'),
      aSF: gl.getAttribLocation(prog, 'aSF'),
    };
    const U = {
      uR: gl.getUniformLocation(prog, 'uR'),
      uTarget: gl.getUniformLocation(prog, 'uTarget'),
      uZoom: gl.getUniformLocation(prog, 'uZoom'),
      uT: gl.getUniformLocation(prog, 'uT'),
      uF: gl.getUniformLocation(prog, 'uF'),
      uAsp: gl.getUniformLocation(prog, 'uAsp'),
      uPs: gl.getUniformLocation(prog, 'uPs'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
      uBias: gl.getUniformLocation(prog, 'uBias'),
      uHair: gl.getUniformLocation(prog, 'uHair'),
      uBloom: gl.getUniformLocation(prog, 'uBloom'),
      uMode: gl.getUniformLocation(prog, 'uMode'),
      uPointer: gl.getUniformLocation(prog, 'uPointer'),
      uPointerEnergy: gl.getUniformLocation(prog, 'uPointerEnergy'),
    };

    const bufs = {
      pts: { b: gl.createBuffer(), count: 0 },
      hair: { b: gl.createBuffer(), count: 0 },
      conn: { b: gl.createBuffer(), count: 0 },
      pollen: { b: gl.createBuffer(), count: 0 },
    };

    let activePalette = BOTANICAL_PALETTES[stateRef.current.paletteId];

    const uploadScene = (id: PaletteId) => {
      activePalette = BOTANICAL_PALETTES[id];
      const data = buildLilyScene(activePalette);

      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pts.b);
      gl.bufferData(gl.ARRAY_BUFFER, data.pts, gl.STATIC_DRAW);
      bufs.pts.count = data.ptsCount;

      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.hair.b);
      gl.bufferData(gl.ARRAY_BUFFER, data.hair, gl.STATIC_DRAW);
      bufs.hair.count = data.hairCount;

      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.conn.b);
      gl.bufferData(gl.ARRAY_BUFFER, data.conn, gl.STATIC_DRAW);
      bufs.conn.count = data.connCount;

      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pollen.b);
      gl.bufferData(gl.ARRAY_BUFFER, data.pollen, gl.STATIC_DRAW);
      bufs.pollen.count = data.pollenCount;
    };

    uploadScene(stateRef.current.paletteId);

    const bindSceneBuffer = (buf: WebGLBuffer | null) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc.aOpenPos);
      gl.vertexAttribPointer(loc.aOpenPos, 3, gl.FLOAT, false, VERTEX_STRIDE_BYTES, 0);
      gl.enableVertexAttribArray(loc.aClosedPos);
      gl.vertexAttribPointer(loc.aClosedPos, 3, gl.FLOAT, false, VERTEX_STRIDE_BYTES, 12);
      gl.enableVertexAttribArray(loc.aCol);
      gl.vertexAttribPointer(loc.aCol, 3, gl.FLOAT, false, VERTEX_STRIDE_BYTES, 24);
      gl.enableVertexAttribArray(loc.aVec);
      gl.vertexAttribPointer(loc.aVec, 3, gl.FLOAT, false, VERTEX_STRIDE_BYTES, 36);
      gl.enableVertexAttribArray(loc.aSF);
      gl.vertexAttribPointer(loc.aSF, 2, gl.FLOAT, false, VERTEX_STRIDE_BYTES, 48);
    };

    let width = window.innerWidth;
    let height = window.innerHeight;
    const resize = () => {
      const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      cv.width = Math.round(width * dpr);
      cv.height = Math.round(height * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
    };
    resize();

    const mouse = { x: 0, y: 0, tx: 0, ty: 0, energy: 0 };
    const cam = {
      tx: 0,
      ty: width < height ? -0.14 : -0.18,
      tz: 0,
      zoom: 1,
      yaw: 0,
      pitch: 0,
      bloom: stateRef.current.bloomTarget,
    };

    const activePointers = new Map<number, { x: number; y: number }>();
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let lastTouchTapTime = 0;

    const getTwoPointerDistance = () => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return 0;
      return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    };

    const handlePointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        const now = performance.now();
        if (e.pointerType === 'touch' && now - lastTouchTapTime < 280) {
          orbitRef.current.manualOrbited = false;
          orbitRef.current.targetYaw = stateRef.current.auto360
            ? nearestTurnTarget(orbitRef.current.yaw)
            : 0;
          orbitRef.current.targetPitch = 0;
          orbitRef.current.targetZoomMul = 1;
          syncOrbitedFlag(false);
          lastTouchTapTime = 0;
        } else {
          lastTouchTapTime = now;
        }

        orbitRef.current.dragging = true;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
      } else if (activePointers.size === 2) {
        orbitRef.current.dragging = false;
        pinchStartDist = Math.max(10, getTwoPointerDistance());
        pinchStartZoom = orbitRef.current.targetZoomMul;
      }

      stateRef.current.onUserInteract?.();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      const nx = (e.clientX / width) * 2 - 1;
      const ny = -((e.clientY / height) * 2 - 1);
      mouse.tx = nx;
      mouse.ty = ny;
      mouse.energy = Math.min(1, mouse.energy + 0.36);

      if (activePointers.size >= 2) {
        const dist = getTwoPointerDistance();
        if (pinchStartDist > 0 && dist > 0) {
          const nextZoom = pinchStartZoom * (dist / pinchStartDist);
          orbitRef.current.targetZoomMul = Math.max(0.72, Math.min(2.4, nextZoom));
          syncOrbitedFlag(true);
        }
        return;
      }

      if (orbitRef.current.dragging) {
        const dx = e.clientX - orbitRef.current.lastX;
        const dy = e.clientY - orbitRef.current.lastY;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
        const sensitivity = e.pointerType === 'touch' ? 0.0085 : 0.0065;
        orbitRef.current.targetYaw += dx * sensitivity;
        orbitRef.current.targetPitch = Math.max(
          -1.15,
          Math.min(1.15, orbitRef.current.targetPitch + dy * sensitivity),
        );
        syncOrbitedFlag(true);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 1) {
        const remaining = Array.from(activePointers.values())[0];
        orbitRef.current.dragging = true;
        orbitRef.current.lastX = remaining.x;
        orbitRef.current.lastY = remaining.y;
        pinchStartDist = 0;
      } else if (activePointers.size === 0) {
        orbitRef.current.dragging = false;
        pinchStartDist = 0;
      }
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const next = orbitRef.current.targetZoomMul * Math.exp(-e.deltaY * 0.0009);
      orbitRef.current.targetZoomMul = Math.max(0.72, Math.min(2.4, next));
      syncOrbitedFlag(true);
      stateRef.current.onUserInteract?.();
    };

    const handleDblClick = () => {
      orbitRef.current.manualOrbited = false;
      orbitRef.current.targetYaw = stateRef.current.auto360
        ? nearestTurnTarget(orbitRef.current.yaw)
        : 0;
      orbitRef.current.targetPitch = 0;
      orbitRef.current.targetZoomMul = 1;
      syncOrbitedFlag(false);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };

    const handleContextRestored = () => {
      setContextLost(false);
    };

    window.addEventListener('resize', resize);
    cv.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    cv.addEventListener('wheel', handleWheel, { passive: false });
    cv.addEventListener('dblclick', handleDblClick);
    cv.addEventListener('webglcontextlost', handleContextLost);
    cv.addEventListener('webglcontextrestored', handleContextRestored);

    let simTime = 0;
    let lastNow = performance.now();
    let rafId = 0;
    let timerId = 0;
    let disposed = false;

    const renderFrame = (dt: number) => {
      if (!stateRef.current.paused) {
        simTime += dt;
      }

      if (
        !stateRef.current.paused &&
        stateRef.current.auto360 &&
        !orbitRef.current.dragging &&
        activePointers.size === 0
      ) {
        orbitRef.current.targetYaw += dt * 0.36;
      }

      const damp = 1 - Math.exp(-6.5 * dt);
      mouse.x += (mouse.tx - mouse.x) * Math.min(1, damp * 1.4);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, damp * 1.4);
      mouse.energy *= Math.exp(-2.8 * dt);

      const desiredTy = width < height ? -0.14 : -0.18;
      cam.tx += (0 - cam.tx) * damp;
      cam.ty += (desiredTy - cam.ty) * damp;
      cam.tz += (0 - cam.tz) * damp;

      orbitRef.current.yaw += (orbitRef.current.targetYaw - orbitRef.current.yaw) * damp;
      orbitRef.current.pitch += (orbitRef.current.targetPitch - orbitRef.current.pitch) * damp;
      orbitRef.current.zoomMul += (orbitRef.current.targetZoomMul - orbitRef.current.zoomMul) * damp;

      cam.zoom += (orbitRef.current.zoomMul - cam.zoom) * damp;
      cam.yaw += (orbitRef.current.yaw - cam.yaw) * damp;
      cam.pitch += (orbitRef.current.pitch - cam.pitch) * damp;

      cam.bloom += (stateRef.current.bloomTarget - cam.bloom) * (1 - Math.exp(-5.0 * dt));

      const ay = stateRef.current.auto360
        ? cam.yaw + mouse.x * 0.1
        : Math.sin(simTime * 0.23) * 0.1 + mouse.x * 0.22 + cam.yaw;
      const ax = Math.sin(simTime * 0.17 + 1) * 0.04 - mouse.y * 0.14 + cam.pitch;
      const cy = Math.cos(ay);
      const sy = Math.sin(ay);
      const cx = Math.cos(ax);
      const sx = Math.sin(ax);
      const R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];

      const { aspect, fovScale, pointSize } = computeProjectedScale(cv.width, cv.height);

      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(prog);
      gl.uniformMatrix3fv(U.uR, false, R);
      gl.uniform3f(U.uTarget, cam.tx, cam.ty, cam.tz);
      gl.uniform1f(U.uZoom, cam.zoom);
      gl.uniform1f(U.uT, simTime);
      gl.uniform1f(U.uAsp, aspect);
      gl.uniform1f(U.uF, fovScale);
      gl.uniform1f(U.uPs, pointSize);
      gl.uniform1f(U.uHair, 1.0 + 0.45 * Math.sin(simTime * 0.55));
      gl.uniform1f(U.uBloom, cam.bloom);
      gl.uniform2f(U.uPointer, mouse.x, mouse.y);
      gl.uniform1f(U.uPointerEnergy, mouse.energy);

      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.uniform1f(U.uAlpha, 1.0);
      gl.uniform1f(U.uBias, 0.0);
      gl.uniform1f(U.uMode, 0.0);
      bindSceneBuffer(bufs.pts.b);
      gl.drawArrays(gl.POINTS, 0, bufs.pts.count);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(U.uMode, 1.0);
      gl.uniform1f(U.uAlpha, 0.21);
      gl.uniform1f(U.uBias, 0.0);
      bindSceneBuffer(bufs.conn.b);
      gl.drawArrays(gl.LINES, 0, bufs.conn.count);

      gl.uniform1f(U.uAlpha, 0.74);
      gl.uniform1f(U.uBias, 0.004);
      bindSceneBuffer(bufs.hair.b);
      gl.drawArrays(gl.LINES, 0, bufs.hair.count);

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform1f(U.uMode, 2.0);
      gl.uniform1f(U.uAlpha, 0.65);
      gl.uniform1f(U.uBias, 0.006);
      bindSceneBuffer(bufs.pollen.b);
      gl.drawArrays(gl.POINTS, 0, bufs.pollen.count);
    };

    renderApiRef.current = {
      rebuildPalette: uploadScene,
      drawFrameNow: () => renderFrame(0),
    };

    const afterDraw = (cb: () => void) => {
      if (isWebGL2 && 'fenceSync' in gl) {
        const gl2 = gl as WebGL2RenderingContext;
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          const state = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
          if (state === gl2.UNSIGNALED) {
            timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl2.deleteSync(sync);
            timerId = window.setTimeout(cb, 80);
          }
        };
        timerId = window.setTimeout(poll, 5);
      } else {
        gl.finish();
        timerId = window.setTimeout(() => {
          if (!disposed) cb();
        }, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      renderFrame(dt);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      renderFrame(0.016);
      afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      renderApiRef.current = null;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('resize', resize);
      cv.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      cv.removeEventListener('wheel', handleWheel);
      cv.removeEventListener('dblclick', handleDblClick);
      cv.removeEventListener('webglcontextlost', handleContextLost);
      cv.removeEventListener('webglcontextrestored', handleContextRestored);

      gl.deleteBuffer(bufs.pts.b);
      gl.deleteBuffer(bufs.hair.b);
      gl.deleteBuffer(bufs.conn.b);
      gl.deleteBuffer(bufs.pollen.b);
      gl.deleteProgram(prog);
    };
  }, []);

  if (contextLost) {
    return (
      <div
        data-testid="lily-canvas-fallback"
        className="fixed inset-0 flex flex-col items-center justify-center bg-black text-rose-100 px-6 text-center"
      >
        <p className="font-display text-3xl tracking-tight mb-2">Stargazer Lilies</p>
        <p className="text-sm text-rose-200/75 max-w-md">
          The 3D graphics canvas is momentarily resting. Refresh the page to restore the live bouquet.
        </p>
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid="lily-canvas"
      aria-label="Interactive 3D point-line botanical bouquet"
      className="fixed inset-0 h-full w-full block cursor-grab active:cursor-grabbing touch-none"
    />
  );
});
