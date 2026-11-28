import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Check,
  ClipboardCopy,
  CopyPlus,
  GripVertical,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { StudioPageItem } from '../../types/studio';
import { InsertSlotButton } from './InsertSlotButton';

interface SortablePageCardProps {
  item: StudioPageItem;
  index: number;
  totalCount: number;
  pageAspectRatio?: number;
  copiedPage: StudioPageItem | null;
  isCopiedSource: boolean;
  onDuplicate: (id: string) => void;
  onCopy: (item: StudioPageItem, pageNumber: number) => void;
  onReplace: (id: string) => void;
  onTapDefaultSpacer: () => void;
  onDelete: (id: string) => void;
  onUploadHere: (insertIndex: number) => void;
  onPasteHere: (insertIndex: number) => void;
}

export const PageCardPreviewContent: React.FC<{
  item: StudioPageItem;
  index: number;
  pageAspectRatio?: number;
  isDraggingOverlay?: boolean;
  onTapDefaultSpacer?: () => void;
}> = ({ item, index, pageAspectRatio, isDraggingOverlay, onTapDefaultSpacer }) => {
  const isOddRotation = item.rotation === 90 || item.rotation === 270;
  const isDefaultWhiteSpacer =
    Boolean(item.isBlankSpacer) &&
    !item.isSpacerOverridden &&
    (item.isBlank || !item.thumbUrl);

  const clampedRatio = pageAspectRatio
    ? Math.max(0.55, Math.min(1.65, pageAspectRatio))
    : 8.5 / 11;

  const sheetStyle: React.CSSProperties =
    clampedRatio >= 1
      ? { width: '92%', aspectRatio: String(clampedRatio) }
      : { height: '94%', aspectRatio: String(clampedRatio) };

  return (
    <div
      className={`relative bg-[#ECEEF5] p-3 flex items-center justify-center aspect-[4/4.4] overflow-hidden select-none ${
        isDraggingOverlay ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Page Number Badge */}
      <span
        className="absolute top-2.5 left-2.5 z-10 min-w-[26px] h-[24px] px-1.5 rounded-md bg-[#1A1D26]/90 text-white font-mono text-[11px] font-bold tabular-nums flex items-center justify-center shadow-xs"
        aria-label={`Page ${index + 1}`}
      >
        {index + 1}
      </span>

      {/* Top-Right 6-Dot (⋮⋮) Pure Drag-and-Drop Handle */}
      <span
        className="absolute top-2 right-2 z-10 w-8 h-8 rounded-lg bg-white/90 border border-[#DCE0EC] text-[#5A6072] flex items-center justify-center pointer-events-none"
        aria-hidden="true"
      >
        <GripVertical className="w-4 h-4" />
      </span>

      {item.isBlank || !item.thumbUrl ? (
        isDefaultWhiteSpacer && onTapDefaultSpacer && !isDraggingOverlay ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onTapDefaultSpacer();
            }}
            style={sheetStyle}
            className="max-w-full max-h-full bg-white hover:bg-[#FEF4F4] rounded-xs shadow-sm ring-1 ring-dashed ring-[#CBD0E0] hover:ring-[#E5322D] flex flex-col items-center justify-center p-2 text-center transition-colors group/spacer"
            title="Upload a blank/border page to apply to all spacer pages"
          >
            <Upload
              className="w-4 h-4 text-[#7A8196] group-hover/spacer:text-[#E5322D] mb-1 transition-colors"
              aria-hidden="true"
            />
            <span className="text-[11px] font-bold text-[#3C4152] group-hover/spacer:text-[#E5322D]">
              Blank Spacer
            </span>
            <span className="text-[10px] text-[#7A8196] mt-0.5 leading-tight">
              Tap to upload
            </span>
          </button>
        ) : (
          <div
            style={sheetStyle}
            className="max-w-full max-h-full bg-white rounded-xs shadow-sm ring-1 ring-black/10 flex flex-col items-center justify-center p-2 text-center"
          >
            <span className="text-[11px] font-bold text-[#5A6072]">
              {item.isBlankSpacer ? 'Blank Spacer' : 'Blank Page'}
            </span>
            <span className="text-[10px] text-[#8E95A8] mt-0.5">
              White Sheet
            </span>
          </div>
        )
      ) : (
        <div
          style={sheetStyle}
          className="max-w-full max-h-full bg-white rounded-xs shadow-sm ring-1 ring-black/10 flex items-center justify-center overflow-hidden"
        >
          <img
            src={item.thumbUrl}
            alt={`Page ${index + 1}: ${item.name}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            draggable={false}
            style={{
              transform: `rotate(${item.rotation}deg)`,
              maxWidth: isOddRotation ? '86%' : '100%',
              maxHeight: isOddRotation ? '86%' : '100%',
            }}
            className="w-full h-full object-contain transition-transform duration-150"
          />
          {item.isBlankSpacer && (
            <span
              className={`absolute bottom-2 left-2.5 z-10 px-1.5 h-5 rounded text-white text-[10px] font-semibold flex items-center ${
                item.isSpacerOverridden ? 'bg-[#E5322D]/90' : 'bg-[#1A1D26]/80'
              }`}
            >
              {item.isSpacerOverridden ? 'Custom' : 'Blank Page'}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const SortablePageCard: React.FC<SortablePageCardProps> = React.memo(
  ({
    item,
    index,
    totalCount,
    pageAspectRatio,
    copiedPage,
    isCopiedSource,
    onDuplicate,
    onCopy,
    onReplace,
    onTapDefaultSpacer,
    onDelete,
    onUploadHere,
    onPasteHere,
  }) => {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({ id: item.id });

    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0.35 : 1,
    };

    return (
      <div ref={setNodeRef} style={style} className="relative group/card">
        {/* Insert BEFORE Page 1 */}
        {index === 0 && (
          <InsertSlotButton
            insertIndex={0}
            totalCount={totalCount}
            copiedPage={copiedPage}
            placement="left"
            onUploadHere={onUploadHere}
            onPasteHere={onPasteHere}
          />
        )}

        {/* Main Card */}
        <div
          className={`bg-white rounded-2xl border overflow-hidden flex flex-col transition-shadow duration-150 ${
            isCopiedSource
              ? 'border-[#E5322D] ring-1 ring-[#E5322D]/20 shadow-sm'
              : 'border-[#E4E5EF] hover:shadow-md'
          }`}
        >
          {/* Draggable Preview Region */}
          <div
            {...attributes}
            {...listeners}
            className="touch-manipulation"
            title="Drag to reorder page"
          >
            <PageCardPreviewContent
              item={item}
              index={index}
              pageAspectRatio={pageAspectRatio}
              onTapDefaultSpacer={onTapDefaultSpacer}
            />
          </div>

          {/* Filename & Always-Visible Touch Action Bar */}
          <div className="p-2.5 flex flex-col gap-1.5 bg-white border-t border-[#ECEEF5]">
            <p
              className="text-xs font-semibold text-[#1A1D26] truncate px-0.5"
              title={item.name}
            >
              {item.name}
            </p>

            {/* Row 1: Duplicate & Copy */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onDuplicate(item.id)}
                className="min-h-[34px] px-2 rounded-lg border border-[#E4E5EF] bg-[#F8F9FC] hover:bg-[#ECEEF5] active:scale-95 text-[#2D3140] flex items-center justify-center gap-1 transition-all"
                title="Duplicate page right next to it"
                aria-label={`Duplicate page ${index + 1}`}
              >
                <CopyPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-semibold whitespace-nowrap">Dup</span>
              </button>

              <button
                type="button"
                onClick={() => onCopy(item, index + 1)}
                className={`min-h-[34px] px-2 rounded-lg border active:scale-95 flex items-center justify-center gap-1 transition-all ${
                  isCopiedSource
                    ? 'border-[#E5322D] bg-[#FEF4F4] text-[#E5322D]'
                    : 'border-[#E4E5EF] bg-[#F8F9FC] hover:bg-[#ECEEF5] text-[#2D3140]'
                }`}
                title="Copy page to paste at any + slot"
                aria-label={`Copy page ${index + 1}`}
              >
                {isCopiedSource ? (
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="text-[11px] font-semibold whitespace-nowrap">
                  {isCopiedSource ? 'Copied' : 'Copy'}
                </span>
              </button>
            </div>

            {/* Row 2: [Replace] [+] [🗑] Inline Action Row */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onReplace(item.id)}
                className="min-h-[38px] sm:min-h-[36px] rounded-lg border border-[#E4E5EF] bg-[#F8F9FC] hover:bg-[#ECEEF5] active:scale-95 text-[#2D3140] flex items-center justify-center gap-1 transition-all"
                title={
                  item.isBlankSpacer
                    ? 'Replace only this specific spacer page'
                    : "Replace only this page's image"
                }
                aria-label={`Replace image for page ${index + 1}`}
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline text-[11px] font-semibold">Replace</span>
              </button>

              <InsertSlotButton
                insertIndex={index + 1}
                totalCount={totalCount}
                copiedPage={copiedPage}
                placement="card"
                onUploadHere={onUploadHere}
                onPasteHere={onPasteHere}
              />

              <button
                type="button"
                onClick={() => onDelete(item.id)}
                className="min-h-[38px] sm:min-h-[36px] rounded-lg border border-[#E4E5EF] bg-[#F8F9FC] hover:bg-[#FEECEC] hover:border-[#F8C6C5] hover:text-[#E5322D] active:scale-95 text-[#5A6072] flex items-center justify-center transition-all"
                title="Delete page"
                aria-label={`Delete page ${index + 1}`}
              >
                <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Desktop between-card + slot */}
        <div className="hidden sm:block">
          <InsertSlotButton
            insertIndex={index + 1}
            totalCount={totalCount}
            copiedPage={copiedPage}
            placement="right"
            onUploadHere={onUploadHere}
            onPasteHere={onPasteHere}
          />
        </div>
      </div>
    );
  }
);

SortablePageCard.displayName = 'SortablePageCard';
