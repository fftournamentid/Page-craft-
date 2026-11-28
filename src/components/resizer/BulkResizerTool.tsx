import React, { useRef, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowRight,
  ArrowUpZA,
  Download,
  FolderArchive,
  ImagePlus,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  RESIZER_PRESETS,
  ResizerDpi,
  ResizerExportFormat,
  ResizerFitMode,
  ResizerPresetId,
  ResizerSettings,
  StudioPageItem,
  getResizerTargetDimensions,
} from '../../types/studio';
import { CustomSizeControls } from '../CustomSizeControls';
import { ResizerPreviewCard } from './ResizerPreviewCard';

interface BulkResizerToolProps {
  items: StudioPageItem[];
  settings: ResizerSettings;
  copiedPage: StudioPageItem | null;
  onSettingsChange: (next: ResizerSettings) => void;
  onFilesSelected: (files: FileList | File[], insertAtIndex?: number) => void;
  onReplaceItem: (id: string, file: File) => void;
  onPasteAt: (insertIndex: number) => void;
  onCopyItem: (item: StudioPageItem, pageNumber: number) => void;
  onDeleteItem: (id: string) => void;
  onSortItems: (dir: 'asc' | 'desc') => void;
  onRequestClearAll: () => void;
  onSendToPdfBuilder: () => void;
  onDownloadZip: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

const BG_SWATCHES = [
  { hex: '#FFFFFF', label: 'White' },
  { hex: '#FAF7F0', label: 'Cream' },
  { hex: '#F3F4F6', label: 'Light Gray' },
  { hex: '#000000', label: 'Black' },
];

export const BulkResizerTool: React.FC<BulkResizerToolProps> = ({
  items,
  settings,
  copiedPage,
  onSettingsChange,
  onFilesSelected,
  onReplaceItem,
  onPasteAt,
  onCopyItem,
  onDeleteItem,
  onSortItems,
  onRequestClearAll,
  onSendToPdfBuilder,
  onDownloadZip,
  fileInputRef,
}) => {
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const dragDepthRef = useRef(0);
  const insertFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingInsertIndexRef = useRef<number | undefined>(undefined);
  const pendingReplaceIdRef = useRef<string | null>(null);

  const dims = getResizerTargetDimensions(settings);

  const updateSetting = <K extends keyof ResizerSettings>(
    key: K,
    value: ResizerSettings[K]
  ) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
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
      onFilesSelected(e.target.files);
      e.target.value = '';
    }
  };

  const handleInsertFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const targetIndex = pendingInsertIndexRef.current;
      pendingInsertIndexRef.current = undefined;
      onFilesSelected(e.target.files, targetIndex);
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
      onReplaceItem(targetId, file);
    }
    e.target.value = '';
  };

  const settingsPanelContent = (
    <div className="space-y-6">
      {/* Target Page Size */}
      <div>
        <div className="flex items-baseline justify-between mb-2">
          <label className="text-xs font-bold text-[#1A1D26]">
            Target Page Size
          </label>
          <span className="text-[11px] font-mono tabular-nums text-[#5A6072]">
            {dims.widthPx} × {dims.heightPx} px
          </span>
        </div>

        <div className="space-y-1.5">
          {/* Auto-Lock to First Uploaded Image (Default) */}
          <button
            type="button"
            onClick={() => updateSetting('preset', 'auto-first')}
            className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-all ${
              settings.preset === 'auto-first'
                ? 'border-[#E5322D] bg-[#FEF4F4] text-[#1A1D26]'
                : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC] text-[#3C4152]'
            }`}
          >
            <div className="min-w-0">
              <div className="truncate">Auto (Matched to First Image)</div>
              <div className="text-[10px] font-mono tabular-nums text-[#6B7285] mt-0.5">
                {settings.autoFirstWidthPx && settings.autoFirstHeightPx
                  ? `Locked: ${settings.autoFirstWidthPx} × ${settings.autoFirstHeightPx} px`
                  : 'Locks automatically on first upload'}
              </div>
            </div>
            {settings.preset === 'auto-first' && (
              <span className="w-2 h-2 rounded-full bg-[#E5322D] shrink-0" />
            )}
          </button>

          {(
            [
              'us-letter',
              'kdp-8x11-5',
              'a4',
              'square-8-5',
            ] as Array<Exclude<ResizerPresetId, 'custom' | 'auto-first'>>
          ).map((presetKey) => {
            const preset = RESIZER_PRESETS[presetKey];
            const active = settings.preset === presetKey;
            return (
              <button
                key={presetKey}
                type="button"
                onClick={() => updateSetting('preset', presetKey)}
                className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all ${
                  active
                    ? 'border-[#E5322D] bg-[#FEF4F4] text-[#1A1D26]'
                    : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC] text-[#3C4152]'
                }`}
              >
                <span className="truncate">{preset.label}</span>
                {active && (
                  <span className="w-2 h-2 rounded-full bg-[#E5322D] shrink-0 ml-2" />
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => updateSetting('preset', 'custom')}
            className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all ${
              settings.preset === 'custom'
                ? 'border-[#E5322D] bg-[#FEF4F4] text-[#1A1D26]'
                : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC] text-[#3C4152]'
            }`}
          >
            <span>Custom Size</span>
            {settings.preset === 'custom' && (
              <span className="w-2 h-2 rounded-full bg-[#E5322D] shrink-0 ml-2" />
            )}
          </button>
        </div>

        {settings.preset === 'custom' && (
          <CustomSizeControls
            width={settings.customWidth}
            height={settings.customHeight}
            unit={settings.customUnit}
            referenceDpi={settings.dpi}
            summaryText={`${dims.widthPx} × ${dims.heightPx} px @ ${settings.dpi} DPI`}
            onChange={(next) =>
              onSettingsChange({
                ...settings,
                customWidth: next.customWidth,
                customHeight: next.customHeight,
                customUnit: next.customUnit,
              })
            }
          />
        )}
      </div>

      {/* Resolution / DPI */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <label className="block text-xs font-bold text-[#1A1D26] mb-2">
          Output Resolution
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { val: 300 as ResizerDpi, title: '300 DPI', sub: 'Print Quality' },
              { val: 150 as ResizerDpi, title: '150 DPI', sub: 'Fast / Web' },
            ]
          ).map((opt) => {
            const active = settings.dpi === opt.val;
            return (
              <button
                key={opt.val}
                type="button"
                onClick={() => updateSetting('dpi', opt.val)}
                className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                  active
                    ? 'border-[#E5322D] bg-[#FEF4F4]'
                    : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC]'
                }`}
              >
                <div className="text-xs font-bold font-mono tabular-nums text-[#1A1D26]">
                  {opt.title}
                </div>
                <div className="text-[11px] text-[#5A6072] mt-0.5">{opt.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Fit Mode */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <label className="block text-xs font-bold text-[#1A1D26] mb-2">
          Fit Mode
        </label>
        <div className="space-y-1.5">
          {(
            [
              {
                id: 'contain' as ResizerFitMode,
                title: 'Contain (No Cropping)',
                desc: 'Fits entire image inside with clean padding',
              },
              {
                id: 'cover' as ResizerFitMode,
                title: 'Cover (Fill Canvas)',
                desc: 'Fills edge-to-edge and crops overflow',
              },
              {
                id: 'stretch' as ResizerFitMode,
                title: 'Stretch to Exact Size',
                desc: 'Scales width & height independently',
              },
            ]
          ).map((mode) => {
            const active = settings.fitMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => updateSetting('fitMode', mode.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all ${
                  active
                    ? 'border-[#E5322D] bg-[#FEF4F4]'
                    : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC]'
                }`}
              >
                <div className="text-xs font-semibold text-[#1A1D26]">
                  {mode.title}
                </div>
                <div className="text-[11px] text-[#5A6072] mt-0.5">
                  {mode.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Margin / Padding Slider */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <div className="flex items-center justify-between mb-2">
          <label
            htmlFor="resizer-margin-slider"
            className="text-xs font-bold text-[#1A1D26]"
          >
            Margin / Padding
          </label>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#E5322D]">
            {settings.marginPercent}%
          </span>
        </div>
        <input
          id="resizer-margin-slider"
          type="range"
          min={0}
          max={15}
          step={1}
          value={settings.marginPercent}
          onChange={(e) =>
            updateSetting('marginPercent', parseInt(e.target.value, 10))
          }
          className="w-full studio-slider"
        />
        <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#7A8196] mt-1">
          <span>0%</span>
          <span>5%</span>
          <span>10%</span>
          <span>15%</span>
        </div>
      </div>

      {/* Background Color */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-bold text-[#1A1D26]">
            Background Color
          </label>
          <span className="font-mono text-[11px] text-[#5A6072] uppercase">
            {settings.backgroundColor}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {BG_SWATCHES.map((swatch) => {
            const active =
              settings.backgroundColor.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => updateSetting('backgroundColor', swatch.hex)}
                className={`w-9 h-9 rounded-lg border transition-transform active:scale-95 ${
                  active
                    ? 'ring-2 ring-[#E5322D] ring-offset-1 border-[#E5322D]'
                    : 'border-[#D2D6E4]'
                }`}
                style={{ backgroundColor: swatch.hex }}
                title={swatch.label}
                aria-label={`Set background color to ${swatch.label}`}
              />
            );
          })}

          <label className="flex items-center gap-2 h-9 px-2.5 rounded-lg border border-[#DCE0EC] bg-white hover:bg-[#F8F9FC] text-xs font-semibold text-[#3C4152] ml-auto cursor-pointer">
            <input
              type="color"
              value={settings.backgroundColor}
              onChange={(e) => updateSetting('backgroundColor', e.target.value)}
              className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
              aria-label="Pick custom background color"
            />
            <span>Custom</span>
          </label>
        </div>
      </div>

      {/* ZIP Format */}
      <div className="pt-4 border-t border-[#ECEEF5]">
        <label className="block text-xs font-bold text-[#1A1D26] mb-2">
          Export Image Format
        </label>
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F2F3F8] rounded-xl">
          {(
            [
              { id: 'png' as ResizerExportFormat, label: 'PNG (Crisp)' },
              { id: 'jpg' as ResizerExportFormat, label: 'JPG (Fast)' },
            ]
          ).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              onClick={() => updateSetting('exportFormat', fmt.id)}
              className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                settings.exportFormat === fmt.id
                  ? 'bg-white text-[#1A1D26] shadow-xs'
                  : 'text-[#5A6072] hover:text-[#1A1D26]'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>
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

      {items.length === 0 ? (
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
              Bulk Page Resizer
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#5A6072] max-w-lg mx-auto leading-relaxed">
              Resize 40+ book pages to exact KDP print dimensions in one click.
              Preview margins live, then send directly to the PDF Builder or download as ZIP.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto min-w-[230px] h-14 px-8 rounded-2xl bg-[#E5322D] hover:bg-[#CC2823] active:scale-[0.98] text-white text-base font-bold shadow-md shadow-[#E5322D]/20 flex items-center justify-center gap-2.5 transition-all"
              >
                <ImagePlus className="w-5 h-5" aria-hidden="true" />
                <span>Select Images</span>
              </button>
            </div>

            <p className="mt-4 text-xs text-[#7A8196]">
              Or drop JPG, PNG, or WebP files anywhere here
            </p>

            <div className="mt-8 pt-6 border-t border-[#ECEEF5] flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-[#5A6072]">
              <span>US Letter 8.5×11 in</span>
              <span aria-hidden="true">·</span>
              <span>Custom 8×11.5 in</span>
              <span aria-hidden="true">·</span>
              <span>A4 &amp; Square</span>
              <span aria-hidden="true">·</span>
              <span>300 DPI Print Canvas</span>
              <span aria-hidden="true">·</span>
              <span>100% Browser Local</span>
            </div>
          </div>
        </div>
      ) : (
        /* Populated Studio Split View */
        <div className="flex-1 flex flex-col lg:flex-row max-w-[1440px] w-full mx-auto min-h-0">
          {/* Left Scrollable Preview Workspace (75%) */}
          <main className="flex-1 min-w-0 flex flex-col pb-24 lg:pb-8">
            {/* Workspace Toolbar */}
            <div className="px-4 sm:px-6 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold text-[#1A1D26] tracking-tight">
                  Bulk Page Resizer
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#5A6072] font-mono tabular-nums">
                  <span>
                    {items.length} {items.length === 1 ? 'page' : 'pages'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {dims.widthIn} × {dims.heightIn} in
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {dims.widthPx} × {dims.heightPx} px @ {settings.dpi} DPI
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 px-3 rounded-lg bg-white border border-[#DCE0EC] hover:border-[#BFC5D9] text-xs font-semibold text-[#1A1D26] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#E5322D]" aria-hidden="true" />
                  <span>Add More</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSortItems('asc')}
                  className="h-9 px-2.5 rounded-lg bg-white border border-[#DCE0EC] hover:border-[#BFC5D9] text-xs font-semibold text-[#3C4152] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  title="Sort A–Z by filename"
                >
                  <ArrowDownAZ className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">A–Z</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSortItems('desc')}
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
                  title="Clear all images"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            {/* Drag-Over Banner */}
            {isDraggingFiles && (
              <div className="mx-4 sm:mx-6 mb-4 px-4 py-3 rounded-xl bg-[#FEF4F4] border-2 border-dashed border-[#E5322D] text-center text-sm font-semibold text-[#E5322D]">
                Drop images to add them to your batch
              </div>
            )}

            {/* Live Preview Grid */}
            <div className="px-4 sm:px-6 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
              {items.map((item, idx) => (
                <ResizerPreviewCard
                  key={item.id}
                  item={item}
                  index={idx}
                  totalCount={items.length}
                  settings={settings}
                  copiedPage={copiedPage}
                  onReplace={triggerReplaceFor}
                  onDelete={onDeleteItem}
                  onUploadAfter={(insertIdx) => triggerUploadAt(insertIdx)}
                  onPasteAfter={onPasteAt}
                  onCopy={onCopyItem}
                />
              ))}

              {/* Quick Add Card */}
              <button
                type="button"
                onClick={() => triggerUploadAt(undefined)}
                className="min-h-[220px] rounded-2xl border-2 border-dashed border-[#D5D8E6] hover:border-[#E5322D] hover:bg-[#FEF4F4]/50 flex flex-col items-center justify-center gap-2 p-4 text-[#5A6072] hover:text-[#E5322D] transition-colors"
              >
                <span className="w-11 h-11 rounded-xl bg-white border border-[#E4E5EF] flex items-center justify-center">
                  <ImagePlus className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold">Add More Pages</span>
              </button>
            </div>
          </main>

          {/* Desktop Right Fixed Settings Panel (25%) */}
          <aside className="hidden lg:flex lg:flex-col w-[340px] xl:w-[368px] shrink-0 bg-white border-l border-[#E4E5EF] sticky top-16 h-[calc(100vh-4rem)]">
            <div className="px-6 py-4 border-b border-[#ECEEF5] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1A1D26]">
                Page Format Settings
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#5A6072]">
                {settings.dpi} DPI
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {settingsPanelContent}
            </div>

            <div className="p-5 border-t border-[#ECEEF5] bg-white space-y-2.5">
              <button
                type="button"
                onClick={onSendToPdfBuilder}
                className="w-full h-12 px-4 rounded-xl bg-[#E5322D] hover:bg-[#CC2823] active:scale-[0.99] text-white text-sm font-bold shadow-sm shadow-[#E5322D]/20 flex items-center justify-center gap-2 transition-all whitespace-nowrap"
              >
                <span>Send All to PDF Builder</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onDownloadZip}
                className="w-full h-11 px-4 rounded-xl border border-[#DCE0EC] bg-white hover:bg-[#F5F5FA] active:scale-[0.99] text-[#1A1D26] text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap"
              >
                <FolderArchive className="w-4 h-4 text-[#5A6072] shrink-0" aria-hidden="true" />
                <span>Download All (ZIP)</span>
              </button>
            </div>
          </aside>

          {/* Mobile Sticky Bottom Action Bar */}
          <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E5EF] px-3 py-2.5 pb-safe">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="h-12 px-3.5 rounded-xl border border-[#DCE0EC] bg-[#F8F9FC] text-[#1A1D26] text-xs font-bold flex items-center gap-1.5 shrink-0"
                aria-label="Open format settings"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#E5322D]" aria-hidden="true" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                onClick={onDownloadZip}
                className="h-12 w-12 rounded-xl border border-[#DCE0EC] bg-white text-[#1A1D26] flex items-center justify-center shrink-0"
                title="Download All (ZIP)"
                aria-label="Download All as ZIP"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onSendToPdfBuilder}
                className="flex-1 h-12 px-4 rounded-xl bg-[#E5322D] hover:bg-[#CC2823] active:scale-[0.98] text-white text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
              >
                <span>Send to PDF</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mobile Settings Bottom Sheet Drawer */}
          {mobileDrawerOpen && (
            <div
              className="lg:hidden fixed inset-0 z-40 bg-[#1A1D26]/50 backdrop-blur-xs flex items-end"
              onClick={() => setMobileDrawerOpen(false)}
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
                    Page Format Settings
                  </h2>
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5A6072] hover:bg-[#F2F3F8]"
                    aria-label="Close settings"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4">
                  {settingsPanelContent}
                </div>

                <div className="p-4 border-t border-[#ECEEF5] bg-white grid grid-cols-2 gap-2.5 pb-safe">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      onDownloadZip();
                    }}
                    className="h-12 rounded-xl border border-[#DCE0EC] bg-white text-[#1A1D26] text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <FolderArchive className="w-4 h-4" aria-hidden="true" />
                    <span>Download ZIP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      onSendToPdfBuilder();
                    }}
                    className="h-12 rounded-xl bg-[#E5322D] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <span>Send to PDF</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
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
