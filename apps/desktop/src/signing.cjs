// Code-signing plan for electron-builder, derived ONLY from environment variables (secrets never live in the repo).
// Used by electron-builder.config.cjs and `npm run signing:check`. See docs/installers.md → Code signing.
//
// Windows (pick one):
//   Azure Trusted Signing: AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET (service principal, read by the
//     TrustedSigning PowerShell module) + AZURE_SIGNING_ENDPOINT, AZURE_SIGNING_ACCOUNT, AZURE_CERT_PROFILE,
//     AZURE_PUBLISHER_NAME (must equal the certificate's subject CN; the auto-updater checks it).
//   Certificate file: WIN_CSC_LINK (+ WIN_CSC_KEY_PASSWORD), a .pfx as path, https URL or base64.
//   Certificate in the Windows store / hardware token (EV): WIN_CERT_SHA1 (thumbprint), local builds.
// macOS:
//   Signing: CSC_LINK (+ CSC_KEY_PASSWORD) with a "Developer ID Application" .p12, or CSC_NAME for a keychain identity.
//   Notarization (pick one): APPLE_API_KEY (path to .p8) + APPLE_API_KEY_ID + APPLE_API_ISSUER
//     | APPLE_ID + APPLE_APP_SPECIFIC_PASSWORD + APPLE_TEAM_ID | APPLE_KEYCHAIN_PROFILE (+ APPLE_KEYCHAIN).
// SENTRIX_REQUIRE_SIGNING=1 makes an unsigned Windows/macOS build fail instead of quietly producing one.

const has = (env, k) => typeof env[k] === "string" && env[k].trim() !== "";
const AZURE_CREDS = ["AZURE_TENANT_ID", "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET"];
const AZURE_OPTS = ["AZURE_SIGNING_ENDPOINT", "AZURE_SIGNING_ACCOUNT", "AZURE_CERT_PROFILE", "AZURE_PUBLISHER_NAME"];
const NOTARY = {
  "api-key": ["APPLE_API_KEY", "APPLE_API_KEY_ID", "APPLE_API_ISSUER"],
  "apple-id": ["APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"],
  keychain: ["APPLE_KEYCHAIN_PROFILE"],
};

/** Throws if a group is half-configured, so a typo can't silently produce an unsigned build. */
function group(env, keys, label) {
  const set = keys.filter((k) => has(env, k));
  if (set.length && set.length < keys.length) throw new Error(`${label}: missing ${keys.filter((k) => !has(env, k)).join(", ")}`);
  return set.length === keys.length;
}

function signingPlan(env) {
  const errors = [];
  const tryGroup = (keys, label) => { try { return group(env, keys, label); } catch (e) { errors.push(e.message); return false; } };

  // ---- Windows
  const azureAny = [...AZURE_CREDS, ...AZURE_OPTS].some((k) => has(env, k));
  const azure = azureAny && tryGroup([...AZURE_CREDS, ...AZURE_OPTS], "Azure Trusted Signing");
  const winFile = has(env, "WIN_CSC_LINK");
  const winStore = has(env, "WIN_CERT_SHA1");
  const winMethods = [azure && "azure", winFile && "certificate", winStore && "store"].filter(Boolean);
  if (winMethods.length > 1) errors.push(`Windows: choose one signing method (found ${winMethods.join(" + ")})`);
  if (winStore && !/^[0-9a-fA-F]{40}$/.test(env.WIN_CERT_SHA1.trim())) errors.push("WIN_CERT_SHA1 must be a 40-character certificate thumbprint");
  const win = { method: winMethods[0] || "none" };
  if (win.method === "azure") win.azureSignOptions = {
    endpoint: env.AZURE_SIGNING_ENDPOINT.trim(), codeSigningAccountName: env.AZURE_SIGNING_ACCOUNT.trim(),
    certificateProfileName: env.AZURE_CERT_PROFILE.trim(), publisherName: env.AZURE_PUBLISHER_NAME.trim(),
  };
  if (win.method === "azure" && !/^https:\/\/[a-z0-9.-]+\.codesigning\.azure\.net\/?$/i.test(win.azureSignOptions.endpoint))
    errors.push("AZURE_SIGNING_ENDPOINT should look like https://<region>.codesigning.azure.net");
  if (win.method === "store") win.signtoolOptions = { certificateSha1: env.WIN_CERT_SHA1.trim().toUpperCase() };

  // ---- macOS
  const macSign = has(env, "CSC_LINK") || has(env, "CSC_NAME");
  const notarize = Object.entries(NOTARY).find(([label, keys]) => tryGroup(keys, `Notarization (${label})`))?.[0] ?? null;
  if (notarize && !macSign) errors.push("macOS: notarization needs a Developer ID certificate (CSC_LINK or CSC_NAME)");
  const mac = { sign: macSign, notarize };

  return { win, mac, require: env.SENTRIX_REQUIRE_SIGNING === "1", errors };
}

/** electron-builder config fragment. Throws on misconfiguration. */
function signingConfig(env, platform = process.platform) {
  const plan = signingPlan(env);
  if (plan.errors.length) throw new Error("Code signing is misconfigured:\n  - " + plan.errors.join("\n  - "));
  if (plan.require) {
    if (platform === "win32" && plan.win.method === "none") throw new Error("SENTRIX_REQUIRE_SIGNING=1 but no Windows signing is configured.");
    if (platform === "darwin" && !(plan.mac.sign && plan.mac.notarize)) throw new Error("SENTRIX_REQUIRE_SIGNING=1 but macOS signing + notarization isn't fully configured.");
  }
  const win = {};
  if (plan.win.azureSignOptions) win.azureSignOptions = plan.win.azureSignOptions;
  if (plan.win.signtoolOptions) win.signtoolOptions = plan.win.signtoolOptions;
  if (plan.require) win.forceCodeSigning = true;
  // notarize:false explicitly when not configured, so an unsigned/partial macOS build doesn't try and fail.
  const mac = { notarize: Boolean(plan.mac.notarize) };
  if (plan.require) mac.forceCodeSigning = true;
  return { plan, win, mac };
}

module.exports = { signingPlan, signingConfig };
