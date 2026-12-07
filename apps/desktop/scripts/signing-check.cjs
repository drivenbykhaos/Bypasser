// Prints which code signing a build on this machine would use. Shows names only, never secret values.
const { signingPlan } = require("../src/signing.cjs");
const p = signingPlan(process.env);
const winLabel = { azure: "Azure Trusted Signing", certificate: "certificate file (WIN_CSC_LINK)", store: "Windows certificate store (WIN_CERT_SHA1)", none: "not signed" }[p.win.method];
console.log(`Windows : ${winLabel}${p.win.azureSignOptions ? ` — publisher "${p.win.azureSignOptions.publisherName}"` : ""}`);
console.log(`macOS   : ${p.mac.sign ? "signed (Developer ID)" : "not signed (ad-hoc on Apple Silicon)"}; notarization: ${p.mac.notarize ?? "off"}`);
console.log(`Linux   : packages aren't code-signed; releases ship SHA256SUMS (GPG-signed in CI when SIGNING_GPG_KEY is set)`);
console.log(`Required: ${p.require ? "yes (unsigned Windows/macOS builds fail)" : "no"}`);
if (p.errors.length) { console.error("\nProblems:\n  - " + p.errors.join("\n  - ")); process.exit(1); }
