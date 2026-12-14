import { BoboTripState, TripPlan } from '../types/trip';
import { createInitialState } from '../data/busanStarter';
import {
  compressPublicSharePayload,
  decompressPublicSharePayload,
  decryptVaultPayload,
  deriveVaultIdentity,
  encryptVaultPayload,
  getPasscodeFallbackVariants,
  normalizePasscode,
} from './cryptoVault';

const LOCAL_STATE_KEY = 'bobotrip_state_v1';
const LOCAL_PASSCODE_KEY = 'bobotrip_saved_passcode_v1';

const TEXTDB_UPDATE_URL = 'https://api.textdb.online/update/';
const TEXTDB_READ_URL = 'https://textdb.online';
const TEXTDB_DEV_API_URL = 'https://textdb.dev/api/data';
const NTFY_BASE_URL = 'https://ntfy.sh';

const IDB_NAME = 'BoboTripDB';
const IDB_KV_STORE = 'kv';
const IDB_PHOTO_STORE = 'photos';
const IDB_STATE_KEY = 'trip_state_v1';
const IDB_PASS_KEY = 'saved_passcode_v1';
const IDB_SNAPSHOTS_KEY = 'history_snapshots_v1';
const IDB_TIMEOUT_MS = 8000;

const CLOUD_CHUNK_PREFIX = 'BTCHUNK1:';
const CLOUD_CHUNK_MAX_CHARS = 40000;
const LOCALSTORAGE_MAX_INLINE_CHARS = 85000;

export interface LocalHistorySnapshot {
  id: string;
  savedAt: number;
  tripCount: number;
  spotCount: number;
  stateJson: string;
}

export async function requestPersistentStorage(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await Promise.race([
        navigator.storage.persist(),
        new Promise<void>((resolve) => setTimeout(resolve, 1200)),
      ]);
    }
  } catch {
    // Ignore unsupported browsers
  }
}

function withIdbTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, IDB_TIMEOUT_MS);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;
  const raw = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_KV_STORE)) db.createObjectStore(IDB_KV_STORE);
        if (!db.objectStoreNames.contains(IDB_PHOTO_STORE)) db.createObjectStore(IDB_PHOTO_STORE);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        db.onclose = () => {
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });
  cachedDbPromise = withIdbTimeout(raw, null).then((db) => {
    if (!db) cachedDbPromise = null;
    return db;
  });
  return cachedDbPromise;
}

async function idbPut(storeName: string, key: string, value: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  const op = new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      cachedDbPromise = null;
      resolve();
    }
  });
  await withIdbTimeout(op, undefined);
}

async function idbGet(storeName: string, key: string): Promise<string | null> {
  const db = await openIdb();
  if (!db) return null;
  const op = new Promise<string | null>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });
  return withIdbTimeout(op, null);
}

export async function savePhotoToIdb(photoId: string, dataUrl: string): Promise<void> {
  await idbPut(IDB_PHOTO_STORE, photoId, dataUrl);
}

export async function loadPhotoFromIdb(photoId: string): Promise<string | null> {
  return idbGet(IDB_PHOTO_STORE, photoId);
}

/**
 * Strip heavy base64 images before writing to shared github.io 5MB localStorage quota!
 */
export function stripBase64ForLocalStorage(state: BoboTripState): BoboTripState {
  return {
    ...state,
    trips: state.trips.map((t) => ({
      ...t,
      vouchers: t.vouchers.map((v) =>
        v.photoUrl && v.photoUrl.startsWith('data:image/')
          ? { ...v, photoUrl: `idbphoto:${v.id}` }
          : v
      ),
    })),
  };
}

export function isUneditedDefaultState(state: BoboTripState): boolean {
  return state.updatedAt <= 1000 && state.trips.every((t) => t.updatedAt <= 1000);
}

export function countTotalSpots(state: BoboTripState): number {
  return state.trips.reduce(
    (sum, t) => sum + t.days.reduce((dSum, d) => dSum + d.spots.length, 0),
    0
  );
}

export function mergeTripStates(local: BoboTripState, remote: BoboTripState): BoboTripState {
  if (isUneditedDefaultState(local) && !isUneditedDefaultState(remote)) {
    return remote;
  }
  if (isUneditedDefaultState(remote) && !isUneditedDefaultState(local)) {
    return local;
  }

  const deletedTripIds: Record<string, number> = {
    ...(local.deletedTripIds || {}),
  };
  for (const [id, ts] of Object.entries(remote.deletedTripIds || {})) {
    deletedTripIds[id] = Math.max(deletedTripIds[id] || 0, ts);
  }

  const byId = new Map<string, TripPlan>();
  for (const t of local.trips) byId.set(t.id, t);
  for (const rt of remote.trips) {
    const lt = byId.get(rt.id);
    if (!lt || rt.updatedAt > lt.updatedAt) {
      byId.set(rt.id, rt);
    }
  }

  const mergedTrips: TripPlan[] = [];
  for (const trip of byId.values()) {
    const delTs = deletedTripIds[trip.id] || 0;
    if (delTs > trip.updatedAt) continue;
    mergedTrips.push(trip);
  }

  if (mergedTrips.length === 0) {
    return createInitialState();
  }

  const newer = remote.updatedAt > local.updatedAt ? remote : local;
  const activeTripId = mergedTrips.some((t) => t.id === newer.activeTripId)
    ? newer.activeTripId
    : mergedTrips[0].id;

  return {
    version: 1,
    trips: mergedTrips,
    activeTripId,
    deletedTripIds,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
  };
}

export async function saveLocalState(state: BoboTripState): Promise<void> {
  // 1. Save full state + photos to IndexedDB (unlimited quota, safe across reloads)
  const cloneForIdb: BoboTripState = {
    ...state,
    trips: await Promise.all(
      state.trips.map(async (t) => ({
        ...t,
        vouchers: await Promise.all(
          t.vouchers.map(async (v) => {
            if (v.photoUrl && v.photoUrl.startsWith('data:image/')) {
              await savePhotoToIdb(v.id, v.photoUrl);
            }
            return v;
          })
        ),
      }))
    ),
  };
  const fullJson = JSON.stringify(cloneForIdb);
  await idbPut(IDB_KV_STORE, IDB_STATE_KEY, fullJson);

  // 2. Write slim (<85KB, zero Base64 images) mirror to localStorage
  try {
    const slim = stripBase64ForLocalStorage(state);
    const slimJson = JSON.stringify(slim);
    if (slimJson.length <= LOCALSTORAGE_MAX_INLINE_CHARS) {
      localStorage.setItem(LOCAL_STATE_KEY, slimJson);
    }
  } catch {
    // Ignore localStorage QuotaExceededError safely; IndexedDB holds full state
  }

  // 3. Rolling 6 non-empty local history snapshots in IndexedDB
  if (!isUneditedDefaultState(state)) {
    try {
      const rawSnaps = await idbGet(IDB_KV_STORE, IDB_SNAPSHOTS_KEY);
      const list: LocalHistorySnapshot[] = rawSnaps ? JSON.parse(rawSnaps) : [];
      const last = list[0];
      const now = Date.now();
      if (!last || now - last.savedAt > 45000 || last.stateJson.length !== fullJson.length) {
        const next: LocalHistorySnapshot[] = [
          {
            id: `snap-${now}`,
            savedAt: now,
            tripCount: state.trips.length,
            spotCount: countTotalSpots(state),
            stateJson: fullJson,
          },
          ...list,
        ].slice(0, 6);
        await idbPut(IDB_KV_STORE, IDB_SNAPSHOTS_KEY, JSON.stringify(next));
      }
    } catch {
      // Ignore snapshot serialization error
    }
  }
}

export async function loadLocalState(): Promise<BoboTripState> {
  let lsState: BoboTripState | null = null;
  let idbState: BoboTripState | null = null;

  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (raw) lsState = JSON.parse(raw) as BoboTripState;
  } catch {
    lsState = null;
  }

  try {
    const rawIdb = await idbGet(IDB_KV_STORE, IDB_STATE_KEY);
    if (rawIdb) idbState = JSON.parse(rawIdb) as BoboTripState;
  } catch {
    idbState = null;
  }

  let chosen: BoboTripState;
  if (lsState && idbState) {
    chosen = mergeTripStates(lsState, idbState);
  } else if (idbState) {
    chosen = idbState;
  } else if (lsState) {
    chosen = lsState;
  } else {
    chosen = createInitialState();
  }

  // Rehydrate any `idbphoto:<id>` placeholders from IndexedDB photo store
  const hydratedTrips = await Promise.all(
    chosen.trips.map(async (t) => ({
      ...t,
      vouchers: await Promise.all(
        t.vouchers.map(async (v) => {
          if (v.photoUrl && v.photoUrl.startsWith('idbphoto:')) {
            const loaded = await loadPhotoFromIdb(v.photoUrl.slice('idbphoto:'.length));
            return { ...v, photoUrl: loaded || undefined };
          }
          return v;
        })
      ),
    }))
  );

  return { ...chosen, trips: hydratedTrips };
}

export async function loadLocalSnapshots(): Promise<LocalHistorySnapshot[]> {
  try {
    const raw = await idbGet(IDB_KV_STORE, IDB_SNAPSHOTS_KEY);
    return raw ? (JSON.parse(raw) as LocalHistorySnapshot[]) : [];
  } catch {
    return [];
  }
}

export async function savePasscodeLocally(passcode: string): Promise<void> {
  const norm = normalizePasscode(passcode);
  try {
    if (norm) localStorage.setItem(LOCAL_PASSCODE_KEY, norm);
    else localStorage.removeItem(LOCAL_PASSCODE_KEY);
  } catch {
    // Ignore
  }
  await idbPut(IDB_KV_STORE, IDB_PASS_KEY, norm);
}

export async function loadSavedPasscode(): Promise<string> {
  let ls = '';
  try {
    ls = localStorage.getItem(LOCAL_PASSCODE_KEY) || '';
  } catch {
    ls = '';
  }
  if (ls) return ls;
  return (await idbGet(IDB_KV_STORE, IDB_PASS_KEY)) || '';
}

// ---------- Dual-Engine Permanent Cloud KV (textdb.online + textdb.dev) ----------

async function writeSingleTextdbOnline(key: string, value: string): Promise<boolean> {
  try {
    const body = new URLSearchParams({ key, value }).toString();
    const res = await fetch(TEXTDB_UPDATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) return false;
    const text = await res.text();
    const parsed = JSON.parse(text) as { status?: number | string };
    return Number(parsed?.status) === 1;
  } catch {
    return false;
  }
}

async function writeSingleTextdbDev(key: string, value: string): Promise<boolean> {
  try {
    const res = await fetch(`${TEXTDB_DEV_API_URL}/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: value,
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function readSingleTextdbOnline(key: string): Promise<string | null> {
  try {
    const res = await fetch(`${TEXTDB_READ_URL}/${encodeURIComponent(key)}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const txt = (await res.text()).trim();
    return txt ? txt : null;
  } catch {
    return null;
  }
}

async function readSingleTextdbDev(key: string): Promise<string | null> {
  try {
    const res = await fetch(`${TEXTDB_DEV_API_URL}/${encodeURIComponent(key)}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const txt = (await res.text()).trim();
    return txt ? txt : null;
  } catch {
    return null;
  }
}

async function writeKvResilient(key: string, value: string): Promise<boolean> {
  const [okOnline, okDev] = await Promise.all([
    writeSingleTextdbOnline(key, value),
    writeSingleTextdbDev(key, value),
  ]);
  return okOnline || okDev;
}

async function readKvResilient(key: string): Promise<string | null> {
  const primary = await readSingleTextdbOnline(key);
  if (primary) return primary;
  return readSingleTextdbDev(key);
}

async function writeChunkedKv(baseKey: string, payload: string): Promise<boolean> {
  if (payload.length <= CLOUD_CHUNK_MAX_CHARS) {
    return writeKvResilient(baseKey, payload);
  }
  const chunks: string[] = [];
  for (let i = 0; i < payload.length; i += CLOUD_CHUNK_MAX_CHARS) {
    chunks.push(payload.slice(i, i + CLOUD_CHUNK_MAX_CHARS));
  }
  const results = await Promise.all(
    chunks.map((chunk, idx) => writeKvResilient(`${baseKey}_p${idx + 1}`, chunk))
  );
  if (results.some((ok) => !ok)) return false;
  const manifest = `${CLOUD_CHUNK_PREFIX}${JSON.stringify({ n: chunks.length, ts: Date.now() })}`;
  return writeKvResilient(baseKey, manifest);
}

async function readChunkedKv(baseKey: string): Promise<string | null> {
  const root = await readKvResilient(baseKey);
  if (!root) return null;
  if (!root.startsWith(CLOUD_CHUNK_PREFIX)) return root;
  try {
    const meta = JSON.parse(root.slice(CLOUD_CHUNK_PREFIX.length)) as { n: number };
    if (!meta?.n || meta.n <= 0) return null;
    const parts = await Promise.all(
      Array.from({ length: meta.n }, (_, i) => readKvResilient(`${baseKey}_p${i + 1}`))
    );
    if (parts.some((p) => !p)) return null;
    return parts.join('');
  } catch {
    return null;
  }
}

export async function pushVaultToCloud(state: BoboTripState, passcode: string): Promise<boolean> {
  try {
    const id = await deriveVaultIdentity(passcode);
    // Shard voucher base64 images independently so main state stays tiny!
    const shardedState: BoboTripState = {
      ...state,
      trips: await Promise.all(
        state.trips.map(async (trip) => ({
          ...trip,
          vouchers: await Promise.all(
            trip.vouchers.map(async (v) => {
              if (v.photoUrl && v.photoUrl.startsWith('data:image/')) {
                const imgKey = `${id.imgKeyPrefix}_${v.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
                const encImg = await encryptVaultPayload(v.photoUrl, passcode);
                const imgOk = await writeChunkedKv(imgKey, encImg);
                if (imgOk) {
                  return { ...v, photoUrl: `cloudimg:${imgKey}` };
                }
              }
              return v;
            })
          ),
        }))
      ),
    };

    const encrypted = await encryptVaultPayload(JSON.stringify(shardedState), passcode);
    const ok = await writeChunkedKv(id.vaultKey, encrypted);
    if (ok) {
      fetch(`${NTFY_BASE_URL}/${encodeURIComponent(id.sseTopic)}`, {
        method: 'POST',
        body: String(state.updatedAt),
      }).catch(() => {});
    }
    return ok;
  } catch {
    return false;
  }
}

export async function pullVaultFromCloud(
  passcode: string
): Promise<{ state: BoboTripState | null; matchedPasscode: string; fingerprintBadge: string }> {
  const candidates = getPasscodeFallbackVariants(passcode);
  for (const cand of candidates) {
    try {
      const id = await deriveVaultIdentity(cand);
      const raw = await readChunkedKv(id.vaultKey);
      if (!raw) continue;
      const plain = await decryptVaultPayload(raw, cand);
      if (!plain) continue;
      const parsed = JSON.parse(plain) as BoboTripState;
      // Hydrate sharded cloudimg photos
      const hydratedTrips = await Promise.all(
        parsed.trips.map(async (trip) => ({
          ...trip,
          vouchers: await Promise.all(
            trip.vouchers.map(async (v) => {
              if (v.photoUrl && v.photoUrl.startsWith('cloudimg:')) {
                const imgKey = v.photoUrl.slice('cloudimg:'.length);
                const encImg = await readChunkedKv(imgKey);
                if (encImg) {
                  const dataUrl = await decryptVaultPayload(encImg, cand);
                  if (dataUrl) {
                    await savePhotoToIdb(v.id, dataUrl);
                    return { ...v, photoUrl: dataUrl };
                  }
                }
                const localFallback = await loadPhotoFromIdb(v.id);
                return { ...v, photoUrl: localFallback || undefined };
              }
              return v;
            })
          ),
        }))
      );
      return {
        state: { ...parsed, trips: hydratedTrips },
        matchedPasscode: cand,
        fingerprintBadge: id.fingerprintBadge,
      };
    } catch {
      continue;
    }
  }
  const primaryId = await deriveVaultIdentity(passcode);
  return {
    state: null,
    matchedPasscode: normalizePasscode(passcode),
    fingerprintBadge: primaryId.fingerprintBadge,
  };
}

export function subscribeVaultWakeup(sseTopic: string, onPing: () => void): () => void {
  if (typeof EventSource === 'undefined' || !sseTopic) return () => {};
  try {
    const es = new EventSource(`${NTFY_BASE_URL}/${encodeURIComponent(sseTopic)}/sse`);
    es.onmessage = () => onPing();
    return () => es.close();
  } catch {
    return () => {};
  }
}

// ---------- Short Share / Co-Edit Channel (No Passcode Required, <120 char URL) ----------

export async function publishSharedTrip(
  trip: TripPlan,
  existingKey?: string
): Promise<{ shareKey: string; ok: boolean }> {
  const shareKey =
    existingKey ||
    `bt_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 7)}`;
  const sanitizedTrip: TripPlan = {
    ...trip,
    // Never leak heavy private voucher screenshots in public read-only links unless small
    vouchers: trip.vouchers.map((v) =>
      v.photoUrl && v.photoUrl.startsWith('data:image/')
        ? { ...v, photoUrl: undefined }
        : v
    ),
  };
  const payload = compressPublicSharePayload(JSON.stringify(sanitizedTrip));
  const ok = await writeChunkedKv(`bobotrip_share_v1_${shareKey}`, payload);
  if (ok) {
    fetch(`${NTFY_BASE_URL}/bobotrip_share_sse_${shareKey}`, {
      method: 'POST',
      body: String(trip.updatedAt),
    }).catch(() => {});
  }
  return { shareKey, ok };
}

export async function fetchSharedTrip(shareKey: string): Promise<TripPlan | null> {
  const raw = await readChunkedKv(`bobotrip_share_v1_${shareKey}`);
  if (!raw) return null;
  const plain = decompressPublicSharePayload(raw);
  if (!plain) return null;
  try {
    return JSON.parse(plain) as TripPlan;
  } catch {
    return null;
  }
}

export function buildShortShareUrl(
  shareKey: string,
  readOnly: boolean,
  agendaView = false
): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams({ s: shareKey });
  if (readOnly) params.set('ro', '1');
  if (agendaView) params.set('v', '3');
  return `${base}?${params.toString()}`;
}

// ---------- Encrypted Private Reel Importer Config Sync (NEVER inside public share!) ----------

export async function pushReelConfigToVault(
  configJson: string,
  passcode: string
): Promise<boolean> {
  if (!passcode.trim()) return false;
  try {
    const id = await deriveVaultIdentity(passcode);
    const enc = await encryptVaultPayload(configJson, passcode);
    return writeKvResilient(`${id.vaultKey}_reelcfg`, enc);
  } catch {
    return false;
  }
}

export async function pullReelConfigFromVault(passcode: string): Promise<string | null> {
  if (!passcode.trim()) return null;
  try {
    const id = await deriveVaultIdentity(passcode);
    const raw = await readKvResilient(`${id.vaultKey}_reelcfg`);
    if (!raw) return null;
    return decryptVaultPayload(raw, passcode);
  } catch {
    return null;
  }
}
