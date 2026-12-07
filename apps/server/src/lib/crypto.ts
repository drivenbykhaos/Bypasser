import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** AES-256-GCM vault for API keys. The master key never leaves the server process. */
export class Vault {
  private key: Buffer;
  constructor(dataDir: string, masterKeyHex: string | null) {
    if (masterKeyHex) {
      this.key = Buffer.from(masterKeyHex, "hex");
    } else {
      const file = path.join(dataDir, "master.key");
      if (fs.existsSync(file)) {
        this.key = Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex");
      } else {
        this.key = crypto.randomBytes(32);
        fs.writeFileSync(file, this.key.toString("hex"), { mode: 0o600 });
      }
    }
    if (this.key.length !== 32) throw new Error("Invalid vault master key");
  }
  encrypt(plain: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key, iv);
    const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), ct].map((b) => b.toString("base64")).join(".");
  }
  decrypt(payload: string): string {
    const [iv, tag, ct] = payload.split(".").map((s) => Buffer.from(s, "base64"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  }
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}
export const newId = () => crypto.randomUUID();
/** Show only the last 4 characters of a secret. */
export const maskSecret = (s: string) => (s.length <= 8 ? "••••" : `••••${s.slice(-4)}`);
