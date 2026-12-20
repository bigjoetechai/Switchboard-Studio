import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileUp,
  Keyboard,
  Loader2,
  Radio,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  hasDesktopBibleApi,
  importBibleFromFile,
  importBibleViaDialog,
  listBibles,
  loadBible,
  removeBible,
  type BibBible,
  type BibSummary,
  type BibVerse,
} from './bibleClient';
import {
  formatBibReference,
  parseBibReference,
  searchBibText,
  splitVerseIntoSlides,
  type BibSearchHit,
} from './bibleSearch';
import {
  DEFAULT_VERSE_GRAPHIC_STYLE,
  VerseGraphic,
  type VerseGraphicStyle,
} from './VerseGraphic';

const COPYRIGHT_ACK_KEY = 'switchboard_bib_copyright_ack_v1';
const TAKE_HOTKEY_KEY = 'switchboard_bib_take_hotkey_v1';

const FONT_FAMILIES = [
  'Inter',
  'Noto Sans',
  'Segoe UI',
  'Georgia',
  'DejaVu Sans',
];

export interface BibTakePayload {
  bibleId: string;
  bookNumber: number;
  bookTitle: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  version: string;
  reference: string;
  html: string;
  text: string;
  copyright: string;
  footnote?: string;
  slideIndex: number;
  totalSlides: number;
  style: VerseGraphicStyle;
}

interface BiblesPanelProps {
  isLiveActive: boolean;
  onTakeToProgram: (payload: BibTakePayload) => void;
  onClearProgram: () => void;
  onShowToast?: (msg: string) => void;
}

export const BiblesPanel: React.FC<BiblesPanelProps> = ({
  isLiveActive,
  onTakeToProgram,
  onClearProgram,
  onShowToast,
}) => {
  const [summaries, setSummaries] = useState<BibSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeBible, setActiveBible] = useState<BibBible | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [loadingBible, setLoadingBible] = useState<boolean>(false);
  const [importing, setImporting] = useState<boolean>(false);
  const [importProgress, setImportProgress] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [draggingOver, setDraggingOver] = useState<boolean>(false);

  const [showCopyrightNotice, setShowCopyrightNotice] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<(() => Promise<void>) | null>(null);

  const [bookNumber, setBookNumber] = useState<number>(1);
  const [chapter, setChapter] = useState<number>(1);
  const [startVerse, setStartVerse] = useState<number>(1);
  const [endVerse, setEndVerse] = useState<number>(1);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [maxCharsPerSlide, setMaxCharsPerSlide] = useState<number>(260);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchHits, setSearchHits] = useState<BibSearchHit[]>([]);
  const [showSearchResults, setShowSearchResults] = useState<boolean>(false);

  const [vgStyle, setVgStyle] = useState<VerseGraphicStyle>(DEFAULT_VERSE_GRAPHIC_STYLE);
  const [takeHotkey, setTakeHotkey] = useState<string>(() => {
    try {
      return localStorage.getItem(TAKE_HOTKEY_KEY) || 'F9';
    } catch {
      return 'F9';
    }
  });
  const [recordingHotkey, setRecordingHotkey] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshList = useCallback(async (preferId?: string) => {
    setLoadingList(true);
    try {
      const list = await listBibles();
      setSummaries(list);
      const target = preferId && list.some((s) => s.id === preferId)
        ? preferId
        : list[0]?.id || '';
      setSelectedId(target);
      if (!target) setActiveBible(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to list imported Bibles.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    if (!selectedId) {
      setActiveBible(null);
      return;
    }
    let cancelled = false;
    setLoadingBible(true);
    setErrorMsg('');
    loadBible(selectedId)
      .then((bible) => {
        if (cancelled) return;
        setActiveBible(bible);
        const firstBook = bible.books[0]?.number ?? 1;
        setBookNumber(firstBook);
        const chNums = Object.keys(bible.chapters[firstBook] || {})
          .map(Number)
          .sort((a, b) => a - b);
        setChapter(chNums[0] ?? 1);
        setStartVerse(1);
        setEndVerse(1);
        setSlideIndex(0);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load Bible.');
      })
      .finally(() => {
        if (!cancelled) setLoadingBible(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const requireCopyrightAck = (action: () => Promise<void>) => {
    let acked = false;
    try {
      acked = localStorage.getItem(COPYRIGHT_ACK_KEY) === '1';
    } catch {
      acked = false;
    }
    if (acked) {
      void action();
      return;
    }
    setPendingAction(() => action);
    setShowCopyrightNotice(true);
  };

  const confirmCopyrightAndProceed = () => {
    try {
      localStorage.setItem(COPYRIGHT_ACK_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setShowCopyrightNotice(false);
    const fn = pendingAction;
    setPendingAction(null);
    if (fn) void fn();
  };

  const runDesktopImport = async () => {
    setErrorMsg('');
    setImporting(true);
    setImportProgress('Reading and converting Bible database...');
    try {
      const result = await importBibleViaDialog();
      if (result.canceled || !result.id) return;
      onShowToast?.(`Imported "${result.summary?.meta.name || result.id}"`);
      await refreshList(result.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import Bible file.');
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const runFileImport = async (file: File) => {
    setErrorMsg('');
    setImporting(true);
    setImportProgress(`Parsing "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB)...`);
    try {
      const result = await importBibleFromFile(file);
      if (!result.id) return;
      onShowToast?.(`Imported "${result.summary?.meta.name || result.id}"`);
      await refreshList(result.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import Bible file.');
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const handleImportClick = () => {
    requireCopyrightAck(async () => {
      if (hasDesktopBibleApi()) {
        await runDesktopImport();
      } else {
        fileInputRef.current?.click();
      }
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void runFileImport(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    requireCopyrightAck(() => runFileImport(file));
  };

  const handleRemoveSelected = async () => {
    if (!selectedId) return;
    const summary = summaries.find((s) => s.id === selectedId);
    setErrorMsg('');
    try {
      await removeBible(selectedId);
      onShowToast?.(`Removed "${summary?.meta.name || selectedId}"`);
      await refreshList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove Bible.');
    }
  };

  const currentBook = useMemo(
    () => activeBible?.books.find((b) => b.number === bookNumber) || activeBible?.books[0] || null,
    [activeBible, bookNumber]
  );

  const chapterNumbers = useMemo(() => {
    if (!activeBible || !currentBook) return [];
    const chMap = activeBible.chapters[currentBook.number] || {};
    return Object.keys(chMap).map(Number).sort((a, b) => a - b);
  }, [activeBible, currentBook]);

  const verses: BibVerse[] = useMemo(() => {
    if (!activeBible || !currentBook) return [];
    return activeBible.chapters[currentBook.number]?.[chapter] || [];
  }, [activeBible, currentBook, chapter]);

  const selectedVerses = useMemo(() => {
    const lo = Math.min(startVerse, endVerse);
    const hi = Math.max(startVerse, endVerse);
    return verses.filter((v) => v.verse >= lo && v.verse <= hi);
  }, [verses, startVerse, endVerse]);

  const combinedPreview = useMemo(() => {
    if (selectedVerses.length === 0) return { html: '', text: '', footnote: '' };
    if (selectedVerses.length === 1) {
      return {
        html: selectedVerses[0].html,
        text: selectedVerses[0].text,
        footnote: selectedVerses[0].footnote || '',
      };
    }
    return {
      html: selectedVerses.map((v) => `<sup class="fn">${v.verse}</sup> ${v.html}`).join(' '),
      text: selectedVerses.map((v) => `${v.verse} ${v.text}`).join(' '),
      footnote: selectedVerses.map((v) => v.footnote).filter(Boolean).join(' · '),
    };
  }, [selectedVerses]);

  const slides = useMemo(
    () => splitVerseIntoSlides(combinedPreview.html, combinedPreview.text, maxCharsPerSlide),
    [combinedPreview.html, combinedPreview.text, maxCharsPerSlide]
  );

  const clampedSlideIdx = Math.min(Math.max(0, slideIndex), Math.max(0, slides.length - 1));
  const activeSlide = slides[clampedSlideIdx] || { html: '', text: '', index: 0, total: 1 };

  const referenceLine = useMemo(() => {
    if (!currentBook || !activeBible) return '';
    const lo = Math.min(startVerse, endVerse);
    const hi = Math.max(startVerse, endVerse);
    return formatBibReference(currentBook.title, chapter, lo, hi, activeBible.meta.shortName || selectedId);
  }, [currentBook, activeBible, chapter, startVerse, endVerse, selectedId]);

  const handleTake = useCallback(() => {
    if (!activeBible || !currentBook || !activeSlide.text) return;
    const lo = Math.min(startVerse, endVerse);
    const hi = Math.max(startVerse, endVerse);
    onTakeToProgram({
      bibleId: selectedId,
      bookNumber: currentBook.number,
      bookTitle: currentBook.title,
      chapter,
      startVerse: lo,
      endVerse: hi,
      version: activeBible.meta.shortName || selectedId,
      reference: referenceLine,
      html: activeSlide.html,
      text: activeSlide.text,
      copyright: activeBible.meta.copyright || '',
      footnote: combinedPreview.footnote || undefined,
      slideIndex: clampedSlideIdx,
      totalSlides: slides.length,
      style: vgStyle,
    });
  }, [
    activeBible,
    currentBook,
    activeSlide,
    startVerse,
    endVerse,
    selectedId,
    chapter,
    referenceLine,
    combinedPreview.footnote,
    clampedSlideIdx,
    slides.length,
    vgStyle,
    onTakeToProgram,
  ]);

  // Global Take hotkey (configurable, defaults to F9)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingHotkey) {
        e.preventDefault();
        if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
        const keyLabel = e.key.length === 1 ? e.key.toUpperCase() : e.key;
        setTakeHotkey(keyLabel);
        setRecordingHotkey(false);
        try {
          localStorage.setItem(TAKE_HOTKEY_KEY, keyLabel);
        } catch {
          // ignore
        }
        onShowToast?.(`Take hotkey set to ${keyLabel}`);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (isTyping && !/^F([1-9]|1[0-2])$/.test(takeHotkey)) return;
      if (e.key.toUpperCase() === takeHotkey.toUpperCase()) {
        e.preventDefault();
        handleTake();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [recordingHotkey, takeHotkey, handleTake, onShowToast]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBible) return;
    const q = searchQuery.trim();
    if (!q) {
      setShowSearchResults(false);
      setSearchHits([]);
      return;
    }
    const parsed = parseBibReference(q, activeBible.books);
    if (parsed) {
      setBookNumber(parsed.book.number);
      setChapter(parsed.chapter);
      setStartVerse(parsed.startVerse);
      setEndVerse(parsed.endVerse);
      setSlideIndex(0);
      setShowSearchResults(false);
      return;
    }
    const hits = searchBibText(activeBible, q, 80);
    setSearchHits(hits);
    setShowSearchResults(true);
  };

  const selectedSummary = summaries.find((s) => s.id === selectedId) || null;

  return (
    <div
      className={`flex-1 min-h-0 flex flex-col bg-studio-bg overflow-hidden relative ${
        draggingOver ? 'ring-2 ring-inset ring-studio-pri' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={handleDrop}
    >
      {/* Hidden browser file input for drag/web fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".bib,.ewb"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Top Toolbar: Import, Dropdown, Copyright, Remove */}
      <div className="shrink-0 px-3 py-2 bg-studio-card border-b border-white/[0.08] flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={importing}
          onClick={handleImportClick}
          className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-studio-sec/90 hover:bg-studio-sec-hover text-white border border-studio-pri/65 flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
          <span>Import .bib / .ewb</span>
        </button>

        <select
          aria-label="Select imported Bible"
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          disabled={summaries.length === 0}
          className="flex-1 min-w-[180px] max-w-[340px] px-2 py-1 text-[11px] bg-studio-bg border border-white/15 rounded-md text-white focus:outline-none focus:border-studio-pri disabled:opacity-50"
        >
          {summaries.length === 0 ? (
            <option value="">No .bib / .ewb Bibles imported</option>
          ) : (
            summaries.map((s) => (
              <option key={s.id} value={s.id}>
                {s.meta.name}
                {s.meta.language ? ` · ${s.meta.language}` : ''}
                {s.meta.shortName ? ` (${s.meta.shortName})` : ''}
              </option>
            ))
          )}
        </select>

        {selectedId && (
          <button
            type="button"
            onClick={() => void handleRemoveSelected()}
            title="Remove imported Bible"
            className="px-2 py-1 text-[11px] rounded-md bg-zinc-900 hover:bg-rose-600/80 border border-white/15 hover:border-rose-400/60 text-zinc-300 hover:text-white flex items-center gap-1 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remove</span>
          </button>
        )}

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-1 ml-auto min-w-[200px] max-w-[300px] flex-1">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Yohane 3:16 · 1 Mose 1:1-5 · text"
              className="w-full pl-7 pr-6 py-1 text-[11px] bg-studio-bg border border-white/15 rounded-md text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setShowSearchResults(false);
                }}
                aria-label="Clear Bible search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={!activeBible}
            className="px-2 py-1 text-[11px] rounded-md bg-zinc-800 hover:bg-studio-sec border border-white/15 text-white disabled:opacity-40"
          >
            Find
          </button>
        </form>
      </div>

      {/* Metadata / Copyright Bar */}
      {selectedSummary && (
        <div className="shrink-0 px-3 py-1 bg-studio-bg/95 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-zinc-400">
          <span className="truncate">
            <span className="text-zinc-200 font-semibold">{selectedSummary.meta.name}</span>
            {selectedSummary.meta.raw?.format === 'ewb' && ' · EWB'}
            {selectedSummary.meta.raw?.format === 'ewb' && selectedSummary.meta.protected && ' (Licensed)'}
            {selectedSummary.meta.language && ` · ${selectedSummary.meta.language}`}
            {` · ${selectedSummary.bookCount} books · ${selectedSummary.verseCount.toLocaleString()} verses`}
            {selectedSummary.meta.raw?.warnings && Number(selectedSummary.meta.raw.warnings) > 0
              ? ` · ${selectedSummary.meta.raw.warnings} warning${Number(selectedSummary.meta.raw.warnings) === 1 ? '' : 's'}`
              : ''}
          </span>
          {selectedSummary.meta.copyright && (
            <span className="text-zinc-500 truncate max-w-[55%]" title={selectedSummary.meta.copyright}>
              {selectedSummary.meta.copyright}
            </span>
          )}
        </div>
      )}

      {/* Progress / Error Banner */}
      {(importing || errorMsg) && (
        <div
          className={`shrink-0 px-3 py-1.5 text-[11px] flex items-center justify-between gap-2 border-b ${
            errorMsg
              ? 'bg-rose-950/45 border-rose-500/35 text-rose-200'
              : 'bg-studio-sec/35 border-studio-pri/35 text-studio-pri-hi'
          }`}
        >
          <span className="flex items-center gap-1.5 truncate">
            {importing && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
            <span>{errorMsg || importProgress}</span>
          </span>
          {errorMsg && (
            <button type="button" onClick={() => setErrorMsg('')} className="text-rose-200 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Empty State / Drop Zone */}
      {!loadingList && summaries.length === 0 ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="w-full max-w-md p-6 rounded-xl border border-dashed border-white/20 bg-studio-card/60 flex flex-col items-center gap-2.5">
            <BookOpen className="w-8 h-8 text-studio-pri-hi" />
            <div className="text-sm font-semibold text-white">No .bib or .ewb Bible files imported</div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              No Bibles are bundled with Switchboard. Drop a <span className="text-zinc-200">.bib</span> (Bible Show)
              or <span className="text-zinc-200">.ewb</span> (EasyWorship SQLite) file here or click{' '}
              <span className="text-zinc-200">Import .bib / .ewb</span> to add your own translation.
            </p>
            <p className="text-[10.5px] text-amber-300/90">
              You must have the right or license to use any Bible file you import.
            </p>
            <button
              type="button"
              disabled={importing}
              onClick={handleImportClick}
              className="mt-1 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-studio-sec/90 hover:bg-studio-sec-hover text-white border border-studio-pri/65 flex items-center gap-1.5"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Import .bib / .ewb File</span>
            </button>
          </div>
        </div>
      ) : (
        /* Main 2-Column Body: Books/Chapters/Verses | Live VerseGraphic Preview + Style + Take */
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08] overflow-hidden">
          {/* LEFT: Book list + Chapter grid + Verse list (or Search Hits) */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            {showSearchResults ? (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="shrink-0 px-3 py-1.5 bg-studio-card border-b border-white/[0.07] flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300 font-medium">
                    {searchHits.length} result{searchHits.length === 1 ? '' : 's'} for &ldquo;{searchQuery}&rdquo;
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSearchResults(false)}
                    className="text-studio-pri-hi hover:text-white"
                  >
                    Back to chapter
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-1">
                  {searchHits.length === 0 ? (
                    <div className="py-10 text-center text-xs text-zinc-500">
                      No matching verses found.
                    </div>
                  ) : (
                    searchHits.map((hit, i) => (
                      <button
                        key={`${hit.book.number}-${hit.chapter}-${hit.verse.verse}-${i}`}
                        type="button"
                        onClick={() => {
                          setBookNumber(hit.book.number);
                          setChapter(hit.chapter);
                          setStartVerse(hit.verse.verse);
                          setEndVerse(hit.verse.verse);
                          setSlideIndex(0);
                          setShowSearchResults(false);
                        }}
                        className="w-full text-left p-2 rounded-md bg-studio-card hover:bg-studio-sec/40 border border-white/[0.06] hover:border-studio-pri/45 transition-colors"
                      >
                        <div className="text-[10.5px] font-semibold text-studio-pri-hi mb-0.5">
                          {hit.book.title} {hit.chapter}:{hit.verse.verse}
                        </div>
                        <div className="text-[11.5px] text-zinc-200 leading-snug line-clamp-2">
                          {hit.verse.text}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : loadingBible || loadingList ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-studio-pri-hi" />
                <span>Loading Bible...</span>
              </div>
            ) : (
              <div className="flex-1 min-h-0 grid grid-cols-[128px_1fr] overflow-hidden">
                {/* Books Sidebar (from Structure table) */}
                <div className="min-h-0 overflow-y-auto studio-scroll border-r border-white/[0.07] bg-studio-card/50 p-1 space-y-0.5">
                  {activeBible?.books.map((b) => (
                    <button
                      key={b.number}
                      type="button"
                      onClick={() => {
                        setBookNumber(b.number);
                        const chs = Object.keys(activeBible.chapters[b.number] || {})
                          .map(Number)
                          .sort((x, y) => x - y);
                        setChapter(chs[0] ?? 1);
                        setStartVerse(1);
                        setEndVerse(1);
                        setSlideIndex(0);
                      }}
                      title={b.fullTitle || b.title}
                      className={`w-full text-left px-2 py-1 rounded text-[11px] truncate transition-colors ${
                        currentBook?.number === b.number
                          ? 'bg-studio-sec/85 text-white font-semibold'
                          : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {b.title}
                    </button>
                  ))}
                </div>

                {/* Chapter Grid + Verse List */}
                <div className="flex flex-col min-h-0 overflow-hidden">
                  <div className="shrink-0 p-1.5 border-b border-white/[0.07] bg-studio-card/40 max-h-[82px] overflow-y-auto studio-scroll">
                    <div className="flex flex-wrap gap-1">
                      {chapterNumbers.map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => {
                            setChapter(ch);
                            setStartVerse(1);
                            setEndVerse(1);
                            setSlideIndex(0);
                          }}
                          className={`min-w-[26px] h-[22px] px-1 rounded text-[10.5px] font-mono-tabular transition-colors ${
                            chapter === ch
                              ? 'bg-studio-pri text-white font-bold'
                              : 'bg-studio-bg text-zinc-300 border border-white/10 hover:border-studio-pri/50'
                          }`}
                        >
                          {ch}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-1">
                    {verses.map((v) => {
                      const lo = Math.min(startVerse, endVerse);
                      const hi = Math.max(startVerse, endVerse);
                      const selected = v.verse >= lo && v.verse <= hi;
                      return (
                        <div key={v.verse} className="space-y-0.5">
                          {v.title && (
                            <div className="pt-1.5 px-1 text-[10.5px] font-bold uppercase tracking-wide text-amber-300/90">
                              {v.title}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              if (e.shiftKey) {
                                setEndVerse(v.verse);
                              } else {
                                setStartVerse(v.verse);
                                setEndVerse(v.verse);
                              }
                              setSlideIndex(0);
                            }}
                            className={`w-full text-left px-2 py-1.5 rounded-md border text-[11.5px] leading-relaxed flex items-start gap-2 transition-colors ${
                              selected
                                ? 'bg-studio-sec/65 text-white border-studio-pri/65'
                                : 'bg-studio-card/75 text-zinc-200 border-white/[0.06] hover:border-studio-pri/35'
                            }`}
                          >
                            <span
                              className={`shrink-0 mt-0.5 px-1 py-0.5 rounded text-[9.5px] font-mono-tabular font-semibold ${
                                selected
                                  ? 'bg-studio-pri text-white'
                                  : 'bg-zinc-900 text-studio-pri-hi border border-white/10'
                              }`}
                            >
                              {v.verse}
                            </span>
                            <span className="flex-1 min-w-0">
                              <span
                                className="verse-graphic"
                                // Safe: sanitized exclusively by bibImporter.ts
                                dangerouslySetInnerHTML={{ __html: v.html }}
                              />
                              {v.footnote && (
                                <span className="block mt-0.5 text-[10px] italic text-zinc-400">
                                  * {v.footnote}
                                </span>
                              )}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Live Preview <VerseGraphic> + Take + Style Controls */}
          <div className="flex flex-col min-h-0 overflow-y-auto studio-scroll p-2.5 space-y-2 bg-studio-card">
            <div className="flex items-center justify-between text-[11px] gap-2">
              <span className="text-zinc-300 font-semibold truncate">Preview · {referenceLine || 'Select a verse'}</span>
              {slides.length > 1 && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={clampedSlideIdx <= 0}
                    onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                    className="p-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-200 disabled:opacity-40"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10.5px] font-mono-tabular text-studio-pri-hi">
                    {clampedSlideIdx + 1}/{slides.length}
                  </span>
                  <button
                    type="button"
                    disabled={clampedSlideIdx >= slides.length - 1}
                    onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                    className="p-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-200 disabled:opacity-40"
                    aria-label="Next slide"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-white/15 bg-gradient-to-br from-slate-900 via-zinc-900 to-slate-950">
              {activeSlide.text ? (
                <VerseGraphic
                  html={activeSlide.html}
                  text={activeSlide.text}
                  reference={referenceLine}
                  copyright={activeBible?.meta.copyright}
                  slideIndex={clampedSlideIdx}
                  totalSlides={slides.length}
                  style={vgStyle}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500">
                  Select a verse to preview
                </div>
              )}
            </div>

            {/* Take / Hide + Hotkey Config */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!activeSlide.text}
                onClick={handleTake}
                className="flex-1 py-1.5 px-3 rounded-md bg-studio-sec/95 hover:bg-studio-sec-hover border border-studio-pri/70 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Take to Program ({takeHotkey})</span>
              </button>
              <button
                type="button"
                onClick={onClearProgram}
                disabled={!isLiveActive}
                title="Clear Bible graphic from Program"
                className="px-2.5 py-1.5 rounded-md bg-zinc-900 hover:bg-rose-700/80 border border-white/15 text-zinc-200 hover:text-white text-xs flex items-center gap-1 disabled:opacity-40"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Hide</span>
              </button>
              <button
                type="button"
                onClick={() => setRecordingHotkey(true)}
                title="Click then press a key to set the Take hotkey"
                className={`px-2 py-1.5 rounded-md border text-[11px] flex items-center gap-1 ${
                  recordingHotkey
                    ? 'bg-amber-600/30 border-amber-400 text-amber-200'
                    : 'bg-zinc-900 border-white/15 text-zinc-300 hover:text-white'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>{recordingHotkey ? 'Press key...' : takeHotkey}</span>
              </button>
            </div>

            {/* Graphic Style Controls */}
            <div className="p-2 rounded-lg bg-studio-bg border border-white/[0.08] space-y-2 text-[11px]">
              <div className="grid grid-cols-2 gap-1.5">
                {(['lower-third', 'full-screen'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setVgStyle((s) => ({ ...s, layout: mode }))}
                    className={`py-1 rounded border font-medium transition-colors ${
                      vgStyle.layout === mode
                        ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                        : 'bg-studio-card text-zinc-300 border-white/10 hover:text-white'
                    }`}
                  >
                    {mode === 'full-screen' ? 'Full Screen' : 'Lower Third'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5 text-zinc-400">
                  <span>Font</span>
                  <select
                    value={vgStyle.fontFamily}
                    onChange={(e) => setVgStyle((s) => ({ ...s, fontFamily: e.target.value }))}
                    className="w-full px-1.5 py-1 bg-studio-card border border-white/15 rounded text-white text-[11px]"
                  >
                    {FONT_FAMILIES.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-0.5 text-zinc-400">
                  <div className="flex justify-between">
                    <span>Size</span>
                    <span className="font-mono-tabular text-zinc-200">{vgStyle.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={30}
                    value={vgStyle.fontSize}
                    onChange={(e) => setVgStyle((s) => ({ ...s, fontSize: Number(e.target.value) }))}
                    className="w-full accent-studio-pri"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-0.5 text-zinc-400">
                  <span>Text</span>
                  <input
                    type="color"
                    value={vgStyle.textColor}
                    onChange={(e) => setVgStyle((s) => ({ ...s, textColor: e.target.value }))}
                    className="w-full h-6 rounded bg-transparent border border-white/15 cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5 text-zinc-400">
                  <span>Box</span>
                  <input
                    type="color"
                    value={vgStyle.bgColor}
                    onChange={(e) => setVgStyle((s) => ({ ...s, bgColor: e.target.value }))}
                    className="w-full h-6 rounded bg-transparent border border-white/15 cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5 text-zinc-400">
                  <span>Accent</span>
                  <input
                    type="color"
                    value={vgStyle.accentColor}
                    onChange={(e) => setVgStyle((s) => ({ ...s, accentColor: e.target.value }))}
                    className="w-full h-6 rounded bg-transparent border border-white/15 cursor-pointer"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5 text-zinc-400">
                  <div className="flex justify-between">
                    <span>Opacity</span>
                    <span className="font-mono-tabular text-zinc-200">{Math.round(vgStyle.bgOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(vgStyle.bgOpacity * 100)}
                    onChange={(e) => setVgStyle((s) => ({ ...s, bgOpacity: Number(e.target.value) / 100 }))}
                    className="w-full accent-studio-pri"
                  />
                </label>

                <label className="space-y-0.5 text-zinc-400">
                  <div className="flex justify-between">
                    <span>Slide Split</span>
                    <span className="font-mono-tabular text-zinc-200">{maxCharsPerSlide} ch</span>
                  </div>
                  <input
                    type="range"
                    min={120}
                    max={500}
                    step={20}
                    value={maxCharsPerSlide}
                    onChange={(e) => {
                      setMaxCharsPerSlide(Number(e.target.value));
                      setSlideIndex(0);
                    }}
                    className="w-full accent-studio-pri"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={vgStyle.autoShrink}
                    onChange={(e) => setVgStyle((s) => ({ ...s, autoShrink: e.target.checked }))}
                    className="rounded accent-studio-pri"
                  />
                  <span>Auto-shrink</span>
                </label>
                <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={vgStyle.showCopyright}
                    onChange={(e) => setVgStyle((s) => ({ ...s, showCopyright: e.target.checked }))}
                    className="rounded accent-studio-pri"
                  />
                  <span>Show copyright</span>
                </label>
                <label className="flex items-center gap-1 text-zinc-400">
                  <span>Fade</span>
                  <input
                    type="number"
                    min={0}
                    max={1500}
                    step={50}
                    value={vgStyle.fadeMs}
                    onChange={(e) => setVgStyle((s) => ({ ...s, fadeMs: Math.max(0, Number(e.target.value) || 0) }))}
                    className="w-14 px-1 py-0.5 rounded bg-studio-card border border-white/15 text-white text-[10.5px] font-mono-tabular"
                  />
                  <span>ms</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drag-over overlay */}
      {draggingOver && (
        <div className="absolute inset-0 bg-studio-bg/85 backdrop-blur-xs flex items-center justify-center z-20 pointer-events-none">
          <div className="px-6 py-4 rounded-xl border-2 border-dashed border-studio-pri text-sm font-semibold text-white">
            Drop your .bib or .ewb file to import
          </div>
        </div>
      )}

      {/* First-import Copyright Acknowledgment Modal */}
      {showCopyrightNotice && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4 z-30">
          <div className="max-w-md w-full rounded-xl bg-studio-card border border-white/15 p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-semibold text-white">Copyright Notice</h3>
            <p className="text-xs text-zinc-300 leading-relaxed">
              No Bibles are bundled with Switchboard. Before importing a <span className="text-white">.bib</span> or{' '}
              <span className="text-white">.ewb</span> file, please confirm that you have the legal right or license to use
              and display this translation.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowCopyrightNotice(false);
                  setPendingAction(null);
                }}
                className="px-3 py-1.5 text-xs rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmCopyrightAndProceed}
                className="px-3 py-1.5 text-xs font-semibold rounded-md bg-studio-sec hover:bg-studio-sec-hover text-white border border-studio-pri/65"
              >
                I understand, continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
