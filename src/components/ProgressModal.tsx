import React from 'react';
import { Loader2 } from 'lucide-react';
import { ProgressState } from '../types/studio';

interface ProgressModalProps {
  progress: ProgressState;
}

export const ProgressModal: React.FC<ProgressModalProps> = ({ progress }) => {
  if (!progress.active) return null;

  const pct =
    progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1D26]/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={progress.title}
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E4E5EF] shadow-xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-[#FEECEC] text-[#E5322D] flex items-center justify-center shrink-0">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-[#1A1D26] truncate">
              {progress.title}
            </h2>
            <p className="text-sm text-[#5A6072] truncate">{progress.message}</p>
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-[#E5322D] shrink-0">
            {pct}%
          </span>
        </div>

        <div className="w-full h-2.5 bg-[#ECEEF5] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#E5322D] rounded-full transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-[#6B7285] font-mono tabular-nums">
          <span>
            {progress.current} / {progress.total}
          </span>
          <span>Processing locally in browser</span>
        </div>
      </div>
    </div>
  );
};
