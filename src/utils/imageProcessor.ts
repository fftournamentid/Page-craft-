import JSZip from 'jszip';
import {
  ResizerFitMode,
  ResizerSettings,
  RotationDegrees,
  StudioPageItem,
  getResizerTargetDimensions,
} from '../types/studio';
import { createManagedUrl, retainManagedUrl } from './blobRegistry';

let idCounter = 0;

export function generateId(prefix = 'pg'): string {
  idCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${idCounter}_${Math.random().toString(36).slice(2, 8)}`;
}

export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export function isSupportedImageFile(file: File): boolean {
  const type = file.type.toLowerCase();
  if (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    type === 'image/png' ||
    type === 'image/webp'
  ) {
    return true;
  }
  const ext = file.name.toLowerCase().split('.').pop() || '';
  return ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
}

/**
 * Loads an image Blob into either an ImageBitmap (fast, off-main-thread decode)
 * or an HTMLImageElement fallback. Caller must call `cleanup()` immediately after drawing.
 */
export async function decodeImageBlob(blob: Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const tempUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => {
          URL.revokeObjectURL(tempUrl);
          img.src = '';
        },
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error('Failed to decode image'));
    };
    img.src = tempUrl;
  });
}

/**
 * Generates a lightweight display thumbnail (max 420px on longest side)
 * so 80-100+ high-res 300 DPI images render smoothly without exhausting mobile RAM.
 */
export async function createThumbnailFromBlob(
  blob: Blob,
  maxSide = 420
): Promise<{ thumbUrl: string; width: number; height: number }> {
  const decoded = await decodeImageBlob(blob);
  try {
    const { source, width, height } = decoded;
    const scale = Math.min(1, maxSide / Math.max(width, height, 1));
    const thumbW = Math.max(1, Math.round(width * scale));
    const thumbH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = thumbW;
    canvas.height = thumbH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { thumbUrl: createManagedUrl(blob), width, height };
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, thumbW, thumbH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, thumbW, thumbH);

    const thumbBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82)
    );

    canvas.width = 0;
    canvas.height = 0;

    if (thumbBlob) {
      return { thumbUrl: createManagedUrl(thumbBlob), width, height };
    }
    return { thumbUrl: createManagedUrl(blob), width, height };
  } finally {
    decoded.cleanup();
  }
}

export async function ingestImageFiles(
  files: FileList | File[],
  onProgress?: (current: number, total: number) => void
): Promise<StudioPageItem[]> {
  const validFiles = Array.from(files).filter(isSupportedImageFile);
  const items: StudioPageItem[] = [];

  for (let i = 0; i < validFiles.length; i++) {
    const file = validFiles[i];
    try {
      // Materialize File bytes into a standalone in-memory Blob immediately so
      // Android/iOS temporary content:// file handles can never expire later.
      let durableBlob: Blob = file;
      try {
        const buffer = await file.arrayBuffer();
        if (buffer.byteLength > 0) {
          durableBlob = new Blob([buffer], {
            type: file.type || 'image/jpeg',
          });
        }
      } catch {
        durableBlob = file;
      }

      const { thumbUrl, width, height } = await createThumbnailFromBlob(durableBlob);
      items.push({
        id: generateId('img'),
        name: file.name,
        blob: durableBlob,
        thumbUrl,
        width,
        height,
        rotation: 0,
        mimeType: durableBlob.type || file.type || 'image/jpeg',
      });
    } catch {
      // Skip corrupted files without halting batch
    }
    onProgress?.(i + 1, validFiles.length);
    if ((i + 1) % 4 === 0) {
      await yieldToMain();
    }
  }

  return items;
}

/**
 * Creates a safe clone of an existing StudioPageItem, retaining its managed thumbnail URL
 * and sharing the immutable full-res Blob (near-zero extra RAM).
 */
export function clonePageItem(item: StudioPageItem, nameSuffix?: string): StudioPageItem {
  return {
    ...item,
    id: generateId('pg'),
    name: nameSuffix ? appendNameSuffix(item.name, nameSuffix) : item.name,
    thumbUrl: retainManagedUrl(item.thumbUrl),
  };
}

export function createBlankPageItem(width = 2550, height = 3300): StudioPageItem {
  return {
    id: generateId('blank'),
    name: 'Blank White Page',
    blob: null,
    thumbUrl: null,
    width,
    height,
    rotation: 0,
    isBlank: true,
    mimeType: 'image/png',
  };
}

function appendNameSuffix(filename: string, suffix: string): string {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0) return `${filename}${suffix}`;
  return `${filename.slice(0, dotIdx)}${suffix}${filename.slice(dotIdx)}`;
}

export interface DrawFormattedOptions {
  fitMode: ResizerFitMode;
  marginPercent: number;
  backgroundColor: string;
  rotation: RotationDegrees;
}

/**
 * Pure WYSIWYG Canvas renderer used identically for both Live Preview cards
 * and Full-DPI 300 DPI Export (ZIP & Send to PDF Builder).
 */
export function drawFormattedPage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  options: DrawFormattedOptions
): void {
  const { fitMode, marginPercent, backgroundColor, rotation } = options;

  // 1. Fill canvas background
  ctx.save();
  ctx.fillStyle = backgroundColor || '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);

  // 2. Compute uniform inner safe area with margin
  const clampedMargin = Math.max(0, Math.min(15, marginPercent));
  const marginPx = Math.round(Math.min(targetW, targetH) * (clampedMargin / 100));
  const availW = Math.max(1, targetW - marginPx * 2);
  const availH = Math.max(1, targetH - marginPx * 2);

  // Clip to inner safe area (essential for 'cover' mode when margin > 0)
  ctx.beginPath();
  ctx.rect(marginPx, marginPx, availW, availH);
  ctx.clip();

  // 3. Determine effective source dimensions after rotation
  const isRotatedOdd = rotation === 90 || rotation === 270;
  const effSrcW = isRotatedOdd ? srcH : srcW;
  const effSrcH = isRotatedOdd ? srcW : srcH;

  // 4. Calculate destination visual box inside [availW, availH]
  let drawVisW = availW;
  let drawVisH = availH;

  if (fitMode === 'contain') {
    const scale = Math.min(availW / effSrcW, availH / effSrcH);
    drawVisW = effSrcW * scale;
    drawVisH = effSrcH * scale;
  } else if (fitMode === 'cover') {
    const scale = Math.max(availW / effSrcW, availH / effSrcH);
    drawVisW = effSrcW * scale;
    drawVisH = effSrcH * scale;
  } else {
    // stretch
    drawVisW = availW;
    drawVisH = availH;
  }

  // 5. Translate to center of target canvas, rotate, and draw
  const centerX = marginPx + availW / 2;
  const centerY = marginPx + availH / 2;

  ctx.translate(centerX, centerY);
  if (rotation !== 0) {
    ctx.rotate((rotation * Math.PI) / 180);
  }

  // Before rotation, the local rect dimensions correspond to unrotated axes
  const localW = isRotatedOdd ? drawVisH : drawVisW;
  const localH = isRotatedOdd ? drawVisW : drawVisH;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, -localW / 2, -localH / 2, localW, localH);
  ctx.restore();
}

/**
 * Renders a batch of items at full target DPI using a single reused canvas
 * to minimize peak memory footprint on mobile devices.
 */
export async function renderResizedBatch(
  items: StudioPageItem[],
  settings: ResizerSettings,
  onProgress: (current: number, total: number, message: string) => void
): Promise<Array<{ blob: Blob; filename: string; width: number; height: number }>> {
  const { widthPx, heightPx } = getResizerTargetDimensions(settings);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable.');
  }

  const mimeType = settings.exportFormat === 'jpg' ? 'image/jpeg' : 'image/png';
  const ext = settings.exportFormat === 'jpg' ? 'jpg' : 'png';
  const quality = settings.exportFormat === 'jpg' ? 0.94 : undefined;
  const padLen = Math.max(3, String(items.length).length);

  const results: Array<{ blob: Blob; filename: string; width: number; height: number }> = [];

  try {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      onProgress(
        i + 1,
        items.length,
        `Rendering page ${i + 1} of ${items.length} (${widthPx}×${heightPx}px)…`
      );
      await yieldToMain();

      if (item.blob) {
        const decoded = await decodeImageBlob(item.blob);
        try {
          drawFormattedPage(
            ctx,
            decoded.source,
            decoded.width,
            decoded.height,
            widthPx,
            heightPx,
            {
              fitMode: settings.fitMode,
              marginPercent: settings.marginPercent,
              backgroundColor: settings.backgroundColor,
              rotation: item.rotation,
            }
          );
        } finally {
          decoded.cleanup();
        }
      } else {
        ctx.fillStyle = settings.backgroundColor || '#FFFFFF';
        ctx.fillRect(0, 0, widthPx, heightPx);
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error(`Failed to encode page ${i + 1}`));
          },
          mimeType,
          quality
        );
      });

      const pageNum = String(i + 1).padStart(padLen, '0');
      results.push({
        blob,
        filename: `page-${pageNum}.${ext}`,
        width: widthPx,
        height: heightPx,
      });
    }
  } finally {
    // Release backing store RAM immediately
    canvas.width = 0;
    canvas.height = 0;
  }

  return results;
}

export async function exportResizedZip(
  items: StudioPageItem[],
  settings: ResizerSettings,
  onProgress: (current: number, total: number, message: string) => void
): Promise<void> {
  const rendered = await renderResizedBatch(items, settings, onProgress);
  const zip = new JSZip();

  for (const entry of rendered) {
    zip.file(entry.filename, entry.blob);
  }

  onProgress(items.length, items.length, 'Packaging ZIP archive…');
  await yieldToMain();

  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 3 },
    },
    (meta) => {
      onProgress(
        Math.round((meta.percent / 100) * items.length),
        items.length,
        `Packaging ZIP archive (${Math.round(meta.percent)}%)…`
      );
    }
  );

  downloadBlob(zipBlob, 'PageCraft-Resized-Pages.zip');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);
}
