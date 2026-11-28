import React from 'react';
import {
  Check,
  Clock,
  FileImage,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
} from 'lucide-react';
import { ActiveTab, SaveStatus } from '../types/studio';

interface TopNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  resizerCount: number;
  pdfCount: number;
  saveStatus: SaveStatus;
  hasUnsavedProjectChanges: boolean;
  savedProjectsCount: number;
  onOpenDrafts: () => void;
  onNewProject: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onTabChange,
  resizerCount,
  pdfCount,
  saveStatus,
  hasUnsavedProjectChanges,
  savedProjectsCount,
  onOpenDrafts,
  onNewProject,
}) => {
  const showUnsaved = saveStatus === 'unsaved' || hasUnsavedProjectChanges;

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E4E5EF]">
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Zone 1: Single-line brand mark */}
        <button
          type="button"
          onClick={() => onTabChange('resizer')}
          className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 focus-visible:rounded-md"
          aria-label="PageCraft Studio Home"
        >
          <span className="w-8 h-8 rounded-lg bg-[#E5322D] text-white flex items-center justify-center shrink-0">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="9" y1="13" x2="15" y2="13" />
              <line x1="9" y1="17" x2="13" y2="17" />
            </svg>
          </span>
          <span className="hidden sm:inline text-base lg:text-lg font-extrabold tracking-tight text-[#1A1D26] whitespace-nowrap">
            PageCraft<span className="hidden lg:inline"> Studio</span>
          </span>
        </button>

        {/* Zone 2: Primary 2-tool navigation tabs */}
        <nav
          className="flex items-center gap-1 p-1 bg-[#F2F3F8] rounded-xl shrink-0"
          aria-label="Studio Tools"
        >
          <button
            type="button"
            onClick={() => onTabChange('resizer')}
            className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
              activeTab === 'resizer'
                ? 'bg-white text-[#1A1D26] shadow-xs'
                : 'text-[#5A6072] hover:text-[#1A1D26]'
            }`}
            aria-current={activeTab === 'resizer' ? 'page' : undefined}
          >
            <Layers
              className={`w-4 h-4 shrink-0 ${
                activeTab === 'resizer' ? 'text-[#E5322D]' : 'text-[#7A8196]'
              }`}
              aria-hidden="true"
            />
            <span className="hidden md:inline">Bulk Page Resizer</span>
            <span className="md:hidden">Resizer</span>
            {resizerCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[#E5322D] font-semibold">
                {resizerCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('pdf')}
            className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
              activeTab === 'pdf'
                ? 'bg-white text-[#1A1D26] shadow-xs'
                : 'text-[#5A6072] hover:text-[#1A1D26]'
            }`}
            aria-current={activeTab === 'pdf' ? 'page' : undefined}
          >
            <FileImage
              className={`w-4 h-4 shrink-0 ${
                activeTab === 'pdf' ? 'text-[#E5322D]' : 'text-[#7A8196]'
              }`}
              aria-hidden="true"
            />
            <span className="hidden md:inline">Image to PDF</span>
            <span className="md:hidden">To PDF</span>
            {pdfCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[#E5322D] font-semibold">
                {pdfCount}
              </span>
            )}
          </button>
        </nav>

        {/* Zone 3: Local Save Status + Drafts + "+ New" Project Button */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {saveStatus !== 'idle' && (
            <span
              className="hidden xl:inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-[#5A6072] mr-1"
              aria-live="polite"
            >
              {saveStatus === 'saving' ? (
                <>
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin text-[#5A6072]"
                    aria-hidden="true"
                  />
                  <span>Saving…</span>
                </>
              ) : showUnsaved ? (
                <>
                  <Clock
                    className="w-3.5 h-3.5 text-[#D97706]"
                    aria-hidden="true"
                  />
                  <span className="text-[#9A5B06]">Unsaved</span>
                </>
              ) : (
                <>
                  <Check
                    className="w-3.5 h-3.5 text-[#16A34A]"
                    aria-hidden="true"
                  />
                  <span className="text-[#15803D]">Draft saved</span>
                </>
              )}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenDrafts}
            className={`inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-lg border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
              showUnsaved
                ? 'border-[#F3C2C1] bg-[#FEF4F4] text-[#1A1D26] hover:border-[#E5322D]'
                : 'border-[#DCE0EC] bg-white text-[#1A1D26] hover:bg-[#F5F5FA]'
            }`}
            title="Open My Drafts"
            aria-label="Open My Drafts"
          >
            <FolderOpen
              className={`w-4 h-4 shrink-0 ${
                showUnsaved ? 'text-[#E5322D]' : 'text-[#4E5466]'
              }`}
              aria-hidden="true"
            />
            <span>Drafts</span>
            {savedProjectsCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[#6B7285]">
                ({savedProjectsCount})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center justify-center gap-1 h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-lg bg-[#E5322D] hover:bg-[#CC2823] active:scale-[0.98] text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all duration-150"
            title="Start a new clean project"
            aria-label="Start a new project"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>
      </div>
    </header>
  );
};
