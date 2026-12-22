export const MASKS = [
  { id: "ada", name: "Ada", src: "/masks/ada.jpg" },
  { id: "leo", name: "Leo", src: "/masks/leo.jpg" },
  { id: "noor", name: "Noor", src: "/masks/noor.jpg" },
] as const;

export type MaskId = (typeof MASKS)[number]["id"] | "custom";

export function maskLabel(id: string) {
  if (id === "custom") return "Yours";
  return MASKS.find((mask) => mask.id === id)?.name ?? "Face";
}
