import React from 'react';
import { AlertTriangle, Save, Trash2, X } from 'lucide-react';

interface UnsavedChangesModalProps {
  open: boolean;
  title: string;
  description: string;
  saveLabel?: string;
  isSaving?: boolean;
  onSaveAndProceed: () => void;
  onDiscardAndProceed: () => void;
  onCancel: () => void;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  open,
  title,
  description,
  saveLabel = 'Save as Draft',
  isSaving = false,
  onSaveAndProceed,
  onDiscardAndProceed,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1D26]/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#E4E5EF] shadow-xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FEF4E6] text-[#D97706] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6B7285] hover:bg-[#F2F3F8] hover:text-[#1A1D26] transition-colors"
            aria-label="Cancel and stay on current screen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h3
          id="unsaved-modal-title"
          className="mt-4 text-base font-bold text-[#1A1D26]"
        >
          {title}
        </h3>
        <p className="mt-1.5 text-sm text-[#5A6072] leading-relaxed">
          {description}
        </p>

        <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="h-11 px-4 rounded-xl border border-[#DCE0EC] bg-white hover:bg-[#F5F5FA] text-sm font-semibold text-[#3C4152] whitespace-nowrap transition-colors order-3 sm:order-1"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={onDiscardAndProceed}
            className="h-11 px-4 rounded-xl border border-[#F8C6C5] bg-[#FEF4F4] hover:bg-[#FEECEC] text-sm font-semibold text-[#E5322D] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors order-2"
          >
            <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Don’t Save</span>
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={onSaveAndProceed}
            className="h-11 px-5 rounded-xl bg-[#E5322D] hover:bg-[#CC2823] text-sm font-bold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors order-1 sm:order-3"
          >
            <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isSaving ? 'Saving…' : saveLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
