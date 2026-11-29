// Phase 3 helper: generates the secrets for the Vercel function.
//   node tools/generate-license-keys.mjs            -> LICENSE_SIGNING_SECRET
//   node tools/generate-license-keys.mjs 3          -> plus 3 random founder/review keys
// Paste them into Vercel → Project → Settings → Environment Variables. Never commit them and
// never paste them into chat. Rotating LICENSE_SIGNING_SECRET is safe: clients simply re-verify.
import { randomBytes } from "node:crypto";

console.log("LICENSE_SIGNING_SECRET=" + randomBytes(48).toString("base64url"));

const n = Math.min(50, Math.max(0, parseInt(process.argv[2] || "0", 10) || 0));
if (n) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const block = () => Array.from(randomBytes(4), (b) => A[b % A.length]).join("");
  const keys = Array.from({ length: n }, () => `SSPRO-${block()}-${block()}-${block()}`);
  console.log("FOUNDER_KEYS=" + keys.join(","));
}
