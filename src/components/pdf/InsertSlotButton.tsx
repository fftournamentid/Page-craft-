import React, { useEffect, useRef, useState } from 'react';
import { ClipboardCopy, ClipboardPaste, Plus, Upload, X } from 'lucide-react';
import { StudioPageItem } from '../../types/studio';

interface InsertSlotButtonProps {
  insertIndex: number;
  totalCount: number;
  copiedPage: StudioPageItem | null;
  placement: 'left' | 'right' | 'inline' | 'card';
  /** Optional: allow copying the card itself when used from Bulk Page Resizer */
  onCopyCurrentPage?: () => void;
  onUploadHere: (insertIndex: number) => void;
  onPasteHere: (insertIndex: number) => void;
}

export const InsertSlotButton: React.FC<InsertSlotButtonProps> = ({
  insertIndex,
  totalCount,
  copiedPage,
  placement,
  onCopyCurrentPage,
  onUploadHere,
  onPasteHere,
}) => {
  const [open, setOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(
    null
  );
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const slotLabel =
    insertIndex === 0
      ? 'Insert before Page 1'
      : placement === 'card'
        ? `Insert after Page ${insertIndex}`
        : insertIndex >= totalCount
          ? `Insert after Page ${totalCount}`
          : `Insert between Page ${insertIndex} & ${insertIndex + 1}`;

  const openPopover = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }

    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      const popW = 252;
      const popH = onCopyCurrentPage ? 222 : 178;
      const margin = 12;

      let left = rect.left + rect.width / 2 - popW / 2;
      left = Math.max(margin, Math.min(window.innerWidth - popW - margin, left));

      let top = rect.bottom + 8;
      if (top + popH > window.innerHeight - margin) {
        top = Math.max(margin, rect.top - popH - 8);
      }

      setPopoverCoords({ top, left });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleScrollOrKey = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('scroll', handleScrollOrKey, true);
    window.addEventListener('resize', handleScrollOrKey);
    window.addEventListener('keydown', handleScrollOrKey);

    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('scroll', handleScrollOrKey, true);
      window.removeEventListener('resize', handleScrollOrKey);
      window.removeEventListener('keydown', handleScrollOrKey);
    };
  }, [open]);

  const positionClass =
    placement === 'left'
      ? 'absolute -left-[22px] sm:-left-[26px] top-1/2 -translate-y-1/2 z-20'
      : placement === 'right'
        ? 'absolute -right-[22px] sm:-right-[26px] top-1/2 -translate-y-1/2 z-20'
        : placement === 'card'
          ? 'w-full'
          : 'relative z-20';

  const hasClipboard = Boolean(copiedPage);

  return (
    <div className={positionClass} onPointerDown={(e) => e.stopPropagation()}>
      {placement === 'card' ? (
        <button
          ref={buttonRef}
          type="button"
          onClick={openPopover}
          className={`w-full min-h-[38px] sm:min-h-[36px] rounded-lg border active:scale-95 flex items-center justify-center transition-all ${
            open
              ? 'border-[#E5322D] bg-[#E5322D] text-white'
              : hasClipboard
                ? 'border-[#E5322D] bg-[#FEF4F4] text-[#E5322D] hover:bg-[#E5322D] hover:text-white'
                : 'border-[#E4E5EF] bg-[#F8F9FC] text-[#2D3140] hover:border-[#E5322D] hover:bg-[#FEF4F4] hover:text-[#E5322D]'
          }`}
          title={slotLabel}
          aria-label={slotLabel}
          aria-expanded={open}
        >
          <Plus className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
        </button>
      ) : (
        /* Generous 44px touch hitbox wrapping crisp 28px visual circle */
        <button
          ref={buttonRef}
          type="button"
          onClick={openPopover}
          className="w-11 h-11 flex items-center justify-center group focus-visible:rounded-full"
          title={slotLabel}
          aria-label={slotLabel}
          aria-expanded={open}
        >
          <span
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shadow-sm border transition-all duration-150 ${
              open
                ? 'bg-[#E5322D] border-[#E5322D] text-white scale-110'
                : hasClipboard
                  ? 'bg-[#FEF4F4] border-[#E5322D] text-[#E5322D] group-hover:bg-[#E5322D] group-hover:text-white group-active:scale-95'
                  : 'bg-white border-[#CBD0E0] text-[#4E5466] group-hover:border-[#E5322D] group-hover:bg-[#E5322D] group-hover:text-white group-active:scale-95'
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          </span>
        </button>
      )}

      {open && popoverCoords && (
        <div
          ref={popoverRef}
          style={{
            position: 'fixed',
            top: `${popoverCoords.top}px`,
            left: `${popoverCoords.left}px`,
            width: '252px',
          }}
          className="z-50 bg-white rounded-2xl border border-[#DCE0EC] shadow-xl p-2"
          role="dialog"
          aria-label={slotLabel}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 mb-1 border-b border-[#F0F1F7]">
            <span className="text-[11px] font-bold text-[#5A6072] truncate">
              {slotLabel}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-6 h-6 rounded-md flex items-center justify-center text-[#7A8196] hover:bg-[#F2F3F8] hover:text-[#1A1D26]"
              aria-label="Close insert menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onUploadHere(insertIndex);
              }}
              className="w-full px-2.5 py-2.5 rounded-xl hover:bg-[#FEF4F4] text-left flex items-center gap-2.5 transition-colors group"
            >
              <span className="w-8 h-8 rounded-lg bg-[#FEECEC] text-[#E5322D] flex items-center justify-center shrink-0">
                <Upload className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1A1D26] group-hover:text-[#E5322D]">
                  {placement === 'card'
                    ? 'Add Image(s) After This Page'
                    : 'Upload Image(s) Here'}
                </div>
                <div className="text-[11px] text-[#6B7285]">
                  Becomes Page {insertIndex + 1}
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={!hasClipboard}
              onClick={() => {
                if (!hasClipboard) return;
                setOpen(false);
                onPasteHere(insertIndex);
              }}
              className={`w-full px-2.5 py-2.5 rounded-xl text-left flex items-center gap-2.5 transition-colors ${
                hasClipboard
                  ? 'hover:bg-[#F5F5FA] cursor-pointer'
                  : 'opacity-50 cursor-not-allowed'
              }`}
            >
              {copiedPage?.thumbUrl ? (
                <img
                  src={copiedPage.thumbUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover border border-[#DCE0EC] shrink-0 bg-white"
                />
              ) : (
                <span className="w-8 h-8 rounded-lg bg-[#F2F3F8] text-[#5A6072] flex items-center justify-center shrink-0">
                  <ClipboardPaste className="w-4 h-4" aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[#1A1D26]">
                  Paste Copied Page Here
                </div>
                <div className="text-[11px] text-[#6B7285] truncate">
                  {hasClipboard
                    ? copiedPage?.isBlank
                      ? 'Blank White Page'
                      : copiedPage?.name
                    : 'Copy any page first'}
                </div>
              </div>
            </button>

            {onCopyCurrentPage && (
              <div className="pt-1 mt-1 border-t border-[#F0F1F7]">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onCopyCurrentPage();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl hover:bg-[#F5F5FA] text-left flex items-center gap-2 text-xs font-semibold text-[#3C4152] transition-colors"
                >
                  <ClipboardCopy className="w-3.5 h-3.5 text-[#5A6072]" aria-hidden="true" />
                  <span>Copy Page {insertIndex} to Clipboard</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
