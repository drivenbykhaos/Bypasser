// Shared by electron-builder.config.cjs (build time) and tests. Plain CommonJS, no dependencies.
/**
 * Decide where packaged builds look for updates.
 * - SENTRIX_UPDATE_REPO="owner/name": a PUBLIC GitHub repo whose releases hold the installers.
 * - SENTRIX_UPDATE_URL="https://…": any static HTTPS host with latest*.yml + installers (generic provider).
 *   http:// is accepted only for loopback (local testing).
 * Returns null when neither is set: that build ships with updates turned off.
 * A private repo is not supported on purpose: it would require embedding a GitHub token in every install.
 */
function updateFeed(env) {
  const repo = (env.SENTRIX_UPDATE_REPO || "").trim();
  const url = (env.SENTRIX_UPDATE_URL || "").trim();
  if (repo && url) throw new Error("Set only one of SENTRIX_UPDATE_REPO or SENTRIX_UPDATE_URL.");
  if (repo) {
    const m = /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/.exec(repo);
    if (!m) throw new Error(`SENTRIX_UPDATE_REPO must look like owner/name, got "${repo}".`);
    return { provider: "github", owner: m[1], repo: m[2], releaseType: "draft" };
  }
  if (url) {
    let u;
    try { u = new URL(url); } catch { throw new Error(`SENTRIX_UPDATE_URL is not a valid URL: "${url}".`); }
    const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
    if (!(u.protocol === "https:" || (u.protocol === "http:" && loopback))) throw new Error("SENTRIX_UPDATE_URL must use https:// (http:// only for localhost testing).");
    return { provider: "generic", url: u.href.replace(/\/$/, "") };
  }
  return null;
}
module.exports = { updateFeed };
