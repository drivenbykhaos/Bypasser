export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [139, 0, 0];
}
const lum = ([r, g, b]: number[]) => {
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
export function contrastRatio(a: number[], b: number[]) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Pick black or white text for an accent background, whichever has more contrast (WCAG). */
export function inkFor(rgb: [number, number, number]): [number, number, number] {
  return contrastRatio(rgb, [255, 255, 255]) >= contrastRatio(rgb, [12, 10, 18]) ? [255, 255, 255] : [12, 10, 18];
}
export const ACCENT_PRESETS = [
  { name: "Blood Red", hex: "#8b0000" },
  { name: "Gunmetal Silver", hex: "#717780" },
  { name: "Crimson", hex: "#b31212" },
  { name: "Electric Violet", hex: "#7c3aed" },
  { name: "Raspberry", hex: "#db2777" },
  { name: "Ocean", hex: "#0369a1" },
  { name: "Monochrome", hex: "#e5e5e5" },
];
