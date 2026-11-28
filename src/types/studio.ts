export type ActiveTab = 'resizer' | 'pdf';

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface StudioPageItem {
  id: string;
  name: string;
  /** Full-resolution Blob (null for blank white pages) */
  blob: Blob | null;
  /** Lightweight display thumbnail ObjectURL managed via blobRegistry */
  thumbUrl: string | null;
  /** Original pixel dimensions */
  width: number;
  height: number;
  /** Clockwise rotation in degrees */
  rotation: RotationDegrees;
  /** True when inserted as a plain blank white sheet */
  isBlank?: boolean;
  /** True when auto-inserted as an alternating blank/spacer slot in My Book mode */
  isBlankSpacer?: boolean;
  /** True when a specific spacer slot was individually replaced so shared blank updates leave it alone */
  isSpacerOverridden?: boolean;
  /** Tracks which drawing page owns an individually overridden spacer during reconciliation */
  spacerOwnerId?: string;
  /** Original MIME type */
  mimeType: string;
}

export type ResizerPresetId =
  | 'auto-first'
  | 'us-letter'
  | 'kdp-8x11-5'
  | 'a4'
  | 'square-8-5'
  | 'custom';

export type DimensionUnit = 'in' | 'px' | 'mm' | 'cm';

export type ResizerFitMode = 'contain' | 'cover' | 'stretch';

export type ResizerDpi = 300 | 150;

export type ResizerExportFormat = 'png' | 'jpg';

export interface ResizerSettings {
  preset: ResizerPresetId;
  customWidth: number;
  customHeight: number;
  customUnit: DimensionUnit;
  /** Locked dimensions detected from the first uploaded image */
  autoFirstWidthPx?: number;
  autoFirstHeightPx?: number;
  dpi: ResizerDpi;
  fitMode: ResizerFitMode;
  marginPercent: number; // 0 to 15
  backgroundColor: string;
  exportFormat: ResizerExportFormat;
}

export type PdfOrientation = 'portrait' | 'landscape';

export type PdfBuilderMode = 'normal' | 'my-book';

export type PdfPageSizeId =
  | 'auto-first'
  | 'us-letter'
  | 'a4'
  | 'custom-8x11-5'
  | 'fit'
  | 'custom';

export type PdfMarginId = 'none' | 'small' | 'big';

export interface PdfSettings {
  orientation: PdfOrientation;
  pageSize: PdfPageSizeId;
  customWidth: number;
  customHeight: number;
  customUnit: DimensionUnit;
  /** Locked dimensions detected from the first uploaded image */
  autoFirstWidthPx?: number;
  autoFirstHeightPx?: number;
  margin: PdfMarginId;
  filename: string;
}

export interface ProgressState {
  active: boolean;
  title: string;
  message: string;
  current: number;
  total: number;
}

export interface ToastMessage {
  id: string;
  text: string;
  variant: 'info' | 'success' | 'error';
}

export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved';

export interface SavedProjectMeta {
  id: string;
  name: string;
  updatedAt: number;
  activeTab: ActiveTab;
  resizerCount: number;
  pdfCount: number;
  pdfMode: PdfBuilderMode;
  coverThumbUrl: string | null;
}

export const RESIZER_PRESETS: Record<
  Exclude<ResizerPresetId, 'custom' | 'auto-first'>,
  { label: string; shortLabel: string; widthIn: number; heightIn: number }
> = {
  'us-letter': {
    label: 'US Letter / KDP (8.5 × 11 in)',
    shortLabel: '8.5 × 11 in',
    widthIn: 8.5,
    heightIn: 11,
  },
  'kdp-8x11-5': {
    label: 'Custom Ratio (8 × 11.5 in)',
    shortLabel: '8 × 11.5 in',
    widthIn: 8,
    heightIn: 11.5,
  },
  a4: {
    label: 'A4 (8.27 × 11.69 in)',
    shortLabel: '8.27 × 11.69 in',
    widthIn: 8.27,
    heightIn: 11.69,
  },
  'square-8-5': {
    label: 'Square (8.5 × 8.5 in)',
    shortLabel: '8.5 × 8.5 in',
    widthIn: 8.5,
    heightIn: 8.5,
  },
};

export function dimensionToInches(
  value: number,
  unit: DimensionUnit,
  dpi = 300
): number {
  const safeVal = Math.max(0.01, Number(value) || 0.01);
  switch (unit) {
    case 'in':
      return safeVal;
    case 'mm':
      return safeVal / 25.4;
    case 'cm':
      return safeVal / 2.54;
    case 'px':
      return safeVal / Math.max(1, dpi);
  }
}

export function inchesToDimension(
  inches: number,
  unit: DimensionUnit,
  dpi = 300
): number {
  const safeIn = Math.max(0.01, inches);
  switch (unit) {
    case 'in':
      return Number(safeIn.toFixed(2));
    case 'mm':
      return Number((safeIn * 25.4).toFixed(1));
    case 'cm':
      return Number((safeIn * 2.54).toFixed(2));
    case 'px':
      return Math.max(1, Math.round(safeIn * Math.max(1, dpi)));
  }
}

export function getResizerTargetDimensions(settings: ResizerSettings): {
  widthPx: number;
  heightPx: number;
  widthIn: number;
  heightIn: number;
} {
  const dpi = settings.dpi;

  if (settings.preset === 'auto-first') {
    const firstW = settings.autoFirstWidthPx;
    const firstH = settings.autoFirstHeightPx;
    if (firstW && firstH && firstW > 0 && firstH > 0) {
      const sourceDpi = Math.max(firstW, firstH) >= 1500 ? 300 : 96;
      const scale = dpi === 150 && sourceDpi === 300 ? 0.5 : 1;
      const widthPx = Math.max(10, Math.min(10000, Math.round(firstW * scale)));
      const heightPx = Math.max(10, Math.min(10000, Math.round(firstH * scale)));
      return {
        widthPx,
        heightPx,
        widthIn: Number((firstW / sourceDpi).toFixed(2)),
        heightIn: Number((firstH / sourceDpi).toFixed(2)),
      };
    }
    // Fallback before first image is uploaded
    return {
      widthPx: Math.round(8.5 * dpi),
      heightPx: Math.round(11 * dpi),
      widthIn: 8.5,
      heightIn: 11,
    };
  }

  if (settings.preset !== 'custom') {
    const preset = RESIZER_PRESETS[settings.preset];
    return {
      widthPx: Math.max(1, Math.round(preset.widthIn * dpi)),
      heightPx: Math.max(1, Math.round(preset.heightIn * dpi)),
      widthIn: preset.widthIn,
      heightIn: preset.heightIn,
    };
  }

  const safeW = Math.max(0.05, Number(settings.customWidth) || 8.5);
  const safeH = Math.max(0.05, Number(settings.customHeight) || 11);

  if (settings.customUnit === 'px') {
    const clampedW = Math.max(10, Math.min(10000, Math.round(safeW)));
    const clampedH = Math.max(10, Math.min(10000, Math.round(safeH)));
    return {
      widthPx: clampedW,
      heightPx: clampedH,
      widthIn: Number((clampedW / dpi).toFixed(2)),
      heightIn: Number((clampedH / dpi).toFixed(2)),
    };
  }

  const widthIn = dimensionToInches(safeW, settings.customUnit, dpi);
  const heightIn = dimensionToInches(safeH, settings.customUnit, dpi);

  const widthPx = Math.max(10, Math.min(10000, Math.round(widthIn * dpi)));
  const heightPx = Math.max(10, Math.min(10000, Math.round(heightIn * dpi)));

  return {
    widthPx,
    heightPx,
    widthIn: Number(widthIn.toFixed(2)),
    heightIn: Number(heightIn.toFixed(2)),
  };
}

/**
 * Computes exact PDF page dimensions in points (72 pt = 1 inch) for custom PDF sizes.
 */
export function getPdfCustomDimensionsPt(settings: PdfSettings): {
  widthPt: number;
  heightPt: number;
  widthIn: number;
  heightIn: number;
} {
  const safeW = Math.max(0.05, Number(settings.customWidth) || 8.5);
  const safeH = Math.max(0.05, Number(settings.customHeight) || 11);

  const widthIn = dimensionToInches(safeW, settings.customUnit, 96);
  const heightIn = dimensionToInches(safeH, settings.customUnit, 96);

  const widthPt = Math.max(36, Math.min(14400, widthIn * 72));
  const heightPt = Math.max(36, Math.min(14400, heightIn * 72));

  return {
    widthPt,
    heightPt,
    widthIn: Number((widthPt / 72).toFixed(2)),
    heightIn: Number((heightPt / 72).toFixed(2)),
  };
}

/**
 * Computes exact PDF dimensions locked to the first uploaded image.
 */
export function getPdfAutoFirstDimensionsPt(
  settings: PdfSettings,
  fallbackFirstPage?: { width: number; height: number } | null
): {
  widthPt: number;
  heightPt: number;
  widthIn: number;
  heightIn: number;
  widthPx: number;
  heightPx: number;
} {
  const wPx = settings.autoFirstWidthPx || fallbackFirstPage?.width || 2550;
  const hPx = settings.autoFirstHeightPx || fallbackFirstPage?.height || 3300;
  const effectiveDpi = Math.max(wPx, hPx) >= 1500 ? 300 : 96;

  const widthIn = wPx / effectiveDpi;
  const heightIn = hPx / effectiveDpi;
  const widthPt = Math.max(72, Math.min(14400, widthIn * 72));
  const heightPt = Math.max(72, Math.min(14400, heightIn * 72));

  return {
    widthPt,
    heightPt,
    widthIn: Number((widthPt / 72).toFixed(2)),
    heightIn: Number((heightPt / 72).toFixed(2)),
    widthPx: wPx,
    heightPx: hPx,
  };
}
