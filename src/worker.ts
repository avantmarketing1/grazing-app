import { Hono } from "hono";
import { sendEmailViaSes } from "./ses";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  CANOPY_AUTH?: Fetcher;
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

function constantTimeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

type AccessTier = "big_scrub_free" | "grandfathered_free" | "admin_override" | "active_sub" | "trial" | "expired";

interface UserEntitlement {
  allowed: boolean;
  tier: AccessTier;
  label: string;
  emailVerified: boolean;
  onboardingComplete: boolean;
  isBigScrubFree: boolean;
  distanceKm: number | null;
  trialDaysLeft: number | null;
  trialEndsAt: string | null;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  canManageBilling: boolean;
}

interface LandownerPropertySeed {
  address: string;
  lat: number | null;
  lng: number | null;
  lotDp: string;
  boundaryRings: Array<Array<[number, number]>>;
  mappedCreeks: Array<{ name: string; perenniality: string; coords: Array<[number, number]> }>;
}

function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
    db.prepare(`CREATE TABLE IF NOT EXISTS grazing_farms (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, pic TEXT NOT NULL DEFAULT '', lpa_number TEXT NOT NULL DEFAULT '', lot_dp TEXT NOT NULL DEFAULT '', lga TEXT NOT NULL DEFAULT 'Lismore City', address TEXT NOT NULL DEFAULT '', center_lat REAL NOT NULL DEFAULT -28.765, center_lng REAL NOT NULL DEFAULT 153.285, gate_token TEXT NOT NULL DEFAULT '', data_json TEXT NOT NULL, updated_at TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS gate_visitors (id TEXT PRIMARY KEY, farm_id TEXT NOT NULL, date TEXT NOT NULL, visitor_name TEXT NOT NULL, company TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', vehicle_rego TEXT NOT NULL DEFAULT '', purpose TEXT NOT NULL DEFAULT '', visited_other_livestock INTEGER NOT NULL DEFAULT 0, washdown_verified INTEGER NOT NULL DEFAULT 1, areas_accessed TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS landowner_profiles (
        user_id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL DEFAULT '',
        email_verified_at TEXT,
        onboarding_completed_at TEXT,
        address TEXT NOT NULL DEFAULT '',
        lat REAL,
        lng REAL,
        lot_dp TEXT NOT NULL DEFAULT '',
        boundary_rings_json TEXT NOT NULL DEFAULT '[]',
        mapped_creeks_json TEXT NOT NULL DEFAULT '[]',
        area_ha REAL NOT NULL DEFAULT 0,
        distance_big_scrub_km REAL,
        access_tier TEXT NOT NULL DEFAULT 'trial',
        trial_starts_at TEXT,
        trial_ends_at TEXT,
        stripe_customer_id TEXT NOT NULL DEFAULT '',
        stripe_subscription_id TEXT NOT NULL DEFAULT '',
        subscription_status TEXT NOT NULL DEFAULT 'none',
        current_period_end TEXT,
        admin_note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ),
  ]);
  // Safely add gate_token column if upgrading an existing grazing_farms table
  try {
    await db.prepare("ALTER TABLE grazing_farms ADD COLUMN gate_token TEXT NOT NULL DEFAULT ''").run();
  } catch {
    /* column already exists */
  }
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS auth_rate_limits (
        bucket_key TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL DEFAULT 0,
        reset_at INTEGER NOT NULL
      )`,
    )
    .run();
  schemaReady = true;
}

function getClientIp(req: Request): string {
  return req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown";
}

async function checkPersistentRateLimit(
  db: D1Database,
  bucketKey: string,
  maxAttempts: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const row = await db
    .prepare("SELECT attempts, reset_at FROM auth_rate_limits WHERE bucket_key = ?")
    .bind(bucketKey)
    .first<{ attempts: number; reset_at: number }>();
  if (!row || row.reset_at <= now) {
    await db
      .prepare(
        `INSERT INTO auth_rate_limits (bucket_key, attempts, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET attempts = 1, reset_at = excluded.reset_at`,
      )
      .bind(bucketKey, now + windowMs)
      .run();
    return { allowed: true, retryAfterSec: 0 };
  }
  if (row.attempts >= maxAttempts) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((row.reset_at - now) / 1000)) };
  }
  await db.prepare("UPDATE auth_rate_limits SET attempts = attempts + 1 WHERE bucket_key = ?").bind(bucketKey).run();
  return { allowed: true, retryAfterSec: 0 };
}

function getSessionToken(req: Request): string | null {
  const cookieToken = extractCookie(req.headers.get("cookie"), SHARED_LANDOWNER_COOKIE);
  if (cookieToken) return cookieToken;
  const auth = req.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return null;
}

function getAllSessionTokens(req: Request): string[] {
  const tokens = new Set<string>();
  const cookieToken = extractCookie(req.headers.get("cookie"), SHARED_LANDOWNER_COOKIE);
  if (cookieToken) tokens.add(cookieToken);
  const auth = req.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) tokens.add(t);
  }
  return Array.from(tokens);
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
  c.json({
    ok: true,
    app: "fieldtoforest-grazing",
    basePath: BASE,
    dbBound: Boolean(c.env.DB),
    sesConfigured: Boolean((c.env.AWS_ACCESS_KEY_ID && c.env.AWS_SECRET_ACCESS_KEY) || c.env.CANOPY_AUTH),
  }),
);

async function getUserEntitlementAndProperty(
  db: D1Database,
  userId: string,
  name = "",
): Promise<{ entitlement: UserEntitlement; property: LandownerPropertySeed | null }> {
  await ensureSchema(db);
  const p = await db
    .prepare(
      `SELECT user_id, first_name, email_verified_at, onboarding_completed_at, address, lat, lng, lot_dp,
              boundary_rings_json, mapped_creeks_json, distance_big_scrub_km, access_tier, trial_ends_at,
              stripe_customer_id, subscription_status, current_period_end
       FROM landowner_profiles WHERE user_id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<{
      user_id: string;
      first_name: string;
      email_verified_at: string | null;
      onboarding_completed_at: string | null;
      address: string;
      lat: number | null;
      lng: number | null;
      lot_dp: string;
      boundary_rings_json: string;
      mapped_creeks_json: string;
      distance_big_scrub_km: number | null;
      access_tier: AccessTier;
      trial_ends_at: string | null;
      stripe_customer_id: string;
      subscription_status: string;
      current_period_end: string | null;
    }>();

  if (!p) {
    return {
      entitlement: {
        allowed: false,
        tier: "trial",
        label: "Complete Setup at fieldtoforestfarm.com.au",
        emailVerified: false,
        onboardingComplete: false,
        isBigScrubFree: false,
        distanceKm: null,
        trialDaysLeft: null,
        trialEndsAt: null,
        subscriptionStatus: "none",
        currentPeriodEnd: null,
        canManageBilling: false,
      },
      property: null,
    };
  }

  let boundaryRings: Array<Array<[number, number]>> = [];
  let mappedCreeks: Array<{ name: string; perenniality: string; coords: Array<[number, number]> }> = [];
  try {
    const parsed = JSON.parse(p.boundary_rings_json || "[]");
    if (Array.isArray(parsed)) boundaryRings = parsed;
  } catch {
    /* ignore */
  }
  try {
    const parsed = JSON.parse(p.mapped_creeks_json || "[]");
    if (Array.isArray(parsed)) mappedCreeks = parsed;
  } catch {
    /* ignore */
  }

  const property: LandownerPropertySeed | null =
    p.lat != null && p.lng != null
      ? {
          address: p.address || "",
          lat: p.lat,
          lng: p.lng,
          lotDp: p.lot_dp || "",
          boundaryRings,
          mappedCreeks,
        }
      : null;

  const emailVerified = Boolean(p.email_verified_at);
  const onboardingComplete = Boolean(p.onboarding_completed_at);
  const distanceKm = typeof p.distance_big_scrub_km === "number" ? Number(p.distance_big_scrub_km.toFixed(1)) : null;
  const canManageBilling = Boolean(p.stripe_customer_id);

  if (p.access_tier === "big_scrub_free" || p.access_tier === "grandfathered_free" || p.access_tier === "admin_override") {
    return {
      entitlement: {
        allowed: emailVerified && onboardingComplete,
        tier: p.access_tier,
        label:
          p.access_tier === "big_scrub_free"
            ? "Northern Rivers NSW · Free Access"
            : p.access_tier === "grandfathered_free"
              ? "Founding Member · Free Access"
              : "Complimentary Access",
        emailVerified,
        onboardingComplete,
        isBigScrubFree: p.access_tier === "big_scrub_free",
        distanceKm,
        trialDaysLeft: null,
        trialEndsAt: null,
        subscriptionStatus: p.subscription_status || "none",
        currentPeriodEnd: p.current_period_end,
        canManageBilling,
      },
      property,
    };
  }

  if (p.access_tier === "active_sub" || p.subscription_status === "active" || p.subscription_status === "trialing_paid") {
    return {
      entitlement: {
        allowed: emailVerified && onboardingComplete,
        tier: "active_sub",
        label: "Active Subscription ($20/mo)",
        emailVerified,
        onboardingComplete,
        isBigScrubFree: false,
        distanceKm,
        trialDaysLeft: null,
        trialEndsAt: p.trial_ends_at,
        subscriptionStatus: p.subscription_status || "active",
        currentPeriodEnd: p.current_period_end,
        canManageBilling: true,
      },
      property,
    };
  }

  if (p.access_tier === "trial" && p.trial_ends_at) {
    const msLeft = new Date(p.trial_ends_at).getTime() - Date.now();
    if (msLeft > 0) {
      const daysLeft = Math.max(1, Math.ceil(msLeft / 86_400_000));
      return {
        entitlement: {
          allowed: emailVerified && onboardingComplete,
          tier: "trial",
          label: `Free Trial (${daysLeft}d left)`,
          emailVerified,
          onboardingComplete,
          isBigScrubFree: false,
          distanceKm,
          trialDaysLeft: daysLeft,
          trialEndsAt: p.trial_ends_at,
          subscriptionStatus: p.subscription_status || "trialing",
          currentPeriodEnd: p.current_period_end,
          canManageBilling,
        },
        property,
      };
    }
  }

  return {
    entitlement: {
      allowed: false,
      tier: "expired",
      label: "Trial Ended · Subscribe ($20/mo)",
      emailVerified,
      onboardingComplete,
      isBigScrubFree: false,
      distanceKm,
      trialDaysLeft: 0,
      trialEndsAt: p.trial_ends_at,
      subscriptionStatus: p.subscription_status || "none",
      currentPeriodEnd: p.current_period_end,
      canManageBilling,
    },
    property,
  };
}

// ── UNIFIED LANDOWNER AUTH ROUTES ────────────────────────────────────────────
app.get(`${BASE}/api/auth/me`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ authenticated: false, user: null, entitlement: null, property: null }, 200);
  const { entitlement, property } = await getUserEntitlementAndProperty(c.env.DB, user.id, user.name);
  return c.json({
    authenticated: true,
    token: user.token,
    user: { id: user.id, email: user.email, name: user.name },
    entitlement,
    property,
  });
});

app.post(`${BASE}/api/auth/register`, async (c) => {
  return c.json(
    {
      error: "New accounts are created on fieldtoforestfarm.com.au/signup so we can verify your email and set up your property.",
      signupUrl: "/signup?next=/grazing/app",
    },
    403,
  );
});

app.post(`${BASE}/api/auth/login`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email || !password) return c.json({ error: "Email and password are required." }, 400);

  const rl = await checkPersistentRateLimit(c.env.DB, `grazing_login:${getClientIp(c.req.raw)}:${email}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: `Too many sign-in attempts. Please wait ${rl.retryAfterSec}s.` }, 429);
  }

  const user = await c.env.DB.prepare("SELECT id, email, name, password_hash, salt FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<{ id: string; email: string; name: string; password_hash: string; salt: string }>();
  if (!user) return c.json({ error: "Incorrect email or password." }, 401);

  const candidate = await hashPassword(password, user.salt);
  if (!constantTimeEqualHex(candidate, user.password_hash)) return c.json({ error: "Incorrect email or password." }, 401);

  const token = await createSession(c.env.DB, user.id);
  const { entitlement, property } = await getUserEntitlementAndProperty(c.env.DB, user.id, user.name);
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildSharedCookie(token, isHttps));
  return c.json({ token, user: { id: user.id, email: user.email, name: user.name }, entitlement, property });
});

app.post(`${BASE}/api/auth/logout`, async (c) => {
  const tokens = getAllSessionTokens(c.req.raw);
  if (tokens.length > 0 && c.env.DB) {
    for (const token of tokens) {
      const tokenHash = await sha256Hex(token);
      await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run().catch(() => {});
    }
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
  const rl = await checkPersistentRateLimit(c.env.DB, `grazing_forgot:${getClientIp(c.req.raw)}:${email}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Too many reset requests. Please wait a few minutes and try again." }, 429);
  }
  if (!c.env.AWS_ACCESS_KEY_ID || !c.env.AWS_SECRET_ACCESS_KEY) {
    // Delegate seamlessly via Cloudflare Service Binding to Canopy's SES password-reset handler (same DB & user account)
    try {
      const origin = (c.env.SITE_URL || "https://fieldtoforestfarm.com.au").replace(/\/+$/, "");
      const req = new Request(`${origin}/permaculture/app/api/auth/forgot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const proxyRes = c.env.CANOPY_AUTH ? await c.env.CANOPY_AUTH.fetch(req) : await fetch(req);
      const proxyData = (await proxyRes.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (proxyRes.ok) {
        return c.json({
          ok: true,
          message:
            proxyData.message ||
            "If an account exists for that email, a password reset link has been sent (works across Grazing, Canopy & Regen).",
        });
      }
    } catch {
      /* fall through to 503 */
    }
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

// ── GRAZING & LPA FARMS CLOUD SYNC (+ MERGED QR GATE VISITORS) ───────────────
app.get(`${BASE}/api/farms`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);

  const { results } = await c.env.DB.prepare(
    "SELECT id, name, pic, lpa_number, lot_dp, lga, address, center_lat, center_lng, gate_token, data_json, updated_at, created_at FROM grazing_farms WHERE user_id = ? ORDER BY updated_at DESC",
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
      gate_token: string;
      data_json: string;
      updated_at: string;
      created_at: string;
    }>();

  const farms = [];
  for (const r of results) {
    let gateToken = r.gate_token;
    if (!gateToken) {
      gateToken = `gt_${randomHex(10)}`;
      await c.env.DB.prepare("UPDATE grazing_farms SET gate_token = ? WHERE id = ?").bind(gateToken, r.id).run().catch(() => {});
    }

    const { results: qrRows } = await c.env.DB.prepare(
      "SELECT id, date, visitor_name, company, phone, vehicle_rego, purpose, visited_other_livestock, washdown_verified, areas_accessed FROM gate_visitors WHERE farm_id = ? ORDER BY created_at DESC LIMIT 200",
    )
      .bind(r.id)
      .all<{
        id: string;
        date: string;
        visitor_name: string;
        company: string;
        phone: string;
        vehicle_rego: string;
        purpose: string;
        visited_other_livestock: number;
        washdown_verified: number;
        areas_accessed: string;
      }>();

    const qrVisitors = qrRows.map((gv) => ({
      id: gv.id,
      date: gv.date,
      visitorName: gv.visitor_name,
      company: gv.company,
      phone: gv.phone,
      vehicleRego: gv.vehicle_rego,
      purpose: gv.purpose,
      visitedOtherLivestock7d: Boolean(gv.visited_other_livestock),
      vehicleWashdownVerified: Boolean(gv.washdown_verified),
      areasAccessed: gv.areas_accessed,
      source: "qr_gate" as const,
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let parsed: any;
    try {
      parsed = JSON.parse(r.data_json);
    } catch {
      parsed = {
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

    const manualVisitors = Array.isArray(parsed.visitorLogs)
      ? parsed.visitorLogs.filter((v: { source?: string }) => v.source !== "qr_gate")
      : [];
    const seen = new Set(qrVisitors.map((v) => v.id));
    const mergedVisitors = [...qrVisitors, ...manualVisitors.filter((v: { id: string }) => !seen.has(v.id))].sort((a, b) =>
      String(b.date || "").localeCompare(String(a.date || "")),
    );

    farms.push({
      ...parsed,
      id: r.id,
      gateToken,
      visitorLogs: mergedVisitors,
    });
  }

  return c.json({ farms });
});

app.put(`${BASE}/api/farms/:id`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);

  const id = c.req.param("id");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const farm = (await c.req.json()) as Record<string, any>;
  const now = new Date().toISOString();

  const existing = await c.env.DB.prepare("SELECT user_id, gate_token FROM grazing_farms WHERE id = ? LIMIT 1")
    .bind(id)
    .first<{ user_id: string; gate_token: string }>();
  if (existing && existing.user_id !== user.id) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const gateToken = existing?.gate_token || String(farm.gateToken || "") || `gt_${randomHex(10)}`;
  // Keep qr_gate visitors stored authoritatively in gate_visitors table so client saves never clobber live QR sign-ins
  const cleanVisitorLogs = Array.isArray(farm.visitorLogs)
    ? farm.visitorLogs.filter((v: { source?: string }) => v.source !== "qr_gate")
    : [];
  const fullJson = JSON.stringify({ ...farm, id, gateToken, visitorLogs: cleanVisitorLogs, updatedAt: now });

  await c.env.DB.prepare(
    `INSERT INTO grazing_farms (id, user_id, name, pic, lpa_number, lot_dp, lga, address, center_lat, center_lng, gate_token, data_json, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       pic = excluded.pic,
       lpa_number = excluded.lpa_number,
       lot_dp = excluded.lot_dp,
       lga = excluded.lga,
       address = excluded.address,
       center_lat = excluded.center_lat,
       center_lng = excluded.center_lng,
       gate_token = excluded.gate_token,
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
      gateToken,
      fullJson,
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id, gateToken, updatedAt: now });
});

app.delete(`${BASE}/api/farms/:id`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);
  const id = c.req.param("id");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM grazing_farms WHERE id = ? AND user_id = ?").bind(id, user.id),
    c.env.DB.prepare("DELETE FROM gate_visitors WHERE farm_id = ?").bind(id),
  ]);
  return c.json({ ok: true });
});

app.delete(`${BASE}/api/gate-visitors/:visitorId`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);
  const vid = c.req.param("visitorId");
  await c.env.DB.prepare(
    "DELETE FROM gate_visitors WHERE id = ? AND farm_id IN (SELECT id FROM grazing_farms WHERE user_id = ?)",
  )
    .bind(vid, user.id)
    .run();
  return c.json({ ok: true });
});

// ── PUBLIC FRONT-GATE QR BIOSECURITY SIGN-IN (NO LOGIN REQUIRED) ─────────────
app.get(`${BASE}/gate/:token`, async (c) => {
  if (!c.env.DB) return c.text("Service unavailable", 503);
  await ensureSchema(c.env.DB);
  const token = c.req.param("token").trim();
  const farm = await c.env.DB.prepare("SELECT id, name, pic, address, lga, data_json FROM grazing_farms WHERE gate_token = ? LIMIT 1")
    .bind(token)
    .first<{ id: string; name: string; pic: string; address: string; lga: string; data_json: string }>();
  if (!farm) {
    return c.html(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Biosecurity Gate Sign-In</title></head><body style="font-family:system-ui,sans-serif;background:#fbf8f2;color:#22211d;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;"><div style="max-width:420px;background:#fff;border:1px solid #e6decb;border-radius:16px;padding:28px;text-align:center;"><h2 style="color:#1f3a2e;margin-top:0;">Gate Sign-In Link Not Found</h2><p style="font-size:14px;color:#6e6a60;">Ask the property manager for an updated Biosecurity QR Code.</p></div></body></html>`,
      404,
    );
  }

  let emergencyContact = "EAD Watch Hotline: 1800 675 888";
  let weedNotes = "Please ensure vehicles, trailers, and boots are clean and free of weed seeds and manure before entering.";
  try {
    const parsed = JSON.parse(farm.data_json);
    if (parsed?.biosecurityPlan?.emergencyDiseaseContact) emergencyContact = parsed.biosecurityPlan.emergencyDiseaseContact;
    if (parsed?.biosecurityPlan?.weedHygieneNotes) weedNotes = parsed.biosecurityPlan.weedHygieneNotes;
  } catch {
    /* default text */
  }

  return c.html(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#1f3a2e" />
  <title>Biosecurity Gate Sign-In — ${escapeHtml(farm.name)}</title>
  <style>
    body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Inter", sans-serif; background:#15281f; color:#22211d; min-height:100vh; padding:18px; display:flex; align-items:center; justify-content:center; }
    .card { width:100%; max-width:480px; background:#fbf8f2; border-radius:20px; padding:26px; box-shadow:0 20px 50px rgba(0,0,0,.35); }
    .badge { display:inline-block; background:#1f3a2e; color:#e2b46b; font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; padding:5px 11px; border-radius:999px; }
    h1 { font-family:Georgia,serif; color:#1f3a2e; font-size:24px; margin:10px 0 4px; }
    .sub { font-size:13px; color:#5e5a52; margin:0 0 14px; }
    .rules { background:#f5efe3; border:1px solid #e2d6be; border-radius:12px; padding:12px; font-size:12px; color:#4c4840; margin-bottom:16px; line-height:1.5; }
    label.field { display:block; font-size:12px; font-weight:600; color:#1f3a2e; margin-bottom:4px; margin-top:11px; }
    input[type=text], input[type=tel], select { width:100%; box-sizing:border-box; padding:10px 12px; border-radius:10px; border:1px solid #d5cab4; background:#fff; font-size:15px; color:#22211d; }
    .check { display:flex; align-items:flex-start; gap:8px; font-size:13px; margin-top:12px; cursor:pointer; }
    .check input { margin-top:3px; width:16px; height:16px; accent-color:#1f3a2e; }
    button { margin-top:18px; width:100%; background:#1f3a2e; color:#fbf8f2; border:none; border-radius:999px; padding:13px; font-size:15px; font-weight:700; cursor:pointer; }
    button:disabled { opacity:.55; }
    .ok { background:#ecfdf5; border:1px solid #6ee7b7; color:#065f46; border-radius:14px; padding:18px; text-align:center; display:none; }
    .err { background:#fef2f2; border:1px solid #fca5a5; color:#991b1b; border-radius:10px; padding:10px; font-size:13px; margin-top:12px; display:none; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">LPA Element 6 · Farm Biosecurity Sign-In</span>
    <h1>${escapeHtml(farm.name)}</h1>
    <p class="sub">${[farm.pic ? `PIC: <strong>${escapeHtml(farm.pic)}</strong>` : "", farm.address ? escapeHtml(farm.address) : farm.lga ? escapeHtml(farm.lga) : ""].filter(Boolean).join(" · ")}</p>
    <div class="rules">
      <strong>Biosecurity Entry Conditions:</strong> ${escapeHtml(weedNotes)}<br />
      <strong>Emergency Disease Reporting:</strong> ${escapeHtml(emergencyContact)}
    </div>

    <div id="okBox" class="ok">
      <h2 style="margin:0 0 6px;font-size:20px;">✓ Signed In Successfully</h2>
      <p style="margin:0;font-size:13px;">Your entry has been logged directly into this property's LPA Element 6 Biosecurity Visitor Register. Thank you for helping keep Australian livestock safe.</p>
    </div>

    <form id="gateForm">
      <label class="field">Your Full Name *</label>
      <input type="text" name="visitorName" required placeholder="e.g. Mick Ryan" />

      <label class="field">Company / Organisation</label>
      <input type="text" name="company" placeholder="e.g. Northern Rivers Livestock Transport / Vet" />

      <label class="field">Mobile Phone</label>
      <input type="tel" name="phone" placeholder="04xx xxx xxx" />

      <label class="field">Vehicle / Truck Rego *</label>
      <input type="text" name="vehicleRego" required placeholder="e.g. ABC123" style="text-transform:uppercase;" />

      <label class="field">Purpose &amp; Areas Accessing</label>
      <input type="text" name="areasAccessed" value="Yards & Loading Ramp" />

      <label class="check">
        <input type="checkbox" name="vehicleWashdownVerified" checked />
        <span>I confirm my vehicle, tyres, and footwear are clean and free of mud, manure, and weed seeds.</span>
      </label>

      <label class="check">
        <input type="checkbox" name="visitedOtherLivestock7d" />
        <span>I have visited another livestock property, saleyard, or abattoir in the past 7 days.</span>
      </label>

      <div id="errBox" class="err"></div>
      <button type="submit" id="subBtn">Sign In to Property Biosecurity Log →</button>
    </form>
  </div>
  <script>
    const form = document.getElementById("gateForm");
    const okBox = document.getElementById("okBox");
    const errBox = document.getElementById("errBox");
    const subBtn = document.getElementById("subBtn");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errBox.style.display = "none";
      subBtn.disabled = true;
      subBtn.textContent = "Recording sign-in…";
      const fd = new FormData(form);
      try {
        const res = await fetch("${BASE}/api/gate/${encodeURIComponent(token)}/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            visitorName: fd.get("visitorName"),
            company: fd.get("company"),
            phone: fd.get("phone"),
            vehicleRego: fd.get("vehicleRego"),
            areasAccessed: fd.get("areasAccessed"),
            vehicleWashdownVerified: fd.get("vehicleWashdownVerified") === "on",
            visitedOtherLivestock7d: fd.get("visitedOtherLivestock7d") === "on",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Sign-in failed");
        form.style.display = "none";
        okBox.style.display = "block";
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = "block";
        subBtn.disabled = false;
        subBtn.textContent = "Sign In to Property Biosecurity Log →";
      }
    });
  </script>
</body>
</html>`);
});

app.post(`${BASE}/api/gate/:token/signin`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const token = c.req.param("token").trim();
  const farm = await c.env.DB.prepare("SELECT id FROM grazing_farms WHERE gate_token = ? LIMIT 1")
    .bind(token)
    .first<{ id: string }>();
  if (!farm) return c.json({ error: "Invalid property gate QR code." }, 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    visitorName?: string;
    company?: string;
    phone?: string;
    vehicleRego?: string;
    areasAccessed?: string;
    purpose?: string;
    vehicleWashdownVerified?: boolean;
    visitedOtherLivestock7d?: boolean;
  };
  const visitorName = (body.visitorName || "").trim();
  if (!visitorName) return c.json({ error: "Please enter your name." }, 400);

  const id = `qrv_${randomHex(8)}`;
  const now = new Date().toISOString();
  const date = now.slice(0, 10);

  await c.env.DB.prepare(
    `INSERT INTO gate_visitors (id, farm_id, date, visitor_name, company, phone, vehicle_rego, purpose, visited_other_livestock, washdown_verified, areas_accessed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      farm.id,
      date,
      visitorName.slice(0, 100),
      String(body.company || "").trim().slice(0, 100),
      String(body.phone || "").trim().slice(0, 40),
      String(body.vehicleRego || "").trim().toUpperCase().slice(0, 24),
      String(body.purpose || "QR Gate Sign-In").trim().slice(0, 120),
      body.visitedOtherLivestock7d ? 1 : 0,
      body.vehicleWashdownVerified === false ? 0 : 1,
      String(body.areasAccessed || "Yards & Loading Ramp").trim().slice(0, 120),
      now,
    )
    .run();

  return c.json({ ok: true, id, date });
});

// ── FREE NSW SPATIAL SERVICES ARCGIS REST: LOT/DP BOUNDARIES & CREEKS ────────
const NSW_CADASTRE_URL =
  "https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer/8/query";
const NSW_HYDRO_URL =
  "https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Water_Theme/MapServer/5/query";

app.get(`${BASE}/api/spatial/lot`, async (c) => {
  let lot = (c.req.query("lot") || "").trim().toUpperCase();
  let sec = (c.req.query("sec") || "").trim().toUpperCase();
  let plan = (c.req.query("dp") || c.req.query("plan") || "").trim().toUpperCase();

  const q = (c.req.query("q") || "").trim().toUpperCase();
  if ((!lot || !plan) && q) {
    const m = q.match(/(?:LOT\s*)?([A-Z0-9]+)(?:\s*\/\s*(?:SEC\s*)?([A-Z0-9]+))?\s*(?:\/|\s+)?(DP|SP|CP)\s*(\d+)/i);
    if (m) {
      lot = m[1].toUpperCase();
      sec = (m[2] || "").toUpperCase();
      plan = `${m[3].toUpperCase()}${m[4]}`;
    }
  }

  if (plan && /^\d+$/.test(plan)) plan = `DP${plan}`;
  plan = plan.replace(/\s+/g, "");

  if (!/^[A-Z0-9]+$/i.test(lot) || !/^(DP|SP|CP)[0-9]+$/i.test(plan)) {
    return c.json({ error: "Enter a NSW Lot & DP (e.g. Lot 12 and DP 755684)." }, 400);
  }

  let where = `planlabel='${plan}' AND lotnumber='${lot}'`;
  if (sec && /^[A-Z0-9]+$/i.test(sec)) {
    where += ` AND sectionnumber='${sec}'`;
  }

  const cadUrl =
    `${NSW_CADASTRE_URL}?` +
    new URLSearchParams({
      where,
      outFields: "lotnumber,planlabel,lotidstring,sectionnumber",
      outSR: "4326",
      f: "geojson",
    }).toString();

  const cadRes = await fetch(cadUrl, { headers: { Accept: "application/json" } });
  if (!cadRes.ok) return c.json({ error: "NSW Spatial Cadastre service temporarily unavailable." }, 502);
  const cadData = (await cadRes.json()) as {
    features?: Array<{
      properties?: { lotidstring?: string; lotnumber?: string; planlabel?: string };
      geometry?: { type: string; coordinates: unknown };
    }>;
  };
  const features = (cadData.features || []).filter((f) => Boolean(f?.geometry));
  if (features.length === 0) {
    return c.json({ error: `Parcel Lot ${lot} ${plan} was not found in NSW Spatial Services Cadastre.` }, 404);
  }

  // Preserve EVERY exact NSW Cadastre polygon section across all matching features
  // (e.g. both halves of a Lot/DP divided by a Crown road easement / enclosure permit)
  const rawRings: number[][][] = [];
  for (const feat of features) {
    if (!feat.geometry) continue;
    if (feat.geometry.type === "Polygon") {
      const outer = (feat.geometry.coordinates as number[][][])[0];
      if (outer && outer.length >= 3) rawRings.push(outer);
    } else if (feat.geometry.type === "MultiPolygon") {
      for (const poly of feat.geometry.coordinates as number[][][][]) {
        if (poly?.[0] && poly[0].length >= 3) rawRings.push(poly[0]);
      }
    }
  }

  if (!rawRings.length) {
    return c.json({ error: `No valid boundary geometry found for Lot ${lot} ${plan}.` }, 404);
  }

  const boundaryRings: Array<Array<[number, number]>> = rawRings.map((ring) =>
    ring.map(([lng, lat]) => [Number(lat.toFixed(6)), Number(lng.toFixed(6))] as [number, number]),
  );

  let minLat = Infinity,
    maxLat = -Infinity,
    minLng = Infinity,
    maxLng = -Infinity,
    sumLat = 0,
    sumLng = 0,
    ptCount = 0;

  for (const ring of boundaryRings) {
    for (const [lat, lng] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      sumLat += lat;
      sumLng += lng;
      ptCount++;
    }
  }
  const centerLat = Number((sumLat / Math.max(1, ptCount)).toFixed(6));
  const centerLng = Number((sumLng / Math.max(1, ptCount)).toFixed(6));

  // Query NSW Hydrography (creeks & rivers) across the parcel + 250m buffer concurrently
  const pad = 0.0025;
  const envelope = JSON.stringify({
    xmin: minLng - pad,
    ymin: minLat - pad,
    xmax: maxLng + pad,
    ymax: maxLat + pad,
    spatialReference: { wkid: 4326 },
  });

  const creeks: Array<{ name: string; perenniality: string; coords: Array<[number, number]> }> = [];
  try {
    const hydroUrl =
      `${NSW_HYDRO_URL}?` +
      new URLSearchParams({
        geometry: envelope,
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        spatialRel: "esriSpatialRelIntersects",
        outFields: "hydroname,perenniality,classsubtype",
        outSR: "4326",
        f: "geojson",
      }).toString();

    const hydroRes = await fetch(hydroUrl, { headers: { Accept: "application/json" } });
    if (hydroRes.ok) {
      const hydroData = (await hydroRes.json()) as {
        features?: Array<{
          properties?: { hydroname?: string | null; perenniality?: number | string | null };
          geometry?: { type: string; coordinates: unknown };
        }>;
      };
      for (const hf of (hydroData.features || []).slice(0, 80)) {
        if (!hf.geometry) continue;
        const lines: number[][][] =
          hf.geometry.type === "LineString"
            ? [hf.geometry.coordinates as number[][]]
            : hf.geometry.type === "MultiLineString"
              ? (hf.geometry.coordinates as number[][][])
              : [];
        const pVal = hf.properties?.perenniality;
        const perLabel =
          pVal === 1 || String(pVal).toLowerCase() === "perennial"
            ? "Perennial"
            : pVal === 2 || String(pVal).toLowerCase().includes("intermittent")
              ? "Intermittent"
              : "Watercourse";
        const name = (hf.properties?.hydroname || "").trim() || `${perLabel} Creek / Gully`;
        for (const ln of lines) {
          if (ln.length < 2) continue;
          creeks.push({
            name,
            perenniality: perLabel,
            coords: ln.map(([lng, lat]) => [Number(lat.toFixed(6)), Number(lng.toFixed(6))] as [number, number]),
          });
        }
      }
    }
  } catch {
    /* keep boundary even if hydrography layer times out */
  }

  return c.json({
    ok: true,
    lotDp: `Lot ${lot}${sec ? ` Sec ${sec}` : ""} ${plan}`,
    center: [centerLat, centerLng] as [number, number],
    polygon: boundaryRings[0],
    boundaryRings,
    sectionCount: boundaryRings.length,
    creeks,
  });
});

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
