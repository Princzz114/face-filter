import { create } from "zustand";

export type Shot = {
  id: string;
  image: string;
  createdAt: number;
};

type RollState = {
  shots: Shot[];
  hydrated: boolean;
  hydrate: () => void;
  add: (image: string) => void;
  remove: (id: string) => void;
};

const KEY = "masque.roll.v1";

function persist(shots: Shot[]) {
  let next = shots;
  while (next.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      return;
    } catch {
      next = next.slice(0, -1);
    }
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore quota */
  }
}

export const useRoll = create<RollState>((set, get) => ({
  shots: [],
  hydrated: false,
  hydrate() {
    if (get().hydrated) return;
    try {
      const raw = localStorage.getItem(KEY);
      const parsed = raw ? (JSON.parse(raw) as Shot[]) : [];
      set({ shots: Array.isArray(parsed) ? parsed.slice(0, 8) : [], hydrated: true });
    } catch {
      set({ shots: [], hydrated: true });
    }
  },
  add(image) {
    const shots = [
      { id: crypto.randomUUID(), image, createdAt: Date.now() },
      ...get().shots,
    ].slice(0, 8);
    set({ shots });
    persist(shots);
  },
  remove(id) {
    const shots = get().shots.filter((shot) => shot.id !== id);
    set({ shots });
    persist(shots);
  },
}));
