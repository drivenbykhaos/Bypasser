import { describe, expect, it } from "vitest";
import { ACCENT_PRESETS, contrastRatio, hexToRgb, inkFor } from "./color";

describe("palette contrast", () => {
  it("defaults to Blood Red with white text that passes WCAG AA", () => {
    expect(ACCENT_PRESETS[0].hex).toBe("#8b0000");
    const red = hexToRgb("#8b0000");
    expect(inkFor(red)).toEqual([255, 255, 255]);
    expect(contrastRatio(red, [255, 255, 255])).toBeGreaterThan(4.5);
  });
  it("ember text and faint gunmetal text pass AA on Obsidian", () => {
    const obsidian = hexToRgb("#080808");
    expect(contrastRatio([255, 99, 99], obsidian)).toBeGreaterThan(4.5);
    expect(contrastRatio([128, 134, 143], obsidian)).toBeGreaterThan(4.5);
  });
  it("falls back to Blood Red for invalid hex", () => {
    expect(hexToRgb("nope")).toEqual([139, 0, 0]);
  });
});
