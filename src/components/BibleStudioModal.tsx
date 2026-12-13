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
  KeyRound,
  Code2,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  BibleDisplayState,
  BibleFontScale,
  BibleLayoutMode,
  BibleScriptureItem,
  BibleVersionCode,
  ImportedBibleVersion,
} from '../types/broadcast';
import {
  BIBLE_BOOKS,
  BIBLE_VERSIONS,
  DEFAULT_PINNED_BIBLE_VERSIONS,
  MAX_PINNED_BIBLE_VERSIONS,
  formatBibleReference,
  parseBibleReference,
} from '../data/bibleData';
import { renderBibleOverlayToContext } from '../engine/videoCompositor';
import {
  BibleCipherMode,
  BibleFileDiagnostics,
  BibleImportError,
  importBibleFile,
} from '../utils/bibleImporter';
import { FloatingStudioWindow } from './FloatingStudioWindow';

const PINNED_BIBLES_STORAGE_KEY = 'switchboard_bible_pinned_v1';
const REMOVED_BIBLES_STORAGE_KEY = 'switchboard_bible_removed_v1';

interface BibleVerseRow {
  verse: number;
  text: string;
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

const CIPHER_MODE_OPTIONS: { id: BibleCipherMode; label: string }[] = [
  { id: 'auto', label: 'Auto-Detect (ZIP / Zlib / XOR / AES / SQLite)' },
  { id: 'aes-256-cbc', label: 'AES-256-CBC (OpenSSL / Raw Key)' },
  { id: 'aes-128-cbc', label: 'AES-128-CBC (OpenSSL / Raw Key)' },
  { id: 'rc4', label: 'RC4 Stream Cipher' },
  { id: 'xor', label: 'Repeating-Key XOR (Text or 0x Hex)' },
  { id: 'zlib-scan', label: 'Embedded Zlib Stream Carver' },
];

const DECRYPT_SCRIPT_PRESETS: { label: string; code: string }[] = [
  { label: 'XOR 0x5A', code: 'bytes.map((b) => b ^ 0x5a)' },
  { label: 'Bitwise NOT', code: 'bytes.map((b) => (~b) & 0xff)' },
  { label: 'Skip 64B Header', code: 'bytes.subarray(64)' },
  { label: 'Shift -1', code: 'bytes.map((b) => (b - 1) & 0xff)' },
];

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
  onShowToast,
}) => {
  const [leftTab, setLeftTab] = useState<'browse' | 'search' | 'queue'>('browse');
  const [testamentFilter, setTestamentFilter] = useState<'ALL' | 'OT' | 'NT'>('ALL');
  const [bookId, setBookId] = useState<number>(bibleState.scripture?.bookId || 43);
  const [chapter, setChapter] = useState<number>(bibleState.scripture?.chapter || 3);
  const [selectedStartVerse, setSelectedStartVerse] = useState<number>(
    bibleState.scripture?.startVerse || 16
  );
  const [selectedEndVerse, setSelectedEndVerse] = useState<number>(
    bibleState.scripture?.endVerse || 16
  );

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

  // .bib Decrypt & Custom Script Tool state
  const [decryptPanelOpen, setDecryptPanelOpen] = useState<boolean>(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [decryptPassphrase, setDecryptPassphrase] = useState<string>('');
  const [decryptCipher, setDecryptCipher] = useState<BibleCipherMode>('auto');
  const [decryptCustomScript, setDecryptCustomScript] = useState<string>('');
  const [decryptDiagnostics, setDecryptDiagnostics] = useState<BibleFileDiagnostics | null>(null);
  const [decryptError, setDecryptError] = useState<string>('');

  const [quickInput, setQuickInput] = useState<string>('');
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([]);
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string>('');
  const [instantLiveOnClick, setInstantLiveOnClick] = useState<boolean>(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeVerseElRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const decryptFileInputRef = useRef<HTMLInputElement | null>(null);

  const visibleBuiltinVersions = useMemo(
    () => BIBLE_VERSIONS.filter((v) => !removedBuiltinCodes.includes(v.code)),
    [removedBuiltinCodes]
  );

  const availableVersionCodes = useMemo<BibleVersionCode[]>(
    () => [
      ...importedBibles.map((b) => b.code),
      ...visibleBuiltinVersions.map((v) => v.code),
    ],
    [importedBibles, visibleBuiltinVersions]
  );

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
    if (!open) return;
    if (
      availableVersionCodes.length > 0 &&
      !availableVersionCodes.includes(bibleState.version)
    ) {
      onChangeBibleState((prev) => ({
        ...prev,
        version: availableVersionCodes[0],
      }));
    }
  }, [open, availableVersionCodes, bibleState.version, onChangeBibleState]);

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

  const liveParsedPreview = useMemo(() => {
    if (!quickInput.trim()) return null;
    const parsed = parseBibleReference(quickInput, {
      currentBookId: bookId,
      currentChapter: chapter,
      availableVersions: availableVersionCodes,
    });
    if (!parsed) return null;
    const bookInfo = BIBLE_BOOKS.find((b) => b.id === parsed.bookId);
    if (!bookInfo) return null;
    return {
      ...parsed,
      label: formatBibleReference(
        bookInfo.name,
        parsed.chapter,
        parsed.startVerse,
        parsed.endVerse
      ),
    };
  }, [quickInput, bookId, chapter, availableVersionCodes]);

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
    if (imported) return `${imported.code} — ${imported.name} (Imported)`;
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
      const joinedText =
        slice.length === 1
          ? slice[0].text
          : slice.map((v) => `${v.verse} ${v.text}`).join(' ');

      return {
        id: `${ver}-${bId}-${ch}-${clampedStart}-${clampedEnd}`,
        bookId: bId,
        bookName: bookInfo.name,
        chapter: ch,
        startVerse: clampedStart,
        endVerse: clampedEnd,
        version: ver,
        reference: formatBibleReference(bookInfo.name, ch, clampedStart, clampedEnd),
        text: joinedText,
      };
    },
    [currentBook]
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
          `${currentBook.name} ${chapter} was not found in imported Bible "${activeImportedBible.name}".`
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

  // Live 16:9 broadcast output preview canvas
  useEffect(() => {
    if (!open || minimized) return;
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
      renderBibleOverlayToContext(ctx, w, h, bibleState, 1);
    }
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

      setDecryptPanelOpen(false);
      setPendingFile(null);
      setDecryptError('');
      setDecryptDiagnostics(null);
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
    setDecryptError('');
    try {
      const imported = await importBibleFile(file);
      applyImportedBible(imported);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : `Failed to import "${file.name}"`;
      setPendingFile(file);
      setDecryptError(message);
      setDecryptDiagnostics(err instanceof BibleImportError ? err.diagnostics || null : null);
      setDecryptPanelOpen(true);
      onShowToast?.(`"${file.name}" needs decryption — Decrypt & Script tool opened`);
    } finally {
      setImportingFile(false);
    }
  };

  const handlePickDecryptFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPendingFile(file);
    setDecryptError('');
    setDecryptDiagnostics(null);
  };

  const handleRunDecryptImport = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!pendingFile) {
      decryptFileInputRef.current?.click();
      return;
    }

    setImportingFile(true);
    setDecryptError('');
    try {
      const imported = await importBibleFile(pendingFile, {
        passphrase: decryptPassphrase,
        cipherMode: decryptCipher,
        customScript: decryptCustomScript,
      });
      applyImportedBible(imported);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : `Failed to decrypt "${pendingFile.name}"`;
      setDecryptError(message);
      if (err instanceof BibleImportError && err.diagnostics) {
        setDecryptDiagnostics(err.diagnostics);
      }
      onShowToast?.(message);
    } finally {
      setImportingFile(false);
    }
  };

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
      onChangeBibleState((prev) => ({
        ...prev,
        scripture: built,
        active: forceLive ? true : instantLiveOnClick ? true : prev.active,
      }));
    }
  };

  const handleStepVerse = (delta: -1 | 1) => {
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

    // Offline multi-word tokenized search inside imported Bible if selected
    if (activeImportedBible) {
      const needle = trimmed.toLowerCase();
      const tokens = needle
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter(Boolean);
      const exactMatches: BibleSearchResult[] = [];
      const tokenMatches: BibleSearchResult[] = [];
      for (const bKey of Object.keys(activeImportedBible.books)) {
        const bNum = Number(bKey);
        const bName = BIBLE_BOOKS.find((b) => b.id === bNum)?.name || `Book ${bNum}`;
        const chMap = activeImportedBible.books[bNum];
        for (const cKey of Object.keys(chMap)) {
          const cNum = Number(cKey);
          for (const v of chMap[cNum]) {
            const hay = v.text.toLowerCase();
            if (hay.includes(needle)) {
              exactMatches.push({
                book: bNum,
                bookName: bName,
                chapter: cNum,
                verse: v.verse,
                text: v.text,
              });
            } else if (tokens.length > 1 && tokens.every((tk) => hay.includes(tk))) {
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
          {/* Hidden Bible File Importers */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".bib,.ewb,.xml,.osis,.usfx,.json,.txt,.db,.sqlite,.bblx,.bbli,.ont,.vpc,.zip"
            onChange={handleImportFiles}
            className="hidden"
          />
          <input
            ref={decryptFileInputRef}
            type="file"
            accept=".bib,.ewb,.xml,.osis,.usfx,.json,.txt,.db,.sqlite,.bblx,.bbli,.ont,.vpc,.zip"
            onChange={handlePickDecryptFile}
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
                      {ib.code} — {ib.name} (Imported)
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

          {/* .bib Decrypt & Script Tool Toggle */}
          <button
            type="button"
            onClick={() => setDecryptPanelOpen((prev) => !prev)}
            aria-pressed={decryptPanelOpen}
            title="Decrypt encrypted or custom .bib files using ciphers or byte scripts"
            className={`px-2 py-1 text-[11px] font-medium rounded-md border flex items-center gap-1 transition-colors whitespace-nowrap ${
              decryptPanelOpen
                ? 'bg-studio-sec/90 text-white border-studio-pri/70'
                : 'bg-zinc-900/90 hover:bg-studio-sec/75 text-zinc-200 hover:text-white border-white/15 hover:border-studio-pri/55'
            }`}
          >
            <KeyRound className="w-3 h-3 text-studio-pri-hi" />
            <span>Decrypt</span>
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

          {pinnedVersions.map((verCode) => {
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

      {/* Inline .bib Decrypt & Custom Script Tool */}
      {decryptPanelOpen && (
        <form
          onSubmit={handleRunDecryptImport}
          className="shrink-0 px-3 py-2.5 bg-[#080B12] border-b border-studio-pri/35 space-y-2 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <KeyRound className="w-3.5 h-3.5 text-studio-pri-hi shrink-0" />
              <span className="font-semibold text-white">
                .bib Decryptor &amp; Script Engine
              </span>
              {pendingFile ? (
                <span className="px-1.5 py-0.5 rounded bg-studio-sec/70 border border-studio-pri/45 text-[10.5px] font-mono-tabular text-studio-pri-hi truncate max-w-[240px]">
                  {pendingFile.name} ({(pendingFile.size / 1024).toFixed(1)} KB)
                </span>
              ) : (
                <span className="text-[11px] text-zinc-400">
                  Select an encrypted or proprietary .bib file
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => decryptFileInputRef.current?.click()}
                className="px-2 py-1 text-[11px] font-medium rounded-md border border-white/15 bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white transition-colors"
              >
                {pendingFile ? 'Change File' : 'Choose .bib File'}
              </button>
              <button
                type="button"
                onClick={() => setDecryptPanelOpen(false)}
                aria-label="Close decryptor panel"
                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {decryptError && (
            <div className="px-2.5 py-1.5 rounded-md bg-rose-950/45 border border-rose-500/35 text-[11px] text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{decryptError}</span>
            </div>
          )}

          {decryptDiagnostics && (
            <div className="px-2.5 py-1.5 rounded-md bg-studio-card border border-white/10 text-[10.5px] text-zinc-300 grid grid-cols-1 sm:grid-cols-3 gap-x-3 gap-y-1 font-mono-tabular">
              <div className="truncate">
                <span className="text-zinc-500">Detected: </span>
                <span className="text-studio-pri-hi">{decryptDiagnostics.detectedType}</span>
              </div>
              <div className="truncate">
                <span className="text-zinc-500">Entropy: </span>
                <span className="text-zinc-200">{decryptDiagnostics.entropy.toFixed(2)} / 8.00</span>
              </div>
              <div className="truncate" title={decryptDiagnostics.headerHex}>
                <span className="text-zinc-500">Header: </span>
                <span className="text-zinc-300">{decryptDiagnostics.headerHex.slice(0, 35)}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <div>
              <label className="block text-[10.5px] text-zinc-400 mb-1">
                Decryption Cipher / Unpacker
              </label>
              <select
                value={decryptCipher}
                onChange={(e) => setDecryptCipher(e.target.value as BibleCipherMode)}
                className="w-full px-2 py-1.5 text-[11px] bg-[#06080C] border border-white/15 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                {CIPHER_MODE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] text-zinc-400 mb-1">
                Key / Passphrase (optional, text or 0x... hex)
              </label>
              <input
                type="text"
                value={decryptPassphrase}
                onChange={(e) => setDecryptPassphrase(e.target.value)}
                placeholder="Enter passphrase or 0xA53C..."
                className="w-full px-2.5 py-1.5 text-[11px] bg-[#06080C] border border-white/15 rounded-md text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
              />
            </div>

            <button
              type="submit"
              disabled={importingFile}
              className="px-3 py-1.5 text-[11px] font-semibold rounded-md border bg-studio-sec hover:bg-studio-sec-hover text-white border-studio-pri/70 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {importingFile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <KeyRound className="w-3.5 h-3.5" />
              )}
              <span>{pendingFile ? 'Decrypt & Import' : 'Pick .bib & Decrypt'}</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[10.5px] text-zinc-400 flex items-center gap-1">
                <Code2 className="w-3 h-3 text-studio-pri-hi" />
                <span>Custom Byte Script (optional JS transforming Uint8Array `bytes`)</span>
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {DECRYPT_SCRIPT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDecryptCustomScript(preset.code)}
                    className="px-1.5 py-0.5 text-[10px] rounded border border-white/10 bg-studio-card hover:bg-studio-sec/60 hover:border-studio-pri/50 text-zinc-300 hover:text-white transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
                {decryptCustomScript && (
                  <button
                    type="button"
                    onClick={() => setDecryptCustomScript('')}
                    className="px-1.5 py-0.5 text-[10px] rounded border border-white/10 bg-zinc-900 hover:bg-rose-900/50 text-zinc-400 hover:text-white transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <textarea
              rows={2}
              value={decryptCustomScript}
              onChange={(e) => setDecryptCustomScript(e.target.value)}
              placeholder="Example: bytes.map((b, i) => b ^ (0x5a + (i % 16)))"
              spellCheck={false}
              className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-[#06080C] border border-white/15 rounded-md text-studio-pri-hi placeholder:text-zinc-600 focus:outline-none focus:border-studio-pri resize-y"
            />
          </div>
        </form>
      )}

      {/* Main 2-Column Responsive Body */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1.12fr_1fr] divide-y md:divide-y-0 md:divide-x divide-white/[0.08] overflow-hidden">
        {/* LEFT COLUMN: Browse / Search / Queue */}
        <div className="flex flex-col min-h-0 overflow-hidden bg-studio-bg">
          {/* Mode Tabs */}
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
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-all whitespace-nowrap ${
                    leftTab === t.id
                      ? 'bg-studio-sec/80 text-white border-studio-pri/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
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
                      {b.name}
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
                      Loading {currentBook.name} {chapter} ({bibleState.version})...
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
                  &ldquo;1:2-6&rdquo;) in the Bible Search bar below Accent.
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
        </div>

        {/* RIGHT COLUMN: Live Graphic Preview + On-Air Controls + Broadcast Styling + Bible Search */}
        <div className="flex flex-col min-h-0 overflow-y-auto studio-scroll p-3 space-y-2.5 bg-studio-card">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] gap-2">
              <span className="font-medium text-zinc-300 flex items-center gap-1.5 whitespace-nowrap">
                <Sparkles className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Output Preview</span>
              </span>
              <span className="font-mono-tabular text-studio-pri-hi truncate">
                {bibleState.scripture
                  ? `${bibleState.scripture.reference} · ${bibleState.scripture.version}`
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

          {/* Primary Live Transport Controls */}
          <div className="grid grid-cols-[auto_1fr_auto_auto] gap-1.5">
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
          </div>

          {/* Broadcast Styling Options + Bible Search directly below Accent */}
          <div className="p-2.5 rounded-lg bg-studio-bg border border-white/[0.08] space-y-2.5 text-xs">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Display Layout</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeBibleState((prev) => ({ ...prev, layout: opt.id }))
                    }
                    className={`py-1 px-1.5 rounded-md border text-[10.5px] font-medium transition-all whitespace-nowrap ${
                      bibleState.layout === opt.id
                        ? 'bg-studio-sec/85 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                        : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Font Size</label>
                <div className="grid grid-cols-4 gap-1">
                  {FONT_SCALE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangeBibleState((prev) => ({ ...prev, fontScale: opt.id }))
                      }
                      className={`py-1 rounded-md border text-[11px] font-semibold transition-all ${
                        bibleState.fontScale === opt.id
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                          : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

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
            </div>

            {/* Bible Search & Quick Reference Bar (Moved to Bottom of Accent) */}
            <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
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
        </div>
      </div>
    </FloatingStudioWindow>
  );
};
