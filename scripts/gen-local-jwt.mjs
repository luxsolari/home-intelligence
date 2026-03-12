/**
 * gen-local-jwt.mjs
 *
 * Generates ES256-signed anon + service_role JWTs for the local Supabase dev stack.
 *
 * The newer Supabase CLI auto-generates an EC P-256 key and injects it into GoTrue
 * via GOTRUE_JWT_KEYS. GoTrue then rejects old HS256 JWTs. Run this script whenever
 * the local stack is reset and the EC key changes.
 *
 * Usage:
 *   node scripts/gen-local-jwt.mjs
 *
 * Then paste the output values into .env.local.
 *
 * To get the current EC key from the running stack:
 *   DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" \
 *     docker exec supabase_auth_v0-libro-gas-fin env | grep GOTRUE_JWT_KEYS
 */

import { webcrypto } from "crypto"
const { subtle } = webcrypto

// ── Update these values from GOTRUE_JWT_KEYS when the stack is reset ──────────
const jwk = {
  kty: "EC",
  crv: "P-256",
  kid: "b81269f1-21d8-4f2e-b719-c2240a840d90",
  d: "dIhR8wywJlqlua4y_yMq2SLhlFXDZJBCvFrY1DCHyVU",
  x: "M5Sjqn5zwC9Kl1zVfUUGvv9boQjCGd45G8sdopBExB4",
  y: "P6IXMvA2WYXSHSOMTBH2jsw_9rrzGy89FjPf6oOsIxQ",
}
// ─────────────────────────────────────────────────────────────────────────────

const key = await subtle.importKey(
  "jwk",
  jwk,
  { name: "ECDSA", namedCurve: "P-256" },
  false,
  ["sign"]
)

async function makeJWT(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "ES256", typ: "JWT", kid: jwk.kid })).toString("base64url")
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const input = `${header}.${body}`
  const sig = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, Buffer.from(input))
  return `${input}.${Buffer.from(sig).toString("base64url")}`
}

const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600 // 10 years

const anonJWT    = await makeJWT({ iss: "supabase-demo", role: "anon",         exp })
const serviceJWT = await makeJWT({ iss: "supabase-demo", role: "service_role", exp })

console.log("# Paste these into .env.local:")
console.log(`NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonJWT}`)
console.log(`SUPABASE_SERVICE_ROLE_KEY=${serviceJWT}`)
