import React, { useRef, useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import {
  ArrowDownAZ,
  ArrowUpZA,
  BookOpen,
  ClipboardCheck,
  FileDown,
  ImagePlus,
  RectangleHorizontal,
  RectangleVertical,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PdfBuilderMode,
  PdfMarginId,
  PdfOrientation,
  PdfPageSizeId,
  PdfSettings,
  StudioPageItem,
  getPdfAutoFirstDimensionsPt,
  getPdfCustomDimensionsPt,
} from '../../types/studio';
import { CustomSizeControls } from '../CustomSizeControls';
import { PageCardPreviewContent, SortablePageCard } from './SortablePageCard';

interface ImageToPdfToolProps {
  pages: StudioPageItem[];
  settings: PdfSettings;
  pdfMode: PdfBuilderMode;
  skipFirstPagesEnabled: boolean;
  skipFirstPagesCount: number;
  backPageImage: StudioPageItem | null;
  copiedPage: StudioPageItem | null;
  copiedSourceId: string | null;
  onSettingsChange: (next: PdfSettings) => void;
  onPdfModeChange: (mode: PdfBuilderMode) => void;
  onSkipFirstEnabledChange: (enabled: boolean) => void;
  onSkipFirstCountChange: (count: number) => void;
  onSelectBackPageImage: (file: File) => void;
  onClearBackPageImage: () => void;
  onAddFiles: (files: FileList | File[], insertAtIndex?: number) => void;
  onReplacePage: (id: string, file: File) => void;
  onDuplicatePage: (id: string) => void;
  onCopyPage: (item: StudioPageItem, pageNumber: number) => void;
  onClearClipboard: () => void;
  onPasteAt: (insertIndex: number) => void;
  onDeletePage: (id: string) => void;
  onReorderPages: (activeId: string, overId: string) => void;
  onSortPages: (dir: 'asc' | 'desc') => void;
  onRequestClearAll: () => void;
  onConvertToPdf: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export const ImageToPdfTool: React.FC<ImageToPdfToolProps> = ({
  pages,
  settings,
  pdfMode,
  skipFirstPagesEnabled,
  skipFirstPagesCount,
  backPageImage,
  copiedPage,
  copiedSourceId,
  onSettingsChange,
  onPdfModeChange,
  onSkipFirstEnabledChange,
  onSkipFirstCountChange,
  onSelectBackPageImage,
  onClearBackPageImage,
  onAddFiles,
  onReplacePage,
  onDuplicatePage,
  onCopyPage,
  onClearClipboard,
  onPasteAt,
  onDeletePage,
  onReorderPages,
  onSortPages,
  onRequestClearAll,
  onConvertToPdf,
  fileInputRef,
}) => {
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [skipCountDraft, setSkipCountDraft] = useState<string | null>(null);

  const insertFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const blankPageFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingInsertIndexRef = useRef<number | undefined>(undefined);
  const pendingReplaceIdRef = useRef<string | null>(null);
  const dragDepthRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 180,
        tolerance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const updateSetting = <K extends keyof PdfSettings>(
    key: K,
    value: PdfSettings[K]
  ) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  const triggerUploadAt = (insertIndex?: number) => {
    if (insertIndex === undefined) {
      fileInputRef.current?.click();
      return;
    }
    pendingInsertIndexRef.current = insertIndex;
    insertFileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleInsertFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const targetIndex = pendingInsertIndexRef.current;
      pendingInsertIndexRef.current = undefined;
      onAddFiles(e.target.files, targetIndex);
      e.target.value = '';
    }
  };

  const triggerReplaceFor = (id: string) => {
    pendingReplaceIdRef.current = id;
    replaceFileInputRef.current?.click();
  };

  const handleReplaceFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = pendingReplaceIdRef.current;
    pendingReplaceIdRef.current = null;
    if (file && targetId) {
      onReplacePage(targetId, file);
    }
    e.target.value = '';
  };

  const handleBlankPageFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectBackPageImage(file);
    }
    e.target.value = '';
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  const handleDndStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDndEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorderPages(String(active.id), String(over.id));
    }
  };

  const activeDragIndex = activeDragId
    ? pages.findIndex((p) => p.id === activeDragId)
    : -1;
  const activeDragItem = activeDragIndex >= 0 ? pages[activeDragIndex] : null;

  const firstContentImage =
    pages.find((p) => !p.isBlank && !p.isBlankSpacer && p.blob) ||
    pages.find((p) => !p.isBlank && p.blob) ||
    null;

  const customPdfDims = getPdfCustomDimensionsPt(settings);
  const autoFirstDims = getPdfAutoFirstDimensionsPt(settings, firstContentImage);
  const hasLockedFirstSize = Boolean(
    settings.autoFirstWidthPx && settings.autoFirstHeightPx
  );

  // Compute preview sheet aspect ratio so all drawings and repeated blank pages
  // visually match the locked page size (or chosen preset/custom size).
  const pageAspectRatio = (() => {
    if (settings.pageSize === 'auto-first') {
      return autoFirstDims.widthPt / autoFirstDims.heightPt;
    }
    if (settings.pageSize === 'custom') {
      return customPdfDims.widthPt / customPdfDims.heightPt;
    }
    if (settings.pageSize === 'fit') {
      return undefined;
    }
    const base =
      settings.pageSize === 'a4'
        ? { w: 8.27, h: 11.69 }
        : settings.pageSize === 'custom-8x11-5'
          ? { w: 8, h: 11.5 }
          : { w: 8.5, h: 11 };
    return settings.orientation === 'landscape'
      ? base.h / base.w
      : base.w / base.h;
  })();

  const activeSizeSummary = (() => {
    if (settings.pageSize === 'auto-first') {
      return hasLockedFirstSize
        ? `Auto ${autoFirstDims.widthIn} × ${autoFirstDims.heightIn} in`
        : 'Auto (1st Image)';
    }
    if (settings.pageSize === 'custom') {
      return `${customPdfDims.widthIn} × ${customPdfDims.heightIn} in`;
    }
    if (settings.pageSize === 'a4') return 'A4';
    if (settings.pageSize === 'custom-8x11-5') return '8 × 11.5 in';
    if (settings.pageSize === 'fit') return 'Fit to Image';
    return '8.5 × 11 in';
  })();

  const renderModeBar = (centered = false) => (
    <div
      className={`flex flex-wrap items-center gap-2.5 ${
        centered ? 'justify-center mt-4' : 'mt-2.5'
      }`}
    >
      {/* Normal | My Book Mode Switcher */}
      <div
        className="inline-flex items-center p-1 bg-[#ECEEF5] rounded-xl shrink-0"
        role="group"
        aria-label="Image to PDF mode"
      >
        <button
          type="button"
          onClick={() => onPdfModeChange('normal')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
            pdfMode === 'normal'
              ? 'bg-white text-[#1A1D26] shadow-xs'
              : 'text-[#5A6072] hover:text-[#1A1D26]'
          }`}
          aria-pressed={pdfMode === 'normal'}
        >
          Normal
        </button>
        <button
          type="button"
          onClick={() => onPdfModeChange('my-book')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
            pdfMode === 'my-book'
              ? 'bg-[#E5322D] text-white shadow-xs'
              : 'text-[#5A6072] hover:text-[#1A1D26]'
          }`}
          aria-pressed={pdfMode === 'my-book'}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>My Book</span>
        </button>
      </div>

      {/* My Book Controls: Flexible Skip First [ N ] Pages + Direct Upload Blank Page Box */}
      {pdfMode === 'my-book' && (
        <>
          <div className="inline-flex flex-wrap items-center gap-1.5 min-h-9 px-3 py-1.5 rounded-xl bg-white border border-[#DCE0EC] hover:border-[#BFC5D9] text-xs font-semibold text-[#1A1D26] select-none">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={skipFirstPagesEnabled}
                onChange={(e) => onSkipFirstEnabledChange(e.target.checked)}
                className="w-4 h-4 rounded accent-[#E5322D] cursor-pointer shrink-0"
              />
              <span>Skip first</span>
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={99}
              step={1}
              value={
                skipCountDraft !== null
                  ? skipCountDraft
                  : String(skipFirstPagesCount)
              }
              onFocus={(e) => {
                setSkipCountDraft(String(skipFirstPagesCount));
                e.currentTarget.select();
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setSkipCountDraft(raw);
                if (raw === '') return;
                const parsed = parseInt(raw, 10);
                if (Number.isFinite(parsed)) {
                  const clamped = Math.max(0, Math.min(99, parsed));
                  onSkipFirstCountChange(clamped);
                }
              }}
              onBlur={() => {
                if (skipCountDraft !== null) {
                  const parsed = parseInt(skipCountDraft, 10);
                  const clamped = Number.isFinite(parsed)
                    ? Math.max(0, Math.min(99, parsed))
                    : 0;
                  onSkipFirstCountChange(clamped);
                }
                setSkipCountDraft(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              aria-label="Number of initial pages to skip before inserting blank pages"
              className="w-12 h-7 px-1.5 rounded-lg border border-[#DCE0EC] focus:border-[#E5322D] bg-[#F8F9FC] focus:bg-white text-center font-mono text-xs font-bold tabular-nums text-[#1A1D26] outline-none transition-colors"
            />
            <span
              className="cursor-pointer"
              onClick={() => onSkipFirstEnabledChange(!skipFirstPagesEnabled)}
            >
              {skipFirstPagesCount === 1 ? 'page' : 'pages'} (Cover, Title &amp; Copyright)
            </span>
          </div>

          {backPageImage ? (
            <div className="inline-flex items-center gap-2 h-9 pl-1.5 pr-1.5 rounded-xl bg-white border border-[#F3C2C1] shadow-2xs shrink-0">
              {backPageImage.thumbUrl && (
                <img
                  src={backPageImage.thumbUrl}
                  alt="Uploaded blank page preview"
                  referrerPolicy="no-referrer"
                  className="w-6 h-7 rounded-md object-cover border border-[#DCE0EC] bg-white shrink-0"
                />
              )}
              <span className="text-xs font-semibold text-[#1A1D26] max-w-[110px] truncate">
                {backPageImage.name}
              </span>
              <button
                type="button"
                onClick={() => blankPageFileInputRef.current?.click()}
                className="h-7 px-2 rounded-lg bg-[#FEF4F4] hover:bg-[#FEECEC] text-[#E5322D] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                title="Change the blank/border page image"
              >
                <RefreshCw className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Change</span>
              </button>
              <button
                type="button"
                onClick={onClearBackPageImage}
                className="w-6 h-6 rounded-md text-[#6B7285] hover:bg-[#F2F3F8] hover:text-[#1A1D26] flex items-center justify-center transition-colors"
                title="Reset blank pages to plain white"
                aria-label="Clear uploaded blank page"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => blankPageFileInputRef.current?.click()}
              className="h-9 px-3 rounded-xl bg-white border border-dashed border-[#E5322D]/60 hover:border-[#E5322D] hover:bg-[#FEF4F4] text-xs font-bold text-[#E5322D] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              title="Upload your blank or border page once to apply after every drawing"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Upload Blank Page</span>
            </button>
          )}
        </>
      )}
    </div>
  );

  const handleOrientationChange = (nextOrientation: PdfOrientation) => {
    if (settings.pageSize === 'custom') {
      const shouldSwap =
        (nextOrientation === 'landscape' &&
          settings.customWidth < settings.customHeight) ||
        (nextOrientation === 'portrait' &&
          settings.customWidth > settings.customHeight);
      if (shouldSwap) {
        onSettingsChange({
          ...settings,
          orientation: nextOrientation,
          customWidth: settings.customHeight,
          customHeight: settings.customWidth,
        });
        return;
      }
    }
    updateSetting('orientation', nextOrientation);
  };

  const orientationDisabled =
    settings.pageSize === 'fit' || settings.pageSize === 'auto-first';

  const pdfSettingsContent = (
    <div className="space-y-6">
      {/* Page Size */}
      <div>
        <div className="flex items-baseline justify-between mb-2">
          <label className="block text-xs font-bold text-[#1A1D26]">
            Page Size
          </label>
          <span className="text-[11px] font-mono tabular-nums text-[#5A6072]">
            {settings.pageSize === 'auto-first'
              ? hasLockedFirstSize
                ? `${autoFirstDims.widthIn} × ${autoFirstDims.heightIn} in`
                : 'Locks to 1st image'
              : settings.pageSize === 'custom'
                ? `${customPdfDims.widthIn} × ${customPdfDims.heightIn} in`
                : activeSizeSummary}
          </span>
        </div>
        <div className="space-y-1.5">
          {/* Auto-Lock to First Uploaded Image (Default) */}
          <button
            type="button"
            onClick={() => updateSetting('pageSize', 'auto-first')}
            className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-all ${
              settings.pageSize === 'auto-first'
                ? 'border-[#E5322D] bg-[#FEF4F4] text-[#1A1D26]'
                : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC] text-[#3C4152]'
            }`}
          >
            <div className="min-w-0">
              <div className="truncate">Auto (Matched to First Image)</div>
              <div className="text-[10px] font-mono tabular-nums text-[#6B7285] mt-0.5">
                {hasLockedFirstSize
                  ? `Locked: ${autoFirstDims.widthIn} × ${autoFirstDims.heightIn} in (${autoFirstDims.widthPx} × ${autoFirstDims.heightPx} px)`
                  : 'Automatically locks to your first uploaded page'}
              </div>
            </div>
            {settings.pageSize === 'auto-first' && (
              <span className="w-2 h-2 rounded-full bg-[#E5322D] shrink-0" />
            )}
          </button>

          {(
            [
              {
                id: 'us-letter' as PdfPageSizeId,
                label: 'US Letter (8.5 × 11 in)',
              },
              {
                id: 'a4' as PdfPageSizeId,
                label: 'A4 (8.27 × 11.69 in)',
              },
              {
                id: 'custom-8x11-5' as PdfPageSizeId,
                label: 'KDP Preset (8 × 11.5 in)',
              },
              {
                id: 'fit' as PdfPageSizeId,
                label: 'Fit to Image (Each Page Own Size)',
              },
              {
                id: 'custom' as PdfPageSizeId,
                label: 'Custom Size',
              },
            ]
          ).map((opt) => {
            const active = settings.pageSize === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSetting('pageSize', opt.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all ${
                  active
                    ? 'border-[#E5322D] bg-[#FEF4F4] text-[#1A1D26]'
                    : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC] text-[#3C4152]'
                }`}
              >
                <span>{opt.label}</span>
                {active && (
                  <span className="w-2 h-2 rounded-full bg-[#E5322D] shrink-0 ml-2" />
                )}
              </button>
            );
          })}
        </div>

        {settings.pageSize === 'custom' && (
          <CustomSizeControls
            width={settings.customWidth}
            height={settings.customHeight}
            unit={settings.customUnit}
            referenceDpi={96}
            summaryText={`${Math.round(customPdfDims.widthPt)} × ${Math.round(customPdfDims.heightPt)} pt (${customPdfDims.widthIn} × ${customPdfDims.heightIn} in)`}
            onChange={(next) =>
              onSettingsChange({
                ...settings,
                customWidth: next.customWidth,
                customHeight: next.customHeight,
                customUnit: next.customUnit,
                orientation:
                  next.customWidth > next.customHeight ? 'landscape' : 'portrait',
              })
            }
          />
        )}
      </div>

      {/* Orientation */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <label className="block text-xs font-bold text-[#1A1D26] mb-2">
          Page Orientation
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              {
                id: 'portrait' as PdfOrientation,
                label: 'Portrait',
                Icon: RectangleVertical,
              },
              {
                id: 'landscape' as PdfOrientation,
                label: 'Landscape',
                Icon: RectangleHorizontal,
              },
            ]
          ).map(({ id, label, Icon }) => {
            const active =
              settings.pageSize === 'custom'
                ? id === 'landscape'
                  ? settings.customWidth > settings.customHeight
                  : settings.customWidth <= settings.customHeight
                : settings.pageSize === 'auto-first'
                  ? id === 'landscape'
                    ? autoFirstDims.widthPt > autoFirstDims.heightPt
                    : autoFirstDims.widthPt <= autoFirstDims.heightPt
                  : settings.orientation === id;
            return (
              <button
                key={id}
                type="button"
                disabled={orientationDisabled}
                onClick={() => handleOrientationChange(id)}
                className={`py-3 px-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all ${
                  orientationDisabled
                    ? 'opacity-45 cursor-not-allowed border-[#ECEEF5] bg-[#F8F9FC] text-[#7A8196]'
                    : active
                      ? 'border-[#E5322D] bg-[#FEF4F4] text-[#E5322D]'
                      : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC] text-[#3C4152]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-xs font-bold">{label}</span>
              </button>
            );
          })}
        </div>
        {orientationDisabled && (
          <p className="mt-1.5 text-[11px] text-[#6B7285]">
            {settings.pageSize === 'auto-first'
              ? 'Matched automatically to your first uploaded image. Pick a preset or Custom Size above to override.'
              : 'Fit to Image automatically matches each page’s natural orientation.'}
          </p>
        )}
      </div>

      {/* Margin */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <label className="block text-xs font-bold text-[#1A1D26] mb-2">
          Page Margin
        </label>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'none' as PdfMarginId, label: 'No Margin' },
              { id: 'small' as PdfMarginId, label: 'Small' },
              { id: 'big' as PdfMarginId, label: 'Big' },
            ]
          ).map((m) => {
            const active = settings.margin === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => updateSetting('margin', m.id)}
                className={`py-2.5 px-2 rounded-xl border text-xs font-semibold text-center whitespace-nowrap transition-all ${
                  active
                    ? 'border-[#E5322D] bg-[#FEF4F4] text-[#E5322D]'
                    : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC] text-[#3C4152]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Output Filename */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <label
          htmlFor="pdf-filename-input"
          className="block text-xs font-bold text-[#1A1D26] mb-2"
        >
          Output Filename
        </label>
        <input
          id="pdf-filename-input"
          type="text"
          value={settings.filename}
          onChange={(e) => updateSetting('filename', e.target.value)}
          placeholder="PageCraft-Book.pdf"
          className="w-full h-10 px-3 rounded-xl border border-[#DCE0EC] bg-white text-sm font-medium text-[#1A1D26] placeholder:text-[#9AA0B2]"
        />
      </div>
    </div>
  );

  return (
    <div
      className="flex-1 flex flex-col min-h-0"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />
      <input
        ref={insertFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        multiple
        onChange={handleInsertFileInputChange}
        className="hidden"
      />
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        onChange={handleReplaceFileInputChange}
        className="hidden"
      />
      <input
        ref={blankPageFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        onChange={handleBlankPageFileInputChange}
        className="hidden"
      />

      {pages.length === 0 ? (
        /* Empty Upload State */
        <div className="flex-1 flex items-center justify-center px-4 py-10 sm:py-16">
          <div
            className={`w-full max-w-2xl bg-white rounded-3xl border-2 border-dashed p-8 sm:p-14 text-center transition-all duration-150 ${
              isDraggingFiles
                ? 'border-[#E5322D] bg-[#FEF4F4] scale-[1.01]'
                : 'border-[#D5D8E6]'
            }`}
          >
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FEECEC] text-[#E5322D] flex items-center justify-center mb-6">
              <Upload className="w-8 h-8" aria-hidden="true" />
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1A1D26] text-balance">
              Image to PDF
            </h1>

            {renderModeBar(true)}

            <p className="mt-4 text-sm sm:text-base text-[#5A6072] max-w-lg mx-auto leading-relaxed">
              {pdfMode === 'my-book'
                ? 'My Book mode places your uploaded blank or border page after every drawing automatically—and locks PDF dimensions to your first page.'
                : 'Convert JPG, PNG, and WebP images into a print-ready PDF. Page dimensions lock automatically to your first uploaded image.'}
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => triggerUploadAt(undefined)}
                className="w-full sm:w-auto min-w-[230px] h-14 px-8 rounded-2xl bg-[#E5322D] hover:bg-[#CC2823] active:scale-[0.98] text-white text-base font-bold shadow-md shadow-[#E5322D]/20 flex items-center justify-center gap-2.5 transition-all"
              >
                <ImagePlus className="w-5 h-5" aria-hidden="true" />
                <span>Select Images</span>
              </button>
            </div>

            <p className="mt-4 text-xs text-[#7A8196]">
              Or drop images here, or send resized pages from Bulk Page Resizer
            </p>

            <div className="mt-8 pt-6 border-t border-[#ECEEF5] flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-[#5A6072]">
              <span>Auto-Locked First Image Size</span>
              <span aria-hidden="true">·</span>
              <span>One-Click Blank Page Repeat</span>
              <span aria-hidden="true">·</span>
              <span>Local Drafts Auto-Save</span>
              <span aria-hidden="true">·</span>
              <span>100% Client-Side PDF</span>
            </div>
          </div>
        </div>
      ) : (
        /* Populated Workspace Split View */
        <div className="flex-1 flex flex-col lg:flex-row max-w-[1440px] w-full mx-auto min-h-0">
          {/* Left Scrollable Grid (75%) */}
          <main className="flex-1 min-w-0 flex flex-col pb-24 lg:pb-10">
            {/* Top Workspace Toolbar */}
            <div className="px-4 sm:px-6 pt-5 pb-3 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="text-lg sm:text-xl font-bold text-[#1A1D26] tracking-tight">
                    Image to PDF
                  </h1>
                  {renderModeBar(false)}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[#5A6072] font-mono tabular-nums">
                    <span>
                      {pages.length} {pages.length === 1 ? 'page' : 'pages'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeSizeSummary}</span>
                    <span aria-hidden="true">·</span>
                    <span>Drag cards to reorder</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => triggerUploadAt(undefined)}
                    className="h-9 px-3 rounded-lg bg-white border border-[#DCE0EC] hover:border-[#BFC5D9] text-xs font-semibold text-[#1A1D26] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[#E5322D]" aria-hidden="true" />
                    <span>Add Images</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSortPages('asc')}
                    className="h-9 px-2.5 rounded-lg bg-white border border-[#DCE0EC] hover:border-[#BFC5D9] text-xs font-semibold text-[#3C4152] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                    title="Sort A–Z by filename"
                  >
                    <ArrowDownAZ className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">A–Z</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSortPages('desc')}
                    className="h-9 px-2.5 rounded-lg bg-white border border-[#DCE0EC] hover:border-[#BFC5D9] text-xs font-semibold text-[#3C4152] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                    title="Sort Z–A by filename"
                  >
                    <ArrowUpZA className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Z–A</span>
                  </button>

                  <button
                    type="button"
                    onClick={onRequestClearAll}
                    className="h-9 px-2.5 rounded-lg bg-white border border-[#DCE0EC] hover:border-[#F8C6C5] hover:bg-[#FEECEC] hover:text-[#E5322D] text-xs font-semibold text-[#5A6072] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                    title="Clear all pages"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Clear All</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Active Clipboard Indicator Bar */}
            {copiedPage && (
              <div className="mx-4 sm:mx-6 mb-3 px-3.5 py-2.5 rounded-xl bg-white border border-[#F3C2C1] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {copiedPage.thumbUrl ? (
                    <img
                      src={copiedPage.thumbUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-md object-cover border border-[#DCE0EC] shrink-0 bg-white"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-md bg-[#FEF4F4] text-[#E5322D] flex items-center justify-center shrink-0">
                      <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                    </span>
                  )}
                  <p className="text-xs font-semibold text-[#1A1D26] truncate">
                    Copied{' '}
                    <span className="text-[#E5322D]">
                      {copiedPage.isBlank ? 'Blank White Page' : copiedPage.name}
                    </span>{' '}
                    — tap any <span className="font-mono font-bold">+</span> slot to paste
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearClipboard}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#5A6072] hover:bg-[#F2F3F8] hover:text-[#1A1D26] shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Drag-Over File Drop Banner */}
            {isDraggingFiles && (
              <div className="mx-4 sm:mx-6 mb-4 px-4 py-3 rounded-xl bg-[#FEF4F4] border-2 border-dashed border-[#E5322D] text-center text-sm font-semibold text-[#E5322D]">
                Drop images to append them to your PDF
              </div>
            )}

            {/* Sortable Thumbnail Grid with Between-Page + Insert Slots */}
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={handleDndStart}
              onDragEnd={handleDndEnd}
            >
              <SortableContext
                items={pages.map((p) => p.id)}
                strategy={rectSortingStrategy}
              >
                <div className="px-4 sm:px-9 pt-2 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-3.5 sm:gap-x-9 gap-y-5 sm:gap-y-6">
                  {pages.map((item, idx) => (
                    <SortablePageCard
                      key={item.id}
                      item={item}
                      index={idx}
                      totalCount={pages.length}
                      pageAspectRatio={pageAspectRatio}
                      copiedPage={copiedPage}
                      isCopiedSource={copiedSourceId === item.id}
                      onDuplicate={onDuplicatePage}
                      onCopy={onCopyPage}
                      onReplace={triggerReplaceFor}
                      onTapDefaultSpacer={() => blankPageFileInputRef.current?.click()}
                      onDelete={onDeletePage}
                      onUploadHere={(insertIdx) => triggerUploadAt(insertIdx)}
                      onPasteHere={onPasteAt}
                    />
                  ))}

                  {/* End-of-Grid Quick Add Card */}
                  <button
                    type="button"
                    onClick={() => triggerUploadAt(pages.length)}
                    className="min-h-[220px] rounded-2xl border-2 border-dashed border-[#D5D8E6] hover:border-[#E5322D] hover:bg-[#FEF4F4]/50 flex flex-col items-center justify-center gap-2 p-4 text-[#5A6072] hover:text-[#E5322D] transition-colors"
                  >
                    <span className="w-11 h-11 rounded-xl bg-white border border-[#E4E5EF] flex items-center justify-center">
                      <ImagePlus className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold">Add Page at End</span>
                  </button>
                </div>
              </SortableContext>

              <DragOverlay adjustScale={false}>
                {activeDragItem && (
                  <div className="bg-white rounded-2xl border-2 border-[#E5322D] shadow-2xl overflow-hidden w-[180px] sm:w-[210px] opacity-95">
                    <PageCardPreviewContent
                      item={activeDragItem}
                      index={activeDragIndex}
                      pageAspectRatio={pageAspectRatio}
                      isDraggingOverlay
                    />
                    <div className="px-3 py-2 bg-white border-t border-[#ECEEF5]">
                      <p className="text-xs font-semibold text-[#1A1D26] truncate">
                        {activeDragItem.name}
                      </p>
                    </div>
                  </div>
                )}
              </DragOverlay>
            </DndContext>
          </main>

          {/* Desktop Fixed Right PDF Settings Panel (25%) */}
          <aside className="hidden lg:flex lg:flex-col w-[340px] xl:w-[368px] shrink-0 bg-white border-l border-[#E4E5EF] sticky top-16 h-[calc(100vh-4rem)]">
            <div className="px-6 py-4 border-b border-[#ECEEF5] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1A1D26]">PDF Settings</h2>
              <span className="text-xs font-mono tabular-nums text-[#5A6072]">
                {pages.length} {pages.length === 1 ? 'page' : 'pages'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {pdfSettingsContent}
            </div>

            <div className="p-5 border-t border-[#ECEEF5] bg-white">
              <button
                type="button"
                onClick={onConvertToPdf}
                className="w-full h-14 px-5 rounded-xl bg-[#E5322D] hover:bg-[#CC2823] active:scale-[0.99] text-white text-base font-bold shadow-md shadow-[#E5322D]/25 flex items-center justify-center gap-2.5 transition-all whitespace-nowrap"
              >
                <FileDown className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Convert to PDF</span>
              </button>
            </div>
          </aside>

          {/* Mobile Sticky Bottom Bar */}
          <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E5EF] px-3 py-2.5 pb-safe">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileSettingsOpen(true)}
                className="h-12 px-4 rounded-xl border border-[#DCE0EC] bg-[#F8F9FC] text-[#1A1D26] text-xs font-bold flex items-center gap-1.5 shrink-0"
                aria-label="Open PDF settings"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#E5322D]" aria-hidden="true" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                onClick={onConvertToPdf}
                className="flex-1 h-12 px-5 rounded-xl bg-[#E5322D] hover:bg-[#CC2823] active:scale-[0.98] text-white text-sm font-bold shadow-sm shadow-[#E5322D]/25 flex items-center justify-center gap-2 whitespace-nowrap transition-all"
              >
                <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Convert to PDF ({pages.length})</span>
              </button>
            </div>
          </div>

          {/* Mobile PDF Settings Bottom Sheet Drawer */}
          {mobileSettingsOpen && (
            <div
              className="lg:hidden fixed inset-0 z-40 bg-[#1A1D26]/50 backdrop-blur-xs flex items-end"
              onClick={() => setMobileSettingsOpen(false)}
            >
              <div
                className="w-full max-h-[85vh] bg-white rounded-t-3xl flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="pt-3 pb-2 flex justify-center">
                  <div className="w-10 h-1.5 rounded-full bg-[#DCE0EC]" />
                </div>
                <div className="px-5 pb-3 border-b border-[#ECEEF5] flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#1A1D26]">
                    PDF Settings
                  </h2>
                  <button
                    type="button"
                    onClick={() => setMobileSettingsOpen(false)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5A6072] hover:bg-[#F2F3F8]"
                    aria-label="Close PDF settings"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4">
                  {pdfSettingsContent}
                </div>

                <div className="p-4 border-t border-[#ECEEF5] bg-white pb-safe">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSettingsOpen(false);
                      onConvertToPdf();
                    }}
                    className="w-full h-12 rounded-xl bg-[#E5322D] text-white text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <FileDown className="w-4 h-4" aria-hidden="true" />
                    <span>Convert to PDF ({pages.length} pages)</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
