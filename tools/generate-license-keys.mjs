// Phase 3 helper: generate the ECDSA P-256 key pair used to sign StyleSnap Pro license tokens.
//   node tools/generate-license-keys.mjs
// - Paste PUBLIC_JWK into extension/config.js -> SERVER_VERIFICATION.publicKeyJwk (safe to ship).
// - Put LICENSE_SIGNING_KEY into Vercel env vars only. Never commit it, never paste it in chat.
import { webcrypto as crypto } from "node:crypto";

const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const pub = await crypto.subtle.exportKey("jwk", publicKey);
const priv = await crypto.subtle.exportKey("jwk", privateKey);
const publicJwk = { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y };

console.log("PUBLIC_JWK (extension/config.js):");
console.log(JSON.stringify(publicJwk));
console.log("\nLICENSE_SIGNING_KEY (Vercel env var, keep secret):");
console.log(Buffer.from(JSON.stringify(priv)).toString("base64"));

// Self-test: sign a token the way /api/verify-payment will, and verify it like the extension does.
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const payload = b64url(JSON.stringify({ v: 1, prod: "stylesnap-pro", pid: "pay_SelfTest00000", dev: "SSP-0000-0000-0000", plan: "lifetime", iat: Date.now() }));
const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode(payload));
const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, sig, new TextEncoder().encode(payload));
console.log("\nself-test signature verifies:", ok);
