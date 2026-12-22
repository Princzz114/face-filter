import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { MASKS, maskLabel } from "@/lib/masks";
import type { LM } from "./geometry";
import { LIP_INNER, LIP_OUTER } from "./mesh";
import { createRenderer, type Renderer, type WarpSettings } from "./paint";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const MODEL = "/models/face_landmarker.task";
const SAMPLE_USER = "/demo/sample-face.jpg";

if (typeof window !== "undefined") {
  const consoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const text = args.map((item) => String(item)).join(" ");
    if (/xnnpack|tensorflow|tflite|delegate for cpu|INFO:/i.test(text)) return;
    consoleError(...args);
  };
}

const FAST = new Set<number>([
  ...LIP_INNER,
  ...LIP_OUTER,
  33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7, 263, 466, 388, 387,
  386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249,
]);

export type StudioPhase = "boot" | "ready" | "error";

export type StudioSnapshot = {
  phase: StudioPhase;
  message: string;
  ready: boolean;
  camera: boolean;
  locked: boolean;
  maskId: string;
};

export type StudioController = {
  setSettings: (settings: Omit<WarpSettings, "flash">) => void;
  openCamera: () => Promise<void>;
  closeCamera: () => Promise<void>;
  flip: () => Promise<void>;
  wear: (src: string, id: string) => Promise<void>;
  useUserFile: (file: File) => Promise<void>;
  capture: () => string | null;
  destroy: () => void;
};

const IDLE_SETTINGS: Omit<WarpSettings, "flash"> = {
  strength: 1,
  feather: 0.42,
  match: 1,
  realMouth: true,
  realEyes: false,
  guide: false,
};

function humanize(err: unknown) {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera is blocked. Use your photo — the face still locks on.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No camera found. Use your photo instead.";
  }
  if (err instanceof Error && err.message) return err.message;
  return "The camera didn't open.";
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That photo didn't load."));
    img.src = src;
  });
}

function raster(img: HTMLImageElement, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(2, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that photo.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function readMarks(raw: { x: number; y: number; z?: number }[] | undefined): LM[] | null {
  if (!raw || raw.length < 468) return null;
  return raw.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 }));
}

function smooth(prev: LM[] | null, next: LM[]): LM[] {
  if (!prev || prev.length !== next.length) return next.map((p) => ({ ...p }));
  return next.map((p, i) => {
    const a = FAST.has(i) ? 0.84 : 0.58;
    return {
      x: prev[i].x + (p.x - prev[i].x) * a,
      y: prev[i].y + (p.y - prev[i].y) * a,
      z: prev[i].z + (p.z - prev[i].z) * a,
    };
  });
}

export function createStudio(
  view: HTMLCanvasElement,
  onChange: (snap: StudioSnapshot) => void,
): StudioController {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer: Renderer;
  try {
    renderer = createRenderer(view);
  } catch (err) {
    const message = err instanceof Error ? err.message : "This browser can't run the face mesh.";
    onChange({ phase: "error", message, ready: false, camera: false, locked: false, maskId: "" });
    return {
      setSettings() {},
      async openCamera() {},
      async closeCamera() {},
      async flip() {},
      async wear() {},
      async useUserFile() {},
      capture: () => null,
      destroy() {},
    };
  }

  const video = document.createElement("video");
  video.playsInline = true;
  video.muted = true;
  video.autoplay = true;
  video.setAttribute("playsinline", "");

  let landmarker: FaceLandmarker | null = null;
  let dead = false;
  let stream: MediaStream | null = null;
  let mode: "none" | "video" | "photo" = "none";
  let facing: "user" | "environment" = "user";
  let mirror = true;
  let phase: StudioPhase = "boot";
  let message = "Loading the face mesh…";
  let ready = false;
  let camera = false;
  let locked = false;
  let maskId = "";
  let maskName = "";
  let smoothed: LM[] | null = null;
  let miss = 0;
  let lastTs = 0;
  let flashUntil = 0;
  let raf = 0;
  let pause = 0;
  let running: "IMAGE" | "VIDEO" | "none" = "none";
  let stillSrc = SAMPLE_USER;
  let heldUrl: string | null = null;
  let settings = IDLE_SETTINGS;
  let chain: Promise<void> = Promise.resolve();

  function emit() {
    if (dead) return;
    onChange({ phase, message, ready, camera, locked, maskId });
  }

  function enqueue(fn: () => Promise<void>) {
    const next = chain.then(fn, fn);
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function setLocked(next: boolean) {
    if (next === locked) return;
    locked = next;
    if (next) {
      if (!reduced) flashUntil = performance.now() + 700;
      message = maskName ? `Wearing ${maskName}` : "Face locked";
    } else {
      message = mode === "photo" ? "No face in this photo" : "Looking for your face";
    }
    emit();
  }

  function stopStream() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    if (mode === "video") mode = "none";
    camera = false;
  }

  function ensureLoop() {
    if (raf || dead) return;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (dead || pause > 0) return;
      if (mode === "video" && video.readyState >= 2) {
        renderer.drawSource(video, mirror, video.videoWidth, video.videoHeight);
        detect();
      } else if (mode === "photo") {
        detect();
      }
      const flash = reduced ? 0 : Math.max(0, (flashUntil - now) / 700);
      renderer.render(locked ? smoothed : null, { ...settings, flash });
    };
    raf = requestAnimationFrame(tick);
  }

  function detect() {
    if (!landmarker || running !== "VIDEO" || renderer.process.width < 2) return;
    const ts = Math.max(lastTs + 1, performance.now());
    lastTs = ts;
    let marks: { x: number; y: number; z?: number }[] | undefined;
    try {
      marks = landmarker.detectForVideo(renderer.process, ts).faceLandmarks[0];
    } catch {
      return;
    }
    const next = readMarks(marks);
    if (next) {
      smoothed = smooth(smoothed, next);
      miss = 0;
      setLocked(true);
      return;
    }
    miss += 1;
    if (miss > 36) {
      smoothed = null;
      setLocked(false);
    }
  }

  async function boot() {
    if (dead) return;
    phase = "boot";
    message = "Loading the face mesh…";
    ready = false;
    emit();
    const vision = await import("@mediapipe/tasks-vision");
    if (dead) return;
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM);
    if (dead) return;
    const base = {
      numFaces: 1,
      runningMode: "IMAGE" as const,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    };
    try {
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        ...base,
        baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
      });
    } catch {
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        ...base,
        baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
      });
    }
    if (dead) {
      landmarker.close();
      landmarker = null;
      return;
    }
    running = "IMAGE";
    await showStill(SAMPLE_USER);
    if (dead || !landmarker) return;
    await applyMask(MASKS[0].src, MASKS[0].id);
    if (dead) return;
    ready = true;
    phase = "ready";
    if (!locked) message = maskName ? `Wearing ${maskName}` : "Open the camera, or use your photo.";
    emit();
    ensureLoop();
  }

  async function applyMask(src: string, id: string) {
    if (!landmarker) throw new Error("The face mesh is still loading.");
    const img = await loadImage(src);
    if (dead) return;
    const canvas = raster(img, 960);
    pause++;
    try {
      running = "IMAGE";
      await landmarker.setOptions({
        runningMode: "IMAGE",
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      const marks = readMarks(landmarker.detect(canvas).faceLandmarks[0]);
      if (!marks) {
        message = "No face in that photo. Use a front-facing portrait.";
        emit();
        return;
      }
      renderer.setReference(canvas, marks);
      maskId = id;
      maskName = maskLabel(id);
      message = locked ? `Wearing ${maskName}` : message;
      emit();
    } finally {
      try {
        await landmarker.setOptions({
          runningMode: "VIDEO",
          minFaceDetectionConfidence: 0.12,
          minFacePresenceConfidence: 0.12,
          minTrackingConfidence: 0.12,
        });
        running = "VIDEO";
      } catch {
        running = "none";
      }
      pause--;
    }
  }

  async function showStill(src: string) {
    const img = await loadImage(src);
    if (dead) return;
    stopStream();
    renderer.drawSource(img, false, img.naturalWidth, img.naturalHeight);
    mode = "photo";
    stillSrc = src;
    smoothed = null;
    miss = 0;
    locked = false;
    camera = false;
    ensureLoop();
  }

  async function startStream() {
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "OverconstrainedError") {
        media = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } else {
        throw err;
      }
    }
    if (dead) {
      media.getTracks().forEach((track) => track.stop());
      return;
    }
    stopStream();
    stream = media;
    video.srcObject = media;
    await video.play();
    if (dead) {
      stopStream();
      return;
    }
    mode = "video";
    mirror = facing === "user";
    camera = true;
    smoothed = null;
    miss = 0;
    locked = false;
    message = "Looking for your face";
    emit();
    ensureLoop();
  }

  enqueue(async () => {
    try {
      await boot();
    } catch (err) {
      if (dead) return;
      ready = false;
      phase = "error";
      message = "The face mesh didn't load. Check your connection and try again.";
      console.warn(err);
      emit();
    }
  });

  return {
    setSettings(next) {
      settings = next;
    },
    openCamera() {
      return enqueue(async () => {
        if (dead) return;
        try {
          message = "Opening camera…";
          emit();
          await startStream();
        } catch (err) {
          camera = false;
          message = humanize(err);
          if (mode !== "photo" && stillSrc) {
            try {
              await showStill(stillSrc);
            } catch {
              /* keep the error message */
            }
          }
          emit();
        }
      });
    },
    closeCamera() {
      return enqueue(async () => {
        if (mode !== "video") return;
        await showStill(stillSrc);
        message = maskName ? `Wearing ${maskName}` : "Camera off";
        emit();
      });
    },
    flip() {
      return enqueue(async () => {
        facing = facing === "user" ? "environment" : "user";
        if (camera || mode === "video") await startStream();
      });
    },
    wear(src, id) {
      return enqueue(async () => {
        try {
          message = "Reading that face…";
          emit();
          await applyMask(src, id);
        } catch (err) {
          message = err instanceof Error ? err.message : "That photo didn't load.";
          emit();
        }
      });
    },
    useUserFile(file) {
      return enqueue(async () => {
        const url = URL.createObjectURL(file);
        try {
          await showStill(url);
          if (heldUrl) URL.revokeObjectURL(heldUrl);
          heldUrl = url;
          message = "Looking for your face";
          emit();
        } catch (err) {
          URL.revokeObjectURL(url);
          message = err instanceof Error ? err.message : "That photo didn't load.";
          emit();
        }
      });
    },
    capture() {
      if (view.width < 2) return null;
      const maxW = 720;
      const scale = Math.min(1, maxW / view.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(view.width * scale);
      canvas.height = Math.round(view.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(view, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.72);
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      stopStream();
      if (heldUrl) URL.revokeObjectURL(heldUrl);
      try {
        landmarker?.close();
      } catch {
        /* already closed */
      }
      landmarker = null;
      renderer.destroy();
    },
  };
}
