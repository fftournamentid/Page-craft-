import { PDFDocument, PDFImage, degrees } from 'pdf-lib';
import {
  PdfMarginId,
  PdfPageSizeId,
  PdfSettings,
  RotationDegrees,
  StudioPageItem,
  getPdfAutoFirstDimensionsPt,
  getPdfCustomDimensionsPt,
} from '../types/studio';
import { getManagedBlob } from './blobRegistry';
import { downloadBlob, yieldToMain } from './imageProcessor';

// Standard PDF dimensions in points (72 pt = 1 inch)
const PAGE_SIZES_PT: Record<
  Exclude<PdfPageSizeId, 'fit' | 'custom' | 'auto-first'>,
  { w: number; h: number }
> = {
  'us-letter': { w: 8.5 * 72, h: 11 * 72 }, // 612 x 792
  a4: { w: 8.27 * 72, h: 11.69 * 72 }, // 595.44 x 841.68
  'custom-8x11-5': { w: 8 * 72, h: 11.5 * 72 }, // 576 x 828
};

const MARGINS_PT: Record<PdfMarginId, number> = {
  none: 0,
  small: 24, // ~0.33 in
  big: 54, // ~0.75 in
};

// Safe mobile canvas bounds: preserves full 300 DPI for 8.5×11 (2550×3300 = 8.4MP)
// while preventing iOS Safari / Android Chrome canvas OOM crashes (~16.7MP cap).
const MAX_CANVAS_SIDE = 3600;
const MAX_CANVAS_AREA = 12_500_000;

interface DecodedImageResult {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

/**
 * Inspects file magic bytes to detect the true MIME type regardless of filename extension.
 */
function sniffImageMimeType(bytes: Uint8Array, fallbackMime: string): string {
  if (bytes.length >= 4) {
    // PNG: 89 50 4E 47
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return 'image/png';
    }
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    // WebP: RIFF....WEBP
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    // GIF: GIF8
    if (
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38
    ) {
      return 'image/gif';
    }
    // BMP: BM
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return 'image/bmp';
    }
  }
  return fallbackMime || 'image/jpeg';
}

function loadHtmlImageFromSrc(
  src: string,
  revokeOnCleanup = false
): Promise<DecodedImageResult> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (width <= 0 || height <= 0) {
        if (revokeOnCleanup) URL.revokeObjectURL(src);
        reject(new Error('Decoded image has zero dimensions'));
        return;
      }
      resolve({
        source: img,
        width,
        height,
        cleanup: () => {
          if (revokeOnCleanup) URL.revokeObjectURL(src);
          img.src = '';
        },
      });
    };
    img.onerror = () => {
      if (revokeOnCleanup) URL.revokeObjectURL(src);
      reject(new Error('HTMLImageElement failed to decode image'));
    };
    img.src = src;
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('FileReader did not produce a data URL'));
      }
    };
    reader.onerror = () =>
      reject(reader.error || new Error('FileReader failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Decodes a stored Blob/File directly from its binary bytes (never via stale ObjectURLs):
 * 1. Sniffs actual magic bytes and builds a fresh Blob with the true MIME type
 * 2. Tries `createImageBitmap(freshBlob)` (fast off-main-thread decode)
 * 3. Falls back to `HTMLImageElement` with a temporary ObjectURL
 * 4. Final fallback to `HTMLImageElement` with a FileReader DataURL
 */
async function decodeBlobReliably(
  sourceBlob: Blob,
  hintMimeType: string
): Promise<DecodedImageResult> {
  let freshBlob: Blob = sourceBlob;
  try {
    const buffer = await sourceBlob.arrayBuffer();
    if (!buffer || buffer.byteLength === 0) {
      throw new Error('Image file is empty');
    }
    const rawBytes = new Uint8Array(buffer);
    const trueMime = sniffImageMimeType(rawBytes, sourceBlob.type || hintMimeType);
    freshBlob = new Blob([rawBytes], { type: trueMime });
  } catch (err) {
    // Even if arrayBuffer() fails on a quirky blob, let HTMLImageElement / DataURL try below
    if (err instanceof Error && err.message === 'Image file is empty') {
      throw err;
    }
  }

  // Attempt 1: createImageBitmap
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(freshBlob);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall through to HTMLImageElement
    }
  }

  // Attempt 2: HTMLImageElement via fresh ObjectURL
  try {
    const tempUrl = URL.createObjectURL(freshBlob);
    return await loadHtmlImageFromSrc(tempUrl, true);
  } catch {
    // Fall through to DataURL fallback
  }

  // Attempt 3: HTMLImageElement via DataURL (handles WebViews / strict blob URL contexts)
  const dataUrl = await blobToDataUrl(freshBlob);
  return await loadHtmlImageFromSrc(dataUrl, false);
}

/**
 * Draws any decoded CanvasImageSource onto a clean white-background offscreen canvas,
 * exports clean JPEG (quality 0.92) bytes, immediately releases canvas memory, and
 * embeds into pdf-lib.
 */
async function embedDecodedImageAsJpeg(
  pdfDoc: PDFDocument,
  decoded: DecodedImageResult
): Promise<PDFImage> {
  let targetW = decoded.width;
  let targetH = decoded.height;

  // Clamp extreme dimensions safely for mobile GPU/canvas memory limits
  const maxSideScale = Math.min(
    1,
    MAX_CANVAS_SIDE / Math.max(targetW, targetH, 1)
  );
  targetW = Math.max(1, Math.round(targetW * maxSideScale));
  targetH = Math.max(1, Math.round(targetH * maxSideScale));

  const area = targetW * targetH;
  if (area > MAX_CANVAS_AREA) {
    const areaScale = Math.sqrt(MAX_CANVAS_AREA / area);
    targetW = Math.max(1, Math.round(targetW * areaScale));
    targetH = Math.max(1, Math.round(targetH * areaScale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  let jpegBytes: Uint8Array;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }

    // Solid white background ensures transparent PNG/WebP artwork prints cleanly
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

    // Release bitmap / source immediately after drawing before encoding
    decoded.cleanup();

    const encodedBlob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92);
      } catch {
        resolve(null);
      }
    });

    if (encodedBlob && encodedBlob.size > 0) {
      jpegBytes = new Uint8Array(await encodedBlob.arrayBuffer());
    } else {
      // Fallback for browsers where canvas.toBlob returns null under memory pressure
      const fallbackDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      jpegBytes = dataUrlToUint8Array(fallbackDataUrl);
    }
  } catch (err) {
    decoded.cleanup();
    throw err;
  } finally {
    // Explicitly release backing store memory on mobile browsers after every single page
    canvas.width = 0;
    canvas.height = 0;
  }

  return await pdfDoc.embedJpg(jpegBytes);
}

/**
 * Multi-stage resilient decoder for a StudioPageItem:
 * 1. Tries all available full-res Blobs (live blankPageTemplate.blob and/or item.blob)
 * 2. Falls back to the managed preview Blob behind thumbUrl (if available)
 * 3. Falls back to loading the live previewUrl/dataUrl directly onto HTMLImageElement -> canvas -> JPEG
 */
async function renderPageSourceToPdfImage(
  pdfDoc: PDFDocument,
  candidateBlobs: Array<Blob | null | undefined>,
  candidatePreviewUrls: Array<string | null | undefined>,
  hintMimeType: string
): Promise<PDFImage> {
  const triedBlobs = new Set<Blob>();

  // Stage 1: Full-res Blobs
  for (const blob of candidateBlobs) {
    if (!blob || triedBlobs.has(blob)) continue;
    triedBlobs.add(blob);
    try {
      const decoded = await decodeBlobReliably(blob, hintMimeType);
      return await embedDecodedImageAsJpeg(pdfDoc, decoded);
    } catch {
      // Try next candidate
    }
  }

  // Stage 2: Managed thumbnail/preview Blobs (if full-res File handle was corrupted in an older draft)
  for (const url of candidatePreviewUrls) {
    const thumbBlob = getManagedBlob(url);
    if (!thumbBlob || triedBlobs.has(thumbBlob)) continue;
    triedBlobs.add(thumbBlob);
    try {
      const decoded = await decodeBlobReliably(thumbBlob, 'image/jpeg');
      return await embedDecodedImageAsJpeg(pdfDoc, decoded);
    } catch {
      // Try next candidate
    }
  }

  // Stage 3: Load dataUrl / previewUrl directly onto HTMLImageElement -> canvas -> JPEG
  const triedUrls = new Set<string>();
  for (const url of candidatePreviewUrls) {
    if (!url || triedUrls.has(url)) continue;
    triedUrls.add(url);
    try {
      const decoded = await loadHtmlImageFromSrc(url, false);
      return await embedDecodedImageAsJpeg(pdfDoc, decoded);
    } catch {
      // Try next candidate
    }
  }

  throw new Error('All decode fallbacks failed');
}

/**
 * Computes exact pdf-lib drawImage parameters so a rotated image lands
 * centered inside the visual bounding box (bx, by, visW, visH).
 */
function getRotatedDrawParams(
  bx: number,
  by: number,
  visW: number,
  visH: number,
  rotation: RotationDegrees
): {
  x: number;
  y: number;
  width: number;
  height: number;
  rotate: ReturnType<typeof degrees>;
} {
  switch (rotation) {
    case 90:
      return {
        x: bx,
        y: by + visH,
        width: visH,
        height: visW,
        rotate: degrees(-90),
      };
    case 180:
      return {
        x: bx + visW,
        y: by + visH,
        width: visW,
        height: visH,
        rotate: degrees(180),
      };
    case 270:
      return {
        x: bx + visW,
        y: by,
        width: visH,
        height: visW,
        rotate: degrees(90),
      };
    case 0:
    default:
      return {
        x: bx,
        y: by,
        width: visW,
        height: visH,
        rotate: degrees(0),
      };
  }
}

export async function buildAndDownloadPdf(
  pages: StudioPageItem[],
  settings: PdfSettings,
  onProgress: (current: number, total: number, message: string) => void,
  blankPageTemplate?: StudioPageItem | null
): Promise<void> {
  if (pages.length === 0) {
    throw new Error('Add at least one page before converting to PDF.');
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('PageCraft Studio');
  pdfDoc.setProducer('PageCraft Studio');

  const marginPt = MARGINS_PT[settings.margin];

  // Decode & embed shared My Book blank spacer image ONLY ONCE and reuse on all spacer pages.
  let cachedBlankPdfImage: PDFImage | null = null;

  // Cache embedded images by Blob reference so duplicated/copied pages
  // are decoded, canvas-rendered, and embedded ONLY ONCE in the final PDF.
  const embeddedCache = new Map<Blob, PDFImage>();

  let lastKnownFitSize = {
    w: PAGE_SIZES_PT['us-letter'].w,
    h: PAGE_SIZES_PT['us-letter'].h,
  };
  const firstImagePage = pages.find((p) => !p.isBlank && (p.blob || p.thumbUrl)) || null;
  const autoFirstDims = getPdfAutoFirstDimensionsPt(settings, firstImagePage);

  // Process sequentially one-by-one to keep mobile RAM low across 85+ pages
  for (let i = 0; i < pages.length; i++) {
    const item = pages[i];
    const pageNumber = i + 1;
    onProgress(
      pageNumber,
      pages.length,
      `Building page ${pageNumber} of ${pages.length}…`
    );
    await yieldToMain();

    const isSharedBlankSpacer = Boolean(
      item.isBlankSpacer && !item.isSpacerOverridden
    );
    const hasSharedBlankAsset = Boolean(
      isSharedBlankSpacer &&
        (blankPageTemplate?.blob ||
          blankPageTemplate?.thumbUrl ||
          item.blob ||
          item.thumbUrl)
    );
    const isPlainWhiteSheet = isSharedBlankSpacer
      ? !hasSharedBlankAsset
      : Boolean(item.isBlank || (!item.blob && !item.thumbUrl));

    let embeddedImg: PDFImage | null = null;

    if (!isPlainWhiteSheet) {
      if (isSharedBlankSpacer) {
        if (cachedBlankPdfImage) {
          // Reuse single embedded PDFImage across every blank spacer page
          embeddedImg = cachedBlankPdfImage;
        } else {
          try {
            const candidateBlobs = [blankPageTemplate?.blob, item.blob];
            const candidateUrls = [blankPageTemplate?.thumbUrl, item.thumbUrl];
            const hintMime =
              blankPageTemplate?.mimeType || item.mimeType || 'image/jpeg';

            cachedBlankPdfImage = await renderPageSourceToPdfImage(
              pdfDoc,
              candidateBlobs,
              candidateUrls,
              hintMime
            );
            embeddedImg = cachedBlankPdfImage;
            if (blankPageTemplate?.blob) {
              embeddedCache.set(blankPageTemplate.blob, cachedBlankPdfImage);
            }
            if (item.blob) {
              embeddedCache.set(item.blob, cachedBlankPdfImage);
            }
          } catch {
            throw new Error(
              `Could not decode Page ${pageNumber} ("${item.name}"). The blank page image could not be read — try re-uploading your Blank Page and convert again.`
            );
          }
        }
      } else {
        const cached = item.blob ? embeddedCache.get(item.blob) : undefined;
        if (cached) {
          embeddedImg = cached;
        } else {
          try {
            embeddedImg = await renderPageSourceToPdfImage(
              pdfDoc,
              [item.blob],
              [item.thumbUrl],
              item.mimeType || 'image/jpeg'
            );
            if (item.blob) {
              embeddedCache.set(item.blob, embeddedImg);
            }
          } catch {
            throw new Error(
              `Could not decode Page ${pageNumber} ("${item.name}"). The image file appears corrupted — please replace or remove this page and try again.`
            );
          }
        }
      }
    }

    const isRotatedOdd = item.rotation === 90 || item.rotation === 270;
    const rawImgW = embeddedImg ? embeddedImg.width : item.width || 2550;
    const rawImgH = embeddedImg ? embeddedImg.height : item.height || 3300;
    const effImgW = isRotatedOdd ? rawImgH : rawImgW;
    const effImgH = isRotatedOdd ? rawImgW : rawImgH;

    let pageW: number;
    let pageH: number;

    if (settings.pageSize === 'auto-first') {
      pageW = autoFirstDims.widthPt;
      pageH = autoFirstDims.heightPt;
    } else if (settings.pageSize === 'fit') {
      if (isPlainWhiteSheet) {
        pageW = lastKnownFitSize.w;
        pageH = lastKnownFitSize.h;
      } else {
        const effectiveDpi = Math.max(effImgW, effImgH) >= 1500 ? 300 : 96;
        pageW = Math.max(72, (effImgW / effectiveDpi) * 72) + marginPt * 2;
        pageH = Math.max(72, (effImgH / effectiveDpi) * 72) + marginPt * 2;
        lastKnownFitSize = { w: pageW, h: pageH };
      }
    } else if (settings.pageSize === 'custom') {
      const customDims = getPdfCustomDimensionsPt(settings);
      pageW = customDims.widthPt;
      pageH = customDims.heightPt;
    } else {
      const preset = PAGE_SIZES_PT[settings.pageSize];
      if (settings.orientation === 'landscape') {
        pageW = Math.max(preset.w, preset.h);
        pageH = Math.min(preset.w, preset.h);
      } else {
        pageW = Math.min(preset.w, preset.h);
        pageH = Math.max(preset.w, preset.h);
      }
    }

    const page = pdfDoc.addPage([pageW, pageH]);

    if (embeddedImg) {
      const availW = Math.max(1, pageW - marginPt * 2);
      const availH = Math.max(1, pageH - marginPt * 2);

      const scale = Math.min(availW / effImgW, availH / effImgH);
      const visW = effImgW * scale;
      const visH = effImgH * scale;

      const bx = marginPt + (availW - visW) / 2;
      const by = marginPt + (availH - visH) / 2;

      const drawParams = getRotatedDrawParams(
        bx,
        by,
        visW,
        visH,
        item.rotation
      );
      page.drawImage(embeddedImg, drawParams);
    }
  }

  onProgress(pages.length, pages.length, 'Finalizing PDF document…');
  await yieldToMain();

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const pdfBlob = new Blob([new Uint8Array(pdfBytes)], {
    type: 'application/pdf',
  });

  const trimmedName = (settings.filename || 'PageCraft-Book.pdf').trim();
  const safeFilename = trimmedName.toLowerCase().endsWith('.pdf')
    ? trimmedName
    : `${trimmedName || 'PageCraft-Book'}.pdf`;

  downloadBlob(pdfBlob, safeFilename);
}
