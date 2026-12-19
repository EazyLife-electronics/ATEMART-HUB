/**
 * ÀtẹMart ImageKit upload-auth Worker
 * Deploy this file to https://atemart-media.damzyeazy.workers.dev
 *
 * Required Worker settings:
 *   Secret: IMAGEKIT_PRIVATE_KEY
 *   Variable: IMAGEKIT_PUBLIC_KEY
 *
 * Only verified Firebase users with adminAccess/{uid} role=admin,status=approved
 * can obtain short-lived ImageKit upload credentials.
 */
const PROJECT_ID = "atemart-hub";
const ALLOWED_ORIGINS = new Set([
  "https://raw.githack.com",
  "https://eazylife-electronics.github.io"
]);
const encoder = new TextEncoder();

function cors(origin) {
  if (!ALLOWED_ORIGINS.has(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}
function decodeJwtPayload(token) {
  const part = token.split(".")[1];
  if (!part) throw new Error("Invalid token");
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="));
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function isApprovedAdmin(idToken) {
  const claims = decodeJwtPayload(idToken);
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== PROJECT_ID ||
      claims.iss !== "https://securetoken.google.com/" + PROJECT_ID ||
      !claims.sub || claims.sub.length > 128 ||
      claims.exp <= now || claims.iat > now ||
      claims.email_verified !== true) return false;

  // Firestore validates the Firebase ID token cryptographically and applies
  // the existing rule allowing a signed-in user to read only their own record.
  const uid = encodeURIComponent(claims.sub);
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/adminAccess/${uid}`;
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + idToken }
  });
  if (!response.ok) return false;
  const record = await response.json();
  return record.fields?.role?.stringValue === "admin" &&
         record.fields?.status?.stringValue === "approved";
}
async function signUpload(privateKey) {
  const token = crypto.randomUUID();
  const expire = Math.floor(Date.now() / 1000) + 300;
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(privateKey),
    { name: "HMAC", hash: "SHA-1" }, false, ["sign"]
  );
  const signatureBytes = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(token + expire))
  );
  const signature = Array.from(signatureBytes, b => b.toString(16).padStart(2, "0")).join("");
  return { token, expire, signature };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      if (!ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
      return new Response(null, { status: 204, headers: cors(origin) });
    }
    if (request.method !== "POST" || new URL(request.url).pathname !== "/auth") {
      return json({ error: "Not found" }, 404, origin);
    }
    if (!ALLOWED_ORIGINS.has(origin)) return json({ error: "Origin not allowed" }, 403, origin);
    if (!env.IMAGEKIT_PRIVATE_KEY || !env.IMAGEKIT_PUBLIC_KEY) {
      return json({ error: "ImageKit Worker settings are incomplete." }, 500, origin);
    }
    const auth = request.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Sign in as an approved admin." }, 401, origin);
    try {
      const ok = await isApprovedAdmin(auth.slice(7));
      if (!ok) return json({ error: "This account is not an approved, verified ÀtẹMart admin." }, 403, origin);
      const signed = await signUpload(env.IMAGEKIT_PRIVATE_KEY);
      return json({ ...signed, publicKey: env.IMAGEKIT_PUBLIC_KEY }, 200, origin);
    } catch (error) {
      return json({ error: "Could not verify admin access. Please sign in again and retry." }, 401, origin);
    }
  }
};
