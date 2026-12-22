import { Camera, FlipHorizontal, ImagePlus, Images, LoaderCircle, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createStudio, type StudioController, type StudioSnapshot } from "@/lib/face/engine";
import { MASKS } from "@/lib/masks";
import { useRoll } from "@/lib/roll";

const IDLE: StudioSnapshot = {
  phase: "boot",
  message: "Loading the face mesh…",
  ready: false,
  camera: false,
  locked: false,
  maskId: "",
};

export function Studio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<StudioController | null>(null);
  const maskFile = useRef<HTMLInputElement>(null);
  const userFile = useRef<HTMLInputElement>(null);
  const [epoch, setEpoch] = useState(0);
  const [snap, setSnap] = useState<StudioSnapshot>(IDLE);
  const [strength, setStrength] = useState(1);
  const [feather, setFeather] = useState(0.42);
  const [match, setMatch] = useState(true);
  const [realMouth, setRealMouth] = useState(true);
  const [realEyes, setRealEyes] = useState(false);
  const [guide, setGuide] = useState(false);
  const [customUrl, setCustomUrl] = useState<string | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [rollOpen, setRollOpen] = useState(false);
  const shots = useRoll((s) => s.shots);
  const hydrate = useRoll((s) => s.hydrate);
  const addShot = useRoll((s) => s.add);
  const removeShot = useRoll((s) => s.remove);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctrl = createStudio(canvas, setSnap);
    api.current = ctrl;
    ctrl.setSettings({
      strength,
      feather,
      match: match ? 1 : 0,
      realMouth,
      realEyes,
      guide,
    });
    return () => {
      ctrl.destroy();
      api.current = null;
    };
    // Remount only. Live settings go through the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch]);

  useEffect(() => {
    api.current?.setSettings({
      strength,
      feather,
      match: match ? 1 : 0,
      realMouth,
      realEyes,
      guide,
    });
  }, [strength, feather, match, realMouth, realEyes, guide]);

  useEffect(() => {
    return () => {
      if (customUrl) URL.revokeObjectURL(customUrl);
    };
  }, [customUrl]);

  const booting = snap.phase === "boot";
  const failed = snap.phase === "error";

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <header className="safe-top flex items-end justify-between gap-3 px-4 pb-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl italic leading-none">Masque</h1>
          <span className="h-px w-10 bg-primary" />
          <p className="text-sm text-muted">Their face. Your eyes, mouth, and jaw.</p>
        </div>
        <button
          type="button"
          onClick={() => setRollOpen(true)}
          className="flex h-11 items-center gap-2 rounded-full border border-border px-3 text-sm"
          aria-label="Saved shots"
        >
          <Images size={18} />
          {shots.length > 0 ? shots.length : "Saved"}
        </button>
      </header>

      <div className="relative min-h-48 min-w-0 flex-1 bg-surface">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full object-cover"
          aria-label="Camera with the worn face"
        />
        <p className="pointer-events-none absolute bottom-3 left-3 text-xs text-muted">Synthetic · for fun</p>
        {(booting || failed || snap.phase === "ready") && (
          <p
            aria-live="polite"
            className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-surface px-3 py-1 text-xs text-fg"
          >
            {snap.message}
          </p>
        )}
        {booting && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg">
            <LoaderCircle className="size-6 animate-spin text-primary motion-reduce:animate-none" />
            <p className="text-sm text-muted">{snap.message}</p>
          </div>
        )}
        {failed && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
            <h2 className="font-display text-3xl italic">Hold on</h2>
            <p className="max-w-xs text-sm text-muted">{snap.message}</p>
            <button
              type="button"
              onClick={() => setEpoch((n) => n + 1)}
              className="h-12 rounded-full bg-primary px-6 text-sm font-medium text-primary-fg"
            >
              Try again
            </button>
          </div>
        )}
      </div>

      <div className="flex max-h-1/2 shrink-0 flex-col gap-3 overflow-y-auto border-t border-border px-4 py-3">
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted">Wear a face</p>
          <div className="chiprow -mx-4 flex gap-3 overflow-x-auto px-4">
            {MASKS.map((mask) => {
              const selected = snap.maskId === mask.id;
              return (
                <button
                  key={mask.id}
                  type="button"
                  disabled={!snap.ready}
                  onClick={() => void api.current?.wear(mask.src, mask.id)}
                  aria-pressed={selected}
                  className="flex w-16 shrink-0 flex-col items-center gap-1 disabled:opacity-40"
                >
                  <img
                    src={mask.src}
                    alt=""
                    className={`size-16 rounded-full object-cover ${selected ? "border-2 border-primary" : "border border-border"}`}
                  />
                  <span className={`text-xs ${selected ? "text-fg" : "text-muted"}`}>{mask.name}</span>
                </button>
              );
            })}
            {customUrl && (
              <button
                type="button"
                disabled={!snap.ready}
                onClick={() => void api.current?.wear(customUrl, "custom")}
                aria-pressed={snap.maskId === "custom"}
                className="flex w-16 shrink-0 flex-col items-center gap-1 disabled:opacity-40"
              >
                <img
                  src={customUrl}
                  alt=""
                  className={`size-16 rounded-full object-cover ${snap.maskId === "custom" ? "border-2 border-primary" : "border border-border"}`}
                />
                <span className="text-xs text-muted">Yours</span>
              </button>
            )}
            <button
              type="button"
              disabled={!snap.ready}
              onClick={() => maskFile.current?.click()}
              className="flex w-16 shrink-0 flex-col items-center gap-1 disabled:opacity-40"
            >
              <span className="grid size-16 place-items-center rounded-full border border-border bg-surface text-fg">
                <ImagePlus size={20} />
              </span>
              <span className="text-xs text-muted">Upload</span>
            </button>
          </div>
        </div>

        <label className="flex items-center gap-3 text-xs text-muted">
          Amount
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(strength * 100)}
            onChange={(event) => setStrength(Number(event.target.value) / 100)}
            className="w-full"
            aria-valuetext={`${Math.round(strength * 100)} percent`}
          />
        </label>
        <label className="flex items-center gap-3 text-xs text-muted">
          Edge
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(feather * 100)}
            onChange={(event) => setFeather(Number(event.target.value) / 100)}
            className="w-full"
            aria-valuetext={`${Math.round(feather * 100)} percent softness`}
          />
        </label>

        <div className="flex flex-wrap gap-2">
          <Toggle on={match} label="Match light" pressed={match} onClick={() => setMatch((v) => !v)} />
          <Toggle on={realMouth} label="My mouth" pressed={realMouth} onClick={() => setRealMouth((v) => !v)} />
          <Toggle on={realEyes} label="My eyes" pressed={realEyes} onClick={() => setRealEyes((v) => !v)} />
          <Toggle on={guide} label="Outline" pressed={guide} onClick={() => setGuide((v) => !v)} />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!snap.ready}
            onClick={() => void (snap.camera ? api.current?.closeCamera() : api.current?.openCamera())}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-medium text-primary-fg disabled:opacity-40"
          >
            <Camera size={18} />
            {snap.camera ? "Stop camera" : "Open camera"}
          </button>
          <button
            type="button"
            disabled={!snap.ready}
            onClick={() => userFile.current?.click()}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-border text-sm disabled:opacity-40"
          >
            <UserRound size={18} />
            Your photo
          </button>
          <button
            type="button"
            disabled={!snap.camera}
            onClick={() => void api.current?.flip()}
            className="grid size-12 place-items-center rounded-full border border-border disabled:opacity-40"
            aria-label="Flip camera"
          >
            <FlipHorizontal size={18} />
          </button>
          <button
            type="button"
            disabled={!snap.ready}
            className="grid size-14 place-items-center rounded-full border-4 border-fg disabled:opacity-40"
            aria-label="Capture"
            onClick={() => {
              const image = api.current?.capture();
              if (image) setShot(image);
            }}
          >
            <span className="size-10 rounded-full bg-fg" />
          </button>
        </div>
        <p className="text-xs text-muted">Photos stay on this device. Upload a front-facing portrait to wear it.</p>
      </div>

      {shot && (
        <div className="absolute inset-0 z-20 flex flex-col bg-bg">
          <img src={shot} alt="Captured face swap" className="min-h-0 flex-1 object-contain" />
          <div className="flex gap-2 p-4">
            <button
              type="button"
              onClick={() => setShot(null)}
              className="h-12 flex-1 rounded-full border border-border text-sm"
            >
              Retake
            </button>
            <a
              href={shot}
              download="masque.jpg"
              className="flex h-12 flex-1 items-center justify-center rounded-full border border-border text-sm"
            >
              Download
            </a>
            <button
              type="button"
              onClick={() => {
                addShot(shot);
                setShot(null);
                setRollOpen(true);
              }}
              className="h-12 flex-1 rounded-full bg-primary text-sm font-medium text-primary-fg"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {rollOpen && (
        <div className="absolute inset-0 z-20 flex flex-col bg-bg">
          <div className="safe-top flex items-center justify-between px-4 pb-3">
            <h2 className="font-display text-2xl italic">Saved</h2>
            <button
              type="button"
              onClick={() => setRollOpen(false)}
              className="grid size-11 place-items-center rounded-full border border-border"
              aria-label="Close saved shots"
            >
              <X size={18} />
            </button>
          </div>
          {shots.length === 0 ? (
            <p className="px-4 text-sm text-muted">Nothing saved yet. Capture a shot and it stays here.</p>
          ) : (
            <div className="grid flex-1 grid-cols-2 content-start gap-3 overflow-y-auto px-4 pb-4">
              {shots.map((item) => (
                <figure key={item.id} className="flex flex-col gap-2">
                  <img src={item.image} alt="Saved face swap" className="aspect-stage w-full rounded-xl object-cover" />
                  <button
                    type="button"
                    onClick={() => removeShot(item.id)}
                    className="h-11 rounded-full border border-border text-sm"
                  >
                    Remove
                  </button>
                </figure>
              ))}
            </div>
          )}
        </div>
      )}

      <input
        ref={maskFile}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const url = URL.createObjectURL(file);
          setCustomUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
          void api.current?.wear(url, "custom");
        }}
      />
      <input
        ref={userFile}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void api.current?.useUserFile(file);
        }}
      />
    </div>
  );
}

function Toggle({
  on,
  label,
  pressed,
  onClick,
}: {
  on: boolean;
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={`h-11 rounded-full px-3 text-sm ${on ? "bg-primary text-primary-fg" : "border border-border text-fg"}`}
    >
      {label}
    </button>
  );
}
