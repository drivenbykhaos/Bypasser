import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
type Env = Record<string, string | undefined>;
const { signingPlan, signingConfig } = createRequire(import.meta.url)("../src/signing.cjs") as {
  signingPlan: (env: Env) => { win: { method: string; azureSignOptions?: Record<string, string>; signtoolOptions?: Record<string, string> }; mac: { sign: boolean; notarize: string | null }; errors: string[] };
  signingConfig: (env: Env, platform?: string) => { win: Record<string, unknown>; mac: Record<string, unknown> };
};
const AZURE = { AZURE_TENANT_ID: "t", AZURE_CLIENT_ID: "c", AZURE_CLIENT_SECRET: "s", AZURE_SIGNING_ENDPOINT: "https://eus.codesigning.azure.net", AZURE_SIGNING_ACCOUNT: "acct", AZURE_CERT_PROFILE: "prof", AZURE_PUBLISHER_NAME: "Sentrix Inc" };

describe("signingPlan", () => {
  it("is unsigned with no env, without errors", () => {
    const p = signingPlan({});
    expect(p).toMatchObject({ win: { method: "none" }, mac: { sign: false, notarize: null }, errors: [] });
    expect(signingConfig({}).mac).toEqual({ notarize: false });
  });
  it("configures Azure Trusted Signing with the publisher name the updater verifies", () => {
    const p = signingPlan(AZURE);
    expect(p.win.method).toBe("azure");
    expect(p.win.azureSignOptions).toEqual({ endpoint: AZURE.AZURE_SIGNING_ENDPOINT, codeSigningAccountName: "acct", certificateProfileName: "prof", publisherName: "Sentrix Inc" });
  });
  it("flags a half-configured group instead of silently skipping it", () => {
    const { AZURE_CLIENT_SECRET: _omit, ...partial } = AZURE;
    expect(signingPlan(partial).errors.join()).toMatch(/AZURE_CLIENT_SECRET/);
    expect(signingPlan({ CSC_LINK: "x", APPLE_ID: "a@b.c" }).errors.join()).toMatch(/APPLE_APP_SPECIFIC_PASSWORD/);
    expect(() => signingConfig(partial)).toThrow(/misconfigured/);
  });
  it("rejects two Windows methods and bad thumbprints", () => {
    expect(signingPlan({ ...AZURE, WIN_CSC_LINK: "cert.pfx" }).errors.join()).toMatch(/choose one/);
    expect(signingPlan({ WIN_CERT_SHA1: "abc" }).errors.join()).toMatch(/thumbprint/);
    expect(signingPlan({ WIN_CERT_SHA1: "a".repeat(40) }).win.signtoolOptions).toEqual({ certificateSha1: "A".repeat(40) });
  });
  it("detects macOS notarization methods and requires a certificate for them", () => {
    expect(signingPlan({ CSC_LINK: "x", APPLE_API_KEY: "/k.p8", APPLE_API_KEY_ID: "id", APPLE_API_ISSUER: "iss" }).mac).toEqual({ sign: true, notarize: "api-key" });
    expect(signingPlan({ APPLE_KEYCHAIN_PROFILE: "p" }).errors.join()).toMatch(/Developer ID/);
  });
  it("SENTRIX_REQUIRE_SIGNING fails unsigned builds and forces signing when configured", () => {
    expect(() => signingConfig({ SENTRIX_REQUIRE_SIGNING: "1" }, "win32")).toThrow(/Windows/);
    expect(() => signingConfig({ SENTRIX_REQUIRE_SIGNING: "1", CSC_LINK: "x" }, "darwin")).toThrow(/notarization/);
    expect(signingConfig({ ...AZURE, SENTRIX_REQUIRE_SIGNING: "1" }, "win32").win.forceCodeSigning).toBe(true);
    expect(() => signingConfig({ SENTRIX_REQUIRE_SIGNING: "1" }, "linux")).not.toThrow();
  });
});
