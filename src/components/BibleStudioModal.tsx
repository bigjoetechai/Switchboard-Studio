import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Search,
  ChevronLeft,
  ChevronRight,
  Radio,
  EyeOff,
  BookmarkPlus,
  Bookmark,
  Trash2,
  Loader2,
  Check,
  Sparkles,
  Upload,
  Pin,
  PinOff,
  RotateCcw,
  X,
  Grid,
  Wand2,
  Play,
} from 'lucide-react';
import {
  BibleDisplayState,
  BibleFontScale,
  BibleFxType,
  BibleLayoutMode,
  BibleScriptureItem,
  BibleVersionCode,
  BroadcastInput,
  ImportedBibleVersion,
  SavedGraphicPreset,
} from '../types/broadcast';
import {
  BIBLE_BOOKS,
  BIBLE_VERSIONS,
  DEFAULT_PINNED_BIBLE_VERSIONS,
  MAX_PINNED_BIBLE_VERSIONS,
  formatBibleReference,
  normalizeBibleSearchText,
  parseBibleReference,
  splitScriptureIntoSlides,
} from '../data/bibleData';
import { renderBibleOverlayToContext } from '../engine/videoCompositor';
import { importBibleFile } from '../utils/bibleImporter';
import { FloatingStudioWindow } from './FloatingStudioWindow';
import {
  importBibleFromFile,
  listBibles,
  loadBible,
  removeBible as removeStoredBibBible,
  type BibBible,
} from '../renderer/bible/bibleClient';

const PINNED_BIBLES_STORAGE_KEY = 'switchboard_bible_pinned_v1';
const REMOVED_BIBLES_STORAGE_KEY = 'switchboard_bible_removed_v1';

interface BibleVerseRow {
  verse: number;
  text: string;
  html?: string;
  footnote?: string;
}

interface BibleSearchResult {
  book: number;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
}

interface BibleStudioModalProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
  onFocus: () => void;
  zIndex: number;
  isFocused: boolean;
  bibleState: BibleDisplayState;
  onChangeBibleState: (updater: (prev: BibleDisplayState) => BibleDisplayState) => void;
  importedBibles: ImportedBibleVersion[];
  onImportBible: (bible: ImportedBibleVersion) => void;
  onRemoveImportedBible: (code: string) => void;
  savedScriptures: BibleScriptureItem[];
  onSaveScripture: (item: BibleScriptureItem) => void;
  onRemoveSavedScripture: (id: string) => void;
  graphicPresets?: SavedGraphicPreset[];
  titleInputs?: BroadcastInput[];
  onShowToast?: (msg: string) => void;
}

const ACCENT_SWATCHES = [
  { hex: '#8B5CF6', label: 'Bold Violet' },
  { hex: '#A78BFA', label: 'Electric Violet' },
  { hex: '#EAB308', label: 'Warm Gold' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#EF4444', label: 'Crimson' },
  { hex: '#F8FAFC', label: 'Pure White' },
];

const LAYOUT_OPTIONS: { id: BibleLayoutMode; label: string }[] = [
  { id: 'lower-third', label: 'Lower Third' },
  { id: 'full-screen', label: 'Full Screen' },
  { id: 'upper-third', label: 'Upper Third' },
  { id: 'side-card', label: 'Side Card' },
];

const FONT_SCALE_OPTIONS: { id: BibleFontScale; label: string }[] = [
  { id: 'sm', label: 'S' },
  { id: 'md', label: 'M' },
  { id: 'lg', label: 'L' },
  { id: 'xl', label: 'XL' },
];

const FX_OPTIONS: { id: BibleFxType; label: string; desc: string }[] = [
  { id: 'none', label: 'None', desc: 'Instant cut' },
  { id: 'fade', label: 'Fade', desc: 'Smooth crossfade' },
  { id: 'typewriter', label: 'Type', desc: 'Type letters smoothly' },
  { id: 'zoom-typewriter', label: 'Zoom + Type', desc: 'Zoom in & type text' },
  { id: 'type-on', label: 'Type On', desc: 'Type letters with cursor' },
  { id: 'zoom-type-on', label: 'Zoom + Type On', desc: 'Zoom & type with cursor' },
  { id: 'slide-up', label: 'Slide Up', desc: 'Rise from bottom' },
  { id: 'slide-left', label: 'Slide Left', desc: 'Glide from right' },
  { id: 'zoom-in', label: 'Zoom In', desc: 'Gentle scale pop' },
  { id: 'blur-reveal', label: 'Blur Reveal', desc: 'Focus sharpen in' },
];

function getBookGridLabel(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2 && /^[123]$/.test(parts[0])) {
    return `${parts[0]} ${parts[1].slice(0, 3)}`;
  }
  return name.slice(0, 4);
}

function bibBibleToImportedVersion(
  bib: BibBible,
  sourceFile: string
): ImportedBibleVersion {
  const rawCode = (bib.meta.shortName || bib.meta.name || 'BIB')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  const code = rawCode || 'BIB';
  const books: ImportedBibleVersion['books'] = {};
  const bookNames: Record<number, string> = {};
  const bookAbbreviations: Record<number, string> = {};
  for (const bk of bib.books || []) {
    const bn = Number(bk.number);
    if (!Number.isFinite(bn) || bn <= 0) continue;
    if (bk.title && bk.title.trim()) bookNames[bn] = bk.title.trim();
    if (bk.abbreviation && bk.abbreviation.trim()) {
      bookAbbreviations[bn] = bk.abbreviation.trim();
    }
  }
  let verseCount = 0;
  for (const [bKey, chMap] of Object.entries(bib.chapters || {})) {
    const bNum = Number(bKey);
    if (!Number.isFinite(bNum)) continue;
    books[bNum] = {};
    for (const [cKey, verses] of Object.entries(chMap || {})) {
      const cNum = Number(cKey);
      if (!Number.isFinite(cNum) || !Array.isArray(verses)) continue;
      books[bNum][cNum] = verses.map((v) => ({
        verse: v.verse,
        text: v.text,
        html: v.html,
        footnote: v.footnote,
      }));
      verseCount += verses.length;
    }
  }
  return {
    code,
    name: bib.meta.name || sourceFile.replace(/\.[^.]+$/, ''),
    sourceFile,
    importedAt: new Date().toISOString(),
    verseCount,
    copyright: bib.meta.copyright,
    ...(Object.keys(bookNames).length > 0 ? { bookNames } : {}),
    ...(Object.keys(bookAbbreviations).length > 0 ? { bookAbbreviations } : {}),
    books,
  };
}

export const BibleStudioModal: React.FC<BibleStudioModalProps> = ({
  open,
  minimized,
  onMinimize,
  onClose,
  onFocus,
  zIndex,
  isFocused,
  bibleState,
  onChangeBibleState,
  importedBibles,
  onImportBible,
  onRemoveImportedBible,
  savedScriptures,
  onSaveScripture,
  onRemoveSavedScripture,
  graphicPresets = [],
  titleInputs = [],
  onShowToast,
}) => {
  const [leftTab, setLeftTab] = useState<'books' | 'browse' | 'search' | 'queue'>('browse');
  const [gridStage, setGridStage] = useState<'books' | 'chapters' | 'verses'>('books');
  const [showFxMenu, setShowFxMenu] = useState<boolean>(false);
  const [testamentFilter, setTestamentFilter] = useState<'ALL' | 'OT' | 'NT'>('ALL');
  const [bookId, setBookId] = useState<number>(bibleState.scripture?.bookId || 43);
  const [chapter, setChapter] = useState<number>(bibleState.scripture?.chapter || 3);
  const [selectedStartVerse, setSelectedStartVerse] = useState<number>(
    bibleState.scripture?.startVerse || 16
  );
  const [selectedEndVerse, setSelectedEndVerse] = useState<number>(
    bibleState.scripture?.endVerse || 16
  );
  const [splitBaseScripture, setSplitBaseScripture] = useState<BibleScriptureItem | null>(null);
  const [activeSplitIndex, setActiveSplitIndex] = useState<number>(0);

  const [pinnedVersions, setPinnedVersions] = useState<BibleVersionCode[]>(() => {
    try {
      const raw = localStorage.getItem(PINNED_BIBLES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BibleVersionCode[];
        if (Array.isArray(parsed)) {
          return parsed.slice(0, MAX_PINNED_BIBLE_VERSIONS);
        }
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_PINNED_BIBLE_VERSIONS;
  });

  const [removedBuiltinCodes, setRemovedBuiltinCodes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(REMOVED_BIBLES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // ignore invalid storage
    }
    return [];
  });

  const [chapterVerses, setChapterVerses] = useState<BibleVerseRow[]>([]);
  const [loadingChapter, setLoadingChapter] = useState<boolean>(false);
  const [chapterError, setChapterError] = useState<string>('');
  const [importingFile, setImportingFile] = useState<boolean>(false);

  const [quickInput, setQuickInput] = useState<string>('');
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([]);
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string>('');
  const [instantLiveOnClick, setInstantLiveOnClick] = useState<boolean>(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeVerseElRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const syncedBibIdsRef = useRef<Set<string>>(new Set());
  const bibIdByCodeRef = useRef<Map<string, string>>(new Map());
  const importedBiblesRef = useRef<ImportedBibleVersion[]>(importedBibles);
  importedBiblesRef.current = importedBibles;

  const importedCodesSet = useMemo(
    () => new Set(importedBibles.map((b) => b.code)),
    [importedBibles]
  );

  const visibleBuiltinVersions = useMemo(
    () =>
      BIBLE_VERSIONS.filter(
        (v) => !removedBuiltinCodes.includes(v.code) && !importedCodesSet.has(v.code)
      ),
    [removedBuiltinCodes, importedCodesSet]
  );

  const availableVersionCodes = useMemo<BibleVersionCode[]>(
    () => [
      ...importedBibles.map((b) => b.code),
      ...visibleBuiltinVersions.map((v) => v.code),
    ],
    [importedBibles, visibleBuiltinVersions]
  );

  // Lazy-sync any persisted .bib / .ewb Bibles into the unified version list when Bible Studio opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listBibles()
      .then(async (summaries) => {
        for (const summary of summaries) {
          if (cancelled || syncedBibIdsRef.current.has(summary.id)) continue;
          syncedBibIdsRef.current.add(summary.id);
          const alreadyLoadedWithNames = importedBiblesRef.current.some(
            (ib) =>
              ib.name === summary.meta.name &&
              ib.bookNames &&
              Object.keys(ib.bookNames).length > 0
          );
          if (alreadyLoadedWithNames) continue;
          try {
            const loaded = await loadBible(summary.id);
            if (cancelled) return;
            const converted = bibBibleToImportedVersion(
              loaded,
              `${summary.meta.name}.bib`
            );
            bibIdByCodeRef.current.set(converted.code, summary.id);
            onImportBible(converted);
          } catch {
            // ignore individual corrupted entries
          }
        }
      })
      .catch(() => {
        // backend unavailable in offline mode
      });
    return () => {
      cancelled = true;
    };
  }, [open, onImportBible]);

  // Persist removed built-in versions
  useEffect(() => {
    try {
      localStorage.setItem(REMOVED_BIBLES_STORAGE_KEY, JSON.stringify(removedBuiltinCodes));
    } catch {
      // ignore storage quota errors
    }
  }, [removedBuiltinCodes]);

  // Ensure active version always points to an available version once the window is open
  useEffect(() => {
    if (!open || bibleState.scripture?.html) return;
    if (
      availableVersionCodes.length > 0 &&
      !availableVersionCodes.includes(bibleState.version)
    ) {
      onChangeBibleState((prev) => ({
        ...prev,
        version: availableVersionCodes[0],
      }));
    }
  }, [open, bibleState.scripture?.html, availableVersionCodes, bibleState.version, onChangeBibleState]);

  // Persist pinned versions & drop removed versions
  useEffect(() => {
    const validSet = new Set(availableVersionCodes);
    setPinnedVersions((prev) => {
      const cleaned = prev.filter((code) => validSet.has(code));
      return cleaned.length === prev.length ? prev : cleaned;
    });
  }, [availableVersionCodes]);

  useEffect(() => {
    try {
      localStorage.setItem(PINNED_BIBLES_STORAGE_KEY, JSON.stringify(pinnedVersions));
    } catch {
      // ignore storage quota errors
    }
  }, [pinnedVersions]);

  const activeImportedBible = useMemo(
    () => importedBibles.find((b) => b.code === bibleState.version) || null,
    [importedBibles, bibleState.version]
  );

  const currentBook = useMemo(
    () => BIBLE_BOOKS.find((b) => b.id === bookId) || BIBLE_BOOKS[42],
    [bookId]
  );

  const getDisplayBookName = useCallback(
    (bId: number, fallback?: string): string => {
      const local = activeImportedBible?.bookNames?.[bId]?.trim();
      if (local) return local;
      return fallback || BIBLE_BOOKS.find((b) => b.id === bId)?.name || `Book ${bId}`;
    },
    [activeImportedBible]
  );

  const getDisplayBookGridLabel = useCallback(
    (bId: number, fallbackName: string): string => {
      const abbrev = activeImportedBible?.bookAbbreviations?.[bId]?.trim();
      if (abbrev) return abbrev.slice(0, 6);
      return getBookGridLabel(getDisplayBookName(bId, fallbackName));
    },
    [activeImportedBible, getDisplayBookName]
  );

  const currentBookDisplayName = getDisplayBookName(currentBook.id, currentBook.name);

  const filteredBooks = useMemo(() => {
    if (testamentFilter === 'ALL') return BIBLE_BOOKS;
    return BIBLE_BOOKS.filter((b) => b.testament === testamentFilter);
  }, [testamentFilter]);

  const availableChaptersForCurrentBook = useMemo(() => {
    if (activeImportedBible) {
      const bookChapters = activeImportedBible.books[bookId];
      if (bookChapters) {
        const keys = Object.keys(bookChapters)
          .map(Number)
          .filter((n) => Number.isFinite(n) && n > 0 && (bookChapters[n]?.length || 0) > 0)
          .sort((a, b) => a - b);
        if (keys.length > 0) return keys;
      }
    }
    return Array.from({ length: currentBook.chapters }, (_, i) => i + 1);
  }, [activeImportedBible, bookId, currentBook.chapters]);

  const extraBookAliases = useMemo(() => {
    const map: Record<number, string[]> = {};
    const addAlias = (bId: number, val?: string) => {
      const clean = val?.trim();
      if (!clean) return;
      if (!map[bId]) map[bId] = [];
      if (!map[bId].includes(clean)) map[bId].push(clean);
    };
    // Prioritize active imported Bible first, then any other imported Bibles
    const ordered = activeImportedBible
      ? [activeImportedBible, ...importedBibles.filter((b) => b.code !== activeImportedBible.code)]
      : importedBibles;
    for (const ib of ordered) {
      if (ib.bookNames) {
        for (const [k, v] of Object.entries(ib.bookNames)) addAlias(Number(k), v);
      }
      if (ib.bookAbbreviations) {
        for (const [k, v] of Object.entries(ib.bookAbbreviations)) addAlias(Number(k), v);
      }
    }
    return map;
  }, [activeImportedBible, importedBibles]);

  const liveParsedPreview = useMemo(() => {
    if (!quickInput.trim()) return null;
    const parsed = parseBibleReference(quickInput, {
      currentBookId: bookId,
      currentChapter: chapter,
      availableVersions: availableVersionCodes,
      extraBookAliases,
    });
    if (!parsed) return null;
    const bookInfo = BIBLE_BOOKS.find((b) => b.id === parsed.bookId);
    if (!bookInfo) return null;
    return {
      ...parsed,
      label: formatBibleReference(
        getDisplayBookName(bookInfo.id, bookInfo.name),
        parsed.chapter,
        parsed.startVerse,
        parsed.endVerse
      ),
    };
  }, [quickInput, bookId, chapter, availableVersionCodes, extraBookAliases, getDisplayBookName]);

  const isCurrentVersionPinned = pinnedVersions.includes(bibleState.version);

  const handleTogglePinVersion = (code: BibleVersionCode) => {
    setPinnedVersions((prev) => {
      if (prev.includes(code)) {
        onShowToast?.(`Unpinned ${code}`);
        return prev.filter((v) => v !== code);
      }
      if (prev.length >= MAX_PINNED_BIBLE_VERSIONS) {
        onShowToast?.(
          `Maximum ${MAX_PINNED_BIBLE_VERSIONS} pinned Bible versions reached — unpin one first`
        );
        return prev;
      }
      onShowToast?.(`Pinned ${code} for quick switching`);
      return [...prev, code];
    });
  };

  const handleRemoveBible = (code: BibleVersionCode) => {
    const remaining = availableVersionCodes.filter((c) => c !== code);
    if (remaining.length === 0) {
      onShowToast?.('Keep at least one Bible version available');
      return;
    }

    const imported = importedBibles.find((b) => b.code === code);
    if (imported) {
      const bibId = bibIdByCodeRef.current.get(imported.code);
      if (bibId) {
        bibIdByCodeRef.current.delete(imported.code);
        void removeStoredBibBible(bibId).catch(() => {});
      }
      onRemoveImportedBible(imported.code);
      onShowToast?.(`Removed imported Bible "${imported.name}"`);
    } else {
      const builtin = BIBLE_VERSIONS.find((v) => v.code === code);
      setRemovedBuiltinCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
      onShowToast?.(`Removed ${builtin ? `${builtin.code} (${builtin.name})` : code}`);
    }

    setPinnedVersions((prev) => prev.filter((v) => v !== code));
    if (bibleState.version === code) {
      onChangeBibleState((prev) => ({ ...prev, version: remaining[0] }));
    }
  };

  const handleRestoreBuiltinBibles = () => {
    setRemovedBuiltinCodes([]);
    onShowToast?.('Restored all built-in Bible versions');
  };

  const getVersionTitle = (code: BibleVersionCode): string => {
    const imported = importedBibles.find((b) => b.code === code);
    if (imported) return `${imported.code} — ${imported.name}`;
    const builtin = BIBLE_VERSIONS.find((v) => v.code === code);
    return builtin ? `${builtin.code} — ${builtin.name}` : code;
  };

  const buildScriptureFromSelection = useCallback(
    (
      verses: BibleVerseRow[],
      bId: number,
      ch: number,
      startV: number,
      endV: number,
      ver: BibleVersionCode
    ): BibleScriptureItem | null => {
      if (verses.length === 0) return null;
      const clampedStart = Math.max(1, Math.min(verses[verses.length - 1].verse, startV));
      const clampedEnd = Math.max(clampedStart, Math.min(verses[verses.length - 1].verse, endV));
      const slice = verses.filter((v) => v.verse >= clampedStart && v.verse <= clampedEnd);
      if (slice.length === 0) return null;

      const bookInfo = BIBLE_BOOKS.find((b) => b.id === bId) || currentBook;
      const activeImp = importedBibles.find((b) => b.code === ver);
      const localBookName = activeImp?.bookNames?.[bId]?.trim() || bookInfo.name;
      const joinedText =
        slice.length === 1
          ? slice[0].text
          : slice.map((v) => `${v.verse} ${v.text}`).join(' ');
      const joinedHtml =
        slice.some((v) => Boolean(v.html))
          ? slice.map((v) => (slice.length === 1 ? v.html || v.text : `${v.verse} ${v.html || v.text}`)).join(' ')
          : undefined;

      return {
        id: `${ver}-${bId}-${ch}-${clampedStart}-${clampedEnd}`,
        bookId: bId,
        bookName: localBookName,
        chapter: ch,
        startVerse: clampedStart,
        endVerse: clampedEnd,
        version: ver,
        reference: formatBibleReference(localBookName, ch, clampedStart, clampedEnd),
        text: joinedText,
        html: joinedHtml,
        rawVerses: slice.map((v) => ({ verse: v.verse, text: v.text, html: v.html })),
        copyright: activeImp?.copyright,
        footnote: slice.length === 1 ? slice[0].footnote : undefined,
      };
    },
    [currentBook, importedBibles]
  );

  const applyLoadedVerses = useCallback(
    (verses: BibleVerseRow[], ver: BibleVersionCode, bId: number, ch: number) => {
      setChapterVerses(verses);
      setLoadingChapter(false);
      if (verses.length === 0) return;

      const maxV = verses[verses.length - 1]?.verse || 1;
      const clampedStart = Math.max(1, Math.min(maxV, selectedStartVerse));
      const clampedEnd = Math.max(clampedStart, Math.min(maxV, selectedEndVerse));
      if (clampedStart !== selectedStartVerse) setSelectedStartVerse(clampedStart);
      if (clampedEnd !== selectedEndVerse) setSelectedEndVerse(clampedEnd);

      const built = buildScriptureFromSelection(verses, bId, ch, clampedStart, clampedEnd, ver);
      if (built) {
        onChangeBibleState((prev) => ({
          ...prev,
          scripture: built,
        }));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedStartVerse, selectedEndVerse, buildScriptureFromSelection]
  );

  // Load chapter from imported Bible offline OR online API proxy
  useEffect(() => {
    if (!open || minimized) return;
    let cancelled = false;
    setChapterError('');

    if (activeImportedBible) {
      const localVerses = activeImportedBible.books[bookId]?.[chapter] || [];
      if (localVerses.length > 0) {
        applyLoadedVerses(localVerses, bibleState.version, bookId, chapter);
      } else {
        setChapterVerses([]);
        setLoadingChapter(false);
        setChapterError(
          `${currentBookDisplayName} ${chapter} was not found in imported Bible "${activeImportedBible.name}".`
        );
      }
      return;
    }

    setLoadingChapter(true);
    fetch(
      `/api/bible/chapter?version=${encodeURIComponent(bibleState.version)}&book=${bookId}&chapter=${chapter}`
    )
      .then(async (res) => {
        const data = (await res.json()) as {
          verses?: BibleVerseRow[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(data.verses)) {
          throw new Error(data.error || 'Could not fetch scripture chapter.');
        }
        return data.verses;
      })
      .then((verses) => {
        if (cancelled) return;
        applyLoadedVerses(verses, bibleState.version, bookId, chapter);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadingChapter(false);
        setChapterError(err instanceof Error ? err.message : 'Unable to load chapter.');
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, minimized, bibleState.version, activeImportedBible, bookId, chapter]);

  useEffect(() => {
    if (open && !minimized && leftTab === 'browse' && activeVerseElRef.current) {
      activeVerseElRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [open, minimized, leftTab, selectedStartVerse, chapterVerses.length]);

  // Auto-load matching Dual-Version secondary scripture whenever primary scripture or secondary version changes
  useEffect(() => {
    if (!open || !bibleState.dualVersionEnabled || !bibleState.scripture) {
      return;
    }
    const secVer =
      bibleState.secondaryVersion && bibleState.secondaryVersion !== bibleState.version
        ? bibleState.secondaryVersion
        : availableVersionCodes.find((c) => c !== bibleState.version) || null;
    if (!secVer) return;
    if (secVer !== bibleState.secondaryVersion) {
      onChangeBibleState((prev) => ({ ...prev, secondaryVersion: secVer }));
    }

    const prim = bibleState.scripture;
    const imp = importedBibles.find((b) => b.code === secVer);
    let cancelled = false;

    const commitSecondary = (verses: BibleVerseRow[]) => {
      if (cancelled || verses.length === 0) return;
      const slice = verses.filter((v) => v.verse >= prim.startVerse && v.verse <= prim.endVerse);
      if (slice.length === 0) return;
      const bookInfo = BIBLE_BOOKS.find((b) => b.id === prim.bookId);
      const localName = imp?.bookNames?.[prim.bookId]?.trim() || bookInfo?.name || prim.bookName;
      const secItem: BibleScriptureItem = {
        id: `sec-${secVer}-${prim.bookId}-${prim.chapter}-${prim.startVerse}-${prim.endVerse}`,
        bookId: prim.bookId,
        bookName: localName,
        chapter: prim.chapter,
        startVerse: prim.startVerse,
        endVerse: prim.endVerse,
        version: secVer,
        reference: formatBibleReference(localName, prim.chapter, prim.startVerse, prim.endVerse),
        text: slice.map((v) => v.text).join(' '),
        rawVerses: slice.map((v) => ({ verse: v.verse, text: v.text, html: v.html })),
      };
      onChangeBibleState((prev) => ({ ...prev, secondaryScripture: secItem }));
    };

    if (imp) {
      const localVerses = imp.books[prim.bookId]?.[prim.chapter];
      if (localVerses && localVerses.length > 0) {
        commitSecondary(localVerses);
      } else {
        onChangeBibleState((prev) =>
          prev.secondaryScripture ? { ...prev, secondaryScripture: null } : prev
        );
      }
      return;
    }

    fetch(
      `/api/bible/chapter?version=${encodeURIComponent(secVer)}&book=${prim.bookId}&chapter=${prim.chapter}`
    )
      .then(async (res) => {
        const data = (await res.json()) as { verses?: BibleVerseRow[] };
        if (res.ok && Array.isArray(data.verses)) {
          commitSecondary(data.verses);
        }
      })
      .catch(() => {
        // ignore secondary fetch failures when offline
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    bibleState.dualVersionEnabled,
    bibleState.secondaryVersion,
    bibleState.version,
    bibleState.scripture?.bookId,
    bibleState.scripture?.chapter,
    bibleState.scripture?.startVerse,
    bibleState.scripture?.endVerse,
    importedBibles,
    availableVersionCodes,
  ]);

  // Live 16:9 broadcast output preview canvas (animates smoothly while FX is playing)
  useEffect(() => {
    if (!open || minimized) return;
    let raf = 0;

    const drawFrame = (nowMs: number) => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#161B33');
      grad.addColorStop(0.55, '#1E1B4B');
      grad.addColorStop(1, '#161B33');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      if (bibleState.scripture) {
        renderBibleOverlayToContext(ctx, w, h, bibleState, 1, nowMs);
      }
    };

    const fxMode = bibleState.fx || 'none';
    const fxDur = Math.max(200, Math.min(4000, bibleState.fxDurationMs ?? 800));
    const trigger = bibleState.fxTriggerMs ?? 0;

    if (fxMode !== 'none' && trigger > 0 && performance.now() - trigger < fxDur + 80) {
      const tick = () => {
        const now = performance.now();
        drawFrame(now);
        if (now - trigger < fxDur + 80) {
          raf = requestAnimationFrame(tick);
        }
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    drawFrame(performance.now());
  }, [open, minimized, bibleState]);

  const applyImportedBible = useCallback(
    (imported: ImportedBibleVersion) => {
      onImportBible(imported);
      setTestamentFilter('ALL');
      setLeftTab('browse');

      let targetBook = bookId;
      let targetChapter = chapter;
      let targetVerses = imported.books[targetBook]?.[targetChapter] || [];

      if (targetVerses.length === 0) {
        const sortedBooks = Object.keys(imported.books)
          .map(Number)
          .filter((n) => Number.isFinite(n))
          .sort((a, b) => a - b);
        for (const bKey of sortedBooks) {
          const sortedChapters = Object.keys(imported.books[bKey] || {})
            .map(Number)
            .filter((n) => Number.isFinite(n))
            .sort((a, b) => a - b);
          const validCh = sortedChapters.find(
            (cKey) => (imported.books[bKey]?.[cKey]?.length || 0) > 0
          );
          if (validCh !== undefined) {
            targetBook = bKey;
            targetChapter = validCh;
            targetVerses = imported.books[bKey][validCh];
            break;
          }
        }
      }

      const firstVerse = targetVerses[0]?.verse || 1;
      setBookId(targetBook);
      setChapter(targetChapter);
      setSelectedStartVerse(firstVerse);
      setSelectedEndVerse(firstVerse);
      setChapterVerses(targetVerses);
      setChapterError('');

      const built = buildScriptureFromSelection(
        targetVerses,
        targetBook,
        targetChapter,
        firstVerse,
        firstVerse,
        imported.code
      );
      onChangeBibleState((prev) => ({
        ...prev,
        version: imported.code,
        scripture: built || prev.scripture,
      }));

      onShowToast?.(
        `Imported "${imported.name}" (${imported.verseCount.toLocaleString()} verses)`
      );
    },
    [
      onImportBible,
      bookId,
      chapter,
      buildScriptureFromSelection,
      onChangeBibleState,
      onShowToast,
    ]
  );

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingFile(true);
    try {
      const isBibOrEwb = /\.(bib|ewb)$/i.test(file.name);
      if (isBibOrEwb) {
        const res = await importBibleFromFile(file);
        if (!res.bible) {
          throw new Error(`Could not read Bible database from "${file.name}".`);
        }
        const converted = bibBibleToImportedVersion(res.bible, file.name);
        if (res.id) {
          syncedBibIdsRef.current.add(res.id);
          bibIdByCodeRef.current.set(converted.code, res.id);
        }
        applyImportedBible(converted);
      } else {
        const imported = await importBibleFile(file);
        applyImportedBible(imported);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : `Failed to import "${file.name}"`;
      onShowToast?.(message);
    } finally {
      setImportingFile(false);
    }
  };

  const applyScriptureWithAutoSplit = useCallback(
    (built: BibleScriptureItem, forceLive?: boolean, splitIdx = 0) => {
      if (bibleState.autoSplitLong) {
        const slides = splitScriptureIntoSlides(built, bibleState.splitMaxChars ?? 190);
        if (slides.length > 1) {
          const clamped = Math.max(0, Math.min(slides.length - 1, splitIdx));
          setSplitBaseScripture(built);
          setActiveSplitIndex(clamped);
          onChangeBibleState((prev) => ({
            ...prev,
            scripture: slides[clamped],
            active: forceLive ? true : instantLiveOnClick ? true : prev.active,
            fxTriggerMs:
              prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
          }));
          return;
        }
      }
      setSplitBaseScripture(null);
      setActiveSplitIndex(0);
      onChangeBibleState((prev) => ({
        ...prev,
        scripture: { ...built, slideIndex: undefined, totalSlides: undefined },
        active: forceLive ? true : instantLiveOnClick ? true : prev.active,
        fxTriggerMs:
          prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
      }));
    },
    [bibleState.autoSplitLong, bibleState.splitMaxChars, instantLiveOnClick, onChangeBibleState]
  );

  const activeSplitSlides = useMemo(() => {
    if (!bibleState.autoSplitLong) return [];
    const base = splitBaseScripture || bibleState.scripture;
    if (!base) return [];
    return splitScriptureIntoSlides(base, bibleState.splitMaxChars ?? 190);
  }, [bibleState.autoSplitLong, bibleState.splitMaxChars, splitBaseScripture, bibleState.scripture]);

  const handleSelectVerse = (verseNum: number, shiftKey: boolean, forceLive = false) => {
    let nextStart = verseNum;
    let nextEnd = verseNum;
    if (shiftKey && selectedStartVerse) {
      nextStart = Math.min(selectedStartVerse, verseNum);
      nextEnd = Math.max(selectedStartVerse, verseNum);
    }
    setSelectedStartVerse(nextStart);
    setSelectedEndVerse(nextEnd);

    const built = buildScriptureFromSelection(
      chapterVerses,
      bookId,
      chapter,
      nextStart,
      nextEnd,
      bibleState.version
    );
    if (built) {
      applyScriptureWithAutoSplit(built, forceLive, 0);
    }
  };

  const handleStepVerse = (delta: -1 | 1) => {
    // Step through Auto-Split sub-slides first before jumping to next/previous verse
    if (bibleState.autoSplitLong && activeSplitSlides.length > 1) {
      const nextSplit = activeSplitIndex + delta;
      if (nextSplit >= 0 && nextSplit < activeSplitSlides.length) {
        setActiveSplitIndex(nextSplit);
        onChangeBibleState((prev) => ({
          ...prev,
          scripture: activeSplitSlides[nextSplit],
          fxTriggerMs:
            prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
        }));
        return;
      }
    }

    if (chapterVerses.length === 0) return;
    const maxV = chapterVerses[chapterVerses.length - 1].verse;
    const target = delta > 0 ? selectedEndVerse + 1 : selectedStartVerse - 1;

    if (target >= 1 && target <= maxV) {
      handleSelectVerse(target, false);
      return;
    }

    if (delta > 0 && chapter < currentBook.chapters) {
      setChapter(chapter + 1);
      setSelectedStartVerse(1);
      setSelectedEndVerse(1);
    } else if (delta < 0 && chapter > 1) {
      setChapter(chapter - 1);
      setSelectedStartVerse(1);
      setSelectedEndVerse(1);
    }
  };

  const runBibleSearchOrJump = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;

    const parsed = parseBibleReference(trimmed, {
      currentBookId: bookId,
      currentChapter: chapter,
      availableVersions: availableVersionCodes,
      extraBookAliases,
    });

    if (parsed) {
      setTestamentFilter('ALL');
      const targetVersion = parsed.versionCode || bibleState.version;
      if (parsed.versionCode && parsed.versionCode !== bibleState.version) {
        onChangeBibleState((prev) => ({ ...prev, version: parsed.versionCode! }));
      }
      setBookId(parsed.bookId);
      setChapter(parsed.chapter);
      setSelectedStartVerse(parsed.startVerse);
      setSelectedEndVerse(parsed.endVerse);
      setLeftTab('browse');

      // If jumping within the exact same book, chapter, and version, apply immediately
      if (
        parsed.bookId === bookId &&
        parsed.chapter === chapter &&
        targetVersion === bibleState.version &&
        chapterVerses.length > 0
      ) {
        const built = buildScriptureFromSelection(
          chapterVerses,
          parsed.bookId,
          parsed.chapter,
          parsed.startVerse,
          parsed.endVerse,
          targetVersion
        );
        if (built) {
          onChangeBibleState((prev) => ({
            ...prev,
            scripture: built,
            active: instantLiveOnClick ? true : prev.active,
          }));
        }
      }
      return;
    }

    if (trimmed.length < 2) {
      setSearchError('Enter at least 2 characters to search.');
      return;
    }

    setLeftTab('search');
    setSearchError('');

    // Offline accent- and special-letter-insensitive search inside imported Bible if selected
    if (activeImportedBible) {
      const needleNorm = normalizeBibleSearchText(trimmed);
      const tokens = needleNorm.split(/\s+/).filter(Boolean);
      const exactMatches: BibleSearchResult[] = [];
      const tokenMatches: BibleSearchResult[] = [];
      for (const bKey of Object.keys(activeImportedBible.books)) {
        const bNum = Number(bKey);
        const bName = getDisplayBookName(bNum);
        const chMap = activeImportedBible.books[bNum];
        for (const cKey of Object.keys(chMap)) {
          const cNum = Number(cKey);
          for (const v of chMap[cNum]) {
            const hayNorm = normalizeBibleSearchText(v.text);
            if (needleNorm && hayNorm.includes(needleNorm)) {
              exactMatches.push({
                book: bNum,
                bookName: bName,
                chapter: cNum,
                verse: v.verse,
                text: v.text,
              });
            } else if (tokens.length > 1 && tokens.every((tk) => hayNorm.includes(tk))) {
              tokenMatches.push({
                book: bNum,
                bookName: bName,
                chapter: cNum,
                verse: v.verse,
                text: v.text,
              });
            }
            if (exactMatches.length + tokenMatches.length >= 80) break;
          }
          if (exactMatches.length + tokenMatches.length >= 80) break;
        }
        if (exactMatches.length + tokenMatches.length >= 80) break;
      }
      setSearchResults([...exactMatches, ...tokenMatches].slice(0, 60));
      return;
    }

    setSearching(true);
    try {
      const res = await fetch(
        `/api/bible/search?version=${encodeURIComponent(bibleState.version)}&q=${encodeURIComponent(trimmed)}`
      );
      const data = (await res.json()) as {
        results?: BibleSearchResult[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Search failed.');
      }
      setSearchResults(Array.isArray(data.results) ? data.results : []);
    } catch (err: unknown) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search scripture.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleQuickLookupOrSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runBibleSearchOrJump(quickInput);
  };

  const handleJumpToSearchResult = (item: BibleSearchResult, goLive: boolean) => {
    setTestamentFilter('ALL');
    setBookId(item.book);
    setChapter(item.chapter);
    setSelectedStartVerse(item.verse);
    setSelectedEndVerse(item.verse);
    setLeftTab('browse');

    const scripture: BibleScriptureItem = {
      id: `${bibleState.version}-${item.book}-${item.chapter}-${item.verse}-${item.verse}`,
      bookId: item.book,
      bookName: item.bookName,
      chapter: item.chapter,
      startVerse: item.verse,
      endVerse: item.verse,
      version: bibleState.version,
      reference: formatBibleReference(item.bookName, item.chapter, item.verse, item.verse),
      text: item.text,
    };
    onChangeBibleState((prev) => ({
      ...prev,
      scripture,
      active: goLive ? true : prev.active,
    }));
  };

  const handleQueueCurrent = () => {
    if (!bibleState.scripture) return;
    onSaveScripture(bibleState.scripture);
    onShowToast?.(
      `Added ${bibleState.scripture.reference} (${bibleState.scripture.version}) to queue`
    );
  };

  const handleActivateSaved = (item: BibleScriptureItem, goLive: boolean) => {
    setTestamentFilter('ALL');
    setBookId(item.bookId);
    setChapter(item.chapter);
    setSelectedStartVerse(item.startVerse);
    setSelectedEndVerse(item.endVerse);
    onChangeBibleState((prev) => ({
      ...prev,
      version: item.version,
      scripture: item,
      active: goLive ? true : prev.active,
    }));
  };

  const isCurrentSaved = Boolean(
    bibleState.scripture && savedScriptures.some((s) => s.id === bibleState.scripture?.id)
  );

  return (
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={onMinimize}
      onClose={onClose}
      onFocus={onFocus}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Bible Scripture Studio"
      subtitle="Multi-version lookup · .bib, .ewb & .xml import"
      icon={<BookOpen className="w-4 h-4" />}
      initialWidth={960}
      initialHeight={610}
      initialOffsetX={-24}
      initialOffsetY={-10}
      minWidth={560}
      minHeight={420}
      headerRight={
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Hidden Bible File Importer */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".bib,.ewb,.xml,.osis,.usfx,.json,.txt,.db,.sqlite,.bblx,.bbli,.ont,.vpc,.zip"
            onChange={handleImportFiles}
            className="hidden"
          />

          {/* Version Selector + Pin Toggle */}
          <div className="flex items-stretch">
            <select
              aria-label="Select Bible Version"
              value={bibleState.version}
              onChange={(e) => {
                const nextVer = e.target.value as BibleVersionCode;
                onChangeBibleState((prev) => ({ ...prev, version: nextVer }));
              }}
              className="max-w-[190px] px-2 py-1 text-[11px] font-medium bg-studio-bg border border-studio-pri/45 rounded-l-md text-white focus:outline-none focus:border-studio-pri-hi"
            >
              {importedBibles.length > 0 && (
                <optgroup label="Imported Bibles">
                  {importedBibles.map((ib) => (
                    <option key={ib.code} value={ib.code}>
                      {ib.code} — {ib.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {visibleBuiltinVersions.length > 0 && (
                <optgroup label="Built-in Versions">
                  {visibleBuiltinVersions.map((v) => (
                    <option key={v.code} value={v.code}>
                      {v.code} — {v.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <button
              type="button"
              onClick={() => handleTogglePinVersion(bibleState.version)}
              aria-pressed={isCurrentVersionPinned}
              title={
                isCurrentVersionPinned
                  ? `Unpin ${bibleState.version} from quick-switch bar`
                  : `Pin ${bibleState.version} to quick-switch bar (${pinnedVersions.length}/${MAX_PINNED_BIBLE_VERSIONS})`
              }
              className={`px-2 py-1 text-[11px] font-medium rounded-r-md border-y border-r flex items-center gap-1 transition-colors whitespace-nowrap ${
                isCurrentVersionPinned
                  ? 'bg-studio-sec/85 hover:bg-studio-sec-hover text-studio-pri-hi border-studio-pri/65'
                  : 'bg-zinc-900/90 hover:bg-studio-sec/75 text-zinc-300 hover:text-white border-white/15 hover:border-studio-pri/55'
              }`}
            >
              {isCurrentVersionPinned ? (
                <PinOff className="w-3 h-3" />
              ) : (
                <Pin className="w-3 h-3" />
              )}
              <span>{isCurrentVersionPinned ? 'Pinned' : 'Pin'}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={availableVersionCodes.length <= 1}
            onClick={() => handleRemoveBible(bibleState.version)}
            title={
              availableVersionCodes.length <= 1
                ? 'At least one Bible version must remain'
                : `Remove ${getVersionTitle(bibleState.version)}`
            }
            aria-label={`Remove ${bibleState.version}`}
            className="px-2 py-1 text-[11px] font-medium rounded-md border bg-zinc-900/90 hover:bg-rose-600/80 border-white/15 hover:border-rose-400/60 text-zinc-300 hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 disabled:hover:bg-zinc-900/90 disabled:hover:border-white/15 disabled:hover:text-zinc-300"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remove</span>
          </button>

          {/* Import Bible Button (.bib, .ewb, .xml, .sqlite, .zip) */}
          <button
            type="button"
            disabled={importingFile}
            onClick={() => fileInputRef.current?.click()}
            title="Import Bible file (.bib, .ewb, .xml, .json, .txt, .sqlite, .bblx, .ont, .zip)"
            className="px-2 py-1 text-[11px] font-medium rounded-md border bg-zinc-900/90 hover:bg-studio-sec/80 text-zinc-200 hover:text-white border-white/15 hover:border-studio-pri/55 flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {importingFile ? (
              <Loader2 className="w-3 h-3 animate-spin text-studio-pri-hi" />
            ) : (
              <Upload className="w-3 h-3 text-studio-pri-hi" />
            )}
            <span>Import</span>
          </button>
        </div>
      }
    >
      {/* Pinned Bible Versions Bar (Up to 6 versions for instant 1-click switching) */}
      <div className="shrink-0 px-3 py-1.5 bg-studio-card border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-zinc-400 mr-0.5 whitespace-nowrap">
            <Pin className="w-3 h-3 text-studio-pri-hi" />
            <span>Pinned</span>
            <span className="font-mono-tabular text-zinc-500">
              ({pinnedVersions.length}/{MAX_PINNED_BIBLE_VERSIONS})
            </span>
          </span>

          {pinnedVersions
            .filter((verCode) => availableVersionCodes.includes(verCode))
            .map((verCode) => {
            const isActive = bibleState.version === verCode;
            return (
              <div
                key={verCode}
                className={`inline-flex items-center rounded-md border overflow-hidden transition-all ${
                  isActive
                    ? 'bg-studio-sec/90 border-studio-pri/70 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'bg-studio-bg border-white/10 text-zinc-300 hover:border-studio-pri/45'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onChangeBibleState((prev) => ({ ...prev, version: verCode }))
                  }
                  title={`Switch to ${getVersionTitle(verCode)}`}
                  className={`px-2 py-0.5 text-[11px] font-semibold tracking-wide transition-colors whitespace-nowrap ${
                    isActive ? 'text-white' : 'text-zinc-300 hover:text-white hover:bg-studio-sec/45'
                  }`}
                >
                  {verCode}
                </button>
                <button
                  type="button"
                  onClick={() => handleTogglePinVersion(verCode)}
                  title={`Unpin ${verCode}`}
                  aria-label={`Unpin ${verCode}`}
                  className={`px-1 py-0.5 border-l transition-colors ${
                    isActive
                      ? 'border-studio-pri/45 text-studio-pri-hi hover:text-white hover:bg-rose-600/70'
                      : 'border-white/[0.08] text-zinc-500 hover:text-white hover:bg-rose-600/70'
                  }`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            );
          })}

          {pinnedVersions.length < MAX_PINNED_BIBLE_VERSIONS && !isCurrentVersionPinned && (
            <button
              type="button"
              onClick={() => handleTogglePinVersion(bibleState.version)}
              className="px-2 py-0.5 text-[10.5px] rounded-md border border-dashed border-studio-pri/45 text-studio-pri-hi hover:bg-studio-sec/40 hover:text-white transition-colors whitespace-nowrap"
            >
              + Pin {bibleState.version}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 min-w-0">
          {removedBuiltinCodes.length > 0 && (
            <button
              type="button"
              onClick={handleRestoreBuiltinBibles}
              title={`Restore ${removedBuiltinCodes.length} removed built-in Bible${removedBuiltinCodes.length === 1 ? '' : 's'}`}
              className="px-2 py-0.5 text-[10.5px] font-medium rounded-md border border-studio-pri/40 bg-studio-sec/40 hover:bg-studio-sec/75 text-studio-pri-hi hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Restore ({removedBuiltinCodes.length})</span>
            </button>
          )}
          <span className="text-[10.5px] text-zinc-500 truncate hidden sm:inline">
            {getVersionTitle(bibleState.version)}
          </span>
        </div>
      </div>

      {/* Main 2-Column Unified Bible Studio Body */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1.12fr_1fr] divide-y md:divide-y-0 md:divide-x divide-white/[0.08] overflow-hidden">
        {/* LEFT COLUMN: Books Grid / Chapter / Search / Queue */}
        <div className="flex flex-col min-h-0 overflow-hidden bg-studio-bg">
          {/* Mode Tabs + Books Grid Toggle */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-studio-card border-b border-white/[0.07]">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'browse', label: 'Chapter' },
                  {
                    id: 'search',
                    label: `Search${searchResults.length ? ` (${searchResults.length})` : ''}`,
                  },
                  { id: 'queue', label: `Queue (${savedScriptures.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLeftTab(t.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-all whitespace-nowrap flex items-center gap-1 ${
                    leftTab === t.id
                      ? 'bg-studio-sec/80 text-white border-studio-pri/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <span>{t.label}</span>
                </button>
              ))}

              <div className="h-3.5 w-px bg-white/15 mx-0.5" aria-hidden="true" />

              <button
                type="button"
                aria-pressed={leftTab === 'books'}
                onClick={() => {
                  if (leftTab === 'books') {
                    setLeftTab('browse');
                  } else {
                    setGridStage('books');
                    setLeftTab('books');
                  }
                }}
                title={
                  leftTab === 'books'
                    ? 'Switch back to classic rows view'
                    : 'Toggle Books grid navigator'
                }
                className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-all whitespace-nowrap flex items-center gap-1 ${
                  leftTab === 'books'
                    ? 'bg-studio-pri text-white border-studio-pri-hi shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'bg-studio-bg text-zinc-300 border-white/12 hover:text-white hover:border-studio-pri/55'
                }`}
              >
                <Grid className="w-3 h-3" />
                <span>Books</span>
              </button>
            </div>

            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={instantLiveOnClick}
                onChange={(e) => setInstantLiveOnClick(e.target.checked)}
                className="rounded border-white/20 bg-zinc-900 accent-studio-pri"
              />
              <span>Live on click</span>
            </label>
          </div>

          {leftTab === 'books' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Breadcrumb + Testament Filter */}
              <div className="shrink-0 px-3 py-2 bg-studio-card border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setGridStage('books')}
                    className={`px-2 py-0.5 rounded border transition-colors ${
                      gridStage === 'books'
                        ? 'bg-studio-sec text-white border-studio-pri/60'
                        : 'bg-studio-bg text-zinc-300 border-white/10 hover:text-white'
                    }`}
                  >
                    Books
                  </button>
                  <ChevronRight className="w-3 h-3 text-zinc-500" />
                  <button
                    type="button"
                    onClick={() => setGridStage('chapters')}
                    className={`px-2 py-0.5 rounded border transition-colors ${
                      gridStage === 'chapters'
                        ? 'bg-studio-sec text-white border-studio-pri/60'
                        : 'bg-studio-bg text-zinc-300 border-white/10 hover:text-white'
                    }`}
                  >
                    {currentBookDisplayName}
                  </button>
                  <ChevronRight className="w-3 h-3 text-zinc-500" />
                  <button
                    type="button"
                    onClick={() => setGridStage('verses')}
                    className={`px-2 py-0.5 rounded border transition-colors font-mono-tabular ${
                      gridStage === 'verses'
                        ? 'bg-studio-sec text-white border-studio-pri/60'
                        : 'bg-studio-bg text-zinc-300 border-white/10 hover:text-white'
                    }`}
                  >
                    Ch {chapter}
                  </button>
                </div>

                {gridStage === 'books' && (
                  <div className="flex items-center rounded-md bg-studio-bg border border-white/[0.08] p-0.5 text-[10.5px]">
                    {(['ALL', 'OT', 'NT'] as const).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setTestamentFilter(tf)}
                        className={`px-2 py-0.5 rounded transition-colors ${
                          testamentFilter === tf
                            ? 'bg-studio-sec text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 3-Step Visual Grid Navigator */}
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2.5">
                {gridStage === 'books' && (
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
                    {filteredBooks.map((b) => {
                      const isActive = b.id === bookId;
                      const displayName = getDisplayBookName(b.id, b.name);
                      const gridLabel = getDisplayBookGridLabel(b.id, b.name);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          title={`${displayName} (${b.chapters} ch)`}
                          onClick={() => {
                            setBookId(b.id);
                            let nextCh = 1;
                            if (activeImportedBible?.books[b.id]) {
                              const avail = Object.keys(activeImportedBible.books[b.id])
                                .map(Number)
                                .filter(
                                  (n) =>
                                    Number.isFinite(n) &&
                                    (activeImportedBible.books[b.id][n]?.length || 0) > 0
                                )
                                .sort((a, c) => a - c);
                              if (avail.length > 0) nextCh = avail[0];
                            }
                            setChapter(nextCh);
                            setSelectedStartVerse(1);
                            setSelectedEndVerse(1);
                            setGridStage('chapters');
                          }}
                          className={`px-1.5 py-2 rounded-md border text-center transition-all ${
                            isActive
                              ? 'bg-studio-pri text-white border-studio-pri-hi shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                              : b.testament === 'OT'
                              ? 'bg-studio-card text-zinc-200 border-amber-500/20 hover:bg-studio-sec/55 hover:border-amber-400/60'
                              : 'bg-studio-card text-zinc-200 border-sky-500/20 hover:bg-studio-sec/55 hover:border-sky-400/60'
                          }`}
                        >
                          <div className="text-[11px] font-semibold leading-tight truncate">
                            {gridLabel}
                          </div>
                          <div className="text-[9px] text-zinc-400 truncate mt-0.5">{displayName}</div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {gridStage === 'chapters' && (
                  <div className="space-y-2">
                    <div className="text-[11px] text-zinc-400 flex items-center justify-between">
                      <span>Select a chapter in {currentBookDisplayName}</span>
                      <span className="font-mono-tabular text-zinc-500">
                        {availableChaptersForCurrentBook.length} chapters
                      </span>
                    </div>
                    <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                      {availableChaptersForCurrentBook.map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => {
                            setChapter(ch);
                            setSelectedStartVerse(1);
                            setSelectedEndVerse(1);
                            setGridStage('verses');
                          }}
                          className={`py-2.5 rounded-md border text-xs font-mono-tabular font-semibold transition-all ${
                            ch === chapter
                              ? 'bg-studio-pri text-white border-studio-pri-hi'
                              : 'bg-studio-card text-zinc-200 border-white/10 hover:bg-studio-sec/60 hover:border-studio-pri/60'
                          }`}
                        >
                          {ch}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gridStage === 'verses' && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] text-zinc-400 flex items-center justify-between">
                      <span>
                        {currentBookDisplayName} {chapter} — Select Verse
                      </span>
                      <span className="font-mono-tabular text-zinc-500">
                        {chapterVerses.length} verses
                      </span>
                    </div>
                    {loadingChapter ? (
                      <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
                        <Loader2 className="w-4 h-4 animate-spin text-studio-pri-hi" />
                        <span>Loading verses...</span>
                      </div>
                    ) : chapterError ? (
                      <div className="p-3 rounded-lg bg-rose-950/35 border border-rose-500/30 text-xs text-rose-200">
                        {chapterError}
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                          {chapterVerses.map((row) => {
                            const isSelected =
                              row.verse >= selectedStartVerse && row.verse <= selectedEndVerse;
                            return (
                              <button
                                key={row.verse}
                                type="button"
                                onClick={(e) => handleSelectVerse(row.verse, e.shiftKey)}
                                onDoubleClick={() => handleSelectVerse(row.verse, false, true)}
                                title={row.text}
                                className={`py-2 rounded-md border text-xs font-mono-tabular font-semibold transition-all ${
                                  isSelected
                                    ? 'bg-studio-pri text-white border-studio-pri-hi'
                                    : 'bg-studio-card text-zinc-200 border-white/10 hover:bg-studio-sec/60 hover:border-studio-pri/60'
                                }`}
                              >
                                {row.verse}
                              </button>
                            );
                          })}
                        </div>
                        {bibleState.scripture && (
                          <div className="p-2.5 rounded-lg bg-studio-card border border-studio-pri/35 space-y-1">
                            <div className="text-[11px] font-semibold text-studio-pri-hi">
                              {bibleState.scripture.reference} · {bibleState.scripture.version}
                            </div>
                            <p className="text-xs text-zinc-200 leading-relaxed">
                              {bibleState.scripture.rawVerses && bibleState.scripture.rawVerses.length > 0
                                ? bibleState.scripture.rawVerses
                                    .map((v) =>
                                      bibleState.showVerseNumber !== false
                                        ? `${v.verse} ${v.text}`
                                        : v.text
                                    )
                                    .join(' ')
                                : bibleState.scripture.text}
                            </p>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {leftTab === 'browse' && (
            <>
              {/* Testament + Book + Chapter Selectors */}
              <div className="shrink-0 px-3 py-2 bg-studio-card border-b border-white/[0.07] flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-md bg-studio-bg border border-white/[0.08] p-0.5 text-[10.5px]">
                  {(['ALL', 'OT', 'NT'] as const).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => {
                        setTestamentFilter(tf);
                        if (tf !== 'ALL') {
                          const match = BIBLE_BOOKS.find((b) => b.id === bookId);
                          if (match && match.testament !== tf) {
                            const first = BIBLE_BOOKS.find((b) => b.testament === tf);
                            if (first) {
                              setBookId(first.id);
                              setChapter(1);
                              setSelectedStartVerse(1);
                              setSelectedEndVerse(1);
                            }
                          }
                        }
                      }}
                      className={`px-2 py-0.5 rounded transition-colors ${
                        testamentFilter === tf
                          ? 'bg-studio-sec text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>

                <select
                  value={bookId}
                  onChange={(e) => {
                    const nextBookId = parseInt(e.target.value, 10);
                    setBookId(nextBookId);
                    let nextCh = 1;
                    if (activeImportedBible?.books[nextBookId]) {
                      const availCh = Object.keys(activeImportedBible.books[nextBookId])
                        .map(Number)
                        .filter(
                          (n) =>
                            Number.isFinite(n) &&
                            (activeImportedBible.books[nextBookId][n]?.length || 0) > 0
                        )
                        .sort((a, b) => a - b);
                      if (availCh.length > 0) nextCh = availCh[0];
                    }
                    setChapter(nextCh);
                    setSelectedStartVerse(1);
                    setSelectedEndVerse(1);
                  }}
                  className="flex-1 min-w-[120px] px-2 py-1 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
                >
                  {filteredBooks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {getDisplayBookName(b.id, b.name)}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-zinc-400">Ch</span>
                  <select
                    value={chapter}
                    onChange={(e) => {
                      setChapter(parseInt(e.target.value, 10));
                      setSelectedStartVerse(1);
                      setSelectedEndVerse(1);
                    }}
                    className="w-16 px-2 py-1 text-xs font-mono-tabular bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
                  >
                    {availableChaptersForCurrentBook.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Chapter Verses List */}
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-1">
                {loadingChapter ? (
                  <div className="py-14 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
                    <Loader2 className="w-5 h-5 animate-spin text-studio-pri-hi" />
                    <span>
                      Loading {currentBookDisplayName} {chapter} ({bibleState.version})...
                    </span>
                  </div>
                ) : chapterError ? (
                  <div className="p-3.5 rounded-lg bg-rose-950/35 border border-rose-500/30 text-xs text-rose-200">
                    {chapterError}
                  </div>
                ) : (
                  chapterVerses.map((row) => {
                    const isSelected =
                      row.verse >= selectedStartVerse && row.verse <= selectedEndVerse;
                    const isPrimary = row.verse === selectedStartVerse;
                    return (
                      <button
                        key={row.verse}
                        ref={isPrimary ? activeVerseElRef : null}
                        type="button"
                        onClick={(e) => handleSelectVerse(row.verse, e.shiftKey)}
                        onDoubleClick={() => handleSelectVerse(row.verse, false, true)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs leading-relaxed flex items-start gap-2.5 transition-all ${
                          isSelected
                            ? 'bg-studio-sec/65 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                            : 'bg-studio-card/80 text-zinc-200 border-white/[0.06] hover:bg-studio-sec/30 hover:border-studio-pri/35'
                        }`}
                      >
                        <span
                          className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold ${
                            isSelected
                              ? 'bg-studio-pri text-white'
                              : 'bg-zinc-900 text-studio-pri-hi border border-white/10'
                          }`}
                        >
                          {row.verse}
                        </span>
                        <span className="flex-1">{row.text}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          {leftTab === 'search' && (
            <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2.5 space-y-1.5">
              {searching ? (
                <div className="py-14 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-5 h-5 animate-spin text-studio-pri-hi" />
                  <span>Searching {bibleState.version}...</span>
                </div>
              ) : searchError ? (
                <div className="p-3 rounded-lg bg-rose-950/35 border border-rose-500/30 text-xs text-rose-200">
                  {searchError}
                </div>
              ) : searchResults.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-400 px-4">
                  Type a keyword (e.g. &ldquo;shepherd&rdquo;, &ldquo;grace&rdquo;) or shorthand
                  reference (e.g. &ldquo;matt 2 3&rdquo;, &ldquo;joh 1 2&rdquo;,
                  &ldquo;1:2-6&rdquo;) in the Bible Search bar below.
                </div>
              ) : (
                searchResults.map((resItem, idx) => (
                  <div
                    key={`${resItem.book}-${resItem.chapter}-${resItem.verse}-${idx}`}
                    className="p-2.5 rounded-lg bg-studio-card border border-white/[0.08] hover:border-studio-pri/45 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-semibold text-studio-pri-hi">
                        {resItem.bookName} {resItem.chapter}:{resItem.verse} ({bibleState.version})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleJumpToSearchResult(resItem, false)}
                          className="px-2 py-0.5 text-[10.5px] rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => handleJumpToSearchResult(resItem, true)}
                          className="px-2 py-0.5 text-[10.5px] rounded bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/55"
                        >
                          Go Live
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed">{resItem.text}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {leftTab === 'queue' && (
            <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2.5 space-y-1.5">
              {savedScriptures.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-400 space-y-1.5">
                  <Bookmark className="w-5 h-5 mx-auto text-zinc-600" />
                  <p>No queued scriptures yet.</p>
                  <p className="text-[11px] text-zinc-500">
                    Select any verse and click <span className="text-studio-pri-hi">Queue</span> to stage
                    scriptures for your service.
                  </p>
                </div>
              ) : (
                savedScriptures.map((item) => {
                  const isLiveThis = bibleState.active && bibleState.scripture?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-lg border transition-colors ${
                        isLiveThis
                          ? 'bg-studio-sec/55 border-studio-pri/65'
                          : 'bg-studio-card border-white/[0.08] hover:border-studio-pri/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-semibold text-studio-pri-hi">
                          {item.reference} · {item.version}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleActivateSaved(item, true)}
                            className="px-2 py-0.5 text-[10.5px] rounded bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/55"
                          >
                            {isLiveThis ? 'On Air' : 'Display'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveSavedScripture(item.id)}
                            title="Remove from queue"
                            className="p-1 text-zinc-400 hover:text-rose-400 rounded hover:bg-white/5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-zinc-200 line-clamp-2 leading-relaxed">
                        {item.text}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Bible Search & Quick Reference Bar (Under scriptures) */}
          <div className="shrink-0 px-3 py-2.5 bg-studio-card border-t border-white/[0.08] space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-zinc-300">Bible Search</span>
              {liveParsedPreview ? (
                <button
                  type="button"
                  onClick={() => void runBibleSearchOrJump(quickInput)}
                  className="font-mono-tabular text-[10.5px] text-studio-pri-hi hover:text-white transition-colors truncate"
                >
                  Jump to {liveParsedPreview.label}
                  {liveParsedPreview.versionCode ? ` (${liveParsedPreview.versionCode})` : ''}
                </button>
              ) : (
                <span className="text-[10px] text-zinc-500 truncate">
                  e.g. matt 2 3 · joh 1 2 · 1:2-6 · keyword
                </span>
              )}
            </div>

            <form onSubmit={handleQuickLookupOrSearch} className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  placeholder="matt 2 3, joh 1 2, 1:2-6, or search scripture..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-studio-bg border border-white/15 rounded-md text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
                />
                {quickInput && (
                  <button
                    type="button"
                    onClick={() => setQuickInput('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium rounded-md border bg-studio-sec/85 hover:bg-studio-sec-hover text-white border-studio-pri/60 transition-colors shrink-0"
              >
                Go
              </button>
            </form>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Graphic Preview + On-Air Controls + Broadcast Styling */}
        <div className="flex flex-col min-h-0 overflow-y-auto studio-scroll p-3 space-y-2.5 bg-studio-card">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] gap-2">
              <span className="font-medium text-zinc-300 flex items-center gap-1.5 whitespace-nowrap">
                <Sparkles className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Output Preview</span>
              </span>
              <span className="font-mono-tabular text-studio-pri-hi truncate">
                {bibleState.scripture
                  ? `${bibleState.scripture.reference}${
                      bibleState.autoSplitLong && activeSplitSlides.length > 1
                        ? ` (${activeSplitIndex + 1}/${activeSplitSlides.length})`
                        : ''
                    } · ${bibleState.scripture.version}${
                      bibleState.dualVersionEnabled && bibleState.secondaryVersion
                        ? ` + ${bibleState.secondaryVersion}`
                        : ''
                    }`
                  : 'No verse selected'}
              </span>
            </div>
            <div className="relative w-full max-w-[340px] mx-auto aspect-video rounded-lg overflow-hidden border border-white/15 bg-studio-bg shadow-inner">
              <canvas
                ref={previewCanvasRef}
                width={960}
                height={540}
                className="w-full h-full block object-contain"
              />
            </div>
          </div>

          {/* Primary Live Transport Controls + FX Popover */}
          <div className="relative grid grid-cols-[auto_1fr_auto_auto_auto] gap-1.5">
            <button
              type="button"
              onClick={() => handleStepVerse(-1)}
              title="Previous Verse"
              className="px-2 py-1.5 rounded-md bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 hover:border-studio-pri/45 text-zinc-200 hover:text-white flex items-center gap-0.5 text-xs transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            <button
              type="button"
              disabled={!bibleState.scripture}
              onClick={() =>
                onChangeBibleState((prev) => ({
                  ...prev,
                  active: !prev.active,
                  fxTriggerMs: !prev.active && prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
                }))
              }
              className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-45 whitespace-nowrap ${
                bibleState.active
                  ? 'bg-rose-700/85 hover:bg-rose-600 text-white border-rose-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'bg-studio-sec/90 hover:bg-studio-sec-hover text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]'
              }`}
            >
              {bibleState.active ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <Radio className="w-3.5 h-3.5" />
                  <span>Display</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleStepVerse(1)}
              title="Next Verse"
              className="px-2 py-1.5 rounded-md bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 hover:border-studio-pri/45 text-zinc-200 hover:text-white flex items-center gap-0.5 text-xs transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setShowFxMenu((v) => !v)}
              title="Animation Effects (FX)"
              className={`px-2 py-1.5 rounded-md border flex items-center gap-1 text-xs font-medium transition-colors ${
                showFxMenu || (bibleState.fx && bibleState.fx !== 'none')
                  ? 'bg-studio-sec/85 text-white border-studio-pri/65'
                  : 'bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border-white/10 hover:border-studio-pri/45'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 text-studio-pri-hi" />
              <span>FX</span>
            </button>

            <button
              type="button"
              disabled={!bibleState.scripture}
              onClick={handleQueueCurrent}
              title="Add current scripture to service queue"
              className="px-2 py-1.5 rounded-md bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 hover:border-studio-pri/45 text-zinc-200 hover:text-white flex items-center gap-1 text-xs transition-colors disabled:opacity-45"
            >
              {isCurrentSaved ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5 text-studio-pri-hi" />
              )}
              <span>Queue</span>
            </button>

            {showFxMenu && (
              <div className="absolute right-0 top-full mt-1.5 z-30 w-72 rounded-xl bg-studio-elev border border-white/15 shadow-2xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5 text-studio-pri-hi" />
                    <span>Transition FX</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowFxMenu(false)}
                    className="p-0.5 text-zinc-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1">
                  {FX_OPTIONS.map((opt) => {
                    const active = (bibleState.fx || 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onChangeBibleState((prev) => ({
                            ...prev,
                            fx: opt.id,
                            fxTriggerMs: opt.id !== 'none' ? performance.now() : undefined,
                          }))
                        }
                        className={`px-2 py-1.5 rounded-md border text-left transition-colors ${
                          active
                            ? 'bg-studio-pri text-white border-studio-pri-hi'
                            : 'bg-studio-bg text-zinc-300 border-white/10 hover:text-white hover:border-studio-pri/50'
                        }`}
                      >
                        <div className="text-[10.5px] font-semibold leading-tight">{opt.label}</div>
                        <div className="text-[9px] opacity-75 truncate">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <div className="flex items-center justify-between text-[10.5px] text-zinc-400 mb-1">
                    <span>Duration</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {bibleState.fxDurationMs ?? 800} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={300}
                    max={4000}
                    step={50}
                    value={bibleState.fxDurationMs ?? 800}
                    onChange={(e) =>
                      onChangeBibleState((prev) => ({
                        ...prev,
                        fxDurationMs: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-studio-pri cursor-pointer"
                  />
                </div>

                <button
                  type="button"
                  disabled={!bibleState.scripture || (bibleState.fx || 'none') === 'none'}
                  onClick={() =>
                    onChangeBibleState((prev) => ({
                      ...prev,
                      fxTriggerMs: performance.now(),
                    }))
                  }
                  className="w-full py-1.5 rounded-md bg-studio-sec hover:bg-studio-pri text-white border border-studio-pri/60 text-[11px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  <Play className="w-3 h-3" />
                  <span>Preview FX</span>
                </button>
              </div>
            )}
          </div>

          {/* Broadcast Styling Options + Bible Search directly below Accent */}
          <div className="p-2.5 rounded-lg bg-studio-bg border border-white/[0.08] space-y-2.5 text-xs">
            <div className="space-y-1.5">
              <label className="block text-[11px] text-zinc-400">Display Layout</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                {LAYOUT_OPTIONS.map((opt) => {
                  const isActive = !bibleState.customTitlePresetId && bibleState.layout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangeBibleState((prev) => ({
                          ...prev,
                          layout: opt.id,
                          customTitlePresetId: null,
                          customTitleConfig: null,
                        }))
                      }
                      className={`py-1 px-1.5 rounded-md border text-[10.5px] font-medium transition-all whitespace-nowrap ${
                        isActive
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="pt-1">
                <label className="block text-[10.5px] text-zinc-400 mb-0.5">
                  Title Studio Layout
                </label>
                <select
                  value={bibleState.customTitlePresetId || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      onChangeBibleState((prev) => ({
                        ...prev,
                        customTitlePresetId: null,
                        customTitleConfig: null,
                      }));
                      return;
                    }
                    if (val.startsWith('preset:')) {
                      const id = val.slice(7);
                      const preset = graphicPresets.find((p) => p.id === id);
                      if (preset) {
                        onChangeBibleState((prev) => ({
                          ...prev,
                          customTitlePresetId: val,
                          customTitleConfig: preset.config,
                          fxTriggerMs:
                            prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
                        }));
                      }
                    } else if (val.startsWith('input:')) {
                      const id = val.slice(6);
                      const ti = titleInputs.find((i) => i.id === id);
                      if (ti?.titleConfig) {
                        onChangeBibleState((prev) => ({
                          ...prev,
                          customTitlePresetId: val,
                          customTitleConfig: ti.titleConfig!,
                          fxTriggerMs:
                            prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
                        }));
                      }
                    }
                  }}
                  className="w-full px-2 py-1 text-[11px] bg-studio-card border border-white/15 rounded-md text-white focus:outline-none focus:border-studio-pri"
                >
                  <option value="">Built-in Bible Layout</option>
                  {graphicPresets.length > 0 && (
                    <optgroup label="Saved Title Studio Presets">
                      {graphicPresets.map((p) => (
                        <option key={p.id} value={`preset:${p.id}`}>
                          Preset: {p.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {titleInputs.length > 0 && (
                    <optgroup label="Title Inputs">
                      {titleInputs.map((ti) => (
                        <option key={ti.id} value={`input:${ti.id}`}>
                          Input #{ti.number}: {ti.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {graphicPresets.length === 0 && titleInputs.length === 0 && (
                  <p className="text-[10px] text-zinc-500 mt-0.5">
                    Save a preset or title in Title Studio to select it here.
                  </p>
                )}
              </div>
            </div>

            {/* Separate Scripture & Verse/Ref Font Size Controls (S/M/L/XL + Custom px) */}
            <div className="space-y-2">
              {(() => {
                const isFS = bibleState.layout === 'full-screen';
                const scrMult =
                  bibleState.fontScale === 'sm'
                    ? 0.84
                    : bibleState.fontScale === 'lg'
                    ? 1.16
                    : bibleState.fontScale === 'xl'
                    ? 1.32
                    : 1.0;
                const verScale = bibleState.verseFontScale ?? 'md';
                const verMult =
                  verScale === 'sm' ? 0.82 : verScale === 'lg' ? 1.2 : verScale === 'xl' ? 1.4 : 1.0;
                const isSide = bibleState.layout === 'side-card';
                const defaultScrPx = Math.round((isFS ? 63 : isSide ? 33 : 29) * scrMult);
                const defaultVerPx = Math.round((isFS ? 35 : isSide ? 21 : 18) * verMult);
                const activeScrPx = bibleState.scriptureFontSizeCustom ?? defaultScrPx;
                const activeVerPx = bibleState.verseFontSizeCustom ?? defaultVerPx;

                const updateCustomScr = (next: number) =>
                  onChangeBibleState((prev) => ({
                    ...prev,
                    scriptureFontSizeCustom: Math.max(16, Math.min(140, Math.round(next))),
                  }));
                const updateCustomVer = (next: number) =>
                  onChangeBibleState((prev) => ({
                    ...prev,
                    verseFontSizeCustom: Math.max(12, Math.min(96, Math.round(next))),
                  }));

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Scripture Body Font Size */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Scripture Size</span>
                        {bibleState.scriptureFontSizeCustom && (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeBibleState((prev) => ({
                                ...prev,
                                scriptureFontSizeCustom: undefined,
                              }))
                            }
                            className="text-[10px] text-studio-pri-hi hover:text-white"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {FONT_SCALE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onChangeBibleState((prev) => ({
                                ...prev,
                                fontScale: opt.id,
                                scriptureFontSizeCustom: undefined,
                              }))
                            }
                            className={`py-1 rounded-md border text-[11px] font-semibold transition-all ${
                              !bibleState.scriptureFontSizeCustom &&
                              bibleState.fontScale === opt.id
                                ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                                : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Decrease scripture font size"
                          onClick={() => updateCustomScr(activeScrPx - 2)}
                          className="w-7 h-6 rounded border border-white/15 bg-studio-bg hover:bg-studio-sec/50 text-zinc-200 text-xs font-bold"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          aria-label="Custom scripture font size"
                          min={16}
                          max={140}
                          value={activeScrPx}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            if (Number.isFinite(val)) updateCustomScr(val);
                          }}
                          className="flex-1 min-w-0 h-6 px-1.5 rounded border border-white/15 bg-studio-bg text-center text-[11px] font-mono-tabular text-zinc-100 focus:outline-none focus:border-studio-pri"
                        />
                        <span className="text-[10px] text-zinc-500">px</span>
                        <button
                          type="button"
                          aria-label="Increase scripture font size"
                          onClick={() => updateCustomScr(activeScrPx + 2)}
                          className="w-7 h-6 rounded border border-white/15 bg-studio-bg hover:bg-studio-sec/50 text-zinc-200 text-xs font-bold"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Verse / Reference Font Size */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Verse Size</span>
                        {bibleState.verseFontSizeCustom && (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeBibleState((prev) => ({
                                ...prev,
                                verseFontSizeCustom: undefined,
                              }))
                            }
                            className="text-[10px] text-studio-pri-hi hover:text-white"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {FONT_SCALE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onChangeBibleState((prev) => ({
                                ...prev,
                                verseFontScale: opt.id,
                                verseFontSizeCustom: undefined,
                              }))
                            }
                            className={`py-1 rounded-md border text-[11px] font-semibold transition-all ${
                              !bibleState.verseFontSizeCustom && verScale === opt.id
                                ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                                : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Decrease verse font size"
                          onClick={() => updateCustomVer(activeVerPx - 2)}
                          className="w-7 h-6 rounded border border-white/15 bg-studio-bg hover:bg-studio-sec/50 text-zinc-200 text-xs font-bold"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          aria-label="Custom verse font size"
                          min={12}
                          max={96}
                          value={activeVerPx}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            if (Number.isFinite(val)) updateCustomVer(val);
                          }}
                          className="flex-1 min-w-0 h-6 px-1.5 rounded border border-white/15 bg-studio-bg text-center text-[11px] font-mono-tabular text-zinc-100 focus:outline-none focus:border-studio-pri"
                        />
                        <span className="text-[10px] text-zinc-500">px</span>
                        <button
                          type="button"
                          aria-label="Increase verse font size"
                          onClick={() => updateCustomVer(activeVerPx + 2)}
                          className="w-7 h-6 rounded border border-white/15 bg-studio-bg hover:bg-studio-sec/50 text-zinc-200 text-xs font-bold"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div>
                <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                  <span>Opacity</span>
                  <span className="font-mono-tabular text-zinc-200">
                    {Math.round(bibleState.bgOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(bibleState.bgOpacity * 100)}
                  onChange={(e) =>
                    onChangeBibleState((prev) => ({
                      ...prev,
                      bgOpacity: parseInt(e.target.value, 10) / 100,
                    }))
                  }
                  className="w-full accent-studio-pri cursor-pointer"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-zinc-400 mr-0.5">Accent</span>
                {ACCENT_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.label}
                    onClick={() =>
                      onChangeBibleState((prev) => ({ ...prev, accentColor: sw.hex }))
                    }
                    style={{ backgroundColor: sw.hex }}
                    className={`w-4 h-4 rounded-full border transition-transform ${
                      bibleState.accentColor.toLowerCase() === sw.hex.toLowerCase()
                        ? 'border-white scale-110 ring-2 ring-studio-pri/60'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <label
                  title="Show or hide verse numbers in the scripture display"
                  className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={bibleState.showVerseNumber !== false}
                    onChange={(e) =>
                      onChangeBibleState((prev) => ({
                        ...prev,
                        showVerseNumber: e.target.checked,
                      }))
                    }
                    className="rounded border-white/20 bg-zinc-900 accent-studio-pri"
                  />
                  <span>Verse #</span>
                </label>

                <label
                  title="Show or hide the accent line above scripture in Full Screen mode"
                  className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={bibleState.showFullscreenAccentLine !== false}
                    onChange={(e) =>
                      onChangeBibleState((prev) => ({
                        ...prev,
                        showFullscreenAccentLine: e.target.checked,
                      }))
                    }
                    className="rounded border-white/20 bg-zinc-900 accent-studio-pri"
                  />
                  <span>Top Line (FS)</span>
                </label>

                <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={bibleState.showVersionBadge}
                    onChange={(e) =>
                      onChangeBibleState((prev) => ({
                        ...prev,
                        showVersionBadge: e.target.checked,
                      }))
                    }
                    className="rounded border-white/20 bg-zinc-900 accent-studio-pri"
                  />
                  <span>Version ({bibleState.version})</span>
                </label>

                <label
                  title="Automatically break long scriptures across readable slides"
                  className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(bibleState.autoSplitLong)}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      const base = splitBaseScripture || bibleState.scripture;
                      if (enabled && base) {
                        const slides = splitScriptureIntoSlides(
                          base,
                          bibleState.splitMaxChars ?? 190
                        );
                        setSplitBaseScripture(slides.length > 1 ? base : null);
                        setActiveSplitIndex(0);
                        onChangeBibleState((prev) => ({
                          ...prev,
                          autoSplitLong: true,
                          scripture: slides[0] || prev.scripture,
                        }));
                      } else {
                        setSplitBaseScripture(null);
                        setActiveSplitIndex(0);
                        onChangeBibleState((prev) => ({
                          ...prev,
                          autoSplitLong: false,
                          scripture: base
                            ? { ...base, slideIndex: undefined, totalSlides: undefined }
                            : prev.scripture,
                        }));
                      }
                    }}
                    className="rounded border-white/20 bg-zinc-900 accent-studio-pri"
                  />
                  <span>
                    Auto-Split
                    {bibleState.autoSplitLong && activeSplitSlides.length > 1
                      ? ` (${activeSplitIndex + 1}/${activeSplitSlides.length})`
                      : ''}
                  </span>
                </label>
              </div>
            </div>

            {/* Dual-Version Scripture Display */}
            <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(bibleState.dualVersionEnabled)}
                    onChange={(e) => {
                      const nextOn = e.target.checked;
                      const fallbackSec =
                        availableVersionCodes.find((c) => c !== bibleState.version) || null;
                      onChangeBibleState((prev) => ({
                        ...prev,
                        dualVersionEnabled: nextOn,
                        secondaryVersion: prev.secondaryVersion || fallbackSec,
                        secondaryScripture: nextOn ? prev.secondaryScripture : null,
                      }));
                    }}
                    className="rounded border-white/20 bg-zinc-900 accent-studio-pri"
                  />
                  <span>Dual Version</span>
                </label>

                {bibleState.dualVersionEnabled && (
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Secondary Bible version"
                      value={bibleState.secondaryVersion || ''}
                      onChange={(e) =>
                        onChangeBibleState((prev) => ({
                          ...prev,
                          secondaryVersion: (e.target.value || null) as BibleVersionCode | null,
                        }))
                      }
                      className="px-2 py-0.5 text-[11px] bg-studio-card border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                    >
                      {availableVersionCodes
                        .filter((code) => code !== bibleState.version)
                        .map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      title="Decrease secondary version font size"
                      onClick={() =>
                        onChangeBibleState((prev) => ({
                          ...prev,
                          secondaryFontSizeCustom: Math.max(
                            14,
                            (prev.secondaryFontSizeCustom ?? 24) - 2
                          ),
                        }))
                      }
                      className="w-6 h-5 rounded border border-white/15 bg-studio-card hover:bg-studio-sec/50 text-zinc-200 text-[11px] font-bold"
                    >
                      −
                    </button>
                    <span className="text-[10px] font-mono-tabular text-zinc-300 w-7 text-center">
                      {bibleState.secondaryFontSizeCustom ?? 'auto'}
                    </span>
                    <button
                      type="button"
                      title="Increase secondary version font size"
                      onClick={() =>
                        onChangeBibleState((prev) => ({
                          ...prev,
                          secondaryFontSizeCustom: Math.min(
                            80,
                            (prev.secondaryFontSizeCustom ?? 24) + 2
                          ),
                        }))
                      }
                      className="w-6 h-5 rounded border border-white/15 bg-studio-card hover:bg-studio-sec/50 text-zinc-200 text-[11px] font-bold"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
              {bibleState.dualVersionEnabled && bibleState.secondaryScripture && (
                <p className="text-[10.5px] text-zinc-400 truncate">
                  2nd: <span className="text-studio-pri-hi font-semibold">{bibleState.secondaryScripture.version}</span> · {bibleState.secondaryScripture.text}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </FloatingStudioWindow>
  );
};
