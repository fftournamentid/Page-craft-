/**
 * Reference-counted ObjectURL registry.
 * Allows duplicated, copied, and transferred pages to safely share the same
 * lightweight thumbnail URL without leaking memory or revoking URLs still in use.
 * Also retains a reference to the tiny thumbnail Blob so IndexedDB persistence
 * can restore 100+ page thumbnails instantaneously without re-decoding full-res images.
 */

const refCounts = new Map<string, number>();
const blobByUrl = new Map<string, Blob>();

export function createManagedUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  refCounts.set(url, 1);
  blobByUrl.set(url, blob);
  return url;
}

export function getManagedBlob(url: string | null | undefined): Blob | null {
  if (!url) return null;
  return blobByUrl.get(url) ?? null;
}

export function retainManagedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const current = refCounts.get(url);
  if (current !== undefined) {
    refCounts.set(url, current + 1);
  }
  return url;
}

export function releaseManagedUrl(url: string | null | undefined): void {
  if (!url) return;
  const current = refCounts.get(url);
  if (current === undefined) return;
  if (current <= 1) {
    refCounts.delete(url);
    blobByUrl.delete(url);
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore already revoked URLs
    }
  } else {
    refCounts.set(url, current - 1);
  }
}

export function releaseManyManagedUrls(urls: Array<string | null | undefined>): void {
  for (const url of urls) {
    releaseManagedUrl(url);
  }
}
