import { BroadcastInput } from '../types/broadcast';

const DB_NAME = 'switchboard_media_db_v1';
const STORE_NAME = 'media_blobs';

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open media DB'));
  });
}

export async function saveMediaBlob(storageId: string, blob: Blob): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, storageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage quota or private-browsing IndexedDB restrictions
  }
}

export async function loadMediaBlob(storageId: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(storageId);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function deleteMediaBlob(storageId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(storageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function rehydrateInputMedia(
  input: BroadcastInput
): Promise<{ input: BroadcastInput; missingMedia: boolean }> {
  let missingMedia = false;
  let next: BroadcastInput = { ...input };

  if (input.mediaStorageId) {
    const blob = await loadMediaBlob(input.mediaStorageId);
    if (blob) {
      next = { ...next, src: URL.createObjectURL(blob), mediaStatus: 'ready' };
    } else if (input.src?.startsWith('blob:')) {
      missingMedia = true;
      next = { ...next, mediaStatus: 'error' };
    }
  } else if (input.src?.startsWith('blob:')) {
    missingMedia = true;
    next = { ...next, mediaStatus: 'error' };
  }

  if (input.slideStorageIds && input.slideStorageIds.length > 0) {
    const rehydratedSlides: string[] = [];
    for (let i = 0; i < input.slideStorageIds.length; i++) {
      const sid = input.slideStorageIds[i];
      if (sid) {
        const blob = await loadMediaBlob(sid);
        if (blob) {
          rehydratedSlides.push(URL.createObjectURL(blob));
          continue;
        }
      }
      missingMedia = true;
      rehydratedSlides.push('');
    }
    next = { ...next, slides: rehydratedSlides.filter(Boolean) };
  } else if (input.slides && input.slides.some((s) => s.startsWith('blob:'))) {
    missingMedia = true;
    next = { ...next, slides: [], mediaStatus: 'error' };
  }

  if (input.playlistItems && input.playlistItems.length > 0) {
    const rehydratedItems = [];
    for (const item of input.playlistItems) {
      if (item.storageId) {
        const blob = await loadMediaBlob(item.storageId);
        if (blob) {
          rehydratedItems.push({ ...item, url: URL.createObjectURL(blob) });
          continue;
        }
      }
      if (item.url.startsWith('blob:')) {
        missingMedia = true;
      } else {
        rehydratedItems.push(item);
      }
    }
    next = {
      ...next,
      playlistItems: rehydratedItems,
      slides: rehydratedItems.map((i) => i.url),
    };
  }

  return { input: next, missingMedia };
}
