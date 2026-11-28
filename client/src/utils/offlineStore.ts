import type { GrazingFarm, LandownerUser } from "../types";

const DB_NAME = "ftf_grazing_offline_v1";
const STORE_NAME = "kv";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet<T>(key: string, val: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* fallback ignored */
  }
}

export const offlineStore = {
  saveUser: (user: LandownerUser) => idbSet("cached_user", user),
  loadUser: () => idbGet<LandownerUser>("cached_user"),

  saveFarms: (userId: string, farms: GrazingFarm[]) => idbSet(`farms_${userId}`, farms),
  loadFarms: (userId: string) => idbGet<GrazingFarm[]>(`farms_${userId}`),

  getDirtyFarmIds: async (userId: string): Promise<string[]> => (await idbGet<string[]>(`dirty_${userId}`)) ?? [],
  markFarmDirty: async (userId: string, farmId: string): Promise<string[]> => {
    const cur = new Set(await offlineStore.getDirtyFarmIds(userId));
    cur.add(farmId);
    const next = Array.from(cur);
    await idbSet(`dirty_${userId}`, next);
    return next;
  },
  clearFarmDirty: async (userId: string, farmId: string): Promise<string[]> => {
    const next = (await offlineStore.getDirtyFarmIds(userId)).filter((id) => id !== farmId);
    await idbSet(`dirty_${userId}`, next);
    return next;
  },
};
