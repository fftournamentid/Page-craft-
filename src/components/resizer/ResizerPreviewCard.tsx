import React, { useEffect, useRef } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import {
  ResizerSettings,
  StudioPageItem,
  getResizerTargetDimensions,
} from '../../types/studio';
import { drawFormattedPage } from '../../utils/imageProcessor';
import { InsertSlotButton } from '../pdf/InsertSlotButton';

interface ResizerPreviewCardProps {
  item: StudioPageItem;
  index: number;
  totalCount: number;
  settings: ResizerSettings;
  copiedPage: StudioPageItem | null;
  onReplace: (id: string) => void;
  onDelete: (id: string) => void;
  onUploadAfter: (insertIndex: number) => void;
  onPasteAfter: (insertIndex: number) => void;
  onCopy: (item: StudioPageItem, pageNumber: number) => void;
}

export const ResizerPreviewCard: React.FC<ResizerPreviewCardProps> = React.memo(
  ({
    item,
    index,
    totalCount,
    settings,
    copiedPage,
    onReplace,
    onDelete,
    onUploadAfter,
    onPasteAfter,
    onCopy,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const loadedImgRef = useRef<HTMLImageElement | null>(null);

    const { widthPx, heightPx } = getResizerTargetDimensions(settings);
    const aspectRatio = widthPx / Math.max(1, heightPx);

    // Compute compact preview canvas resolution matching exact target aspect ratio
    const maxPreviewSide = 280;
    const previewW =
      aspectRatio >= 1
        ? maxPreviewSide
        : Math.max(60, Math.round(maxPreviewSide * aspectRatio));
    const previewH =
      aspectRatio >= 1
        ? Math.max(60, Math.round(maxPreviewSide / aspectRatio))
        : maxPreviewSide;

    const redraw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== previewW || canvas.height !== previewH) {
        canvas.width = previewW;
        canvas.height = previewH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const img = loadedImgRef.current;
      if (img && img.complete && img.naturalWidth > 0) {
        drawFormattedPage(
          ctx,
          img,
          img.naturalWidth,
          img.naturalHeight,
          previewW,
          previewH,
          {
            fitMode: settings.fitMode,
            marginPercent: settings.marginPercent,
            backgroundColor: settings.backgroundColor,
            rotation: item.rotation,
          }
        );
      } else {
        ctx.fillStyle = settings.backgroundColor || '#FFFFFF';
        ctx.fillRect(0, 0, previewW, previewH);
      }
    };

    // Load lightweight thumbnail image once per thumbUrl
    useEffect(() => {
      if (!item.thumbUrl) {
        loadedImgRef.current = null;
        redraw();
        return;
      }

      let cancelled = false;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (cancelled) return;
        loadedImgRef.current = img;
        redraw();
      };
      img.src = item.thumbUrl;

      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item.thumbUrl]);

    // Redraw whenever formatting settings change
    useEffect(() => {
      const raf = requestAnimationFrame(redraw);
      return () => cancelAnimationFrame(raf);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      previewW,
      previewH,
      settings.fitMode,
      settings.marginPercent,
      settings.backgroundColor,
      item.rotation,
    ]);

    return (
      <div className="bg-white rounded-2xl border border-[#E4E5EF] flex flex-col overflow-hidden transition-shadow duration-150 hover:shadow-md">
        {/* Live Exact Aspect-Ratio Stage */}
        <div className="relative bg-[#ECEEF5] p-3 sm:p-4 flex items-center justify-center aspect-[4/4.4] overflow-hidden">
          <span
            className="absolute top-2.5 left-2.5 z-10 min-w-[26px] h-[24px] px-1.5 rounded-md bg-[#1A1D26]/90 text-white font-mono text-[11px] font-semibold tabular-nums flex items-center justify-center"
            aria-label={`Page ${index + 1}`}
          >
            {index + 1}
          </span>

          <div
            className="max-w-full max-h-full shadow-sm ring-1 ring-black/10 overflow-hidden flex items-center justify-center"
            style={{
              aspectRatio: `${widthPx} / ${heightPx}`,
              height: aspectRatio < 0.92 ? '100%' : 'auto',
              width: aspectRatio >= 0.92 ? '100%' : 'auto',
            }}
          >
            <canvas
              ref={canvasRef}
              width={previewW}
              height={previewH}
              className="w-full h-full block"
              aria-label={`Resized preview of ${item.name}`}
            />
          </div>
        </div>

        {/* Metadata + Always-Visible Touch Actions: [Replace] [+] [🗑] */}
        <div className="p-2.5 sm:p-3 flex flex-col gap-2 bg-white border-t border-[#ECEEF5]">
          <div className="min-w-0">
            <p
              className="text-xs font-semibold text-[#1A1D26] truncate"
              title={item.name}
            >
              {item.name}
            </p>
            <p className="text-[11px] text-[#6B7285] font-mono tabular-nums mt-0.5">
              {item.width} × {item.height} px
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onReplace(item.id)}
              className="min-h-[38px] sm:min-h-[36px] rounded-lg border border-[#E4E5EF] bg-[#F8F9FC] hover:bg-[#ECEEF5] active:scale-95 text-[#2D3140] flex items-center justify-center gap-1 transition-all"
              title="Replace only this page's image"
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
              onUploadHere={onUploadAfter}
              onPasteHere={onPasteAfter}
              onCopyCurrentPage={() => onCopy(item, index + 1)}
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
    );
  }
);

ResizerPreviewCard.displayName = 'ResizerPreviewCard';
