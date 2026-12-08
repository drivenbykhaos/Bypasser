import { describe, expect, it } from "vitest";
import { clampOpacity, findExcludedWindow, isAppUrl, isSafeExternalUrl, isValidAccelerator, sanitizeShortcuts } from "../src/logic";

describe("desktop logic", () => {
  it("validates accelerators", () => {
    expect(isValidAccelerator("CommandOrControl+Shift+S")).toBe(true);
    expect(isValidAccelerator("Alt+F4")).toBe(true);
    expect(isValidAccelerator("S")).toBe(false);
    expect(isValidAccelerator("Shift+Ctrl")).toBe(false);
    expect(isValidAccelerator("Ctrl+Shift+rm -rf")).toBe(false);
  });
  it("falls back to defaults for bad shortcuts", () => {
    const s = sanitizeShortcuts({ capture: "nope", toggleOverlay: "Alt+Space", quickHide: "" });
    expect(s.capture).toBe("CommandOrControl+Shift+S");
    expect(s.toggleOverlay).toBe("Alt+Space");
    expect(s.quickHide).toBe("");
  });
  it("detects secure testing windows", () => {
    expect(findExcludedWindow(["Untitled - Notepad", "Bluebook"])?.platform).toMatch(/Bluebook/);
    expect(findExcludedWindow(["LockDown Browser - Quiz 3"])).not.toBeNull();
    expect(findExcludedWindow(["Khan Academy - Chrome", "Google Docs"])).toBeNull();
  });
  it("restricts navigation and external links", () => {
    expect(isAppUrl("http://127.0.0.1:5000/#/lens", "http://127.0.0.1:5000")).toBe(true);
    expect(isAppUrl("http://127.0.0.1:5001/", "http://127.0.0.1:5000")).toBe(false);
    expect(isSafeExternalUrl("https://example.com")).toBe(true);
    expect(isSafeExternalUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeExternalUrl("javascript:alert(1)")).toBe(false);
  });
  it("clamps opacity", () => {
    expect(clampOpacity(0.1)).toBe(0.4);
    expect(clampOpacity("x")).toBe(0.96);
  });
});

import { sanitizeRoute } from "../src/logic";
describe("sanitizeRoute", () => {
  it("allows known pages and a settings tab, nothing else", () => {
    expect(sanitizeRoute("/analytics")).toBe("/analytics");
    expect(sanitizeRoute("/settings?tab=usage")).toBe("/settings?tab=usage");
    expect(sanitizeRoute("/analytics?x=1")).toBe("/analytics");
    expect(sanitizeRoute("/settings?tab=<script>")).toBe("/settings");
    for (const bad of ["https://evil.example", "//evil.example", "javascript:alert(1)", "/unknown", "", 42, null, "/analytics/../x", "/" + "a".repeat(80)])
      expect(sanitizeRoute(bad)).toBeNull();
  });
});
