import { Hono } from "hono";
import { sendEmailViaSes } from "./ses";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SITE_URL?: string;
  BASE_PATH?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_REGION?: string;
  MAIL_FROM_EMAIL?: string;
  MAIL_FROM_NAME?: string;
}

const BASE = "/grazing/app";
export const SHARED_LANDOWNER_COOKIE = "ftf_landowner_session";
const SESSION_DAYS = 90;
const SESSION_MAX_AGE = SESSION_DAYS * 86400;

const app = new Hono<{ Bindings: Env }>();

// ── CRYPTO & AUTH HELPERS (100% compatible with Canopy & Rainforest Regen!) ──
function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return toHex(digest);
}

/** Matches Canopy permaculture-app PBKDF2-SHA256 (100k iterations, UTF-8 hex salt, 256-bit key). */
async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return toHex(bits);
}

function extractCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function buildSharedCookie(token: string, isHttps: boolean): string {
  const attrs = [
    `${SHARED_LANDOWNER_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

function buildClearCookie(isHttps: boolean): string {
  const attrs = [`${SHARED_LANDOWNER_COOKIE}=`, "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax"];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

let schemaReady = false;
async function ensureSchema(db: D1Database) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS grazing_farms (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, pic TEXT NOT NULL DEFAULT '', lpa_number TEXT NOT NULL DEFAULT '', lot_dp TEXT NOT NULL DEFAULT '', lga TEXT NOT NULL DEFAULT 'Lismore City', address TEXT NOT NULL DEFAULT '', center_lat REAL NOT NULL DEFAULT -28.765, center_lng REAL NOT NULL DEFAULT 153.285, data_json TEXT NOT NULL, updated_at TEXT NOT NULL, created_at TEXT NOT NULL)`),
  ]);
  schemaReady = true;
}

function getSessionToken(req: Request): string | null {
  const auth = req.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return extractCookie(req.headers.get("cookie"), SHARED_LANDOWNER_COOKIE);
}

async function requireUser(req: Request, db: D1Database): Promise<{ id: string; email: string; name: string; token: string } | null> {
  const token = getSessionToken(req);
  if (!token) return null;
  await ensureSchema(db);
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.name, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? LIMIT 1`,
    )
    .bind(tokenHash)
    .first<{ id: string; email: string; name: string; expires_at: string }>();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, token };
}

async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_MAX_AGE * 1000);
  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(tokenHash, userId, expires.toISOString(), now.toISOString())
    .run();
  return token;
}

app.onError((err, c) => {
  const msg = err instanceof Error ? err.message : String(err);
  if (c.req.path.includes("/api/")) return c.json({ error: msg || "Server error" }, 500);
  return c.text(`Error: ${msg}`, 500);
});

app.use("*", async (c, next) => {
  await next();
  const url = new URL(c.req.url);
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  if (url.protocol === "https:") c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
});

// ── HEALTH ───────────────────────────────────────────────────────────────────
app.get(`${BASE}/api/health`, (c) =>
  c.json({ ok: true, app: "fieldtoforest-grazing", basePath: BASE, dbBound: Boolean(c.env.DB) }),
);

// ── UNIFIED LANDOWNER AUTH ROUTES ────────────────────────────────────────────
app.get(`${BASE}/api/auth/me`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ authenticated: false, user: null }, 200);
  return c.json({
    authenticated: true,
    token: user.token,
    user: { id: user.id, email: user.email, name: user.name },
  });
});

app.post(`${BASE}/api/auth/register`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { email?: string; password?: string; name?: string };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  const name = (body.name || "").trim() || email.split("@")[0] || "Landowner";

  if (!email || !email.includes("@")) return c.json({ error: "Please enter a valid email address." }, 400);
  if (password.length < 6) return c.json({ error: "Password must be at least 6 characters." }, 400);

  const exists = await c.env.DB.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").bind(email).first();
  if (exists) {
    return c.json({ error: "An account with this email already exists (including Canopy & Rainforest Regen accounts). Try signing in instead!" }, 409);
  }

  const userId = `usr_${randomHex(10)}`;
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  const now = new Date().toISOString();

  await c.env.DB.prepare("INSERT INTO users (id, email, name, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(userId, email, name, hash, salt, now)
    .run();

  const token = await createSession(c.env.DB, userId);
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildSharedCookie(token, isHttps));
  return c.json({ token, user: { id: userId, email, name } });
});

app.post(`${BASE}/api/auth/login`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email || !password) return c.json({ error: "Email and password are required." }, 400);

  const user = await c.env.DB.prepare("SELECT id, email, name, password_hash, salt FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<{ id: string; email: string; name: string; password_hash: string; salt: string }>();
  if (!user) return c.json({ error: "Incorrect email or password." }, 401);

  const candidate = await hashPassword(password, user.salt);
  if (candidate !== user.password_hash) return c.json({ error: "Incorrect email or password." }, 401);

  const token = await createSession(c.env.DB, user.id);
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildSharedCookie(token, isHttps));
  return c.json({ token, user: { id: user.id, email: user.email, name: user.name } });
});

app.post(`${BASE}/api/auth/logout`, async (c) => {
  const token = getSessionToken(c.req.raw);
  if (token && c.env.DB) {
    const tokenHash = await sha256Hex(token);
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run().catch(() => {});
  }
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildClearCookie(isHttps));
  return c.json({ ok: true });
});

app.post(`${BASE}/api/auth/forgot`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { email?: string };
  const email = (body.email || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return c.json({ error: "Please enter a valid email address." }, 400);
  if (!c.env.AWS_ACCESS_KEY_ID || !c.env.AWS_SECRET_ACCESS_KEY) {
    return c.json({ error: "Password reset email is not configured on this Worker yet." }, 503);
  }

  const genericOk = {
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent (valid for 60 minutes).",
  };
  const user = await c.env.DB.prepare("SELECT id, email, name FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<{ id: string; email: string; name: string }>();
  if (!user) return c.json(genericOk);

  const token = randomHex(24);
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();

  await c.env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)")
    .bind(tokenHash, user.id, expiresAt, now)
    .run();

  const origin = (c.env.SITE_URL || "https://fieldtoforestfarm.com.au").replace(/\/+$/, "");
  const resetUrl = `${origin}${BASE}?reset=${encodeURIComponent(token)}`;
  const fromEmail = c.env.MAIL_FROM_EMAIL || "hello@fieldtoforestfarm.com.au";
  const fromName = c.env.MAIL_FROM_NAME || "Field to Forest Farm";

  await sendEmailViaSes(
    {
      accessKeyId: c.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: c.env.AWS_SECRET_ACCESS_KEY,
      region: c.env.AWS_REGION || "ap-southeast-2",
    },
    {
      fromEmail,
      fromName,
      toEmail: user.email,
      replyTo: fromEmail,
      subject: "Reset your Field to Forest Landowner Account password",
      text: `Hi ${user.name || "there"},\n\nClick below to reset your Field to Forest Landowner Account password (works across Grazing & LPA OS, Canopy & Big Scrub Regen):\n${resetUrl}\n\nExpires in 60 minutes.\n— Field to Forest Farm`,
      html: `<div style="font-family:Georgia,serif;max-width:560px;background:#fbf8f2;padding:28px;border-radius:16px;color:#22211d;"><h2 style="color:#1f3a2e;margin-top:0;">Reset your Field to Forest password</h2><p style="font-family:Arial,sans-serif;font-size:15px;">Hi ${user.name || "there"}, click below to choose a new password for your unified Field to Forest Landowner Account (Grazing &amp; LPA OS, Canopy &amp; Rainforest Regen):</p><p style="margin:22px 0;"><a href="${resetUrl}" style="display:inline-block;background:#1f3a2e;color:#fbf8f2;padding:12px 22px;border-radius:999px;text-decoration:none;font-family:Arial,sans-serif;font-weight:600;">Choose New Password →</a></p><p style="font-family:Arial,sans-serif;font-size:12px;color:#6e6a60;">Expires in 60 minutes. Link: ${resetUrl}</p></div>`,
    },
  );
  return c.json(genericOk);
});

app.post(`${BASE}/api/auth/reset`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { token?: string; password?: string };
  const token = (body.token || "").trim();
  const password = body.password || "";
  if (!token || password.length < 6) return c.json({ error: "Valid reset link and 6+ char password required." }, 400);

  const tokenHash = await sha256Hex(token);
  const row = await c.env.DB.prepare("SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ? LIMIT 1")
    .bind(tokenHash)
    .first<{ user_id: string; expires_at: string; used_at: string | null }>();
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    return c.json({ error: "This password reset link is invalid or has expired." }, 400);
  }

  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  const now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?").bind(hash, salt, row.user_id),
    c.env.DB.prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ?").bind(now, tokenHash),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
  ]);

  const user = await c.env.DB.prepare("SELECT id, email, name FROM users WHERE id = ? LIMIT 1")
    .bind(row.user_id)
    .first<{ id: string; email: string; name: string }>();
  if (!user) return c.json({ error: "Account not found." }, 404);

  const sessionToken = await createSession(c.env.DB, user.id);
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildSharedCookie(sessionToken, isHttps));
  return c.json({ token: sessionToken, user });
});

// ── GRAZING & LPA FARMS CLOUD SYNC ───────────────────────────────────────────
app.get(`${BASE}/api/farms`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);

  const { results } = await c.env.DB.prepare(
    "SELECT id, name, pic, lpa_number, lot_dp, lga, address, center_lat, center_lng, data_json, updated_at, created_at FROM grazing_farms WHERE user_id = ? ORDER BY updated_at DESC",
  )
    .bind(user.id)
    .all<{
      id: string;
      name: string;
      pic: string;
      lpa_number: string;
      lot_dp: string;
      lga: string;
      address: string;
      center_lat: number;
      center_lng: number;
      data_json: string;
      updated_at: string;
      created_at: string;
    }>();

  const farms = results.map((r) => {
    try {
      return JSON.parse(r.data_json);
    } catch {
      return {
        id: r.id,
        name: r.name,
        pic: r.pic,
        lpaNumber: r.lpa_number,
        lotDp: r.lot_dp,
        lga: r.lga,
        address: r.address,
        ownerName: user.name,
        centerLat: r.center_lat,
        centerLng: r.center_lng,
        updatedAt: r.updated_at,
      };
    }
  });
  return c.json({ farms });
});

app.put(`${BASE}/api/farms/:id`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);

  const id = c.req.param("id");
  const farm = (await c.req.json()) as {
    name?: string;
    pic?: string;
    lpaNumber?: string;
    lotDp?: string;
    lga?: string;
    address?: string;
    centerLat?: number;
    centerLng?: number;
  };
  const now = new Date().toISOString();
  const fullJson = JSON.stringify({ ...farm, id, updatedAt: now });

  const existing = await c.env.DB.prepare("SELECT user_id FROM grazing_farms WHERE id = ? LIMIT 1")
    .bind(id)
    .first<{ user_id: string }>();
  if (existing && existing.user_id !== user.id) {
    return c.json({ error: "Forbidden" }, 403);
  }

  await c.env.DB.prepare(
    `INSERT INTO grazing_farms (id, user_id, name, pic, lpa_number, lot_dp, lga, address, center_lat, center_lng, data_json, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       pic = excluded.pic,
       lpa_number = excluded.lpa_number,
       lot_dp = excluded.lot_dp,
       lga = excluded.lga,
       address = excluded.address,
       center_lat = excluded.center_lat,
       center_lng = excluded.center_lng,
       data_json = excluded.data_json,
       updated_at = excluded.updated_at`,
  )
    .bind(
      id,
      user.id,
      String(farm.name || "My Grazing Property").slice(0, 120),
      String(farm.pic || "").toUpperCase().slice(0, 20),
      String(farm.lpaNumber || "").slice(0, 40),
      String(farm.lotDp || "").slice(0, 60),
      String(farm.lga || "Lismore City").slice(0, 80),
      String(farm.address || "").slice(0, 180),
      Number(farm.centerLat || -28.765),
      Number(farm.centerLng || 153.285),
      fullJson,
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id, updatedAt: now });
});

app.delete(`${BASE}/api/farms/:id`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);
  await c.env.DB.prepare("DELETE FROM grazing_farms WHERE id = ? AND user_id = ?").bind(c.req.param("id"), user.id).run();
  return c.json({ ok: true });
});

// ── FREE NSW SPATIAL SERVICES LOT/DP & SATELLITE TILE PROXY ──────────────────
app.get(`${BASE}/api/spatial/lot`, async (c) => {
  const q = (c.req.query("q") || "").trim().toUpperCase();
  const m = q.match(/(?:LOT\s*)?(\d+)(?:\s*\/\s*(?:SEC\s*)?([A-Z0-9]+))?\s*(?:\/|\s+)?(DP|SP)\s*(\d+)/i);
  if (!m) {
    return c.json({ error: "Enter a NSW Lot/DP like 'Lot 12 DP 755684' or '12/DP755684'." }, 400);
  }
  const lot = m[1];
  const planType = m[3].toUpperCase();
  const planNum = m[4];
  const lotIdString = `${lot}//${planType}${planNum}`;

  const url =
    "https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Cadastre/MapServer/9/query?" +
    new URLSearchParams({
      where: `lotidstring='${lotIdString}' OR (lotnumber='${lot}' AND planlabel='${planType}${planNum}')`,
      outFields: "lotidstring,lotnumber,planlabel,cadid",
      outSR: "4326",
      f: "json",
    }).toString();

  const res = await fetch(url);
  if (!res.ok) return c.json({ error: "NSW Cadastre service temporarily unavailable." }, 502);
  const data = (await res.json()) as {
    features?: Array<{
      attributes?: { lotidstring?: string; lotnumber?: string; planlabel?: string };
      geometry?: { rings?: number[][][] };
    }>;
  };
  const feat = data.features?.[0];
  const rings = feat?.geometry?.rings?.[0];
  if (!rings || rings.length < 3) {
    return c.json({ error: `Parcel ${lot}/${planType}${planNum} not found in NSW Cadastre.` }, 404);
  }
  const coords = rings.map(([lng, lat]) => [lat, lng] as [number, number]);
  const avgLat = coords.reduce((a, p) => a + p[0], 0) / coords.length;
  const avgLng = coords.reduce((a, p) => a + p[1], 0) / coords.length;
  return c.json({
    ok: true,
    lotDp: `Lot ${lot} ${planType}${planNum}`,
    center: [Number(avgLat.toFixed(6)), Number(avgLng.toFixed(6))],
    polygon: coords,
  });
});

// Same-origin Esri World Imagery tile proxy for crisp CORS-safe LPA Audit Binder PDF maps
app.get(`${BASE}/api/map-tile/:z/:x/:y`, async (c) => {
  const z = Number(c.req.param("z"));
  const x = Number(c.req.param("x"));
  const y = Number(c.req.param("y"));
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 1 || z > 19 || x < 0 || y < 0) {
    return c.text("Invalid tile coordinates", 400);
  }
  const upstream = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  const resp = await fetch(upstream, {
    headers: { "User-Agent": "FieldToForestFarm-GrazingLPA/1.0" },
    cf: { cacheTtl: 86400, cacheEverything: true } as RequestInitCfProperties,
  });
  if (!resp.ok) return c.text("Tile unavailable", 502);
  return new Response(resp.body, {
    status: 200,
    headers: {
      "Content-Type": resp.headers.get("Content-Type") || "image/jpeg",
      "Cache-Control": "public, max-age=86400",
    },
  });
});

// ── STATIC SPA SERVING AT /grazing/app* ──────────────────────────────────────
app.get("/", (c) => c.redirect(`${BASE}/`, 302));

app.all("*", async (c) => {
  const url = new URL(c.req.url);
  let assetPath = url.pathname;
  if (assetPath === BASE || assetPath === `${BASE}/`) {
    assetPath = "/";
  } else if (assetPath.startsWith(`${BASE}/`)) {
    assetPath = assetPath.slice(BASE.length) || "/";
  }
  const assetUrl = new URL(assetPath + url.search, url.origin);
  let res = await c.env.ASSETS.fetch(new Request(assetUrl.toString(), c.req.raw));
  if (res.status === 404 && !assetPath.includes(".")) {
    res = await c.env.ASSETS.fetch(new Request(new URL("/", url.origin).toString(), c.req.raw));
  }
  return res;
});

export default app;
