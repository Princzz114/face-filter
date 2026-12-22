import { PINNED } from "./mesh";

export type LM = { x: number; y: number; z: number };

export type Frame = {
  origin: { x: number; y: number };
  ax: number;
  ay: number;
  px: number;
  py: number;
  iod: number;
};

export function smoothLandmarks(prev: LM[] | null, next: LM[], alpha = 0.62): LM[] {
  if (!prev || prev.length !== next.length) {
    return next.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  }
  return next.map((p, i) => ({
    x: prev[i].x + (p.x - prev[i].x) * alpha,
    y: prev[i].y + (p.y - prev[i].y) * alpha,
    z: prev[i].z + (p.z - prev[i].z) * alpha,
  }));
}

function mid(a: LM, b: LM): LM {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

export function frameOf(pts: LM[]): Frame | null {
  if (pts.length < 468) return null;
  const le = mid(pts[33], pts[133]);
  const re = mid(pts[263], pts[362]);
  let ax = re.x - le.x;
  let ay = re.y - le.y;
  const iod = Math.hypot(ax, ay);
  if (iod < 1e-4) return null;
  ax /= iod;
  ay /= iod;
  const origin = { x: (le.x + re.x) / 2, y: (le.y + re.y) / 2 };
  let px = -ay;
  let py = ax;
  const chin = pts[152];
  if ((chin.x - origin.x) * px + (chin.y - origin.y) * py < 0) {
    px = -px;
    py = -py;
  }
  return { origin, ax, ay, px, py, iod };
}

export function toLocal(p: { x: number; y: number }, f: Frame) {
  const dx = p.x - f.origin.x;
  const dy = p.y - f.origin.y;
  return {
    x: (dx * f.ax + dy * f.ay) / f.iod,
    y: (dx * f.px + dy * f.py) / f.iod,
  };
}

export function toScreen(local: { x: number; y: number }, f: Frame) {
  return {
    x: f.origin.x + (local.x * f.ax + local.y * f.px) * f.iod,
    y: f.origin.y + (local.x * f.ay + local.y * f.py) * f.iod,
  };
}

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

/** Move interior features only. The face oval stays pinned so the warp meets the photo with no seam. */
export function morphFace(pts: LM[], strength: number): LM[] {
  if (strength <= 0.001) return pts;
  const frame = frameOf(pts);
  if (!frame) return pts;
  const le = toLocal(mid(pts[33], pts[133]), frame);
  const re = toLocal(mid(pts[263], pts[362]), frame);
  const mouth = toLocal(mid(pts[13], pts[14]), frame);
  const noseTop = toLocal(pts[6], frame);
  const noseBot = toLocal(pts[2], frame);
  const span = noseBot.y - noseTop.y || 1;

  return pts.map((p, i) => {
    if (PINNED.has(i)) return p;
    const loc = toLocal(p, frame);
    let x = loc.x;
    let y = loc.y;

    if (y > noseTop.y - 0.04 && y < noseBot.y + 0.16) {
      const t = clamp((y - noseTop.y) / span, 0, 1);
      const noseX = noseTop.x + (noseBot.x - noseTop.x) * t;
      const dx = x - noseX;
      const adx = Math.abs(dx);
      if (adx < 0.4) {
        const falloff = 1 - adx / 0.4;
        const band = y < noseTop.y + span * 0.25 ? 0.4 : 1;
        x = noseX + dx * (1 - 0.38 * strength * falloff * band);
      }
    }

    for (const eye of [le, re]) {
      const dx = x - eye.x;
      const dy = y - eye.y;
      if (dx * dx + dy * dy < 0.26 * 0.26) {
        const inflate = 1 + 0.055 * strength;
        x = eye.x + dx * inflate;
        y = eye.y + dy * inflate;
      }
    }

    if (y < le.y - 0.06 && y > le.y - 0.48 && Math.abs(x) > 0.16 && Math.abs(x) < 0.9) {
      y -= 0.04 * strength;
    }

    const mdx = x - mouth.x;
    const mdy = y - mouth.y;
    if (mdx * mdx + mdy * mdy < 0.2 * 0.2 && y > noseBot.y - 0.04) {
      x = mouth.x + mdx * (1 - 0.06 * strength);
      if (mdy < 0) y = mouth.y + mdy * (1 + 0.05 * strength);
    }

    const screen = toScreen({ x, y }, frame);
    return { x: screen.x, y: screen.y, z: p.z };
  });
}
