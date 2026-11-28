import React, { useEffect, useState } from 'react';
import {
  Check,
  FileImage,
  FolderOpen,
  HardDrive,
  Pencil,
  PlusSquare,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { SavedProjectMeta } from '../types/studio';

interface ProjectsDrawerProps {
  open: boolean;
  currentProjectId: string | null;
  currentProjectName: string;
  savedProjects: SavedProjectMeta[];
  totalCurrentPages: number;
  isBusy: boolean;
  onSaveNamedProject: (name: string) => void;
  onRenameProject: (project: SavedProjectMeta, nextName: string) => void;
  onOpenProject: (project: SavedProjectMeta) => void;
  onDeleteProject: (project: SavedProjectMeta) => void;
  onStartNewProject: () => void;
  onClose: () => void;
}

function formatSavedTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return 'Saved locally';
  }
}

function getDraftModeLabel(project: SavedProjectMeta): string {
  if (project.activeTab === 'resizer') {
    return project.pdfCount > 0 ? 'Resizer + PDF' : 'Resizer';
  }
  return project.pdfMode === 'my-book' ? 'My Book' : 'To PDF';
}

function getDraftPageSummary(project: SavedProjectMeta): string {
  const total = project.pdfCount + project.resizerCount;
  if (project.activeTab === 'resizer' && project.pdfCount === 0) {
    return `${project.resizerCount} ${project.resizerCount === 1 ? 'page' : 'pages'}`;
  }
  if (project.activeTab === 'pdf' && project.resizerCount === 0) {
    return `${project.pdfCount} ${project.pdfCount === 1 ? 'page' : 'pages'}`;
  }
  return `${total} ${total === 1 ? 'page' : 'pages'}`;
}

export const ProjectsDrawer: React.FC<ProjectsDrawerProps> = ({
  open,
  currentProjectId,
  currentProjectName,
  savedProjects,
  totalCurrentPages,
  isBusy,
  onSaveNamedProject,
  onRenameProject,
  onOpenProject,
  onDeleteProject,
  onStartNewProject,
  onClose,
}) => {
  const [nameInput, setNameInput] = useState(currentProjectName);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    if (open) {
      setNameInput(currentProjectName || 'Draft 1');
      setRenamingId(null);
      setRenameValue('');
    }
  }, [open, currentProjectName]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim() || 'Untitled Draft';
    onSaveNamedProject(cleaned);
  };

  const startRenaming = (project: SavedProjectMeta) => {
    setRenamingId(project.id);
    setRenameValue(project.name);
  };

  const commitRename = (project: SavedProjectMeta) => {
    const cleaned = renameValue.trim();
    if (cleaned && cleaned !== project.name) {
      onRenameProject(project, cleaned);
    }
    setRenamingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1A1D26]/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="projects-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#E4E5EF] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-3 pb-1 flex justify-center sm:hidden">
          <div className="w-10 h-1.5 rounded-full bg-[#DCE0EC]" />
        </div>

        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#ECEEF5] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#FEECEC] text-[#E5322D] flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="projects-drawer-title"
                className="text-base font-bold text-[#1A1D26] truncate"
              >
                My Drafts
              </h2>
              <p className="text-xs text-[#5A6072]">
                Auto-saved locally on this device
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6B7285] hover:bg-[#F2F3F8] hover:text-[#1A1D26] shrink-0"
            aria-label="Close My Drafts"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
          {/* Save / Name Current Draft Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="project-name-input"
                className="text-xs font-bold text-[#1A1D26]"
              >
                Current Draft Name
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#5A6072]">
                {totalCurrentPages} {totalCurrentPages === 1 ? 'page' : 'pages'}
              </span>
            </div>

            <div className="flex gap-2">
              <input
                id="project-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Christmas Coloring Book"
                className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-[#DCE0EC] bg-white text-sm font-medium text-[#1A1D26] placeholder:text-[#9AA0B2]"
              />
              <button
                type="submit"
                disabled={isBusy || totalCurrentPages === 0}
                className="h-11 px-4 rounded-xl bg-[#E5322D] hover:bg-[#CC2823] disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isBusy ? 'Saving…' : 'Save'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[11px] text-[#6B7285]">
                Every change auto-saves in IndexedDB for both Resizer &amp; To PDF.
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={onStartNewProject}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#E5322D] hover:underline whitespace-nowrap shrink-0 ml-2"
              >
                <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>+ New</span>
              </button>
            </div>
          </form>

          {/* Saved Drafts List */}
          <div className="pt-4 border-t border-[#ECEEF5]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-[#1A1D26]">
                Saved Drafts &amp; Projects
              </h3>
              <span className="text-xs font-mono tabular-nums text-[#5A6072]">
                {savedProjects.length}
              </span>
            </div>

            {savedProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D5D8E6] bg-[#FAFAFD] p-6 text-center">
                <p className="text-sm font-semibold text-[#3C4152]">
                  No saved drafts yet
                </p>
                <p className="mt-1 text-xs text-[#6B7285]">
                  Upload images in Resizer or To PDF and your work will
                  automatically appear here as a local draft.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {savedProjects.map((project) => {
                  const isCurrent = project.id === currentProjectId;
                  const isRenaming = renamingId === project.id;
                  const modeLabel = getDraftModeLabel(project);

                  return (
                    <div
                      key={project.id}
                      className={`p-3 rounded-xl border flex items-center gap-3 transition-colors ${
                        isCurrent
                          ? 'border-[#E5322D] bg-[#FEF4F4]/55'
                          : 'border-[#E4E5EF] bg-white hover:bg-[#F8F9FC]'
                      }`}
                    >
                      {/* Thumbnail preview */}
                      <div className="w-11 h-14 rounded-lg border border-[#DCE0EC] bg-[#F2F3F8] overflow-hidden shrink-0 flex items-center justify-center">
                        {project.coverThumbUrl ? (
                          <img
                            src={project.coverThumbUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover bg-white"
                          />
                        ) : (
                          <FileImage
                            className="w-4 h-4 text-[#8E95A8]"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      {/* Name & Metadata */}
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(project);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              autoFocus
                              className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-[#E5322D] bg-white text-xs font-semibold text-[#1A1D26]"
                              aria-label="Rename draft"
                            />
                            <button
                              type="submit"
                              className="w-8 h-8 rounded-lg bg-[#E5322D] text-white flex items-center justify-center shrink-0"
                              aria-label="Save new name"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              className="w-8 h-8 rounded-lg border border-[#DCE0EC] bg-white text-[#5A6072] flex items-center justify-center shrink-0"
                              aria-label="Cancel rename"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <div className="flex items-center gap-2">
                              <p
                                className="text-sm font-bold text-[#1A1D26] truncate"
                                title={project.name}
                              >
                                {project.name}
                              </p>
                              {isCurrent && (
                                <span className="text-[11px] font-bold text-[#E5322D] shrink-0">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#5A6072]">
                              <span className="font-semibold text-[#1A1D26]">
                                {modeLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {getDraftPageSummary(project)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {formatSavedTime(project.updatedAt)}
                              </span>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Actions */}
                      {!isRenaming && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onOpenProject(project)}
                            className="h-9 px-2.5 rounded-lg border border-[#DCE0EC] bg-white hover:border-[#E5322D] hover:text-[#E5322D] text-xs font-bold text-[#1A1D26] inline-flex items-center gap-1 transition-colors"
                            title={`Open ${project.name}`}
                          >
                            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden xs:inline sm:inline">Open</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startRenaming(project)}
                            className="h-9 w-9 rounded-lg border border-[#E4E5EF] bg-white hover:bg-[#F2F3F8] text-[#5A6072] hover:text-[#1A1D26] flex items-center justify-center transition-colors"
                            title={`Rename ${project.name}`}
                            aria-label={`Rename ${project.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onDeleteProject(project)}
                            className="h-9 w-9 rounded-lg border border-[#E4E5EF] bg-white hover:bg-[#FEECEC] hover:border-[#F8C6C5] hover:text-[#E5322D] text-[#5A6072] flex items-center justify-center transition-colors"
                            title={`Delete ${project.name}`}
                            aria-label={`Delete ${project.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
