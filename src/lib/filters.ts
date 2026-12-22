export type FilterId = "smooth-criminal" | "thriller" | "billie-jean" | "bare";

export type FilterLook = {
  id: FilterId;
  name: string;
  kicker: string;
  line: string;
  hat: boolean;
  curls: boolean;
  sequins: boolean;
  liner: boolean;
  brows: boolean;
  lipstick: boolean;
  defaultAmount: number;
  desat: number;
  tint: [number, number, number];
  tintAmt: number;
  lift: number;
  blush: [number, number, number];
  eye: number;
  eyeDark: number;
  lip: string;
  gloss: string;
  bg: [number, number, number];
  linerScale: number;
};

export const FILTERS: FilterLook[] = [
  {
    id: "smooth-criminal",
    name: "Smooth Criminal",
    kicker: "Face lock",
    line: "Porcelain, kohl, curls, and a brim that sits on the head.",
    hat: true,
    curls: true,
    sequins: true,
    liner: true,
    brows: true,
    lipstick: true,
    defaultAmount: 0.86,
    desat: 0.18,
    tint: [0.98, 0.86, 0.78],
    tintAmt: 0.78,
    lift: 1.05,
    blush: [0.74, 0.32, 0.34],
    eye: 1.16,
    eyeDark: 0.94,
    lip: "#8f1e2c",
    gloss: "#f0c4c6",
    bg: [0.82, 0.68, 0.5],
    linerScale: 1,
  },
  {
    id: "thriller",
    name: "Thriller",
    kicker: "Face lock",
    line: "Ashen stage light, hollow eyes, and the same mesh grip.",
    hat: false,
    curls: true,
    sequins: false,
    liner: true,
    brows: true,
    lipstick: true,
    defaultAmount: 0.78,
    desat: 0.5,
    tint: [0.64, 0.74, 0.66],
    tintAmt: 0.8,
    lift: 0.9,
    blush: [0.32, 0.4, 0.34],
    eye: 1.38,
    eyeDark: 0.58,
    lip: "#5c3a40",
    gloss: "#cbb8ba",
    bg: [0.55, 0.68, 0.58],
    linerScale: 1.35,
  },
  {
    id: "billie-jean",
    name: "Billie Jean",
    kicker: "Face lock",
    line: "Warm bronze, a gold collar, and a lighter hand on the features.",
    hat: false,
    curls: false,
    sequins: true,
    liner: true,
    brows: true,
    lipstick: true,
    defaultAmount: 0.7,
    desat: 0.08,
    tint: [0.9, 0.58, 0.4],
    tintAmt: 0.5,
    lift: 1.04,
    blush: [0.86, 0.4, 0.26],
    eye: 1.1,
    eyeDark: 1,
    lip: "#b55238",
    gloss: "#f3d0b4",
    bg: [0.9, 0.66, 0.42],
    linerScale: 0.75,
  },
  {
    id: "bare",
    name: "Clean",
    kicker: "No look",
    line: "Just the camera, so you can see what the lock is doing.",
    hat: false,
    curls: false,
    sequins: false,
    liner: false,
    brows: false,
    lipstick: false,
    defaultAmount: 0,
    desat: 0,
    tint: [1, 1, 1],
    tintAmt: 0,
    lift: 1,
    blush: [1, 1, 1],
    eye: 1,
    eyeDark: 1,
    lip: "#000000",
    gloss: "#ffffff",
    bg: [1, 1, 1],
    linerScale: 1,
  },
];

export function getFilter(id: string): FilterLook {
  return FILTERS.find((filter) => filter.id === id) ?? FILTERS[0];
}
