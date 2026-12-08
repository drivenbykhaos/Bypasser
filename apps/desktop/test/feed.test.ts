import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const { updateFeed } = createRequire(import.meta.url)("../src/feed.cjs") as { updateFeed: (env: Record<string, string | undefined>) => unknown };

describe("updateFeed", () => {
  it("is off when nothing is configured", () => expect(updateFeed({})).toBeNull());
  it("builds a GitHub feed from owner/repo", () =>
    expect(updateFeed({ SENTRIX_UPDATE_REPO: "acme/sentrix-releases" })).toEqual({ provider: "github", owner: "acme", repo: "sentrix-releases", releaseType: "draft" }));
  it("rejects malformed repos", () => {
    expect(() => updateFeed({ SENTRIX_UPDATE_REPO: "acme" })).toThrow();
    expect(() => updateFeed({ SENTRIX_UPDATE_REPO: "https://github.com/a/b" })).toThrow();
  });
  it("accepts HTTPS generic feeds and trims the trailing slash", () =>
    expect(updateFeed({ SENTRIX_UPDATE_URL: "https://updates.example.com/sentrix/" })).toEqual({ provider: "generic", url: "https://updates.example.com/sentrix" }));
  it("allows plain HTTP only on loopback", () => {
    expect(updateFeed({ SENTRIX_UPDATE_URL: "http://127.0.0.1:8080" })).toMatchObject({ provider: "generic" });
    expect(() => updateFeed({ SENTRIX_UPDATE_URL: "http://updates.example.com" })).toThrow();
  });
  it("refuses both at once", () => expect(() => updateFeed({ SENTRIX_UPDATE_REPO: "a/b", SENTRIX_UPDATE_URL: "https://x.example" })).toThrow());
});
