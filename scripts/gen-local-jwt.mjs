/**
 * gen-local-jwt.mjs
 *
 * Generates ES256-signed publishable + secret JWTs for the local Supabase dev stack.
 *
 * ── When do I need this? ─────────────────────────────────────────────────────
 * Usually you don't. As of Supabase CLI v2.116.0 the local stack sets
 * GOTRUE_JWT_VALIDMETHODS=HS256,RS256,ES256, so both the HS256 JWTs and the
 * opaque sb_publishable_/sb_secret_ keys from `supabase status -o env` work
 * directly. Prefer those.
 *
 * Reach for this script only if GoTrue starts rejecting your keys with
 * "signing method HS256 is invalid" — i.e. a CLI version that drops HS256 from
 * GOTRUE_JWT_VALIDMETHODS. See docs/10-troubleshooting.md.
 *
 * ── Usage ────────────────────────────────────────────────────────────────────
 *   node scripts/gen-local-jwt.mjs
 *
 * Then paste the output into .env.local and restart the dev server.
 *
 * ── Keeping the JWK in sync ──────────────────────────────────────────────────
 * The values below are the EC P-256 key the CLI injects into GoTrue. It has
 * been stable across `supabase db reset` runs and across machines, so this
 * normally needs no maintenance. If GoTrue ever rejects the generated tokens,
 * re-read the live key and compare:
 *
 *   # podman (Linux)
 *   DOCKER_HOST="unix:///run/user/$(id -u)/podman/podman.sock" \
 *     podman exec supabase_auth_home-intelligence env | grep GOTRUE_JWT_KEYS
 *
 *   # Docker Desktop
 *   docker exec supabase_auth_home-intelligence env | grep GOTRUE_JWT_KEYS
 *
 *   # Colima (macOS)
 *   DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" \
 *     docker exec supabase_auth_home-intelligence env | grep GOTRUE_JWT_KEYS
 */

import { webcrypto } from "crypto"
const { subtle } = webcrypto

// ── Update these only if the live GOTRUE_JWT_KEYS no longer matches ──────────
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

// NOTE: these variable names must match what the code actually reads
// (lib/supabase/{client,server,admin,proxy}.ts) — NOT the ANON_KEY /
// SERVICE_ROLE_KEY names used in Supabase's own docs. Getting this wrong
// constructs the client with `undefined` and fails confusingly at runtime.
console.log("# Paste these into .env.local:")
console.log(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${anonJWT}`)
console.log(`SUPABASE_SECRET_KEY=${serviceJWT}`)
