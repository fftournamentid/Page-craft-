import { useCallback, useEffect, useRef, useState } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import {
  ActiveTab,
  PdfBuilderMode,
  PdfSettings,
  ProgressState,
  ResizerSettings,
  SaveStatus,
  SavedProjectMeta,
  StudioPageItem,
  ToastMessage,
  getResizerTargetDimensions,
} from './types/studio';
import {
  releaseManagedUrl,
  releaseManyManagedUrls,
} from './utils/blobRegistry';
import {
  clonePageItem,
  createBlankPageItem,
  createThumbnailFromBlob,
  exportResizedZip,
  generateId,
  ingestImageFiles,
  renderResizedBatch,
  yieldToMain,
} from './utils/imageProcessor';
import { buildAndDownloadPdf } from './utils/pdfBuilder';
import {
  AUTOSAVE_PROJECT_ID,
  WorkspaceSnapshot,
  deleteProjectFromDb,
  getActiveDraftIdFromDb,
  listSavedProjects,
  loadProjectFromDb,
  renameProjectInDb,
  saveProjectToDb,
  setActiveDraftIdInDb,
} from './utils/projectDb';
import { TopNav } from './components/TopNav';
import { ProgressModal } from './components/ProgressModal';
import { ToastContainer } from './components/ToastContainer';
import { UnsavedChangesModal } from './components/UnsavedChangesModal';
import { ProjectsDrawer } from './components/ProjectsDrawer';
import { BulkResizerTool } from './components/resizer/BulkResizerTool';
import { ImageToPdfTool } from './components/pdf/ImageToPdfTool';

const INITIAL_RESIZER_SETTINGS: ResizerSettings = {
  preset: 'auto-first',
  customWidth: 8.5,
  customHeight: 11,
  customUnit: 'in',
  dpi: 300,
  fitMode: 'contain',
  marginPercent: 0,
  backgroundColor: '#FFFFFF',
  exportFormat: 'png',
};

const INITIAL_PDF_SETTINGS: PdfSettings = {
  orientation: 'portrait',
  pageSize: 'auto-first',
  customWidth: 8,
  customHeight: 11.5,
  customUnit: 'in',
  margin: 'none',
  filename: 'PageCraft-Book.pdf',
};

const IDLE_PROGRESS: ProgressState = {
  active: false,
  title: '',
  message: '',
  current: 0,
  total: 0,
};

type GuardAction =
  | { type: 'clear-resizer' }
  | { type: 'clear-pdf' }
  | { type: 'new-project' }
  | { type: 'open-project'; project: SavedProjectMeta }
  | { type: 'leave-back' };

function createBlankSpacerPage(
  template: StudioPageItem | null,
  ownerId: string,
  fallbackW = 2550,
  fallbackH = 3300
): StudioPageItem {
  if (template) {
    return {
      ...clonePageItem(template),
      isBlank: false,
      isBlankSpacer: true,
      isSpacerOverridden: false,
      spacerOwnerId: ownerId,
    };
  }
  return {
    ...createBlankPageItem(fallbackW, fallbackH),
    name: 'Blank Spacer Page',
    isBlankSpacer: true,
    isSpacerOverridden: false,
    spacerOwnerId: ownerId,
  };
}

/**
 * Idempotent My Book reconciler:
 * - Preserves every non-spacer drawing page in exact order
 * - Preserves individually overridden spacers (isSpacerOverridden: true) tied to their owner drawing
 * - Places EXACTLY ONE `isBlankSpacer: true` page after each eligible drawing (skipping first N pages when enabled)
 * - NEVER stacks or duplicates blank pages when changing the blank page, toggling skip, or editing skip count.
 */
function reconcileMyBookSpacers(
  pages: StudioPageItem[],
  skipCount: number,
  blankTemplate: StudioPageItem | null
): StudioPageItem[] {
  const safeSkip = Math.max(0, Math.floor(skipCount));
  const overriddenByOwner = new Map<string, StudioPageItem>();
  let lastContentId: string | null = null;
  const oldDisposableSpacerUrls: Array<string | null> = [];

  for (const p of pages) {
    if (!p.isBlankSpacer) {
      lastContentId = p.id;
    } else if (p.isSpacerOverridden) {
      const ownerId = p.spacerOwnerId || lastContentId;
      if (ownerId && !overriddenByOwner.has(ownerId)) {
        overriddenByOwner.set(ownerId, { ...p, spacerOwnerId: ownerId });
      } else {
        oldDisposableSpacerUrls.push(p.thumbUrl);
      }
    } else {
      oldDisposableSpacerUrls.push(p.thumbUrl);
    }
  }

  const contentPages = pages.filter((p) => !p.isBlankSpacer);
  const usedOverriddenIds = new Set<string>();
  const next: StudioPageItem[] = [];

  for (let i = 0; i < contentPages.length; i++) {
    const drawing = contentPages[i];
    next.push(drawing);

    const needsSpacer = i >= safeSkip;
    if (needsSpacer) {
      const preserved = overriddenByOwner.get(drawing.id);
      if (preserved) {
        usedOverriddenIds.add(preserved.id);
        next.push(preserved);
      } else {
        next.push(
          createBlankSpacerPage(blankTemplate, drawing.id, drawing.width, drawing.height)
        );
      }
    }
  }

  // Release any unused overridden spacers (e.g. if skip count hid earlier slots)
  for (const preserved of overriddenByOwner.values()) {
    if (!usedOverriddenIds.has(preserved.id)) {
      oldDisposableSpacerUrls.push(preserved.thumbUrl);
    }
  }

  releaseManyManagedUrls(oldDisposableSpacerUrls);
  return next;
}

function getNextDraftName(existing: SavedProjectMeta[]): string {
  const used = new Set(existing.map((p) => p.name.trim().toLowerCase()));
  let num = existing.length + 1;
  while (used.has(`draft ${num}`)) {
    num += 1;
  }
  return `Draft ${num}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('resizer');

  // Tool 1 State
  const [resizerItems, setResizerItems] = useState<StudioPageItem[]>([]);
  const [resizerSettings, setResizerSettings] = useState<ResizerSettings>(
    INITIAL_RESIZER_SETTINGS
  );

  // Tool 2 State
  const [pdfPages, setPdfPages] = useState<StudioPageItem[]>([]);
  const [pdfSettings, setPdfSettings] = useState<PdfSettings>(INITIAL_PDF_SETTINGS);
  const [pdfMode, setPdfMode] = useState<PdfBuilderMode>('normal');
  const [skipFirstPagesEnabled, setSkipFirstPagesEnabled] = useState<boolean>(true);
  const [skipFirstPagesCount, setSkipFirstPagesCount] = useState<number>(3);
  const [backPageImage, setBackPageImage] = useState<StudioPageItem | null>(null);
  const [copiedPage, setCopiedPage] = useState<StudioPageItem | null>(null);
  const [copiedSourceId, setCopiedSourceId] = useState<string | null>(null);

  const effectiveSkipCount = skipFirstPagesEnabled ? skipFirstPagesCount : 0;

  // Universal Drafts & IndexedDB Persistence State
  const [hydrated, setHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [hasUnsavedProjectChanges, setHasUnsavedProjectChanges] = useState(false);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [currentProjectName, setCurrentProjectName] = useState<string>('');
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>([]);
  const [projectsDrawerOpen, setProjectsDrawerOpen] = useState(false);
  const [isSavingProject, setIsSavingProject] = useState(false);

  // Save as Draft / Don't Save / Cancel Protection Modal
  const [pendingGuard, setPendingGuard] = useState<GuardAction | null>(null);

  // Global UI State
  const [progress, setProgress] = useState<ProgressState>(IDLE_PROGRESS);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const resizerFileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);
  const suppressNextDirtyRef = useRef(true);
  const historyGuardPushedRef = useRef(false);
  const allowBackLeaveRef = useRef(false);

  // Track latest snapshot synchronously for cleanup, beforeunload, and save actions
  const snapshotRef = useRef<
    WorkspaceSnapshot & {
      copiedPage: StudioPageItem | null;
      currentProjectId: string | null;
      currentProjectName: string;
      savedProjects: SavedProjectMeta[];
    }
  >({
    activeTab,
    resizerItems,
    resizerSettings,
    pdfPages,
    pdfSettings,
    pdfMode,
    skipFirstTwoPages: skipFirstPagesEnabled,
    skipFirstPagesCount,
    backPageImage,
    copiedPage,
    currentProjectId,
    currentProjectName,
    savedProjects,
  });
  snapshotRef.current = {
    activeTab,
    resizerItems,
    resizerSettings,
    pdfPages,
    pdfSettings,
    pdfMode,
    skipFirstTwoPages: skipFirstPagesEnabled,
    skipFirstPagesCount,
    backPageImage,
    copiedPage,
    currentProjectId,
    currentProjectName,
    savedProjects,
  };

  const totalCurrentPages = resizerItems.length + pdfPages.length;

  const showToast = useCallback(
    (text: string, variant: ToastMessage['variant'] = 'info') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, text, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const replaceSavedProjectsList = useCallback((nextList: SavedProjectMeta[]) => {
    setSavedProjects((prev) => {
      releaseManyManagedUrls(prev.map((p) => p.coverThumbUrl));
      return nextList;
    });
  }, []);

  const refreshSavedProjects = useCallback(async () => {
    const list = await listSavedProjects();
    replaceSavedProjectsList(list);
    return list;
  }, [replaceSavedProjectsList]);

  // Cleanup all ObjectURLs on unmount
  useEffect(() => {
    return () => {
      const snap = snapshotRef.current;
      releaseManyManagedUrls([
        ...snap.resizerItems.map((x) => x.thumbUrl),
        ...snap.pdfPages.map((x) => x.thumbUrl),
        ...snap.savedProjects.map((x) => x.coverThumbUrl),
        snap.copiedPage?.thumbUrl,
        snap.backPageImage?.thumbUrl,
      ]);
    };
  }, []);

  // =========================================================================
  // INDEXEDDB HYDRATION (AUTO-RESTORE ACTIVE DRAFT ON LOAD/REFRESH)
  // =========================================================================

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        const [activeDraftId, projectsList] = await Promise.all([
          getActiveDraftIdFromDb(),
          listSavedProjects(),
        ]);
        if (cancelled) {
          releaseManyManagedUrls(projectsList.map((p) => p.coverThumbUrl));
          return;
        }

        replaceSavedProjectsList(projectsList);

        let restored = activeDraftId
          ? await loadProjectFromDb(activeDraftId)
          : null;

        // Backward-compatible fallback for legacy autosave slot
        let migratedFromLegacyAutosave = false;
        if (!restored && !activeDraftId) {
          const legacy = await loadProjectFromDb(AUTOSAVE_PROJECT_ID);
          if (
            legacy &&
            (legacy.resizerItems.length > 0 || legacy.pdfPages.length > 0)
          ) {
            restored = legacy;
            migratedFromLegacyAutosave = true;
          }
        }

        if (cancelled) {
          if (restored) {
            releaseManyManagedUrls([
              ...restored.resizerItems.map((x) => x.thumbUrl),
              ...restored.pdfPages.map((x) => x.thumbUrl),
              restored.backPageImage?.thumbUrl,
            ]);
          }
          return;
        }

        if (restored) {
          suppressNextDirtyRef.current = true;
          setActiveTab(restored.activeTab || 'resizer');
          setResizerItems(restored.resizerItems || []);
          setResizerSettings({
            ...INITIAL_RESIZER_SETTINGS,
            ...(restored.resizerSettings || {}),
          });
          setPdfPages(restored.pdfPages || []);
          setPdfSettings({
            ...INITIAL_PDF_SETTINGS,
            ...(restored.pdfSettings || {}),
          });
          setPdfMode(restored.pdfMode || 'normal');
          setSkipFirstPagesEnabled(Boolean(restored.skipFirstTwoPages));
          setSkipFirstPagesCount(
            typeof restored.skipFirstPagesCount === 'number'
              ? restored.skipFirstPagesCount
              : 3
          );
          setBackPageImage(restored.backPageImage || null);

          if (!migratedFromLegacyAutosave) {
            setCurrentProjectId(restored.id);
            setCurrentProjectName(restored.name);
          } else {
            const newId = generateId('draft');
            const newName = getNextDraftName(projectsList);
            setCurrentProjectId(newId);
            setCurrentProjectName(newName);
            await saveProjectToDb(newId, newName, restored, false);
            await setActiveDraftIdInDb(newId);
            await refreshSavedProjects();
          }

          const restoredCount =
            (restored.resizerItems?.length || 0) + (restored.pdfPages?.length || 0);
          if (restoredCount > 0) {
            setSaveStatus('saved');
            showToast(
              `Restored "${
                migratedFromLegacyAutosave ? 'your draft' : restored.name
              }" (${restoredCount} ${restoredCount === 1 ? 'page' : 'pages'})`,
              'info'
            );
          }
        }
      } catch {
        // Proceed cleanly even if IndexedDB is blocked in restricted contexts
      } finally {
        if (!cancelled) {
          setHydrated(true);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [refreshSavedProjects, replaceSavedProjectsList, showToast]);

  // =========================================================================
  // UNIVERSAL DEBOUNCED DRAFT AUTO-SAVE TO INDEXEDDB (RESIZER & TO PDF)
  // =========================================================================

  useEffect(() => {
    if (!hydrated) return;

    if (suppressNextDirtyRef.current) {
      suppressNextDirtyRef.current = false;
      return;
    }

    const hasPages = resizerItems.length > 0 || pdfPages.length > 0;
    if (!hasPages) {
      setSaveStatus('idle');
      setHasUnsavedProjectChanges(false);
      return;
    }

    setSaveStatus('unsaved');
    setHasUnsavedProjectChanges(true);

    const timer = window.setTimeout(async () => {
      setSaveStatus('saving');
      try {
        const snap = snapshotRef.current;
        const draftId = snap.currentProjectId || generateId('draft');
        const draftName =
          snap.currentProjectName.trim() || getNextDraftName(snap.savedProjects);

        await saveProjectToDb(
          draftId,
          draftName,
          {
            activeTab: snap.activeTab,
            resizerItems: snap.resizerItems,
            resizerSettings: snap.resizerSettings,
            pdfPages: snap.pdfPages,
            pdfSettings: snap.pdfSettings,
            pdfMode: snap.pdfMode,
            skipFirstTwoPages: snap.skipFirstTwoPages,
            skipFirstPagesCount: snap.skipFirstPagesCount,
            backPageImage: snap.backPageImage,
          },
          false
        );
        await setActiveDraftIdInDb(draftId);

        setCurrentProjectId(draftId);
        setCurrentProjectName(draftName);
        await refreshSavedProjects();

        setSaveStatus('saved');
        setHasUnsavedProjectChanges(false);
      } catch {
        setSaveStatus('unsaved');
      }
    }, 850);

    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    activeTab,
    resizerItems,
    resizerSettings,
    pdfPages,
    pdfSettings,
    pdfMode,
    skipFirstPagesEnabled,
    skipFirstPagesCount,
    backPageImage,
    refreshSavedProjects,
  ]);

  // =========================================================================
  // EXIT / TAB CLOSE / BROWSER BACK PROTECTION
  // =========================================================================

  const needsExitProtection =
    totalCurrentPages > 0 &&
    (hasUnsavedProjectChanges ||
      saveStatus === 'unsaved' ||
      saveStatus === 'saving');

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!needsExitProtection) return;
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [needsExitProtection]);

  useEffect(() => {
    if (needsExitProtection && !historyGuardPushedRef.current) {
      try {
        window.history.pushState({ pagecraftGuard: true }, '');
        historyGuardPushedRef.current = true;
      } catch {
        // Ignore restricted history API environments
      }
    }
  }, [needsExitProtection]);

  useEffect(() => {
    const handlePopState = () => {
      if (allowBackLeaveRef.current) {
        allowBackLeaveRef.current = false;
        return;
      }
      if (!needsExitProtection) {
        historyGuardPushedRef.current = false;
        return;
      }
      try {
        window.history.pushState({ pagecraftGuard: true }, '');
      } catch {
        // Ignore
      }
      setPendingGuard({ type: 'leave-back' });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [needsExitProtection]);

  // =========================================================================
  // DRAFT SAVE / RENAME / OPEN / DELETE / "+ NEW PROJECT" HANDLERS
  // =========================================================================

  const getCurrentSnapshot = useCallback((): WorkspaceSnapshot => {
    const s = snapshotRef.current;
    return {
      activeTab: s.activeTab,
      resizerItems: s.resizerItems,
      resizerSettings: s.resizerSettings,
      pdfPages: s.pdfPages,
      pdfSettings: s.pdfSettings,
      pdfMode: s.pdfMode,
      skipFirstTwoPages: s.skipFirstTwoPages,
      skipFirstPagesCount: s.skipFirstPagesCount,
      backPageImage: s.backPageImage,
    };
  }, []);

  const persistCurrentDraft = useCallback(
    async (explicitName?: string, silentToast = false): Promise<string | null> => {
      setIsSavingProject(true);
      setSaveStatus('saving');
      try {
        const snap = getCurrentSnapshot();
        const defaultName =
          explicitName?.trim() ||
          snapshotRef.current.currentProjectName.trim() ||
          getNextDraftName(snapshotRef.current.savedProjects);

        const draftId = snapshotRef.current.currentProjectId || generateId('draft');

        await saveProjectToDb(draftId, defaultName, snap, false);
        await setActiveDraftIdInDb(draftId);
        await refreshSavedProjects();

        setCurrentProjectId(draftId);
        setCurrentProjectName(defaultName);
        setHasUnsavedProjectChanges(false);
        setSaveStatus('saved');
        if (!silentToast) {
          showToast(`Saved "${defaultName}" to My Drafts`, 'success');
        }
        return defaultName;
      } catch (err) {
        setSaveStatus('unsaved');
        const msg =
          err instanceof Error ? err.message : 'Could not save draft locally.';
        showToast(msg, 'error');
        return null;
      } finally {
        setIsSavingProject(false);
      }
    },
    [getCurrentSnapshot, refreshSavedProjects, showToast]
  );

  const performClearResizer = useCallback(() => {
    setResizerItems((prev) => {
      releaseManyManagedUrls(prev.map((x) => x.thumbUrl));
      return [];
    });
    setResizerSettings((prev) => ({
      ...prev,
      autoFirstWidthPx: undefined,
      autoFirstHeightPx: undefined,
    }));
    showToast('Cleared all resizer images', 'info');
  }, [showToast]);

  const performClearPdf = useCallback(() => {
    setPdfPages((prev) => {
      releaseManyManagedUrls(prev.map((x) => x.thumbUrl));
      return [];
    });
    setPdfSettings((prev) => ({
      ...prev,
      autoFirstWidthPx: undefined,
      autoFirstHeightPx: undefined,
    }));
    setCopiedSourceId(null);
    showToast('Cleared all PDF pages', 'info');
  }, [showToast]);

  const performResetToNewProject = useCallback(
    async (savedPreviousName?: string | null) => {
      const snap = snapshotRef.current;
      releaseManyManagedUrls([
        ...snap.resizerItems.map((x) => x.thumbUrl),
        ...snap.pdfPages.map((x) => x.thumbUrl),
        snap.copiedPage?.thumbUrl,
        snap.backPageImage?.thumbUrl,
      ]);

      suppressNextDirtyRef.current = true;
      setResizerItems([]);
      setResizerSettings(INITIAL_RESIZER_SETTINGS);
      setPdfPages([]);
      setPdfSettings(INITIAL_PDF_SETTINGS);
      setPdfMode('normal');
      setSkipFirstPagesEnabled(true);
      setSkipFirstPagesCount(3);
      setBackPageImage(null);
      setCopiedPage(null);
      setCopiedSourceId(null);
      setCurrentProjectId(null);
      setCurrentProjectName('');
      setHasUnsavedProjectChanges(false);
      setSaveStatus('idle');
      setProjectsDrawerOpen(false);

      try {
        await setActiveDraftIdInDb(null);
      } catch {
        // Ignore DB error
      }

      showToast(
        savedPreviousName
          ? `Saved "${savedPreviousName}" in Drafts · Started new workspace`
          : 'Started a clean new workspace',
        'info'
      );
    },
    [showToast]
  );

  const performOpenSavedProject = useCallback(
    async (project: SavedProjectMeta) => {
      setIsSavingProject(true);
      try {
        const restored = await loadProjectFromDb(project.id);
        if (!restored) {
          showToast('Saved draft could not be found.', 'error');
          return;
        }

        const oldSnap = snapshotRef.current;
        releaseManyManagedUrls([
          ...oldSnap.resizerItems.map((x) => x.thumbUrl),
          ...oldSnap.pdfPages.map((x) => x.thumbUrl),
          oldSnap.copiedPage?.thumbUrl,
          oldSnap.backPageImage?.thumbUrl,
        ]);

        suppressNextDirtyRef.current = true;
        setActiveTab(restored.activeTab || 'pdf');
        setResizerItems(restored.resizerItems);
        setResizerSettings({
          ...INITIAL_RESIZER_SETTINGS,
          ...restored.resizerSettings,
        });
        setPdfPages(restored.pdfPages);
        setPdfSettings({
          ...INITIAL_PDF_SETTINGS,
          ...restored.pdfSettings,
        });
        setPdfMode(restored.pdfMode || 'normal');
        setSkipFirstPagesEnabled(Boolean(restored.skipFirstTwoPages));
        setSkipFirstPagesCount(
          typeof restored.skipFirstPagesCount === 'number'
            ? restored.skipFirstPagesCount
            : 3
        );
        setBackPageImage(restored.backPageImage);
        setCopiedPage(null);
        setCopiedSourceId(null);
        setCurrentProjectId(restored.id);
        setCurrentProjectName(restored.name);
        setHasUnsavedProjectChanges(false);
        setSaveStatus('saved');
        setProjectsDrawerOpen(false);

        await setActiveDraftIdInDb(restored.id);

        showToast(`Opened "${restored.name}"`, 'success');
      } catch {
        showToast('Failed to load saved draft.', 'error');
      } finally {
        setIsSavingProject(false);
      }
    },
    [showToast]
  );

  const executeGuardAction = useCallback(
    async (action: GuardAction, savedName?: string | null) => {
      switch (action.type) {
        case 'clear-resizer':
          performClearResizer();
          break;
        case 'clear-pdf':
          performClearPdf();
          break;
        case 'new-project':
          await performResetToNewProject(savedName);
          break;
        case 'open-project':
          await performOpenSavedProject(action.project);
          break;
        case 'leave-back':
          setHasUnsavedProjectChanges(false);
          allowBackLeaveRef.current = true;
          historyGuardPushedRef.current = false;
          window.history.back();
          break;
      }
    },
    [
      performClearPdf,
      performClearResizer,
      performOpenSavedProject,
      performResetToNewProject,
    ]
  );

  const handleRequestClearResizer = useCallback(() => {
    if (resizerItems.length === 0) return;
    setPendingGuard({ type: 'clear-resizer' });
  }, [resizerItems.length]);

  const handleRequestClearPdf = useCallback(() => {
    if (pdfPages.length === 0) return;
    setPendingGuard({ type: 'clear-pdf' });
  }, [pdfPages.length]);

  const handleRequestNewProject = useCallback(async () => {
    setProjectsDrawerOpen(false);
    if (totalCurrentPages === 0) {
      await performResetToNewProject();
      return;
    }

    if (hasUnsavedProjectChanges || saveStatus === 'unsaved' || saveStatus === 'saving') {
      setPendingGuard({ type: 'new-project' });
      return;
    }

    // Current work is already cleanly saved as a Draft — make sure it's flushed and open a clean workspace
    const savedName = await persistCurrentDraft(undefined, true);
    await performResetToNewProject(savedName);
  }, [
    totalCurrentPages,
    hasUnsavedProjectChanges,
    saveStatus,
    persistCurrentDraft,
    performResetToNewProject,
  ]);

  const handleRequestOpenProject = useCallback(
    (project: SavedProjectMeta) => {
      if (project.id === currentProjectId && !hasUnsavedProjectChanges) {
        setProjectsDrawerOpen(false);
        return;
      }
      if (totalCurrentPages > 0 && hasUnsavedProjectChanges) {
        setProjectsDrawerOpen(false);
        setPendingGuard({ type: 'open-project', project });
        return;
      }
      void performOpenSavedProject(project);
    },
    [
      currentProjectId,
      totalCurrentPages,
      hasUnsavedProjectChanges,
      performOpenSavedProject,
    ]
  );

  const handleRenameSavedProject = useCallback(
    async (project: SavedProjectMeta, nextName: string) => {
      const cleaned = nextName.trim();
      if (!cleaned) return;
      try {
        await renameProjectInDb(project.id, cleaned);
        if (currentProjectId === project.id) {
          setCurrentProjectName(cleaned);
        }
        await refreshSavedProjects();
        showToast(`Renamed draft to "${cleaned}"`, 'success');
      } catch {
        showToast('Could not rename draft.', 'error');
      }
    },
    [currentProjectId, refreshSavedProjects, showToast]
  );

  const handleDeleteSavedProject = useCallback(
    async (project: SavedProjectMeta) => {
      try {
        await deleteProjectFromDb(project.id);
        if (currentProjectId === project.id) {
          setCurrentProjectId(null);
          setCurrentProjectName('');
          await setActiveDraftIdInDb(null);
        }
        await refreshSavedProjects();
        showToast(`Deleted draft "${project.name}"`, 'info');
      } catch {
        showToast('Could not delete draft.', 'error');
      }
    },
    [currentProjectId, refreshSavedProjects, showToast]
  );

  const handleGuardSaveAndProceed = useCallback(async () => {
    if (!pendingGuard) return;
    const action = pendingGuard;
    const savedName = await persistCurrentDraft(undefined, action.type === 'new-project');
    if (!savedName) return;
    setPendingGuard(null);
    await executeGuardAction(action, savedName);
  }, [pendingGuard, persistCurrentDraft, executeGuardAction]);

  const handleGuardDiscardAndProceed = useCallback(async () => {
    if (!pendingGuard) return;
    const action = pendingGuard;
    setPendingGuard(null);
    await executeGuardAction(action, null);
  }, [pendingGuard, executeGuardAction]);

  // =========================================================================
  // TOOL 1: BULK PAGE RESIZER HANDLERS
  // =========================================================================

  const handleResizerFilesSelected = useCallback(
    async (files: FileList | File[], insertAtIndex?: number) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      const showModal = fileArray.length >= 6;
      if (showModal) {
        setProgress({
          active: true,
          title: 'Loading Images',
          message: `Preparing 1 of ${fileArray.length}…`,
          current: 0,
          total: fileArray.length,
        });
      }

      try {
        const ingested = await ingestImageFiles(fileArray, (cur, total) => {
          if (showModal) {
            setProgress({
              active: true,
              title: 'Loading Images',
              message: `Preparing ${cur} of ${total}…`,
              current: cur,
              total,
            });
          }
        });

        if (ingested.length === 0) {
          showToast('Please select JPG, PNG, or WebP images.', 'error');
          return;
        }

        // Auto-lock Resizer dimensions to the very first uploaded image
        const firstImg = ingested[0];
        if (
          snapshotRef.current.resizerItems.length === 0 ||
          !snapshotRef.current.resizerSettings.autoFirstWidthPx
        ) {
          setResizerSettings((prev) => ({
            ...prev,
            autoFirstWidthPx: firstImg.width,
            autoFirstHeightPx: firstImg.height,
          }));
        }

        setResizerItems((prev) => {
          if (
            insertAtIndex !== undefined &&
            insertAtIndex >= 0 &&
            insertAtIndex <= prev.length
          ) {
            const next = [...prev];
            next.splice(insertAtIndex, 0, ...ingested);
            return next;
          }
          return [...prev, ...ingested];
        });

        if (insertAtIndex !== undefined) {
          showToast(
            `Inserted ${ingested.length} ${
              ingested.length === 1 ? 'page' : 'pages'
            } at Page ${insertAtIndex + 1}`,
            'success'
          );
        } else {
          showToast(
            `Added ${ingested.length} ${ingested.length === 1 ? 'image' : 'images'} to Bulk Page Resizer`,
            'success'
          );
        }
      } finally {
        if (showModal) setProgress(IDLE_PROGRESS);
      }
    },
    [showToast]
  );

  const handleResizerReplaceItem = useCallback(
    async (id: string, file: File) => {
      const ingested = await ingestImageFiles([file]);
      if (ingested.length === 0) {
        showToast('Please select a JPG, PNG, or WebP image.', 'error');
        return;
      }

      const replacement = ingested[0];
      setResizerItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          releaseManagedUrl(item.thumbUrl);
          return {
            ...replacement,
            id: item.id,
          };
        })
      );
      showToast(`Replaced page image with ${replacement.name}`, 'success');
    },
    [showToast]
  );

  const handleResizerPasteAt = useCallback(
    (insertIndex: number) => {
      if (!copiedPage) return;
      const pasted = clonePageItem(copiedPage);
      setResizerItems((prev) => {
        const clamped = Math.max(0, Math.min(prev.length, insertIndex));
        const next = [...prev];
        next.splice(clamped, 0, pasted);
        return next;
      });
      showToast(`Pasted page at Page ${insertIndex + 1}`, 'success');
    },
    [copiedPage, showToast]
  );

  const handleResizerDelete = useCallback((id: string) => {
    setResizerItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) releaseManagedUrl(target.thumbUrl);
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) {
        setResizerSettings((s) => ({
          ...s,
          autoFirstWidthPx: undefined,
          autoFirstHeightPx: undefined,
        }));
      }
      return next;
    });
  }, []);

  const handleResizerSort = useCallback((dir: 'asc' | 'desc') => {
    setResizerItems((prev) =>
      [...prev].sort((a, b) => {
        const cmp = a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        return dir === 'asc' ? cmp : -cmp;
      })
    );
  }, []);

  const handleDownloadResizerZip = useCallback(async () => {
    if (resizerItems.length === 0) return;

    setProgress({
      active: true,
      title: 'Exporting Resized ZIP',
      message: `Rendering page 1 of ${resizerItems.length}…`,
      current: 0,
      total: resizerItems.length,
    });

    try {
      await exportResizedZip(
        resizerItems,
        resizerSettings,
        (current, total, message) => {
          setProgress({
            active: true,
            title: 'Exporting Resized ZIP',
            message,
            current,
            total,
          });
        }
      );
      showToast(
        `Downloaded ZIP with ${resizerItems.length} resized pages`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create ZIP file.';
      showToast(msg, 'error');
    } finally {
      setProgress(IDLE_PROGRESS);
    }
  }, [resizerItems, resizerSettings, showToast]);

  const handleSendAllToPdfBuilder = useCallback(async () => {
    if (resizerItems.length === 0) return;

    setProgress({
      active: true,
      title: 'Preparing Pages for PDF Builder',
      message: `Rendering page 1 of ${resizerItems.length}…`,
      current: 0,
      total: resizerItems.length,
    });

    try {
      const rendered = await renderResizedBatch(
        resizerItems,
        resizerSettings,
        (current, total, message) => {
          setProgress({
            active: true,
            title: 'Preparing Pages for PDF Builder',
            message,
            current,
            total,
          });
        }
      );

      const transferredPages: StudioPageItem[] = [];
      for (let i = 0; i < rendered.length; i++) {
        const entry = rendered[i];
        setProgress({
          active: true,
          title: 'Transferring to PDF Builder',
          message: `Generating preview ${i + 1} of ${rendered.length}…`,
          current: i + 1,
          total: rendered.length,
        });
        const { thumbUrl } = await createThumbnailFromBlob(entry.blob);
        transferredPages.push({
          id: generateId('pdf'),
          name: entry.filename,
          blob: entry.blob,
          thumbUrl,
          width: entry.width,
          height: entry.height,
          rotation: 0,
          mimeType: entry.blob.type || 'image/png',
        });
        if ((i + 1) % 5 === 0) {
          await yieldToMain();
        }
      }

      // Sync PDF page size settings to accurately match what the user formatted
      const targetDims = getResizerTargetDimensions(resizerSettings);
      const firstTransferred = transferredPages[0];
      setPdfSettings((prev) => {
        const autoLocked = {
          autoFirstWidthPx: prev.autoFirstWidthPx || firstTransferred?.width,
          autoFirstHeightPx: prev.autoFirstHeightPx || firstTransferred?.height,
        };
        if (resizerSettings.preset === 'auto-first') {
          return {
            ...prev,
            ...autoLocked,
            pageSize: 'auto-first',
            orientation:
              targetDims.widthPx > targetDims.heightPx ? 'landscape' : 'portrait',
            margin: 'none',
          };
        }
        if (resizerSettings.preset === 'us-letter') {
          return {
            ...prev,
            ...autoLocked,
            pageSize: 'us-letter',
            orientation: 'portrait',
            margin: 'none',
          };
        }
        if (resizerSettings.preset === 'kdp-8x11-5') {
          return {
            ...prev,
            ...autoLocked,
            pageSize: 'custom-8x11-5',
            orientation: 'portrait',
            margin: 'none',
          };
        }
        if (resizerSettings.preset === 'a4') {
          return {
            ...prev,
            ...autoLocked,
            pageSize: 'a4',
            orientation: 'portrait',
            margin: 'none',
          };
        }
        if (resizerSettings.preset === 'square-8-5') {
          return {
            ...prev,
            ...autoLocked,
            pageSize: 'custom',
            customWidth: 8.5,
            customHeight: 8.5,
            customUnit: 'in',
            orientation: 'portrait',
            margin: 'none',
          };
        }
        const useInches = resizerSettings.customUnit === 'px';
        return {
          ...prev,
          ...autoLocked,
          pageSize: 'custom',
          customWidth: useInches ? targetDims.widthIn : resizerSettings.customWidth,
          customHeight: useInches ? targetDims.heightIn : resizerSettings.customHeight,
          customUnit: useInches ? 'in' : resizerSettings.customUnit,
          orientation:
            targetDims.widthPx > targetDims.heightPx ? 'landscape' : 'portrait',
          margin: 'none',
        };
      });

      setPdfPages((prev) => {
        const combined = [...prev, ...transferredPages];
        if (pdfMode === 'my-book') {
          return reconcileMyBookSpacers(combined, effectiveSkipCount, backPageImage);
        }
        return combined;
      });
      setActiveTab('pdf');
      showToast(
        `Sent ${transferredPages.length} resized ${
          transferredPages.length === 1 ? 'page' : 'pages'
        } to Image to PDF`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to render resized pages.';
      showToast(msg, 'error');
    } finally {
      setProgress(IDLE_PROGRESS);
    }
  }, [
    resizerItems,
    resizerSettings,
    pdfMode,
    effectiveSkipCount,
    backPageImage,
    showToast,
  ]);

  // =========================================================================
  // TOOL 2: IMAGE TO PDF HANDLERS
  // =========================================================================

  const handlePdfModeChange = useCallback(
    (nextMode: PdfBuilderMode) => {
      if (nextMode === pdfMode) return;
      setPdfMode(nextMode);

      if (nextMode === 'my-book') {
        setPdfPages((prev) =>
          reconcileMyBookSpacers(prev, effectiveSkipCount, backPageImage)
        );
        showToast(
          'My Book mode active — upload your blank page once to repeat after every drawing',
          'info'
        );
      } else {
        setPdfPages((prev) => {
          const spacers = prev.filter((p) => p.isBlankSpacer);
          if (spacers.length > 0) {
            releaseManyManagedUrls(spacers.map((x) => x.thumbUrl));
          }
          return prev.filter((p) => !p.isBlankSpacer);
        });
        showToast('Switched to Normal mode', 'info');
      }
    },
    [pdfMode, effectiveSkipCount, backPageImage, showToast]
  );

  const handleSkipFirstEnabledChange = useCallback(
    (nextEnabled: boolean) => {
      setSkipFirstPagesEnabled(nextEnabled);
      if (pdfMode !== 'my-book') return;

      const nextSkip = nextEnabled ? skipFirstPagesCount : 0;
      setPdfPages((prev) =>
        reconcileMyBookSpacers(prev, nextSkip, backPageImage)
      );
    },
    [pdfMode, skipFirstPagesCount, backPageImage]
  );

  const handleSkipFirstCountChange = useCallback(
    (nextCount: number) => {
      const clamped = Math.max(0, Math.min(99, Math.floor(nextCount)));
      setSkipFirstPagesCount(clamped);
      if (pdfMode !== 'my-book' || !skipFirstPagesEnabled) return;

      setPdfPages((prev) =>
        reconcileMyBookSpacers(prev, clamped, backPageImage)
      );
    },
    [pdfMode, skipFirstPagesEnabled, backPageImage]
  );

  /**
   * One-time Blank Page upload: safely updates/inserts `isBlankSpacer: true` slots
   * across the entire book in place without ever stacking or multiplying blank pages.
   */
  const handleSelectBackPageImage = useCallback(
    async (file: File) => {
      const ingested = await ingestImageFiles([file]);
      if (ingested.length === 0) {
        showToast('Please select a JPG, PNG, or WebP image.', 'error');
        return;
      }

      const template = ingested[0];

      setBackPageImage((prev) => {
        if (prev) releaseManagedUrl(prev.thumbUrl);
        return template;
      });

      const currentPages = snapshotRef.current.pdfPages;
      const contentCount = currentPages.filter((p) => !p.isBlankSpacer).length;
      const expectedSpacers = Math.max(0, contentCount - effectiveSkipCount);

      if (currentPages.length > 0 && snapshotRef.current.pdfMode === 'my-book') {
        setPdfPages((prev) =>
          reconcileMyBookSpacers(prev, effectiveSkipCount, template)
        );
      }

      showToast(
        expectedSpacers > 0
          ? `Applied "${template.name}" to all ${expectedSpacers} blank ${
              expectedSpacers === 1 ? 'page' : 'pages'
            }`
          : `Blank page "${template.name}" ready — will auto-repeat after every drawing`,
        'success'
      );
    },
    [effectiveSkipCount, showToast]
  );

  const handleClearBackPageImage = useCallback(() => {
    setBackPageImage((prev) => {
      if (prev) releaseManagedUrl(prev.thumbUrl);
      return null;
    });

    if (snapshotRef.current.pdfMode === 'my-book') {
      setPdfPages((prev) =>
        reconcileMyBookSpacers(prev, effectiveSkipCount, null)
      );
    }

    showToast('Cleared blank page image — spacers reset to plain white', 'info');
  }, [effectiveSkipCount, showToast]);

  const handlePdfAddFiles = useCallback(
    async (files: FileList | File[], insertAtIndex?: number) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      const showModal = fileArray.length >= 6;
      if (showModal) {
        setProgress({
          active: true,
          title: 'Loading Images',
          message: `Preparing 1 of ${fileArray.length}…`,
          current: 0,
          total: fileArray.length,
        });
      }

      try {
        const ingested = await ingestImageFiles(fileArray, (cur, total) => {
          if (showModal) {
            setProgress({
              active: true,
              title: 'Loading Images',
              message: `Preparing ${cur} of ${total}…`,
              current: cur,
              total,
            });
          }
        });

        if (ingested.length === 0) {
          showToast('Please select JPG, PNG, or WebP images.', 'error');
          return;
        }

        // Auto-lock PDF dimensions to the very first uploaded drawing image
        const firstImg = ingested[0];
        if (
          snapshotRef.current.pdfPages.length === 0 ||
          !snapshotRef.current.pdfSettings.autoFirstWidthPx
        ) {
          setPdfSettings((prev) => ({
            ...prev,
            autoFirstWidthPx: firstImg.width,
            autoFirstHeightPx: firstImg.height,
            orientation: firstImg.width > firstImg.height ? 'landscape' : 'portrait',
          }));
        }

        setPdfPages((prev) => {
          const isMidInsert =
            insertAtIndex !== undefined &&
            insertAtIndex >= 0 &&
            insertAtIndex <= prev.length;

          const combined = isMidInsert
            ? [
                ...prev.slice(0, insertAtIndex),
                ...ingested,
                ...prev.slice(insertAtIndex),
              ]
            : [...prev, ...ingested];

          if (pdfMode === 'my-book') {
            return reconcileMyBookSpacers(combined, effectiveSkipCount, backPageImage);
          }

          return combined;
        });

        if (insertAtIndex !== undefined) {
          showToast(
            `Inserted ${ingested.length} ${
              ingested.length === 1 ? 'page' : 'pages'
            } at position ${insertAtIndex + 1}`,
            'success'
          );
        } else {
          showToast(
            pdfMode === 'my-book'
              ? `Added ${ingested.length} ${
                  ingested.length === 1 ? 'drawing' : 'drawings'
                } with alternating blank pages`
              : `Added ${ingested.length} ${
                  ingested.length === 1 ? 'page' : 'pages'
                } to PDF Builder`,
            'success'
          );
        }
      } finally {
        if (showModal) setProgress(IDLE_PROGRESS);
      }
    },
    [pdfMode, effectiveSkipCount, backPageImage, showToast]
  );

  /**
   * Swaps ONLY the specific targeted page's image, keeping its exact page number & position.
   * If replacing an auto-inserted blank spacer, marks isSpacerOverridden: true so changing the
   * shared blank page leaves this custom override intact.
   */
  const handlePdfReplacePage = useCallback(
    async (id: string, file: File) => {
      const ingested = await ingestImageFiles([file]);
      if (ingested.length === 0) {
        showToast('Please select a JPG, PNG, or WebP image.', 'error');
        return;
      }

      const replacement = ingested[0];
      const targetIndex = snapshotRef.current.pdfPages.findIndex((p) => p.id === id);
      const targetPage =
        targetIndex >= 0 ? snapshotRef.current.pdfPages[targetIndex] : null;

      setPdfPages((prev) =>
        prev.map((page) => {
          if (page.id !== id) return page;
          releaseManagedUrl(page.thumbUrl);
          return {
            ...replacement,
            id: page.id,
            isBlank: false,
            isBlankSpacer: page.isBlankSpacer,
            isSpacerOverridden: page.isBlankSpacer ? true : page.isSpacerOverridden,
            spacerOwnerId: page.spacerOwnerId,
          };
        })
      );

      if (targetPage?.isBlankSpacer) {
        showToast(
          `Replaced Page ${targetIndex + 1} with custom image (other blank pages unchanged)`,
          'success'
        );
      } else {
        showToast(
          `Replaced Page ${targetIndex >= 0 ? targetIndex + 1 : ''} with ${replacement.name}`,
          'success'
        );
      }
    },
    [showToast]
  );

  const handleDuplicatePage = useCallback(
    (id: string) => {
      setPdfPages((prev) => {
        const idx = prev.findIndex((p) => p.id === id);
        if (idx === -1) return prev;
        const clone: StudioPageItem = {
          ...clonePageItem(prev[idx]),
          isBlankSpacer: false,
          isSpacerOverridden: false,
          spacerOwnerId: undefined,
        };
        const next = [...prev];
        next.splice(idx + 1, 0, clone);
        return next;
      });
      showToast('Page duplicated right next to original', 'info');
    },
    [showToast]
  );

  const handleCopyPage = useCallback(
    (item: StudioPageItem, pageNumber: number) => {
      setCopiedPage((prevCopied) => {
        if (prevCopied) releaseManagedUrl(prevCopied.thumbUrl);
        return clonePageItem(item);
      });
      setCopiedSourceId(item.id);
      showToast(
        `Page ${pageNumber} copied! Tap any + slot to paste`,
        'info'
      );
    },
    [showToast]
  );

  const handleClearClipboard = useCallback(() => {
    setCopiedPage((prev) => {
      if (prev) releaseManagedUrl(prev.thumbUrl);
      return null;
    });
    setCopiedSourceId(null);
  }, []);

  const handlePasteAt = useCallback(
    (insertIndex: number) => {
      if (!copiedPage) return;
      const pasted: StudioPageItem = {
        ...clonePageItem(copiedPage),
        isBlankSpacer: false,
        isSpacerOverridden: false,
        spacerOwnerId: undefined,
      };
      setPdfPages((prev) => {
        const clamped = Math.max(0, Math.min(prev.length, insertIndex));
        const next = [...prev];
        next.splice(clamped, 0, pasted);
        return next;
      });
      showToast(`Pasted page at position ${insertIndex + 1}`, 'success');
    },
    [copiedPage, showToast]
  );

  const handlePdfDelete = useCallback((id: string) => {
    setPdfPages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) releaseManagedUrl(target.thumbUrl);
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) {
        setPdfSettings((s) => ({
          ...s,
          autoFirstWidthPx: undefined,
          autoFirstHeightPx: undefined,
        }));
      }
      return next;
    });
    setCopiedSourceId((prevId) => (prevId === id ? null : prevId));
  }, []);

  const handlePdfReorder = useCallback((activeId: string, overId: string) => {
    setPdfPages((prev) => {
      const oldIndex = prev.findIndex((p) => p.id === activeId);
      const newIndex = prev.findIndex((p) => p.id === overId);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  }, []);

  const handlePdfSort = useCallback((dir: 'asc' | 'desc') => {
    setPdfPages((prev) =>
      [...prev].sort((a, b) => {
        const cmp = a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        return dir === 'asc' ? cmp : -cmp;
      })
    );
  }, []);

  const handleConvertToPdf = useCallback(async () => {
    if (pdfPages.length === 0) return;

    setProgress({
      active: true,
      title: 'Building PDF Document',
      message: `Building page 1 of ${pdfPages.length}…`,
      current: 0,
      total: pdfPages.length,
    });

    try {
      await buildAndDownloadPdf(
        pdfPages,
        pdfSettings,
        (current, total, message) => {
          setProgress({
            active: true,
            title: 'Building PDF Document',
            message,
            current,
            total,
          });
        },
        backPageImage
      );

      const finalName = pdfSettings.filename.trim().toLowerCase().endsWith('.pdf')
        ? pdfSettings.filename.trim()
        : `${pdfSettings.filename.trim() || 'PageCraft-Book'}.pdf`;

      showToast(`Downloaded ${finalName} (${pdfPages.length} pages)`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build PDF.';
      showToast(msg, 'error');
    } finally {
      setProgress(IDLE_PROGRESS);
    }
  }, [pdfPages, pdfSettings, backPageImage, showToast]);

  // Compute contextual title & description for Save as Draft / Don't Save / Cancel modal
  const guardCopy = (() => {
    if (!pendingGuard) return { title: '', description: '' };
    switch (pendingGuard.type) {
      case 'clear-resizer':
        return {
          title: 'Save draft before clearing Resizer images?',
          description: `You have ${resizerItems.length} ${
            resizerItems.length === 1 ? 'image' : 'images'
          } in Bulk Page Resizer. Save as a local Draft before clearing?`,
        };
      case 'clear-pdf':
        return {
          title: 'Save draft before clearing PDF pages?',
          description: `You have ${pdfPages.length} ${
            pdfPages.length === 1 ? 'page' : 'pages'
          } in Image to PDF. Save as a local Draft before clearing?`,
        };
      case 'new-project':
        return {
          title: 'Save current work as a Draft before starting fresh?',
          description:
            'Your current workspace has unsaved edits. Save it as a Draft so you can reopen it anytime, or start a clean empty workspace without saving.',
        };
      case 'open-project':
        return {
          title: `Save current work before opening "${pendingGuard.project.name}"?`,
          description:
            'Your current workspace has unsaved edits. Save it as a Draft first so nothing is lost.',
        };
      case 'leave-back':
        return {
          title: 'Save your draft before leaving?',
          description:
            'You have unsaved edits in PageCraft Studio. Save them locally as a Draft before navigating back?',
        };
    }
  })();

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F5FA] text-[#1A1D26]">
      <TopNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        resizerCount={resizerItems.length}
        pdfCount={pdfPages.length}
        saveStatus={saveStatus}
        hasUnsavedProjectChanges={hasUnsavedProjectChanges}
        savedProjectsCount={savedProjects.length}
        onOpenDrafts={() => setProjectsDrawerOpen(true)}
        onNewProject={() => void handleRequestNewProject()}
      />

      {activeTab === 'resizer' ? (
        <BulkResizerTool
          items={resizerItems}
          settings={resizerSettings}
          copiedPage={copiedPage}
          onSettingsChange={setResizerSettings}
          onFilesSelected={handleResizerFilesSelected}
          onReplaceItem={handleResizerReplaceItem}
          onPasteAt={handleResizerPasteAt}
          onCopyItem={handleCopyPage}
          onDeleteItem={handleResizerDelete}
          onSortItems={handleResizerSort}
          onRequestClearAll={handleRequestClearResizer}
          onSendToPdfBuilder={handleSendAllToPdfBuilder}
          onDownloadZip={handleDownloadResizerZip}
          fileInputRef={resizerFileInputRef}
        />
      ) : (
        <ImageToPdfTool
          pages={pdfPages}
          settings={pdfSettings}
          pdfMode={pdfMode}
          skipFirstPagesEnabled={skipFirstPagesEnabled}
          skipFirstPagesCount={skipFirstPagesCount}
          backPageImage={backPageImage}
          copiedPage={copiedPage}
          copiedSourceId={copiedSourceId}
          onSettingsChange={setPdfSettings}
          onPdfModeChange={handlePdfModeChange}
          onSkipFirstEnabledChange={handleSkipFirstEnabledChange}
          onSkipFirstCountChange={handleSkipFirstCountChange}
          onSelectBackPageImage={handleSelectBackPageImage}
          onClearBackPageImage={handleClearBackPageImage}
          onAddFiles={handlePdfAddFiles}
          onReplacePage={handlePdfReplacePage}
          onDuplicatePage={handleDuplicatePage}
          onCopyPage={handleCopyPage}
          onClearClipboard={handleClearClipboard}
          onPasteAt={handlePasteAt}
          onDeletePage={handlePdfDelete}
          onReorderPages={handlePdfReorder}
          onSortPages={handlePdfSort}
          onRequestClearAll={handleRequestClearPdf}
          onConvertToPdf={handleConvertToPdf}
          fileInputRef={pdfFileInputRef}
        />
      )}

      <ProjectsDrawer
        open={projectsDrawerOpen}
        currentProjectId={currentProjectId}
        currentProjectName={
          currentProjectName || getNextDraftName(savedProjects)
        }
        savedProjects={savedProjects}
        totalCurrentPages={totalCurrentPages}
        isBusy={isSavingProject}
        onSaveNamedProject={(name) => void persistCurrentDraft(name)}
        onRenameProject={(proj, nextName) =>
          void handleRenameSavedProject(proj, nextName)
        }
        onOpenProject={handleRequestOpenProject}
        onDeleteProject={(proj) => void handleDeleteSavedProject(proj)}
        onStartNewProject={() => void handleRequestNewProject()}
        onClose={() => setProjectsDrawerOpen(false)}
      />

      <UnsavedChangesModal
        open={pendingGuard !== null}
        title={guardCopy.title}
        description={guardCopy.description}
        saveLabel="Save as Draft"
        isSaving={isSavingProject}
        onSaveAndProceed={() => void handleGuardSaveAndProceed()}
        onDiscardAndProceed={() => void handleGuardDiscardAndProceed()}
        onCancel={() => setPendingGuard(null)}
      />

      <ProgressModal progress={progress} />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
