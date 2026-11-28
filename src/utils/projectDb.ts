import {
  ActiveTab,
  PdfBuilderMode,
  PdfSettings,
  ResizerSettings,
  RotationDegrees,
  SavedProjectMeta,
  StudioPageItem,
} from '../types/studio';
import { createManagedUrl, getManagedBlob, retainManagedUrl } from './blobRegistry';
import { createThumbnailFromBlob, generateId } from './imageProcessor';

const DB_NAME = 'pagecraft-studio-db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_BLOBS = 'blobs';

export const AUTOSAVE_PROJECT_ID = '__autosave__';
const META_RECORD_ID = '__meta__';

interface MetaRecord {
  id: typeof META_RECORD_ID;
  activeDraftId: string | null;
  updatedAt: number;
}

interface SerializedPageItem {
  id: string;
  name: string;
  blobId: string | null;
  thumbBlobId: string | null;
  width: number;
  height: number;
  rotation: RotationDegrees;
  isBlank?: boolean;
  isBlankSpacer?: boolean;
  /** Legacy field name supported for seamless migration */
  isAutoSpacer?: boolean;
  isSpacerOverridden?: boolean;
  spacerOwnerId?: string;
  mimeType: string;
}

interface StoredProjectRecord {
  id: string;
  name: string;
  isAutosave: boolean;
  updatedAt: number;
  activeTab: ActiveTab;
  resizerCount: number;
  pdfCount: number;
  coverThumbBlobId?: string | null;
  resizerSettings: ResizerSettings;
  pdfSettings: PdfSettings;
  pdfMode: PdfBuilderMode;
  skipFirstTwoPages: boolean;
  skipFirstPagesCount?: number;
  resizerItems: SerializedPageItem[];
  pdfPages: SerializedPageItem[];
  backPageImage: SerializedPageItem | null;
}

export interface WorkspaceSnapshot {
  activeTab: ActiveTab;
  resizerItems: StudioPageItem[];
  resizerSettings: ResizerSettings;
  pdfPages: StudioPageItem[];
  pdfSettings: PdfSettings;
  pdfMode: PdfBuilderMode;
  skipFirstTwoPages: boolean;
  skipFirstPagesCount: number;
  backPageImage: StudioPageItem | null;
}

export interface RestoredProject extends WorkspaceSnapshot {
  id: string;
  name: string;
  updatedAt: number;
}

// Stable runtime IDs per Blob instance so repeated spacer/duplicated pages
// store their full-res data ONLY ONCE in IndexedDB.
const runtimeBlobIds = new WeakMap<Blob, string>();
// Cache serialized ArrayBuffers so unchanged images don't re-read bytes on every auto-save.
const serializedBufferCache = new WeakMap<Blob, { data: ArrayBuffer; mimeType: string }>();

async function blobToStoredPayload(
  blob: Blob
): Promise<{ data?: ArrayBuffer; blob?: Blob; mimeType: string }> {
  const cached = serializedBufferCache.get(blob);
  if (cached) return cached;

  try {
    const data = await blob.arrayBuffer();
    if (data.byteLength > 0) {
      const payload = { data, mimeType: blob.type || 'image/jpeg' };
      serializedBufferCache.set(blob, payload);
      return payload;
    }
  } catch {
    // Fallback to raw blob if arrayBuffer fails
  }
  return { blob, mimeType: blob.type || 'image/jpeg' };
}

function getOrAssignBlobId(blob: Blob): string {
  let existing = runtimeBlobIds.get(blob);
  if (!existing) {
    existing = generateId('blob');
    runtimeBlobIds.set(blob, existing);
  }
  return existing;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'blobId' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open local IndexedDB storage.'));
    };
  });

  return dbPromise;
}

function serializePageItem(
  item: StudioPageItem,
  blobsToWrite: Map<string, Blob>
): SerializedPageItem {
  let blobId: string | null = null;
  if (item.blob) {
    blobId = getOrAssignBlobId(item.blob);
    blobsToWrite.set(blobId, item.blob);
  }

  let thumbBlobId: string | null = null;
  const thumbBlob = getManagedBlob(item.thumbUrl);
  if (thumbBlob) {
    thumbBlobId = getOrAssignBlobId(thumbBlob);
    blobsToWrite.set(thumbBlobId, thumbBlob);
  }

  return {
    id: item.id,
    name: item.name,
    blobId,
    thumbBlobId,
    width: item.width,
    height: item.height,
    rotation: item.rotation,
    isBlank: item.isBlank,
    isBlankSpacer: item.isBlankSpacer,
    isSpacerOverridden: item.isSpacerOverridden,
    spacerOwnerId: item.spacerOwnerId,
    mimeType: item.mimeType,
  };
}

function pickCoverThumbBlobId(
  activeTab: ActiveTab,
  resizerItems: SerializedPageItem[],
  pdfPages: SerializedPageItem[]
): string | null {
  const findFirstThumb = (list: SerializedPageItem[]): string | null => {
    const nonSpacer = list.find(
      (p) => !p.isBlankSpacer && !p.isAutoSpacer && (p.thumbBlobId || p.blobId)
    );
    if (nonSpacer) return nonSpacer.thumbBlobId || nonSpacer.blobId;
    const anyThumb = list.find((p) => p.thumbBlobId || p.blobId);
    return anyThumb ? anyThumb.thumbBlobId || anyThumb.blobId : null;
  };

  if (activeTab === 'resizer') {
    return findFirstThumb(resizerItems) || findFirstThumb(pdfPages);
  }
  return findFirstThumb(pdfPages) || findFirstThumb(resizerItems);
}

function isStoredProjectRecord(raw: unknown): raw is StoredProjectRecord {
  if (!raw || typeof raw !== 'object') return false;
  const rec = raw as { id?: string; resizerItems?: unknown; pdfPages?: unknown };
  return (
    typeof rec.id === 'string' &&
    rec.id !== META_RECORD_ID &&
    Array.isArray(rec.resizerItems) &&
    Array.isArray(rec.pdfPages)
  );
}

function collectReferencedBlobIds(record: StoredProjectRecord, out: Set<string>): void {
  const addItem = (item: SerializedPageItem | null) => {
    if (!item) return;
    if (item.blobId) out.add(item.blobId);
    if (item.thumbBlobId) out.add(item.thumbBlobId);
  };
  if (record.coverThumbBlobId) out.add(record.coverThumbBlobId);
  record.resizerItems.forEach(addItem);
  record.pdfPages.forEach(addItem);
  addItem(record.backPageImage);
}

/**
 * Deletes orphaned blobs not referenced by any saved draft or project.
 */
async function pruneUnusedBlobs(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_PROJECTS, STORE_BLOBS], 'readwrite');
      const projectStore = tx.objectStore(STORE_PROJECTS);
      const blobStore = tx.objectStore(STORE_BLOBS);

      const projectsReq = projectStore.getAll();
      projectsReq.onsuccess = () => {
        const allRows = (projectsReq.result || []) as unknown[];
        const activeIds = new Set<string>();
        for (const row of allRows) {
          if (isStoredProjectRecord(row)) {
            collectReferencedBlobIds(row, activeIds);
          }
        }

        const keysReq = blobStore.getAllKeys();
        keysReq.onsuccess = () => {
          const allKeys = (keysReq.result || []) as string[];
          for (const key of allKeys) {
            if (!activeIds.has(key)) {
              blobStore.delete(key);
            }
          }
        };
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function setActiveDraftIdInDb(draftId: string | null): Promise<void> {
  const db = await openDb();
  const meta: MetaRecord = {
    id: META_RECORD_ID,
    activeDraftId: draftId,
    updatedAt: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(meta);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save active draft pointer.'));
  });
}

export async function getActiveDraftIdFromDb(): Promise<string | null> {
  const db = await openDb();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(META_RECORD_ID);
      req.onsuccess = () => {
        const meta = req.result as MetaRecord | undefined;
        resolve(meta?.activeDraftId ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveProjectToDb(
  id: string,
  name: string,
  snapshot: WorkspaceSnapshot,
  isAutosave = false
): Promise<SavedProjectMeta> {
  const db = await openDb();
  const blobsToWrite = new Map<string, Blob>();

  const serializedResizer = snapshot.resizerItems.map((item) =>
    serializePageItem(item, blobsToWrite)
  );
  const serializedPdf = snapshot.pdfPages.map((item) =>
    serializePageItem(item, blobsToWrite)
  );
  const coverThumbBlobId = pickCoverThumbBlobId(
    snapshot.activeTab,
    serializedResizer,
    serializedPdf
  );

  const record: StoredProjectRecord = {
    id,
    name,
    isAutosave,
    updatedAt: Date.now(),
    activeTab: snapshot.activeTab,
    resizerCount: snapshot.resizerItems.length,
    pdfCount: snapshot.pdfPages.length,
    coverThumbBlobId,
    resizerSettings: snapshot.resizerSettings,
    pdfSettings: snapshot.pdfSettings,
    pdfMode: snapshot.pdfMode,
    skipFirstTwoPages: snapshot.skipFirstTwoPages,
    skipFirstPagesCount: snapshot.skipFirstPagesCount,
    resizerItems: serializedResizer,
    pdfPages: serializedPdf,
    backPageImage: snapshot.backPageImage
      ? serializePageItem(snapshot.backPageImage, blobsToWrite)
      : null,
  };

  // Convert all Blobs/Files to durable ArrayBuffer payloads BEFORE opening the IDB transaction
  const durableEntries: Array<{
    blobId: string;
    data?: ArrayBuffer;
    blob?: Blob;
    mimeType: string;
  }> = [];
  for (const [blobId, blob] of blobsToWrite.entries()) {
    const payload = await blobToStoredPayload(blob);
    durableEntries.push({ blobId, ...payload });
  }

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_BLOBS, STORE_PROJECTS], 'readwrite');
    const blobStore = tx.objectStore(STORE_BLOBS);
    const projectStore = tx.objectStore(STORE_PROJECTS);

    for (const entry of durableEntries) {
      blobStore.put(entry);
    }
    projectStore.put(record);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save to IndexedDB.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB save aborted.'));
  });

  // Run lightweight background cleanup of unreferenced blobs
  void pruneUnusedBlobs(db);

  const coverBlob = coverThumbBlobId ? blobsToWrite.get(coverThumbBlobId) ?? null : null;

  return {
    id: record.id,
    name: record.name,
    updatedAt: record.updatedAt,
    activeTab: record.activeTab,
    resizerCount: record.resizerCount,
    pdfCount: record.pdfCount,
    pdfMode: record.pdfMode,
    coverThumbUrl: coverBlob ? createManagedUrl(coverBlob) : null,
  };
}

export async function renameProjectInDb(id: string, newName: string): Promise<void> {
  const db = await openDb();
  const trimmed = newName.trim();
  if (!trimmed) return;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.get(id);
    req.onsuccess = () => {
      const record = req.result;
      if (isStoredProjectRecord(record)) {
        store.put({
          ...record,
          name: trimmed,
          updatedAt: Date.now(),
        });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to rename draft.'));
  });
}

async function readBlobsMap(
  db: IDBDatabase,
  ids: Set<string>
): Promise<Map<string, Blob>> {
  const rawRows: Array<{
    blobId: string;
    data?: ArrayBuffer;
    blob?: Blob;
    mimeType?: string;
  }> = [];
  const result = new Map<string, Blob>();
  if (ids.size === 0) return result;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const store = tx.objectStore(STORE_BLOBS);

    for (const blobId of ids) {
      const req = store.get(blobId);
      req.onsuccess = () => {
        const row = req.result as
          | { blobId: string; data?: ArrayBuffer; blob?: Blob; mimeType?: string }
          | undefined;
        if (row) {
          rawRows.push(row);
        }
      };
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to read saved images.'));
  });

  for (const row of rawRows) {
    if (row.data && row.data.byteLength > 0) {
      const freshBlob = new Blob([row.data], {
        type: row.mimeType || 'image/jpeg',
      });
      runtimeBlobIds.set(freshBlob, row.blobId);
      serializedBufferCache.set(freshBlob, {
        data: row.data,
        mimeType: row.mimeType || 'image/jpeg',
      });
      result.set(row.blobId, freshBlob);
    } else if (row.blob) {
      // Legacy Blob/File row: verify readability and materialize into fresh Blob if possible
      try {
        const buf = await row.blob.arrayBuffer();
        if (buf.byteLength > 0) {
          const freshBlob = new Blob([buf], {
            type: row.mimeType || row.blob.type || 'image/jpeg',
          });
          runtimeBlobIds.set(freshBlob, row.blobId);
          serializedBufferCache.set(freshBlob, {
            data: buf,
            mimeType: row.mimeType || row.blob.type || 'image/jpeg',
          });
          result.set(row.blobId, freshBlob);
          continue;
        }
      } catch {
        // Legacy handle expired/unreadable; skip broken blob so fallback thumbUrl/template can take over
        continue;
      }
      runtimeBlobIds.set(row.blob, row.blobId);
      result.set(row.blobId, row.blob);
    }
  }

  return result;
}

async function deserializePageItem(
  serialized: SerializedPageItem,
  blobsMap: Map<string, Blob>
): Promise<StudioPageItem> {
  const fullBlob = serialized.blobId ? blobsMap.get(serialized.blobId) ?? null : null;
  let thumbUrl: string | null = null;

  if (serialized.thumbBlobId) {
    const thumbBlob = blobsMap.get(serialized.thumbBlobId);
    if (thumbBlob) {
      thumbUrl = createManagedUrl(thumbBlob);
    }
  }

  if (!thumbUrl && fullBlob) {
    try {
      const generated = await createThumbnailFromBlob(fullBlob);
      thumbUrl = generated.thumbUrl;
    } catch {
      thumbUrl = createManagedUrl(fullBlob);
    }
  }

  return {
    id: serialized.id,
    name: serialized.name,
    blob: fullBlob,
    thumbUrl,
    width: serialized.width,
    height: serialized.height,
    rotation: serialized.rotation || 0,
    isBlank: serialized.isBlank || (!fullBlob && !thumbUrl),
    isBlankSpacer: Boolean(serialized.isBlankSpacer || serialized.isAutoSpacer),
    isSpacerOverridden: Boolean(serialized.isSpacerOverridden),
    spacerOwnerId: serialized.spacerOwnerId,
    mimeType: serialized.mimeType || fullBlob?.type || 'image/jpeg',
  };
}

export async function loadProjectFromDb(id: string): Promise<RestoredProject | null> {
  const db = await openDb();

  const record = await new Promise<StoredProjectRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.get(id);
    req.onsuccess = () => {
      const raw = req.result;
      resolve(isStoredProjectRecord(raw) ? raw : null);
    };
    req.onerror = () => reject(tx.error || new Error('Failed to read saved draft.'));
  });

  if (!record) return null;

  const neededBlobIds = new Set<string>();
  collectReferencedBlobIds(record, neededBlobIds);
  const blobsMap = await readBlobsMap(db, neededBlobIds);

  const resizerItems: StudioPageItem[] = [];
  for (const s of record.resizerItems || []) {
    resizerItems.push(await deserializePageItem(s, blobsMap));
  }

  const backPageImage = record.backPageImage
    ? await deserializePageItem(record.backPageImage, blobsMap)
    : null;

  const pdfPages: StudioPageItem[] = [];
  for (const s of record.pdfPages || []) {
    const page = await deserializePageItem(s, blobsMap);
    // Ensure every non-overridden My Book blank spacer always points to the
    // live restored blankPageTemplate Blob & thumbnail (never a missing/stale ref).
    if (page.isBlankSpacer && !page.isSpacerOverridden && backPageImage) {
      const liveBlob = backPageImage.blob || page.blob;
      const liveThumb =
        page.thumbUrl || retainManagedUrl(backPageImage.thumbUrl);
      pdfPages.push({
        ...page,
        blob: liveBlob,
        thumbUrl: liveThumb,
        isBlank: !liveBlob && !liveThumb,
        mimeType: backPageImage.mimeType || page.mimeType,
      });
    } else {
      pdfPages.push(page);
    }
  }

  return {
    id: record.id,
    name: record.name,
    updatedAt: record.updatedAt,
    activeTab: record.activeTab || 'resizer',
    resizerItems,
    resizerSettings: record.resizerSettings,
    pdfPages,
    pdfSettings: record.pdfSettings,
    pdfMode: record.pdfMode || 'normal',
    skipFirstTwoPages: Boolean(record.skipFirstTwoPages),
    skipFirstPagesCount:
      typeof record.skipFirstPagesCount === 'number' &&
      Number.isFinite(record.skipFirstPagesCount)
        ? Math.max(0, Math.floor(record.skipFirstPagesCount))
        : record.skipFirstTwoPages
          ? 2
          : 3,
    backPageImage,
  };
}

export async function listSavedProjects(): Promise<SavedProjectMeta[]> {
  const db = await openDb();
  const rows = await new Promise<unknown[]>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []) as unknown[]);
    req.onerror = () => reject(req.error || new Error('Failed to list saved drafts.'));
  });

  const validRecords = rows
    .filter(isStoredProjectRecord)
    .filter((r) => !r.isAutosave && r.id !== AUTOSAVE_PROJECT_ID)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const coverIds = new Set<string>();
  const resolvedCoverIdByProject = new Map<string, string | null>();
  for (const r of validRecords) {
    const thumbId =
      r.coverThumbBlobId ??
      pickCoverThumbBlobId(r.activeTab || 'resizer', r.resizerItems || [], r.pdfPages || []);
    resolvedCoverIdByProject.set(r.id, thumbId);
    if (thumbId) coverIds.add(thumbId);
  }

  const coverBlobs = await readBlobsMap(db, coverIds);

  return validRecords.map((r) => {
    const thumbId = resolvedCoverIdByProject.get(r.id) ?? null;
    const blob = thumbId ? coverBlobs.get(thumbId) ?? null : null;
    return {
      id: r.id,
      name: r.name,
      updatedAt: r.updatedAt,
      activeTab: r.activeTab || 'resizer',
      resizerCount: r.resizerCount,
      pdfCount: r.pdfCount,
      pdfMode: r.pdfMode || 'normal',
      coverThumbUrl: blob ? createManagedUrl(blob) : null,
    };
  });
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete draft.'));
  });
  void pruneUnusedBlobs(db);
}
