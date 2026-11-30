import type { GrazingFarm, LandownerPropertySeed, LandownerUser, UserEntitlement } from "./types";

const BASE = "/grazing/app/api";
const TOKEN_KEY = "canopy_auth_token";
const USER_KEY = "canopy_auth_user";

export function getSavedToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveClientSession(token: string, user: LandownerUser) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    /* ignore */
  }
}

export function clearClientSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem("canopy:authToken");
    localStorage.removeItem("canopy:authUser");
  } catch {
    /* ignore */
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getSavedToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  me: () =>
    req<{
      authenticated: boolean;
      token?: string;
      user: LandownerUser | null;
      entitlement?: UserEntitlement | null;
      property?: LandownerPropertySeed | null;
    }>("/auth/me"),
  login: async (email: string, password: string) => {
    const res = await req<{
      token: string;
      user: LandownerUser;
      entitlement?: UserEntitlement | null;
      property?: LandownerPropertySeed | null;
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    saveClientSession(res.token, res.user);
    return res;
  },
  register: async (name: string, email: string, password: string) => {
    const res = await req<{ token: string; user: LandownerUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    });
    saveClientSession(res.token, res.user);
    return res;
  },
  logout: async () => {
    await req("/auth/logout", { method: "POST" }).catch(() => {});
    clearClientSession();
  },
  forgot: (email: string) =>
    req<{ ok: boolean; message: string }>("/auth/forgot", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  reset: async (token: string, password: string) => {
    const res = await req<{ token: string; user: LandownerUser }>("/auth/reset", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
    saveClientSession(res.token, res.user);
    return res;
  },
  listFarms: () => req<{ farms: GrazingFarm[] }>("/farms"),
  saveFarm: (farm: GrazingFarm) =>
    req<{ ok: boolean; id: string; gateToken?: string; updatedAt: string }>(`/farms/${encodeURIComponent(farm.id)}`, {
      method: "PUT",
      body: JSON.stringify(farm),
    }),
  deleteFarm: (id: string) => req<{ ok: boolean }>(`/farms/${encodeURIComponent(id)}`, { method: "DELETE" }),
  deleteGateVisitor: (visitorId: string) =>
    req<{ ok: boolean }>(`/gate-visitors/${encodeURIComponent(visitorId)}`, { method: "DELETE" }),
  lookupLotDp: (params: { q?: string; lot?: string; dp?: string; sec?: string }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.lot) sp.set("lot", params.lot);
    if (params.dp) sp.set("dp", params.dp);
    if (params.sec) sp.set("sec", params.sec);
    return req<{
      ok: boolean;
      lotDp: string;
      center: [number, number];
      polygon: Array<[number, number]>;
      boundaryRings: Array<Array<[number, number]>>;
      sectionCount?: number;
      creeks: Array<{ name: string; perenniality: string; coords: Array<[number, number]> }>;
    }>(`/spatial/lot?${sp.toString()}`);
  },
};
