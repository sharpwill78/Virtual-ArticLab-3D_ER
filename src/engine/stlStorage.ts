import type { ArticulatorPresetId } from '../types/dental';

const DB_NAME = 'articlab_stl_presets_db';
const DB_VERSION = 1;
const STORE_NAME = 'preset_stls';

export interface StoredPresetStl {
  presetId: ArticulatorPresetId;
  filename: string;
  displayName?: string;
  buffer: ArrayBuffer;
  rotateZUp: boolean;
  savedAt: number;
  storageSource?: 'server' | 'local';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'presetId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function saveToIndexedDb(record: StoredPresetStl): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota/privacy restrictions
  }
}

async function loadFromIndexedDb(): Promise<StoredPresetStl[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<StoredPresetStl[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredPresetStl[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

async function deleteFromIndexedDb(presetId: ArticulatorPresetId): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(presetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Persists a replacement articulator preset STL permanently to the backend server
 * filesystem (/api/articulators/:presetId) AND mirrors it to browser IndexedDB.
 */
export async function savePresetStl(
  record: StoredPresetStl
): Promise<'server' | 'local'> {
  let source: 'server' | 'local' = 'local';
  try {
    const params = new URLSearchParams({
      filename: record.filename,
      rotateZUp: String(record.rotateZUp),
    });
    if (record.displayName) {
      params.set('displayName', record.displayName);
    }

    const res = await fetch(
      `/api/articulators/${encodeURIComponent(record.presetId)}?${params.toString()}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: record.buffer,
      }
    );
    if (res.ok) {
      source = 'server';
    }
  } catch {
    // Fallback cleanly to local IndexedDB persistence
  }

  await saveToIndexedDb({ ...record, storageSource: source });
  return source;
}

/**
 * Updates orientation or display name metadata for an already saved preset STL.
 */
export async function updatePresetStlMeta(
  presetId: ArticulatorPresetId,
  patch: { rotateZUp?: boolean; displayName?: string },
  fallbackRecord: StoredPresetStl
): Promise<void> {
  try {
    await fetch(`/api/articulators/${encodeURIComponent(presetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  } catch {
    // Continue updating local cache
  }
  await saveToIndexedDb(fallbackRecord);
}

/**
 * Loads all permanently saved preset STLs from server storage first, merging with
 * any browser IndexedDB records so saved presets always restore reliably.
 */
export async function loadAllPresetStls(): Promise<StoredPresetStl[]> {
  const byId = new Map<ArticulatorPresetId, StoredPresetStl>();

  // 1. Hydrate local cache first
  const localRows = await loadFromIndexedDb();
  for (const row of localRows) {
    byId.set(row.presetId, { ...row, storageSource: row.storageSource ?? 'local' });
  }

  // 2. Fetch authoritative permanently stored STLs from backend server
  try {
    const res = await fetch('/api/articulators', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        items?: {
          presetId: ArticulatorPresetId;
          filename: string;
          displayName?: string;
          rotateZUp: boolean;
          savedAt: number;
        }[];
      };
      if (Array.isArray(data.items)) {
        await Promise.all(
          data.items.map(async (item) => {
            const stlRes = await fetch(
              `/api/articulators/${encodeURIComponent(item.presetId)}/stl`,
              { cache: 'no-store' }
            );
            if (!stlRes.ok) return;
            const buffer = await stlRes.arrayBuffer();
            const fullRecord: StoredPresetStl = {
              presetId: item.presetId,
              filename: item.filename,
              displayName: item.displayName,
              buffer,
              rotateZUp: item.rotateZUp,
              savedAt: item.savedAt,
              storageSource: 'server',
            };
            byId.set(item.presetId, fullRecord);
            await saveToIndexedDb(fullRecord);
          })
        );
      }
    }
  } catch {
    // Use local IndexedDB entries if server route is unavailable
  }

  return Array.from(byId.values());
}

/**
 * Removes a preset override from both backend server disk and browser IndexedDB.
 */
export async function deletePresetStl(presetId: ArticulatorPresetId): Promise<void> {
  try {
    await fetch(`/api/articulators/${encodeURIComponent(presetId)}`, {
      method: 'DELETE',
    });
  } catch {
    // Continue removing local cache
  }
  await deleteFromIndexedDb(presetId);
}

const BONWILL_LOCAL_KEY = 'articlab_bonwill_calibrations_v1';

type BonwillOffsetMap = Partial<Record<ArticulatorPresetId, { x: number; y: number; z: number }>>;

function readLocalBonwillMap(): BonwillOffsetMap {
  try {
    const raw = window.localStorage.getItem(BONWILL_LOCAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as BonwillOffsetMap;
    }
    return {};
  } catch {
    return {};
  }
}

function writeLocalBonwillMap(map: BonwillOffsetMap): void {
  try {
    window.localStorage.setItem(BONWILL_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota/privacy errors
  }
}

/**
 * Loads all permanently fixed Bonwill guide offsets per articulator preset from server + localStorage.
 */
export async function loadAllBonwillOffsets(): Promise<BonwillOffsetMap> {
  const merged: BonwillOffsetMap = { ...readLocalBonwillMap() };
  try {
    const res = await fetch('/api/articulators/bonwill', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        items?: Record<string, { x: number; y: number; z: number }>;
      };
      if (data.items && typeof data.items === 'object') {
        for (const [presetId, rec] of Object.entries(data.items)) {
          if (
            rec &&
            Number.isFinite(rec.x) &&
            Number.isFinite(rec.y) &&
            Number.isFinite(rec.z)
          ) {
            merged[presetId as ArticulatorPresetId] = {
              x: rec.x,
              y: rec.y,
              z: rec.z,
            };
          }
        }
        writeLocalBonwillMap(merged);
      }
    }
  } catch {
    // Keep localStorage cache if server route unavailable
  }
  return merged;
}

/**
 * Permanently locks a calibrated Bonwill guide offset onto the selected articulator preset.
 */
export async function saveBonwillOffset(
  presetId: ArticulatorPresetId,
  offset: { x: number; y: number; z: number }
): Promise<'server' | 'local'> {
  const clean = {
    x: Number(offset.x.toFixed(2)),
    y: Number(offset.y.toFixed(2)),
    z: Number(offset.z.toFixed(2)),
  };
  let source: 'server' | 'local' = 'local';
  try {
    const res = await fetch(`/api/articulators/${encodeURIComponent(presetId)}/bonwill`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clean),
    });
    if (res.ok) {
      source = 'server';
    }
  } catch {
    // Fallback to localStorage mirror
  }
  const nextLocal = { ...readLocalBonwillMap(), [presetId]: clean };
  writeLocalBonwillMap(nextLocal);
  return source;
}

/**
 * Deletes a saved Bonwill guide offset for a preset (restores default coordinates).
 */
export async function deleteBonwillOffset(presetId: ArticulatorPresetId): Promise<void> {
  try {
    await fetch(`/api/articulators/${encodeURIComponent(presetId)}/bonwill`, {
      method: 'DELETE',
    });
  } catch {
    // Continue local cleanup
  }
  const nextLocal = { ...readLocalBonwillMap() };
  delete nextLocal[presetId];
  writeLocalBonwillMap(nextLocal);
}
