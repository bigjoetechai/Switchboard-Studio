import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
  Tv,
} from 'lucide-react';
import {
  BibleDisplayState,
  BibleFontScale,
  BibleLayoutMode,
  BibleScriptureItem,
  BibleVersionCode,
} from '../types/broadcast';
import {
  BIBLE_BOOKS,
  BIBLE_VERSIONS,
  formatBibleReference,
  parseBibleReference,
} from '../data/bibleData';
import { renderBibleOverlayToContext } from '../engine/videoCompositor';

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

interface BibleStudioPanelProps {
  bibleState: BibleDisplayState;
  isBibleLiveInputOn: boolean;
  onToggleBibleLiveInput: () => void;
  onChangeBibleState: (updater: (prev: BibleDisplayState) => BibleDisplayState) => void;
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
  { id: 'lower-third', label: 'Lower 3rd' },
  { id: 'full-screen', label: 'Full Screen' },
  { id: 'upper-third', label: 'Upper 3rd' },
  { id: 'side-card', label: 'Side Card' },
];

const FONT_SCALE_OPTIONS: { id: BibleFontScale; label: string }[] = [
  { id: 'sm', label: 'S' },
  { id: 'md', label: 'M' },
  { id: 'lg', label: 'L' },
  { id: 'xl', label: 'XL' },
];

export const BibleStudioPanel: React.FC<BibleStudioPanelProps> = ({
  bibleState,
  isBibleLiveInputOn,
  onToggleBibleLiveInput,
  onChangeBibleState,
  savedScriptures,
  onSaveScripture,
  onRemoveSavedScripture,
  onShowToast,
}) => {
  const [subTab, setSubTab] = useState<'browse' | 'search' | 'queue' | 'style'>('browse');
  const [testamentFilter, setTestamentFilter] = useState<'ALL' | 'OT' | 'NT'>('ALL');
  const [bookId, setBookId] = useState<number>(bibleState.scripture?.bookId || 43);
  const [chapter, setChapter] = useState<number>(bibleState.scripture?.chapter || 3);
  const [selectedStartVerse, setSelectedStartVerse] = useState<number>(
    bibleState.scripture?.startVerse || 16
  );
  const [selectedEndVerse, setSelectedEndVerse] = useState<number>(
    bibleState.scripture?.endVerse || 16
  );

  const [chapterVerses, setChapterVerses] = useState<BibleVerseRow[]>([]);
  const [loadingChapter, setLoadingChapter] = useState<boolean>(false);
  const [chapterError, setChapterError] = useState<string>('');

  const [quickInput, setQuickInput] = useState<string>('');
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([]);
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string>('');
  const [instantLiveOnClick, setInstantLiveOnClick] = useState<boolean>(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeVerseElRef = useRef<HTMLButtonElement | null>(null);

  const currentBook = useMemo(
    () => BIBLE_BOOKS.find((b) => b.id === bookId) || BIBLE_BOOKS[42],
    [bookId]
  );

  const filteredBooks = useMemo(() => {
    if (testamentFilter === 'ALL') return BIBLE_BOOKS;
    return BIBLE_BOOKS.filter((b) => b.testament === testamentFilter);
  }, [testamentFilter]);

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

  // Fetch chapter whenever version/book/chapter changes
  useEffect(() => {
    let cancelled = false;
    setLoadingChapter(true);
    setChapterError('');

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
        setChapterVerses(verses);
        setLoadingChapter(false);

        const maxV = verses[verses.length - 1]?.verse || 1;
        const clampedStart = Math.max(1, Math.min(maxV, selectedStartVerse));
        const clampedEnd = Math.max(clampedStart, Math.min(maxV, selectedEndVerse));
        if (clampedStart !== selectedStartVerse) setSelectedStartVerse(clampedStart);
        if (clampedEnd !== selectedEndVerse) setSelectedEndVerse(clampedEnd);

        const built = buildScriptureFromSelection(
          verses,
          bookId,
          chapter,
          clampedStart,
          clampedEnd,
          bibleState.version
        );
        if (built) {
          onChangeBibleState((prev) => ({
            ...prev,
            scripture: built,
          }));
        }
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
  }, [bibleState.version, bookId, chapter]);

  useEffect(() => {
    if (subTab === 'browse' && activeVerseElRef.current) {
      activeVerseElRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [subTab, selectedStartVerse, chapterVerses.length]);

  // Render live 16:9 broadcast preview canvas when Style tab is visible
  useEffect(() => {
    if (subTab !== 'style') return;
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

    if (bibleState.scripture) {
      renderBibleOverlayToContext(ctx, w, h, bibleState, 1);
    }
  }, [subTab, bibleState]);

  const handleSelectVerse = (verseNum: number, shiftKey: boolean, forceProgram = false) => {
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
        active: forceProgram ? true : instantLiveOnClick ? true : prev.active,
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

  const handleQuickLookupOrSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickInput.trim();
    if (!trimmed) return;

    const parsed = parseBibleReference(trimmed);
    if (parsed) {
      setTestamentFilter('ALL');
      setBookId(parsed.bookId);
      setChapter(parsed.chapter);
      setSelectedStartVerse(parsed.startVerse);
      setSelectedEndVerse(parsed.endVerse);
      setSubTab('browse');
      return;
    }

    if (trimmed.length < 2) {
      setSearchError('Enter at least 2 characters to search.');
      return;
    }

    setSubTab('search');
    setSearching(true);
    setSearchError('');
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

  const handleJumpToSearchResult = (item: BibleSearchResult, goProgram: boolean) => {
    setTestamentFilter('ALL');
    setBookId(item.book);
    setChapter(item.chapter);
    setSelectedStartVerse(item.verse);
    setSelectedEndVerse(item.verse);
    setSubTab('browse');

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
      active: goProgram ? true : prev.active,
    }));
  };

  const handleQueueCurrent = () => {
    if (!bibleState.scripture) return;
    onSaveScripture(bibleState.scripture);
    onShowToast?.(
      `Queued ${bibleState.scripture.reference} (${bibleState.scripture.version})`
    );
  };

  const handleActivateSaved = (item: BibleScriptureItem, goProgram: boolean) => {
    setTestamentFilter('ALL');
    setBookId(item.bookId);
    setChapter(item.chapter);
    setSelectedStartVerse(item.startVerse);
    setSelectedEndVerse(item.endVerse);
    onChangeBibleState((prev) => ({
      ...prev,
      version: item.version,
      scripture: item,
      active: goProgram ? true : prev.active,
    }));
  };

  const isCurrentSaved = Boolean(
    bibleState.scripture && savedScriptures.some((s) => s.id === bibleState.scripture?.id)
  );

  return (
    <div className="flex flex-col h-full min-h-0 gap-2 text-xs">
      {/* Row 1: Version Selector + Live Input Icon Toggle + Direct Program Toggle */}
      <div className="shrink-0 flex items-center gap-1.5">
        <select
          aria-label="Bible Version"
          value={bibleState.version}
          onChange={(e) => {
            const nextVer = e.target.value as BibleVersionCode;
            onChangeBibleState((prev) => ({ ...prev, version: nextVer }));
          }}
          className="flex-1 min-w-0 px-2 py-1 text-[11px] font-medium bg-studio-bg border border-studio-pri/45 rounded-md text-white focus:outline-none focus:border-studio-pri-hi"
        >
          {BIBLE_VERSIONS.map((v) => (
            <option key={v.code} value={v.code}>
              {v.code} — {v.name}
            </option>
          ))}
        </select>

        {/* Live Input Toggle Icon (Auto-adds Bible Input Card without going straight to Program) */}
        <button
          type="button"
          onClick={onToggleBibleLiveInput}
          aria-pressed={isBibleLiveInputOn}
          title={
            isBibleLiveInputOn
              ? 'Turn Bible Input Off'
              : 'Auto-add Bible Input Card (without going straight to Program)'
          }
          aria-label={isBibleLiveInputOn ? 'Turn Bible Input Off' : 'Turn Bible Input On'}
          className={`p-1.5 rounded-md border flex items-center justify-center transition-all shrink-0 ${
            isBibleLiveInputOn
              ? 'bg-studio-sec-hover/90 hover:bg-[#2454B0] text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]'
              : 'bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45'
          }`}
        >
          <Radio
            className={`w-3.5 h-3.5 ${
              isBibleLiveInputOn ? 'text-emerald-400' : 'text-zinc-400'
            }`}
          />
        </button>

        {/* Direct Overlay Display on Program */}
        <button
          type="button"
          disabled={!bibleState.scripture}
          onClick={() =>
            onChangeBibleState((prev) => ({
              ...prev,
              active: !prev.active,
            }))
          }
          title={bibleState.active ? 'Hide Bible from Program' : 'Display Bible directly on Program'}
          className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 transition-all shrink-0 disabled:opacity-45 ${
            bibleState.active
              ? 'bg-rose-700/85 hover:bg-rose-600 text-white border-rose-400/60'
              : 'bg-studio-sec/85 hover:bg-studio-sec-hover text-white border-studio-pri/55'
          }`}
        >
          {bibleState.active ? (
            <>
              <EyeOff className="w-3 h-3" />
              <span>Hide</span>
            </>
          ) : (
            <>
              <Tv className="w-3 h-3" />
              <span>PGM</span>
            </>
          )}
        </button>
      </div>

      {/* Row 2: Quick Reference Jump / Keyword Search */}
      <form onSubmit={handleQuickLookupOrSearch} className="shrink-0 flex items-center gap-1">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="John 3:16, Ps 23:1-3, or keyword..."
            className="w-full pl-7 pr-2 py-1 text-[11px] bg-studio-bg border border-white/10 rounded-md text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
          />
        </div>
        <button
          type="submit"
          className="px-2.5 py-1 text-[11px] font-medium rounded-md border bg-studio-sec/80 hover:bg-studio-sec-hover/90 text-white border-studio-pri/55 transition-colors shrink-0"
        >
          Go
        </button>
      </form>

      {/* Row 3: Active Scripture Transport Bar (Prev / Ref / Next / Queue) */}
      <div className="shrink-0 flex items-center justify-between gap-1 px-1.5 py-1 rounded-md bg-studio-bg border border-white/[0.08]">
        <button
          type="button"
          onClick={() => handleStepVerse(-1)}
          title="Previous Verse"
          className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 text-zinc-200 hover:text-white flex items-center gap-0.5 text-[10.5px]"
        >
          <ChevronLeft className="w-3 h-3" />
          <span>Prev</span>
        </button>

        <span className="text-[11px] font-mono-tabular font-semibold text-studio-pri-hi truncate px-1">
          {bibleState.scripture
            ? `${bibleState.scripture.reference} · ${bibleState.scripture.version}`
            : 'Select a verse'}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleStepVerse(1)}
            title="Next Verse"
            className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 text-zinc-200 hover:text-white flex items-center gap-0.5 text-[10.5px]"
          >
            <span>Next</span>
            <ChevronRight className="w-3 h-3" />
          </button>

          <button
            type="button"
            disabled={!bibleState.scripture}
            onClick={handleQueueCurrent}
            title="Add current scripture to queue"
            className="p-1 rounded bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 text-zinc-200 hover:text-white disabled:opacity-40"
          >
            {isCurrentSaved ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <BookmarkPlus className="w-3 h-3 text-studio-pri-hi" />
            )}
          </button>
        </div>
      </div>

      {/* Row 4: Sub-Tabs (Chapter / Search / Queue / Style) */}
      <div className="shrink-0 grid grid-cols-4 gap-1 p-0.5 bg-studio-bg border border-white/[0.07] rounded-md">
        {([
          { id: 'browse', label: 'Chapter' },
          { id: 'search', label: searchResults.length ? `Find (${searchResults.length})` : 'Search' },
          { id: 'queue', label: `Queue (${savedScriptures.length})` },
          { id: 'style', label: 'Style' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`py-1 px-1 text-[10.5px] font-medium rounded border transition-all truncate ${
              subTab === t.id
                ? 'bg-studio-sec/80 text-white border-studio-pri/55'
                : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {subTab === 'browse' && (
          <>
            <div className="shrink-0 flex items-center gap-1 pb-1.5">
              <div className="flex items-center rounded bg-studio-bg border border-white/[0.08] p-0.5 text-[10px] shrink-0">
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
                    className={`px-1.5 py-0.5 rounded transition-colors ${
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
                aria-label="Bible Book"
                value={bookId}
                onChange={(e) => {
                  setBookId(parseInt(e.target.value, 10));
                  setChapter(1);
                  setSelectedStartVerse(1);
                  setSelectedEndVerse(1);
                }}
                className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                {filteredBooks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Bible Chapter"
                value={chapter}
                onChange={(e) => {
                  setChapter(parseInt(e.target.value, 10));
                  setSelectedStartVerse(1);
                  setSelectedEndVerse(1);
                }}
                className="w-14 px-1.5 py-1 text-[11px] font-mono-tabular bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri shrink-0"
              >
                {Array.from({ length: currentBook.chapters }, (_, i) => i + 1).map((ch) => (
                  <option key={ch} value={ch}>
                    Ch {ch}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto studio-scroll space-y-1 pr-0.5">
              {loadingChapter ? (
                <div className="py-10 flex flex-col items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin text-studio-pri-hi" />
                  <span>
                    Loading {currentBook.name} {chapter} ({bibleState.version})...
                  </span>
                </div>
              ) : chapterError ? (
                <div className="p-2.5 rounded-md bg-rose-950/35 border border-rose-500/30 text-[11px] text-rose-200">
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
                      title="Click to select · Shift+Click for range · Double-click to show on Program"
                      className={`w-full text-left px-2 py-1.5 rounded-md border text-[11px] leading-snug flex items-start gap-2 transition-all ${
                        isSelected
                          ? 'bg-studio-sec/65 text-white border-studio-pri/60'
                          : 'bg-studio-bg/80 text-zinc-200 border-white/[0.06] hover:bg-studio-sec/30 hover:border-studio-pri/35'
                      }`}
                    >
                      <span
                        className={`shrink-0 mt-0.5 px-1 py-0.2 rounded text-[9.5px] font-mono-tabular font-semibold ${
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

        {subTab === 'search' && (
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll space-y-1.5 pr-0.5">
            {searching ? (
              <div className="py-10 flex flex-col items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-studio-pri-hi" />
                <span>Searching {bibleState.version}...</span>
              </div>
            ) : searchError ? (
              <div className="p-2.5 rounded-md bg-rose-950/35 border border-rose-500/30 text-[11px] text-rose-200">
                {searchError}
              </div>
            ) : searchResults.length === 0 ? (
              <div className="py-10 text-center text-[11px] text-zinc-400 px-3">
                Enter a keyword above (e.g. &ldquo;shepherd&rdquo;, &ldquo;grace&rdquo;) and press
                Go.
              </div>
            ) : (
              searchResults.map((resItem, idx) => (
                <div
                  key={`${resItem.book}-${resItem.chapter}-${resItem.verse}-${idx}`}
                  className="p-2 rounded-md bg-studio-bg border border-white/[0.08] hover:border-studio-pri/45 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-semibold text-studio-pri-hi">
                      {resItem.bookName} {resItem.chapter}:{resItem.verse} ({bibleState.version})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleJumpToSearchResult(resItem, false)}
                        className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10"
                      >
                        Select
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJumpToSearchResult(resItem, true)}
                        className="px-1.5 py-0.5 text-[10px] rounded bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/55"
                      >
                        PGM
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-200 leading-snug">{resItem.text}</p>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'queue' && (
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll space-y-1.5 pr-0.5">
            {savedScriptures.length === 0 ? (
              <div className="py-10 text-center text-[11px] text-zinc-400 space-y-1">
                <Bookmark className="w-4 h-4 mx-auto text-zinc-600" />
                <p>No queued scriptures yet.</p>
                <p className="text-[10px] text-zinc-500">
                  Click the bookmark icon on any verse to queue it for your service.
                </p>
              </div>
            ) : (
              savedScriptures.map((item) => {
                const isLiveThis = bibleState.active && bibleState.scripture?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`p-2 rounded-md border space-y-1 ${
                      isLiveThis
                        ? 'bg-studio-sec/55 border-studio-pri/65'
                        : 'bg-studio-bg border-white/[0.08] hover:border-studio-pri/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10.5px] font-semibold text-studio-pri-hi flex items-center gap-1">
                        <span>{item.reference}</span>
                        <span className="px-1 rounded bg-zinc-900 border border-white/10 text-[9px] text-zinc-300">
                          {item.version}
                        </span>
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleActivateSaved(item, false)}
                          className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => handleActivateSaved(item, true)}
                          className="px-1.5 py-0.5 text-[10px] rounded bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/55"
                        >
                          {isLiveThis ? 'On Air' : 'PGM'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveSavedScripture(item.id)}
                          title="Remove from queue"
                          className="p-0.5 text-zinc-400 hover:text-rose-400 rounded"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-200 line-clamp-2 leading-snug">
                      {item.text}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        )}

        {subTab === 'style' && (
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll space-y-2.5 pr-0.5">
            {/* Compact 16:9 Live Preview */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] text-zinc-400">
                <span className="flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-studio-pri-hi" />
                  <span>Graphic Preview</span>
                </span>
                <label className="flex items-center gap-1 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={instantLiveOnClick}
                    onChange={(e) => setInstantLiveOnClick(e.target.checked)}
                    className="accent-studio-pri"
                  />
                  <span>PGM on click</span>
                </label>
              </div>
              <div className="w-full aspect-video rounded-md overflow-hidden border border-white/15 bg-studio-bg">
                <canvas
                  ref={previewCanvasRef}
                  width={640}
                  height={360}
                  className="w-full h-full block object-contain"
                />
              </div>
            </div>

            {/* Layout Presets */}
            <div>
              <label className="block text-[10.5px] text-zinc-400 mb-1">Display Layout</label>
              <div className="grid grid-cols-4 gap-1">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeBibleState((prev) => ({ ...prev, layout: opt.id }))
                    }
                    className={`py-1 px-1 rounded border text-[10px] font-medium transition-all ${
                      bibleState.layout === opt.id
                        ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                        : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Font Size + Opacity */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10.5px] text-zinc-400 mb-1">Font Size</label>
                <div className="grid grid-cols-4 gap-1">
                  {FONT_SCALE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangeBibleState((prev) => ({ ...prev, fontScale: opt.id }))
                      }
                      className={`py-1 rounded border text-[10px] font-semibold transition-all ${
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
                <div className="flex items-center justify-between text-[10.5px] text-zinc-400 mb-1">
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

            {/* Accent + Version Badge */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
              <div className="flex items-center gap-1">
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
                        ? 'border-white scale-110 ring-1 ring-studio-pri'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
              </div>

              <label className="flex items-center gap-1 text-[10.5px] text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bibleState.showVersionBadge}
                  onChange={(e) =>
                    onChangeBibleState((prev) => ({
                      ...prev,
                      showVersionBadge: e.target.checked,
                    }))
                  }
                  className="accent-studio-pri"
                />
                <span>Show Version ({bibleState.version})</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
