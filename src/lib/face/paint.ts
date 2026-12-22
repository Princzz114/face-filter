import type { LM } from "./geometry";
import { FACE_OVAL, LIP_INNER, TRIANGULATION } from "./mesh";

const EYE_L = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const EYE_R = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249];

const UPPER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
const LOWER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];

const MOUTH_FILL: number[] = [];
for (let i = 0; i < UPPER.length - 1; i++) {
  MOUTH_FILL.push(UPPER[i], LOWER[i], UPPER[i + 1], LOWER[i], LOWER[i + 1], UPPER[i + 1]);
}

const eyeL = new Set(EYE_L);
const eyeR = new Set(EYE_R);
const triCount = TRIANGULATION.length / 3;
const dropEye = new Uint8Array(triCount);
for (let i = 0; i < triCount; i++) {
  const a = TRIANGULATION[i * 3];
  const b = TRIANGULATION[i * 3 + 1];
  const c = TRIANGULATION[i * 3 + 2];
  const inL = eyeL.has(a) && eyeL.has(b) && eyeL.has(c);
  const inR = eyeR.has(a) && eyeR.has(b) && eyeR.has(c);
  if (inL || inR) dropEye[i] = 1;
}

const VERT = `
attribute vec2 a_uv;
attribute vec2 a_pos;
varying vec2 v_uv;
varying vec2 v_live;
void main() {
  v_uv = a_uv;
  v_live = vec2(a_pos.x, 1.0 - a_pos.y);
  gl_Position = vec4(a_pos.x * 2.0 - 1.0, 1.0 - a_pos.y * 2.0, 0.0, 1.0);
}
`;

const FRAG = `
precision mediump float;
varying vec2 v_uv;
varying vec2 v_live;
uniform sampler2D u_ref;
uniform sampler2D u_live;
uniform vec3 u_gain;
uniform float u_match;
void main() {
  vec3 refc = texture2D(u_ref, v_uv).rgb;
  vec3 live = texture2D(u_live, v_live).rgb;
  float refL = dot(refc, vec3(0.299, 0.587, 0.114));
  float liveL = dot(live, vec3(0.299, 0.587, 0.114));
  float relight = clamp(liveL / max(refL, 0.05), 0.42, 1.85);
  vec3 lit = refc * mix(vec3(1.0), vec3(relight) * u_gain, u_match);
  gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}
`;

export type WarpSettings = {
  strength: number;
  feather: number;
  match: number;
  realMouth: boolean;
  realEyes: boolean;
  guide: boolean;
  flash: number;
};

export type Renderer = {
  process: HTMLCanvasElement;
  drawSource: (source: CanvasImageSource, mirror: boolean, sw: number, sh: number) => void;
  setReference: (image: HTMLCanvasElement, marks: LM[]) => void;
  render: (live: LM[] | null, settings: WarpSettings) => void;
  destroy: () => void;
};

function must<T>(value: T | null, label: string): T {
  if (!value) throw new Error(label);
  return value;
}

function fitSize(sw: number, sh: number) {
  const maxEdge = 960;
  const scale = Math.min(1, maxEdge / Math.max(sw, sh, 1));
  return {
    w: Math.max(2, Math.round(sw * scale)),
    h: Math.max(2, Math.round(sh * scale)),
  };
}

function trace(ctx: CanvasRenderingContext2D, pts: LM[], ring: readonly number[], w: number, h: number) {
  const first = pts[ring[0]];
  ctx.moveTo(first.x * w, first.y * h);
  for (let i = 1; i < ring.length; i++) {
    const p = pts[ring[i]];
    ctx.lineTo(p.x * w, p.y * h);
  }
  ctx.closePath();
}

function luma(c: [number, number, number]) {
  return c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
}

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

const CHEEK = [50, 280, 205, 425, 10];

function sampleSkin(ctx: CanvasRenderingContext2D, pts: LM[], w: number, h: number): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const id of CHEEK) {
    const p = pts[id];
    if (!p) continue;
    const x = clamp(Math.round(p.x * w) - 1, 0, w - 3);
    const y = clamp(Math.round(p.y * h) - 1, 0, h - 3);
    const data = ctx.getImageData(x, y, 3, 3).data;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
  }
  if (!n) return [0.5, 0.4, 0.35];
  return [r / n / 255, g / n / 255, b / n / 255];
}

function chromaGain(live: [number, number, number], ref: [number, number, number]): [number, number, number] {
  const sl = Math.max(1e-3, luma(live));
  const sr = Math.max(1e-3, luma(ref));
  return [0, 1, 2].map((i) => clamp(live[i] / sl / (ref[i] / sr), 0.62, 1.55)) as [
    number,
    number,
    number,
  ];
}

function mouthGap(pts: LM[]) {
  const iod = Math.hypot(pts[33].x - pts[263].x, pts[33].y - pts[263].y) || 1;
  return Math.hypot(pts[13].x - pts[14].x, pts[13].y - pts[14].y) / iod;
}

function eyeSpan(pts: LM[], outer: number, inner: number) {
  const a = pts[outer];
  const b = pts[inner];
  return {
    cx: (a.x + b.x) / 2,
    cy: (a.y + b.y) / 2,
    w: Math.hypot(b.x - a.x, b.y - a.y),
    ang: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/** How far the head is turned, and which eye is the one still easy to see. */
function turnOf(pts: LM[]) {
  const left = eyeSpan(pts, 33, 133);
  const right = eyeSpan(pts, 263, 362);
  const iod = Math.hypot(pts[33].x - pts[263].x, pts[33].y - pts[263].y) || 1e-3;
  const yaw = (pts[1].x - (pts[33].x + pts[263].x) / 2) / iod;
  const big = Math.max(left.w, right.w, 1e-4);
  return {
    yaw,
    ratio: Math.min(left.w, right.w) / big,
    side: (left.w >= right.w ? "left" : "right") as "left" | "right",
  };
}

function pointInPoly(x: number, y: number, pts: LM[], ring: readonly number[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = pts[ring[i]];
    const b = pts[ring[j]];
    if (!a || !b || a.y === b.y) continue;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function buildList(realEyes: boolean, realMouth: boolean, marks: LM[] | null) {
  const inside = new Uint8Array(468);
  if (marks && marks.length >= 468) {
    for (let i = 0; i < 468; i++) {
      if (pointInPoly(marks[i].x, marks[i].y, marks, FACE_OVAL)) inside[i] = 1;
    }
    for (const id of FACE_OVAL) inside[id] = 1;
  }
  const tmp: number[] = [];
  for (let i = 0; i < triCount; i++) {
    if (realEyes && dropEye[i]) continue;
    const a = TRIANGULATION[i * 3];
    const b = TRIANGULATION[i * 3 + 1];
    const c = TRIANGULATION[i * 3 + 2];
    if (marks && !inside[a] && !inside[b] && !inside[c]) continue;
    tmp.push(a, b, c);
  }
  if (!realMouth) tmp.push(...MOUTH_FILL);
  return new Uint16Array(tmp);
}

function traceInset(
  ctx: CanvasRenderingContext2D,
  pts: LM[],
  ring: readonly number[],
  w: number,
  h: number,
  scale: number,
) {
  let cx = 0;
  let cy = 0;
  for (const id of ring) {
    cx += pts[id].x;
    cy += pts[id].y;
  }
  cx /= ring.length;
  cy /= ring.length;
  const first = pts[ring[0]];
  ctx.moveTo((cx + (first.x - cx) * scale) * w, (cy + (first.y - cy) * scale) * h);
  for (let i = 1; i < ring.length; i++) {
    const p = pts[ring[i]];
    ctx.lineTo((cx + (p.x - cx) * scale) * w, (cy + (p.y - cy) * scale) * h);
  }
  ctx.closePath();
}

export function createRenderer(view: HTMLCanvasElement): Renderer {
  const process = document.createElement("canvas");
  const glCanvas = document.createElement("canvas");
  const mask = document.createElement("canvas");
  const scratch = document.createElement("canvas");
  const tiny = document.createElement("canvas");
  tiny.width = 96;
  tiny.height = 96;

  const gl = must(
    glCanvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    }),
    "This browser can't run the face mesh.",
  );
  glCanvas.setAttribute("aria-hidden", "true");
  glCanvas.style.position = "fixed";
  glCanvas.style.width = "2px";
  glCanvas.style.height = "2px";
  glCanvas.style.opacity = "0";
  glCanvas.style.pointerEvents = "none";
  glCanvas.style.left = "0";
  glCanvas.style.top = "0";
  document.body.appendChild(glCanvas);
  const viewCtx = must(view.getContext("2d"), "preview");
  const procCtx = must(process.getContext("2d", { alpha: false }), "frame");
  const maskCtx = must(mask.getContext("2d"), "mask");
  const scratchCtx = must(scratch.getContext("2d"), "swap");
  const tinyCtx = must(tiny.getContext("2d", { willReadFrequently: true }), "sample");

  function compile(type: number, source: string) {
    const shader = must(gl.createShader(type), "shader");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || "The face mesh shader failed.");
    }
    return shader;
  }

  const program = must(gl.createProgram(), "program");
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.bindAttribLocation(program, 0, "a_uv");
  gl.bindAttribLocation(program, 1, "a_pos");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "The face mesh shader failed.");
  }

  const buffer = must(gl.createBuffer(), "buffer");
  const refTex = must(gl.createTexture(), "reference");
  const liveTex = must(gl.createTexture(), "live");
  const mesh = new Float32Array((triCount + MOUTH_FILL.length / 3) * 3 * 4);
  const uRef = must(gl.getUniformLocation(program, "u_ref"), "u_ref");
  const uLive = must(gl.getUniformLocation(program, "u_live"), "u_live");
  const uGain = must(gl.getUniformLocation(program, "u_gain"), "u_gain");
  const uMatch = must(gl.getUniformLocation(program, "u_match"), "u_match");

  function prep(tex: WebGLTexture) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE0);
  prep(refTex);
  gl.activeTexture(gl.TEXTURE1);
  prep(liveTex);
  gl.uniform1i(uRef, 0);
  gl.uniform1i(uLive, 1);

  let refCanvas: HTMLCanvasElement | null = null;
  let refMarks: LM[] | null = null;
  let refSkin: [number, number, number] = [0.5, 0.4, 0.35];
  let gain: [number, number, number] = [1, 1, 1];
  let drawList = buildList(false, true, null);
  let listKey = "";
  let frameN = 0;
  let sideOn = false;
  let gold = "#e2b657";
  try {
    const read = getComputedStyle(document.documentElement).getPropertyValue("--color-primary").trim();
    if (read) gold = read;
  } catch {
    /* token missing */
  }

  function sizeTo(w: number, h: number) {
    if (process.width === w && process.height === h && view.width === w) return;
    process.width = w;
    process.height = h;
    view.width = w;
    view.height = h;
    scratch.width = w;
    scratch.height = h;
    glCanvas.width = w;
    glCanvas.height = h;
    gl.useProgram(program);
    gl.uniform1i(uRef, 0);
    gl.uniform1i(uLive, 1);
    if (refCanvas) uploadRef();
  }

  function uploadRef() {
    if (!refCanvas) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, refTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, refCanvas);
    prep(refTex);
  }

  function skinCss(live: LM[], match: number) {
    let r = refSkin[0];
    let g = refSkin[1];
    let b = refSkin[2];
    if (match > 0.01) {
      const liveSkin = sampleSkin(procCtx, live, process.width, process.height);
      const scale = clamp(luma(liveSkin) / Math.max(luma(refSkin), 0.08), 0.45, 1.65);
      r *= 1 + (scale - 1) * match;
      g *= 1 + (scale - 1) * match;
      b *= 1 + (scale - 1) * match;
    }
    const R = Math.round(clamp(r, 0, 1) * 255);
    const G = Math.round(clamp(g, 0, 1) * 255);
    const B = Math.round(clamp(b, 0, 1) * 255);
    return `rgb(${R}, ${G}, ${B})`;
  }

  function stampEye(
    live: LM[],
    refPts: LM[],
    image: HTMLCanvasElement,
    side: "left" | "right",
    alpha: number,
  ) {
    const outer = side === "left" ? 33 : 263;
    const inner = side === "left" ? 133 : 362;
    const top = side === "left" ? 159 : 386;
    const bottom = side === "left" ? 145 : 374;
    const ring = side === "left" ? EYE_L : EYE_R;
    const w = process.width;
    const h = process.height;
    const srcW = Math.hypot((refPts[inner].x - refPts[outer].x) * image.width, (refPts[inner].y - refPts[outer].y) * image.height);
    const dstW = Math.hypot((live[inner].x - live[outer].x) * w, (live[inner].y - live[outer].y) * h);
    const srcH = Math.hypot((refPts[bottom].x - refPts[top].x) * image.width, (refPts[bottom].y - refPts[top].y) * image.height);
    const dstH = Math.hypot((live[bottom].x - live[top].x) * w, (live[bottom].y - live[top].y) * h);
    if (srcW < 2 || dstW < 2 || srcH < 1 || dstH < 1) return;
    const srcCx = ((refPts[outer].x + refPts[inner].x) / 2) * image.width;
    const srcCy = ((refPts[outer].y + refPts[inner].y) / 2) * image.height;
    const dstCx = ((live[outer].x + live[inner].x) / 2) * w;
    const dstCy = ((live[outer].y + live[inner].y) / 2) * h;
    const srcAng = Math.atan2((refPts[inner].y - refPts[outer].y) * image.height, (refPts[inner].x - refPts[outer].x) * image.width);
    const dstAng = Math.atan2((live[inner].y - live[outer].y) * h, (live[inner].x - live[outer].x) * w);

    viewCtx.save();
    viewCtx.beginPath();
    trace(viewCtx, live, ring, w, h);
    viewCtx.clip();
    viewCtx.globalAlpha = alpha;
    viewCtx.translate(dstCx, dstCy);
    viewCtx.rotate(dstAng);
    viewCtx.scale(dstW / srcW, dstH / srcH);
    viewCtx.rotate(-srcAng);
    viewCtx.drawImage(image, -srcCx, -srcCy);
    viewCtx.restore();
  }

  /** Profile fallback: flat worn-face color, with the one open eye pinned to the photo. */
  function paintSide(
    live: LM[],
    refPts: LM[],
    image: HTMLCanvasElement,
    settings: WarpSettings,
    side: "left" | "right",
  ) {
    const w = process.width;
    const h = process.height;
    const iod = Math.hypot(live[33].x - live[263].x, live[33].y - live[263].y) || 0.2;
    const mw = Math.max(2, Math.round(w / 2));
    const mh = Math.max(2, Math.round(h / 2));
    if (mask.width !== mw || mask.height !== mh) {
      mask.width = mw;
      mask.height = mh;
    }
    const blur = Math.max(10, (0.16 + settings.feather * 0.5) * iod * mw);
    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.globalCompositeOperation = "source-over";
    maskCtx.filter = "none";
    maskCtx.clearRect(0, 0, mw, mh);
    maskCtx.filter = `blur(${blur}px)`;
    maskCtx.fillStyle = "#fff";
    maskCtx.beginPath();
    traceInset(maskCtx, live, FACE_OVAL, mw, mh, 1.04);
    maskCtx.fill();
    maskCtx.filter = "none";

    const open = mouthGap(live);
    if (settings.realMouth && open > 0.12) {
      maskCtx.globalCompositeOperation = "destination-out";
      maskCtx.fillStyle = "#fff";
      maskCtx.beginPath();
      trace(maskCtx, live, LIP_INNER, mw, mh);
      maskCtx.fill();
      maskCtx.globalCompositeOperation = "source-over";
    }
    if (settings.realEyes) {
      maskCtx.globalCompositeOperation = "destination-out";
      maskCtx.fillStyle = "#fff";
      maskCtx.beginPath();
      trace(maskCtx, live, side === "left" ? EYE_L : EYE_R, mw, mh);
      maskCtx.fill();
      maskCtx.globalCompositeOperation = "source-over";
    }

    scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
    scratchCtx.globalCompositeOperation = "source-over";
    scratchCtx.clearRect(0, 0, w, h);
    scratchCtx.fillStyle = skinCss(live, settings.match);
    scratchCtx.fillRect(0, 0, w, h);
    scratchCtx.globalCompositeOperation = "destination-in";
    scratchCtx.drawImage(mask, 0, 0, w, h);
    scratchCtx.globalCompositeOperation = "source-over";

    const alpha = clamp(settings.strength, 0, 1);
    viewCtx.globalAlpha = alpha;
    viewCtx.drawImage(scratch, 0, 0, w, h);
    viewCtx.globalAlpha = 1;
    if (!settings.realEyes) stampEye(live, refPts, image, side, alpha);

    if (settings.guide || settings.flash > 0.02) {
      viewCtx.beginPath();
      trace(viewCtx, live, FACE_OVAL, w, h);
      viewCtx.strokeStyle = gold;
      viewCtx.globalAlpha = settings.guide ? 0.85 : settings.flash;
      viewCtx.lineWidth = 2;
      viewCtx.stroke();
      viewCtx.globalAlpha = 1;
    }
  }

  return {
    process,
    drawSource(source, mirror, sw, sh) {
      const { w, h } = fitSize(sw, sh);
      sizeTo(w, h);
      procCtx.setTransform(1, 0, 0, 1, 0, 0);
      if (mirror) {
        procCtx.translate(w, 0);
        procCtx.scale(-1, 1);
      }
      procCtx.drawImage(source, 0, 0, w, h);
      procCtx.setTransform(1, 0, 0, 1, 0, 0);
    },
    setReference(image, marks) {
      refCanvas = image;
      refMarks = marks;
      tinyCtx.setTransform(1, 0, 0, 1, 0, 0);
      tinyCtx.drawImage(image, 0, 0, 96, 96);
      refSkin = sampleSkin(tinyCtx, marks, 96, 96);
      gain = [1, 1, 1];
      listKey = "";
      sideOn = false;
      uploadRef();
    },
    render(live, settings) {
      if (process.width < 2) return;
      const w = process.width;
      const h = process.height;
      frameN++;
      viewCtx.setTransform(1, 0, 0, 1, 0, 0);
      viewCtx.drawImage(process, 0, 0, w, h);

      const ref = refMarks;
      const image = refCanvas;
      if (!live || !ref || !image || live.length < 468 || ref.length < 468) return;

      const turn = turnOf(live);
      if (turn.ratio < 0.5 || Math.abs(turn.yaw) > 0.62) sideOn = true;
      else if (turn.ratio > 0.68 && Math.abs(turn.yaw) < 0.42) sideOn = false;
      if (sideOn) {
        paintSide(live, ref, image, settings, turn.side);
        return;
      }

      const key = `${settings.realEyes ? 1 : 0}:${settings.realMouth ? 1 : 0}`;
      if (key !== listKey) {
        drawList = buildList(settings.realEyes, settings.realMouth, ref);
        listKey = key;
      }

      if (settings.match > 0.01 && frameN % 5 === 0) {
        tinyCtx.drawImage(process, 0, 0, 96, 96);
        const liveSkin = sampleSkin(tinyCtx, live, 96, 96);
        const next = chromaGain(liveSkin, refSkin);
        gain = [
          gain[0] + (next[0] - gain[0]) * 0.35,
          gain[1] + (next[1] - gain[1]) * 0.35,
          gain[2] + (next[2] - gain[2]) * 0.35,
        ];
      }

      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform3fv(uGain, gain);
      gl.uniform1f(uMatch, settings.match);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, liveTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, process);
      prep(liveTex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, refTex);

      const pad = 1.4 / Math.max(w, h);
      let offset = 0;
      for (let i = 0; i < drawList.length; i += 3) {
        const ia = drawList[i];
        const ib = drawList[i + 1];
        const ic = drawList[i + 2];
        const ra = ref[ia];
        const rb = ref[ib];
        const rc = ref[ic];
        const pa = live[ia];
        const pb = live[ib];
        const pc = live[ic];
        if (!ra || !rb || !rc || !pa || !pb || !pc) continue;
        const cx = (pa.x + pb.x + pc.x) / 3;
        const cy = (pa.y + pb.y + pc.y) / 3;
        const verts = [pa, pb, pc];
        const uvs = [ra, rb, rc];
        for (let k = 0; k < 3; k++) {
          const p = verts[k];
          const uv = uvs[k];
          const dx = p.x - cx;
          const dy = p.y - cy;
          const m = Math.hypot(dx, dy) || 1;
          mesh[offset++] = uv.x;
          mesh[offset++] = 1 - uv.y;
          mesh[offset++] = p.x + (dx / m) * pad;
          mesh[offset++] = p.y + (dy / m) * pad;
        }
      }
      const count = offset / 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.subarray(0, offset), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
      gl.drawArrays(gl.TRIANGLES, 0, count);

      const iod = Math.hypot(live[33].x - live[263].x, live[33].y - live[263].y) || 0.2;
      const mw = Math.max(2, Math.round(w / 2));
      const mh = Math.max(2, Math.round(h / 2));
      if (mask.width !== mw || mask.height !== mh) {
        mask.width = mw;
        mask.height = mh;
      }
      const blur = Math.max(8, (0.2 + settings.feather * 0.7) * iod * mw);
      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
      maskCtx.globalCompositeOperation = "source-over";
      maskCtx.filter = "none";
      maskCtx.clearRect(0, 0, mw, mh);
      maskCtx.filter = `blur(${blur}px)`;
      maskCtx.fillStyle = "#fff";
      maskCtx.beginPath();
      traceInset(maskCtx, live, FACE_OVAL, mw, mh, 0.9);
      maskCtx.fill();
      maskCtx.filter = "none";

      const open = mouthGap(live);
      const punchMouth = settings.realMouth && open > 0.16;
      const punchEyes = settings.realEyes;
      if (punchMouth || punchEyes) {
        maskCtx.globalCompositeOperation = "destination-out";
        maskCtx.filter = `blur(${Math.max(1.5, iod * mw * 0.02)}px)`;
        maskCtx.fillStyle = "#fff";
        maskCtx.beginPath();
        if (punchMouth) trace(maskCtx, live, LIP_INNER, mw, mh);
        if (punchEyes) {
          trace(maskCtx, live, EYE_L, mw, mh);
          trace(maskCtx, live, EYE_R, mw, mh);
        }
        maskCtx.fill();
        maskCtx.filter = "none";
        maskCtx.globalCompositeOperation = "source-over";
      }

      scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
      scratchCtx.globalCompositeOperation = "source-over";
      scratchCtx.clearRect(0, 0, w, h);
      scratchCtx.drawImage(glCanvas, 0, 0, w, h);
      scratchCtx.globalCompositeOperation = "destination-in";
      scratchCtx.drawImage(mask, 0, 0, w, h);
      scratchCtx.globalCompositeOperation = "source-over";

      viewCtx.globalAlpha = clamp(settings.strength, 0, 1);
      viewCtx.drawImage(scratch, 0, 0, w, h);
      viewCtx.globalAlpha = 1;

      if (settings.guide || settings.flash > 0.02) {
        viewCtx.beginPath();
        trace(viewCtx, live, FACE_OVAL, w, h);
        viewCtx.strokeStyle = gold;
        viewCtx.globalAlpha = settings.guide ? 0.85 : settings.flash;
        viewCtx.lineWidth = 2;
        viewCtx.stroke();
        viewCtx.globalAlpha = 1;
      }
    },
    destroy() {
      const lose = gl.getExtension("WEBGL_lose_context");
      lose?.loseContext();
      glCanvas.remove();
    },
  };
}
