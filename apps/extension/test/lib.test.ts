import { describe, expect, it } from "vitest";
import { applyAt, baseLang, excludeMatchPatterns, isAllowedRoute, isExcludedUrl, isPairingToken, isSensitiveField, isSiteDisabled, normalizeServerUrl, shouldOfferTranslation } from "../src/lib";

describe("extension helpers", () => {
  it("never runs on secure testing sites", () => {
    expect(isExcludedUrl("https://bluebook.collegeboard.org/test")).toBe(true);
    expect(isExcludedUrl("https://app.proctorio.com/x")).toBe(true);
    expect(isExcludedUrl("https://docs.google.com/document/d/1")).toBe(false);
    expect(excludeMatchPatterns()).toContain("*://bluebook.collegeboard.org/*");
    expect(excludeMatchPatterns()).toContain("*://*.proctorio.com/*");
  });
  it("matches disabled sites including subdomains", () => {
    expect(isSiteDisabled("mail.google.com", ["google.com"])).toBe(true);
    expect(isSiteDisabled("notgoogle.com", ["google.com"])).toBe(false);
  });
  it("accepts only loopback http or https servers", () => {
    expect(normalizeServerUrl("http://127.0.0.1:8787/path")).toBe("http://127.0.0.1:8787");
    expect(normalizeServerUrl("https://sentrix.example.com")).toBe("https://sentrix.example.com");
    expect(normalizeServerUrl("http://evil.example.com")).toBeNull();
    expect(normalizeServerUrl("javascript:alert(1)")).toBeNull();
  });
  it("allow-lists API routes", () => {
    expect(isAllowedRoute("POST", "/api/translate")).toBe(true);
    expect(isAllowedRoute("GET", "/api/keys/anthropic")).toBe(false);
    expect(isAllowedRoute("DELETE", "/api/conversations")).toBe(false);
  });
  it("validates tokens and skips sensitive fields", () => {
    expect(isPairingToken("stx_" + "a".repeat(43))).toBe(true);
    expect(isPairingToken("sk-ant-123")).toBe(false);
    expect(isSensitiveField({ type: "password" })).toBe(true);
    expect(isSensitiveField({ type: "text", autocomplete: "cc-number" })).toBe(true);
    expect(isSensitiveField({ type: "text", name: "comment" })).toBe(false);
  });
  it("applies a fix only where the text still matches", () => {
    expect(applyAt("I recieve it", { start: 2, end: 9, original: "recieve", replacement: "receive" })).toBe("I receive it");
    expect(applyAt("I got recieve", { start: 2, end: 9, original: "recieve", replacement: "receive" })).toBe("I got receive");
    expect(applyAt("nothing here", { start: 0, end: 3, original: "xyz", replacement: "a" })).toBeNull();
  });
  it("offers page translation only when the declared language differs from the target", () => {
    expect(baseLang("pt-BR")).toBe("pt");
    expect(baseLang("zh-TW")).toBe("zh-hant");
    expect(baseLang("zh-CN")).toBe("zh-hans");
    expect(shouldOfferTranslation("es", "en")).toBe(true);
    expect(shouldOfferTranslation("en-GB", "en")).toBe(false);
    expect(shouldOfferTranslation("zh-Hans", "zh-CN")).toBe(false);
    expect(shouldOfferTranslation("", "en")).toBe(false); // undeclared: never guess
  });
});
