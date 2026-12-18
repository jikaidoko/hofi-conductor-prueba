// The liveness verdict as the conductor's device signs it (ADR 0012, ADR 0014 rung P1).
// WebCrypto and standard JS only, so the same module runs in the browser and in Node's tests.
// The contract is the Python side, offchain/hofi_passport/liveness_verdict.py:
//   token  = base64url(payload) "." base64url(signature), no padding
//   payload = {"issued_at":N,"kid":"…","nonce":"…","origen":"…"}  (keys sorted, no spaces)
//   signed  = DOMAIN || field(nonce) || field(str(issued_at)) || field(origen) || field(kid)
//   field(x) = 4-byte big-endian length || utf-8(x);  kid = hex(sha256(raw public key)[0:8])
// The server re-verifies everything; this module only has to emit exactly what it accepts.

const te = new TextEncoder();
const td = new TextDecoder("utf-8", { fatal: true });
const subtle = () => globalThis.crypto.subtle;

export const VERDICT_DOMAIN = "hofi-passport/liveness-verdict/v1";
export const ORIGINS = Object.freeze(["conductor", "motor"]);
// Python uses `fullmatch`; in JS `$` without the m flag already means "end of input".
export const NONCE_RE = /^[A-Za-z0-9_-]{16,128}$/;

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}

export function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function b64u(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function b64uDecode(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("not base64url");
  const bin = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function field(text) {
  const raw = te.encode(text);
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, raw.length);
  return concat(len, raw);
}

function signedBytes({ issued_at, kid, nonce, origen }) {
  return concat(te.encode(VERDICT_DOMAIN), field(nonce), field(String(issued_at)), field(origen), field(kid));
}

function canonicalPayload({ issued_at, kid, nonce, origen }) {
  // Literal key order = alphabetical order; every value is ASCII after validation.
  return JSON.stringify({ issued_at, kid, nonce, origen });
}

export async function kidOf(publicRaw) {
  return hex(new Uint8Array(await subtle().digest("SHA-256", publicRaw)).slice(0, 8));
}

/** True when this browser can generate and use Ed25519 keys. There is no fallback (ADR 0012). */
export async function ed25519Supported() {
  try {
    const pair = await subtle().generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
    const sig = await subtle().sign({ name: "Ed25519" }, pair.privateKey, te.encode("probe"));
    return await subtle().verify({ name: "Ed25519" }, pair.publicKey, sig, te.encode("probe"));
  } catch {
    return false;
  }
}

/** A fresh conductor key pair; the private half can sign but can never be exported. */
export async function newConductorKey() {
  const { privateKey, publicKey } = await subtle().generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
  const publicRaw = new Uint8Array(await subtle().exportKey("raw", publicKey));
  return { privateKey, publicKey, publicRaw, publicHex: hex(publicRaw), kid: await kidOf(publicRaw) };
}

/** Signs a verdict over `nonce`. Refuses what `verificar_veredicto` would reject. */
export async function signVerdict(conductor, { nonce, origen = "conductor", issuedAt = Math.floor(Date.now() / 1000) }) {
  if (typeof nonce !== "string" || !NONCE_RE.test(nonce)) throw new Error("invalid nonce: 16 to 128 urlsafe characters");
  if (!ORIGINS.includes(origen)) throw new Error("invalid origen");
  if (!Number.isSafeInteger(issuedAt)) throw new Error("invalid issued_at");
  const payload = { issued_at: issuedAt, kid: await kidOf(conductor.publicRaw), nonce, origen };
  const signature = new Uint8Array(await subtle().sign({ name: "Ed25519" }, conductor.privateKey, signedBytes(payload)));
  return `${b64u(te.encode(canonicalPayload(payload)))}.${b64u(signature)}`;
}

/**
 * The device's own check of a token against one public key: returns the payload, or null.
 * It checks the signature and the canonical spelling only. Age, nonce consumption and the
 * conductor registry are the server's job, so a non-null result here proves nothing to passport.
 */
export async function verifyVerdict(publicKey, token) {
  try {
    const [payloadText, signatureText, ...rest] = token.split(".");
    if (rest.length || !payloadText || !signatureText) return null;
    const payload = JSON.parse(td.decode(b64uDecode(payloadText)));
    const keys = Object.keys(payload).sort().join(",");
    if (keys !== "issued_at,kid,nonce,origen" || !Number.isSafeInteger(payload.issued_at)) return null;
    if (b64u(te.encode(canonicalPayload(payload))) !== payloadText) return null;
    const signature = b64uDecode(signatureText);
    if (b64u(signature) !== signatureText) return null;
    const ok = await subtle().verify({ name: "Ed25519" }, publicKey, signature, signedBytes(payload));
    return ok ? payload : null;
  } catch {
    return null;
  }
}

/**
 * A nonce for the device test only: 22 characters, while passport issues 43 (32 random bytes), so
 * a test verdict can never match a nonce that passport is waiting for.
 */
export function randomTestNonce() {
  return b64u(globalThis.crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * The only signer the device test page uses. It takes no nonce: a page that signs whatever is
 * pasted into it would, with a registered key, hand out verdicts the server accepts.
 */
export async function signTestVerdict(conductor) {
  const nonce = randomTestNonce();
  return { nonce, token: await signVerdict(conductor, { nonce }) };
}
