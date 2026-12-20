import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Music,
  Upload,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  Radio,
  EyeOff,
  BookmarkPlus,
  Bookmark,
  Trash2,
  Pencil,
  Loader2,
  Check,
  Sparkles,
  Save,
  X,
  Wand2,
  Play,
} from 'lucide-react';
import {
  BibleFontScale,
  BibleFxType,
  BroadcastInput,
  SavedGraphicPreset,
  SongItem,
  SongsDisplayState,
  SongsLayoutMode,
  SongsLineMode,
} from '../types/broadcast';
import { breakSongSlides, slidesToRawLyrics, splitLyricsIntoSlides } from '../data/songsData';
import { renderSongsOverlayToContext } from '../engine/videoCompositor';
import { importSongFiles } from '../utils/songImporter';
import { FloatingStudioWindow } from './FloatingStudioWindow';

interface SongsStudioWindowProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
  onFocus: () => void;
  zIndex: number;
  isFocused: boolean;
  songs: SongItem[];
  onAddSongs: (items: SongItem[]) => void;
  onUpdateSong: (song: SongItem) => void;
  onDeleteSong: (id: string) => void;
  queuedSongIds: string[];
  onQueueSong: (id: string) => void;
  onRemoveQueuedSong: (id: string) => void;
  songsState: SongsDisplayState;
  onChangeSongsState: (updater: (prev: SongsDisplayState) => SongsDisplayState) => void;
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

const LAYOUT_OPTIONS: { id: SongsLayoutMode; label: string }[] = [
  { id: 'lower-third', label: 'Lower Third' },
  { id: 'full-screen', label: 'Full Screen' },
  { id: 'upper-third', label: 'Upper Third' },
  { id: 'center-band', label: 'Center Band' },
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

function normalizeSearchText(str: string): string {
  return str
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandSectionShorthand(token: string): string {
  const m = /^v(\d+)$/i.exec(token);
  if (m) return `verse ${m[1]}`;
  const c = /^c(\d*)$/i.exec(token);
  if (c) return c[1] ? `chorus ${c[1]}` : 'chorus';
  const b = /^b(\d*)$/i.exec(token);
  if (b) return b[1] ? `bridge ${b[1]}` : 'bridge';
  return token;
}

function getTitleInitials(title: string): string {
  return normalizeSearchText(title)
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('');
}

function scoreSongMatch(song: SongItem, rawQuery: string): { score: number; matchedSlideIdx: number } {
  const trimmed = rawQuery.trim();
  if (!trimmed) return { score: 1, matchedSlideIdx: 0 };

  const rawTokens = trimmed.split(/\s+/).filter(Boolean);
  const normTitle = normalizeSearchText(song.title);
  const normAuthor = normalizeSearchText(song.author || '');
  const normSource = normalizeSearchText(song.source || '');
  const normCcli = normalizeSearchText(song.ccli || '');
  const initials = getTitleInitials(song.title);
  const slideEntries = song.slides.map((sl, idx) => ({
    idx,
    label: normalizeSearchText(sl.label),
    text: normalizeSearchText(sl.lines.join(' ')),
  }));
  const allLyrics = slideEntries.map((s) => `${s.label} ${s.text}`).join(' ');
  const combinedHaystack = `${normTitle} ${normAuthor} ${normSource} ${normCcli} ${allLyrics}`;

  let totalScore = 0;
  let matchedSlideIdx = 0;
  let foundSlideMatch = false;

  const fullNormalized = normalizeSearchText(trimmed);
  if (fullNormalized && normTitle === fullNormalized) totalScore += 120;
  else if (fullNormalized && normTitle.startsWith(fullNormalized)) totalScore += 80;
  else if (fullNormalized && initials === fullNormalized && fullNormalized.length >= 2) totalScore += 75;
  else if (fullNormalized && normTitle.includes(fullNormalized)) totalScore += 60;
  else if (fullNormalized && allLyrics.includes(fullNormalized)) totalScore += 35;

  for (const rawTok of rawTokens) {
    const colonIdx = rawTok.indexOf(':');
    if (colonIdx > 0) {
      const prefix = rawTok.slice(0, colonIdx).toLowerCase();
      const val = normalizeSearchText(rawTok.slice(colonIdx + 1));
      if (!val) continue;

      if (prefix === 'author' || prefix === 'by' || prefix === 'artist') {
        if (!normAuthor.includes(val)) return { score: 0, matchedSlideIdx: 0 };
        totalScore += 30;
        continue;
      }
      if (prefix === 'title' || prefix === 'song') {
        if (!normTitle.includes(val)) return { score: 0, matchedSlideIdx: 0 };
        totalScore += 40;
        continue;
      }
      if (prefix === 'source' || prefix === 'db' || prefix === 'file') {
        if (!normSource.includes(val)) return { score: 0, matchedSlideIdx: 0 };
        totalScore += 25;
        continue;
      }
      if (prefix === 'ccli') {
        if (!normCcli.includes(val)) return { score: 0, matchedSlideIdx: 0 };
        totalScore += 35;
        continue;
      }
      if (prefix === 'section' || prefix === 'slide' || prefix === 'part') {
        const expanded = expandSectionShorthand(val);
        const found = slideEntries.find((s) => s.label.includes(expanded));
        if (!found) return { score: 0, matchedSlideIdx: 0 };
        if (!foundSlideMatch) {
          matchedSlideIdx = found.idx;
          foundSlideMatch = true;
        }
        totalScore += 25;
        continue;
      }
    }

    const normTok = normalizeSearchText(rawTok);
    if (!normTok) continue;
    const expandedTok = expandSectionShorthand(normTok);

    const inTitle = normTitle.includes(normTok) || (normTok.length >= 2 && initials.startsWith(normTok));
    const inAuthor = normAuthor.includes(normTok);
    const inSource = normSource.includes(normTok);
    const inCcli = normCcli.includes(normTok);
    const slideMatch = slideEntries.find(
      (s) => s.label.includes(expandedTok) || s.text.includes(normTok)
    );

    if (!inTitle && !inAuthor && !inSource && !inCcli && !slideMatch && !combinedHaystack.includes(normTok)) {
      return { score: 0, matchedSlideIdx: 0 };
    }

    if (inTitle) totalScore += 25;
    if (inAuthor) totalScore += 18;
    if (inSource || inCcli) totalScore += 12;
    if (slideMatch) {
      totalScore += 14;
      if (!foundSlideMatch) {
        matchedSlideIdx = slideMatch.idx;
        foundSlideMatch = true;
      }
    }
  }

  return { score: Math.max(1, totalScore), matchedSlideIdx };
}

export const SongsStudioWindow: React.FC<SongsStudioWindowProps> = ({
  open,
  minimized,
  onMinimize,
  onClose,
  onFocus,
  zIndex,
  isFocused,
  songs,
  onAddSongs,
  onUpdateSong,
  onDeleteSong,
  queuedSongIds,
  onQueueSong,
  onRemoveQueuedSong,
  songsState,
  onChangeSongsState,
  graphicPresets = [],
  titleInputs = [],
  onShowToast,
}) => {
  const [leftTab, setLeftTab] = useState<'library' | 'queue'>('library');
  const [query, setQuery] = useState('');
  const [selectedSongId, setSelectedSongId] = useState<string>(
    songsState.songId || songs[0]?.id || ''
  );
  const [instantLiveOnClick, setInstantLiveOnClick] = useState(false);
  const [importing, setImporting] = useState(false);
  const [showFxMenu, setShowFxMenu] = useState(false);

  // Add / Edit song inline composer
  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftAuthor, setDraftAuthor] = useState('');
  const [draftLyrics, setDraftLyrics] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const selectedSong = useMemo(
    () => songs.find((s) => s.id === selectedSongId) || songs[0] || null,
    [songs, selectedSongId]
  );

  const maxLinesPerSlide: SongsLineMode = songsState.maxLinesPerSlide || 'default';

  const displayedSlides = useMemo(() => {
    if (!selectedSong) return [];
    return breakSongSlides(selectedSong.slides, maxLinesPerSlide);
  }, [selectedSong, maxLinesPerSlide]);

  // Keep selectedSongId valid if list changes
  useEffect(() => {
    if (selectedSong && selectedSong.id !== selectedSongId) {
      setSelectedSongId(selectedSong.id);
    }
  }, [selectedSong, selectedSongId]);

  const rankedMatches = useMemo(() => {
    if (!query.trim()) {
      return songs.map((song) => ({ song, score: 1, matchedSlideIdx: 0 }));
    }
    return songs
      .map((song) => ({ song, ...scoreSongMatch(song, query) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [songs, query]);

  const filteredSongs = useMemo(() => rankedMatches.map((m) => m.song), [rankedMatches]);

  const queuedSongs = useMemo(
    () =>
      queuedSongIds
        .map((id) => songs.find((s) => s.id === id))
        .filter((s): s is SongItem => Boolean(s)),
    [queuedSongIds, songs]
  );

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

      renderSongsOverlayToContext(ctx, w, h, songsState, 1, nowMs);

      const dur = Math.max(200, Math.min(4000, songsState.fxDurationMs ?? 800));
      const fxActive =
        songsState.fx &&
        songsState.fx !== 'none' &&
        songsState.fxTriggerMs &&
        nowMs - songsState.fxTriggerMs < dur + 80;
      if (fxActive) {
        raf = requestAnimationFrame(drawFrame);
      }
    };

    raf = requestAnimationFrame(drawFrame);
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [open, minimized, songsState]);

  const stageSlide = (
    song: SongItem,
    slideIdx: number,
    forceLive = false,
    overrideMaxLines?: SongsLineMode
  ) => {
    const lineLimit = overrideMaxLines ?? maxLinesPerSlide;
    const brokenSlides = breakSongSlides(song.slides, lineLimit);
    const clampedIdx = Math.max(0, Math.min(brokenSlides.length - 1, slideIdx));
    const slide = brokenSlides[clampedIdx];
    if (!slide) return;

    setSelectedSongId(song.id);
    onChangeSongsState((prev) => ({
      ...prev,
      maxLinesPerSlide: lineLimit,
      songId: song.id,
      songTitle: song.title,
      songAuthor: song.author,
      slideIndex: clampedIdx,
      slideLabel: slide.label,
      lines: slide.lines,
      active: forceLive ? true : instantLiveOnClick ? true : prev.active,
      fxTriggerMs:
        prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
    }));
  };

  const handleSetMaxLines = (nextLimit: SongsLineMode) => {
    if (!selectedSong) {
      onChangeSongsState((prev) => ({ ...prev, maxLinesPerSlide: nextLimit }));
      return;
    }
    const broken = breakSongSlides(selectedSong.slides, nextLimit);
    const curIdx = songsState.songId === selectedSong.id ? songsState.slideIndex : 0;
    const clampedIdx = Math.max(0, Math.min(broken.length - 1, curIdx));
    const slide = broken[clampedIdx];
    onChangeSongsState((prev) => ({
      ...prev,
      maxLinesPerSlide: nextLimit,
      songId: selectedSong.id,
      songTitle: selectedSong.title,
      songAuthor: selectedSong.author,
      slideIndex: clampedIdx,
      slideLabel: slide ? slide.label : prev.slideLabel,
      lines: slide ? slide.lines : prev.lines,
    }));
  };

  const handleStepSlide = (delta: -1 | 1) => {
    if (!selectedSong || displayedSlides.length === 0) return;
    const currentIdx = songsState.songId === selectedSong.id ? songsState.slideIndex : 0;
    const nextIdx = Math.max(0, Math.min(displayedSlides.length - 1, currentIdx + delta));
    stageSlide(selectedSong, nextIdx);
  };

  const handleSearchChange = (nextVal: string) => {
    setQuery(nextVal);
    if (nextVal.trim() && leftTab !== 'library') {
      setLeftTab('library');
    }
  };

  const handleSubmitSongSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setLeftTab('library');
    const topMatch = rankedMatches[0];
    if (topMatch) {
      stageSlide(topMatch.song, topMatch.matchedSlideIdx);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    setImporting(true);
    try {
      const imported = await importSongFiles(fileList);
      onAddSongs(imported);
      if (imported[0]) {
        setSelectedSongId(imported[0].id);
        stageSlide(imported[0], 0);
      }
      onShowToast?.(
        `Imported ${imported.length} ${imported.length === 1 ? 'song' : 'songs'} into library`
      );
    } catch (err: unknown) {
      onShowToast?.(
        err instanceof Error ? err.message : 'Failed to import song files.'
      );
    } finally {
      setImporting(false);
    }
  };

  const openCreateEditor = () => {
    setDraftId(null);
    setDraftTitle('');
    setDraftAuthor('');
    setDraftLyrics('Verse 1\nEnter first verse lines here\n\nChorus\nEnter chorus lines here');
    setEditorMode('create');
  };

  const openEditEditor = (song: SongItem) => {
    setDraftId(song.id);
    setDraftTitle(song.title);
    setDraftAuthor(song.author || '');
    setDraftLyrics(slidesToRawLyrics(song.slides));
    setEditorMode('edit');
  };

  const handleSaveSongDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const title = draftTitle.trim();
    if (!title) return;
    const slides = splitLyricsIntoSlides(draftLyrics);

    if (editorMode === 'edit' && draftId) {
      const existing = songs.find((s) => s.id === draftId);
      const updated: SongItem = {
        id: draftId,
        title,
        author: draftAuthor.trim() || undefined,
        source: existing?.source || 'Custom Song',
        slides,
      };
      onUpdateSong(updated);
      stageSlide(updated, 0);
      onShowToast?.(`Updated "${title}"`);
    } else {
      const created: SongItem = {
        id: `song-custom-${Date.now()}`,
        title,
        author: draftAuthor.trim() || undefined,
        source: 'Custom Song',
        slides,
      };
      onAddSongs([created]);
      stageSlide(created, 0);
      onShowToast?.(`Added "${title}" to song library`);
    }
    setEditorMode('closed');
  };

  const isSelectedQueued = Boolean(selectedSong && queuedSongIds.includes(selectedSong.id));
  const activeSlideIdx = selectedSong && songsState.songId === selectedSong.id ? songsState.slideIndex : -1;

  return (
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={onMinimize}
      onClose={onClose}
      onFocus={onFocus}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Songs & Lyrics Studio"
      subtitle="Songs.db, SongWords.db, .docx, .doc, .txt & .rtf"
      icon={<Music className="w-4 h-4" />}
      initialWidth={960}
      initialHeight={610}
      initialOffsetX={28}
      initialOffsetY={18}
      minWidth={560}
      minHeight={420}
      headerRight={
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".db,.sqlite,.sqlite3,.mb,.txt,.rtf,.doc,.docx,.json"
            onChange={handleImport}
            className="hidden"
          />

          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            title="Import Songs.db, SongWords.db, .docx, .doc, .txt, or .rtf lyric files"
            className="px-2 py-1 text-[11px] font-medium rounded-md border bg-zinc-900/90 hover:bg-studio-sec/80 text-zinc-200 hover:text-white border-white/15 hover:border-studio-pri/55 flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {importing ? (
              <Loader2 className="w-3 h-3 animate-spin text-studio-pri-hi" />
            ) : (
              <Upload className="w-3 h-3 text-studio-pri-hi" />
            )}
            <span>Import</span>
          </button>

          <button
            type="button"
            onClick={openCreateEditor}
            title="Add new song lyrics manually"
            className="px-2 py-1 text-[11px] font-medium rounded-md border bg-studio-sec/80 hover:bg-studio-sec-hover/90 text-white border-studio-pri/55 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            <span>New</span>
          </button>
        </div>
      }
    >
      {editorMode !== 'closed' ? (
        <form
          onSubmit={handleSaveSongDraft}
          className="flex-1 min-h-0 flex flex-col p-3.5 bg-studio-bg space-y-2.5 overflow-y-auto studio-scroll"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <h3 className="text-xs font-semibold text-white">
              {editorMode === 'edit' ? 'Edit Song Lyrics' : 'Create New Song'}
            </h3>
            <button
              type="button"
              onClick={() => setEditorMode('closed')}
              className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Song Title</label>
              <input
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="e.g. Amazing Grace"
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/15 rounded-md text-white focus:outline-none focus:border-studio-pri"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Author / Artist (optional)</label>
              <input
                type="text"
                value={draftAuthor}
                onChange={(e) => setDraftAuthor(e.target.value)}
                placeholder="e.g. John Newton"
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/15 rounded-md text-white focus:outline-none focus:border-studio-pri"
              />
            </div>
          </div>

          <div className="flex-1 min-h-[180px] flex flex-col">
            <label className="block text-[11px] text-zinc-400 mb-1">
              Lyrics (separate slides with blank lines; optional headers like Verse 1, Chorus, Bridge)
            </label>
            <textarea
              value={draftLyrics}
              onChange={(e) => setDraftLyrics(e.target.value)}
              rows={10}
              className="flex-1 w-full p-2.5 text-xs font-mono bg-studio-bg border border-white/15 rounded-md text-zinc-100 leading-relaxed focus:outline-none focus:border-studio-pri resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditorMode('closed')}
              className="px-3 py-1.5 text-xs rounded-md bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-studio-sec hover:bg-studio-sec-hover border border-studio-pri/60 text-white flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Song</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[0.95fr_1.15fr] divide-y md:divide-y-0 md:divide-x divide-white/[0.08] overflow-hidden">
          {/* LEFT COLUMN: Song Library & Queue */}
          <div className="flex flex-col min-h-0 overflow-hidden bg-studio-bg">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-studio-card border-b border-white/[0.07]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLeftTab('library')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-all whitespace-nowrap ${
                    leftTab === 'library'
                      ? 'bg-studio-sec/80 text-white border-studio-pri/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  Library ({filteredSongs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('queue')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-all whitespace-nowrap ${
                    leftTab === 'queue'
                      ? 'bg-studio-sec/80 text-white border-studio-pri/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  Queue ({queuedSongs.length})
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

            {/* Song List */}
            <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-1">
              {(leftTab === 'library' ? filteredSongs : queuedSongs).length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-400 space-y-1.5 px-4">
                  <Bookmark className="w-5 h-5 mx-auto text-zinc-600" />
                  <p>
                    {leftTab === 'queue'
                      ? 'No songs queued yet.'
                      : 'No songs match your search.'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Click <span className="text-studio-pri-hi">Import</span> to load Songs.db,
                    SongWords.db, .docx, .doc, .txt, or .rtf lyric files.
                  </p>
                </div>
              ) : (
                (leftTab === 'library' ? filteredSongs : queuedSongs).map((song) => {
                  const isSelected = selectedSong?.id === song.id;
                  const isLiveSong = songsState.active && songsState.songId === song.id;
                  return (
                    <div
                      key={song.id}
                      onClick={() => stageSlide(song, 0)}
                      className={`group px-2.5 py-2 rounded-lg border cursor-pointer transition-all flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-studio-sec/60 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                          : 'bg-studio-card/80 text-zinc-200 border-white/[0.06] hover:bg-studio-sec/30 hover:border-studio-pri/35'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate flex items-center gap-1.5">
                          <span className="truncate">{song.title}</span>
                          {isLiveSong && (
                            <span className="text-[9.5px] font-semibold text-studio-pri-hi shrink-0">
                              ON AIR
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-zinc-400 truncate mt-0.5">
                          {[
                            song.author,
                            `${song.slides.length} ${song.slides.length === 1 ? 'slide' : 'slides'}`,
                            song.source,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditEditor(song)}
                          title={`Edit "${song.title}"`}
                          className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {leftTab === 'queue' ? (
                          <button
                            type="button"
                            onClick={() => onRemoveQueuedSong(song.id)}
                            title="Remove from queue"
                            className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-white/10"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        ) : (
                          songs.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onDeleteSong(song.id)}
                              title={`Delete "${song.title}"`}
                              className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-white/10"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Slides List for Selected Song */}
            {selectedSong && (
              <div className="h-[46%] min-h-[150px] shrink-0 border-t border-white/[0.08] flex flex-col bg-[#07090E]">
                <div className="shrink-0 px-3 py-1.5 border-b border-white/[0.07] flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-zinc-200 truncate">
                    Slides · {selectedSong.title}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] text-zinc-400 mr-0.5">Lines</span>
                    {(['default', 2, 3, 4] as const).map((opt) => (
                      <button
                        key={String(opt)}
                        type="button"
                        onClick={() => handleSetMaxLines(opt)}
                        title={
                          opt === 'default'
                            ? 'Keep original lyrics stanza lines as written'
                            : `Auto-break lyrics into ${opt} lines per slide`
                        }
                        className={`${
                          opt === 'default' ? 'px-1.5' : 'w-6'
                        } h-5 rounded border text-[10.5px] font-mono-tabular font-semibold transition-all ${
                          maxLinesPerSlide === opt
                            ? 'bg-studio-sec/90 text-white border-studio-pri/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'bg-studio-card text-zinc-400 border-white/10 hover:text-white hover:bg-studio-sec/45'
                        }`}
                      >
                        {opt === 'default' ? 'Default' : opt}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-1">
                  {displayedSlides.map((slide, idx) => {
                    const isCurrentSlide = activeSlideIdx === idx;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => stageSlide(selectedSong, idx)}
                        onDoubleClick={() => stageSlide(selectedSong, idx, true)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-all ${
                          isCurrentSlide
                            ? 'bg-studio-sec/65 text-white border-studio-pri/65'
                            : 'bg-studio-card text-zinc-200 border-white/[0.06] hover:bg-studio-sec/30 hover:border-studio-pri/35'
                        }`}
                      >
                        <div className="text-[10px] font-semibold text-studio-pri-hi mb-0.5">
                          {slide.label}
                        </div>
                        <div className="text-[11px] leading-snug space-y-0.5">
                          {slide.lines.map((l, li) => (
                            <div key={li} className="truncate">
                              {l}
                            </div>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Live Preview + Slide Transport + Styling + Song Search */}
          <div className="flex flex-col min-h-0 overflow-y-auto studio-scroll p-3 space-y-2.5 bg-studio-card">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] gap-2">
                <span className="font-medium text-zinc-300 flex items-center gap-1.5 whitespace-nowrap">
                  <Sparkles className="w-3.5 h-3.5 text-studio-pri-hi" />
                  <span>Lyrics Output Preview</span>
                </span>
                <span className="font-mono-tabular text-studio-pri-hi truncate">
                  {songsState.songTitle
                    ? `${songsState.songTitle} · ${songsState.slideLabel}`
                    : 'No slide selected'}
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

            {/* Slide Transport Controls + FX Popover */}
            <div className="relative grid grid-cols-[auto_1fr_auto_auto_auto] gap-1.5">
              <button
                type="button"
                onClick={() => handleStepSlide(-1)}
                title="Previous Slide"
                className="px-2 py-1.5 rounded-md bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 hover:border-studio-pri/45 text-zinc-200 hover:text-white flex items-center gap-0.5 text-xs transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>

              <button
                type="button"
                disabled={songsState.lines.length === 0}
                onClick={() =>
                  onChangeSongsState((prev) => ({
                    ...prev,
                    active: !prev.active,
                    fxTriggerMs:
                      !prev.active && prev.fx && prev.fx !== 'none'
                        ? performance.now()
                        : prev.fxTriggerMs,
                  }))
                }
                className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-45 whitespace-nowrap ${
                  songsState.active
                    ? 'bg-rose-700/85 hover:bg-rose-600 text-white border-rose-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'bg-studio-sec/90 hover:bg-studio-sec-hover text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]'
                }`}
              >
                {songsState.active ? (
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
                onClick={() => handleStepSlide(1)}
                title="Next Slide"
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
                  showFxMenu || (songsState.fx && songsState.fx !== 'none')
                    ? 'bg-studio-sec/85 text-white border-studio-pri/65'
                    : 'bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border-white/10 hover:border-studio-pri/45'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>FX</span>
              </button>

              <button
                type="button"
                disabled={!selectedSong}
                onClick={() => {
                  if (!selectedSong) return;
                  onQueueSong(selectedSong.id);
                  onShowToast?.(`Queued "${selectedSong.title}"`);
                }}
                title="Add current song to service queue"
                className="px-2 py-1.5 rounded-md bg-zinc-900 hover:bg-studio-sec/70 border border-white/10 hover:border-studio-pri/45 text-zinc-200 hover:text-white flex items-center gap-1 text-xs transition-colors disabled:opacity-45"
              >
                {isSelectedQueued ? (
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
                      const active = (songsState.fx || 'none') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onChangeSongsState((prev) => ({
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
                        {songsState.fxDurationMs ?? 800} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={300}
                      max={4000}
                      step={50}
                      value={songsState.fxDurationMs ?? 800}
                      onChange={(e) =>
                        onChangeSongsState((prev) => ({
                          ...prev,
                          fxDurationMs: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-studio-pri cursor-pointer"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={songsState.lines.length === 0 || (songsState.fx || 'none') === 'none'}
                    onClick={() =>
                      onChangeSongsState((prev) => ({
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

            {/* Broadcast Styling Controls + Song Search directly below Accent */}
            <div className="p-2.5 rounded-lg bg-studio-bg border border-white/[0.08] space-y-2.5 text-xs">
              <div className="space-y-1.5">
                <label className="block text-[11px] text-zinc-400">Display Layout</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                  {LAYOUT_OPTIONS.map((opt) => {
                    const isActive = !songsState.customTitlePresetId && songsState.layout === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onChangeSongsState((prev) => ({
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
                    value={songsState.customTitlePresetId || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        onChangeSongsState((prev) => ({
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
                          onChangeSongsState((prev) => ({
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
                          onChangeSongsState((prev) => ({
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
                    <option value="">Built-in Songs Layout</option>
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
                </div>
              </div>

              {/* Separate Lyric Size & Title Size Controls (S/M/L/XL + Custom px) */}
              <div className="space-y-2">
                {(() => {
                  const isFS = songsState.layout === 'full-screen';
                  const isCenter = songsState.layout === 'center-band';
                  const lyrMult =
                    songsState.fontScale === 'sm'
                      ? 0.84
                      : songsState.fontScale === 'lg'
                      ? 1.16
                      : songsState.fontScale === 'xl'
                      ? 1.32
                      : 1.0;
                  const titScale = songsState.titleFontScale ?? 'md';
                  const titMult =
                    titScale === 'sm' ? 0.82 : titScale === 'lg' ? 1.2 : titScale === 'xl' ? 1.4 : 1.0;
                  const defaultLyrPx = Math.round((isFS ? 69 : isCenter ? 54 : 41) * lyrMult);
                  const defaultTitPx = Math.round((isFS ? 32 : 21) * titMult);
                  const activeLyrPx = songsState.lyricFontSizeCustom ?? defaultLyrPx;
                  const activeTitPx = songsState.titleFontSizeCustom ?? defaultTitPx;

                  const updateCustomLyr = (next: number) =>
                    onChangeSongsState((prev) => ({
                      ...prev,
                      lyricFontSizeCustom: Math.max(16, Math.min(140, Math.round(next))),
                    }));
                  const updateCustomTit = (next: number) =>
                    onChangeSongsState((prev) => ({
                      ...prev,
                      titleFontSizeCustom: Math.max(12, Math.min(96, Math.round(next))),
                    }));

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Lyric Size */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>Lyric Size</span>
                          {songsState.lyricFontSizeCustom && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeSongsState((prev) => ({
                                  ...prev,
                                  lyricFontSizeCustom: undefined,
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
                                onChangeSongsState((prev) => ({
                                  ...prev,
                                  fontScale: opt.id,
                                  lyricFontSizeCustom: undefined,
                                }))
                              }
                              className={`py-1 rounded-md border text-[11px] font-semibold transition-all ${
                                !songsState.lyricFontSizeCustom && songsState.fontScale === opt.id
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
                            aria-label="Decrease lyric font size"
                            onClick={() => updateCustomLyr(activeLyrPx - 2)}
                            className="w-7 h-6 rounded border border-white/15 bg-studio-bg hover:bg-studio-sec/50 text-zinc-200 text-xs font-bold"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            aria-label="Custom lyric font size"
                            min={16}
                            max={140}
                            value={activeLyrPx}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (Number.isFinite(val)) updateCustomLyr(val);
                            }}
                            className="flex-1 min-w-0 h-6 px-1.5 rounded border border-white/15 bg-studio-bg text-center text-[11px] font-mono-tabular text-zinc-100 focus:outline-none focus:border-studio-pri"
                          />
                          <span className="text-[10px] text-zinc-500">px</span>
                          <button
                            type="button"
                            aria-label="Increase lyric font size"
                            onClick={() => updateCustomLyr(activeLyrPx + 2)}
                            className="w-7 h-6 rounded border border-white/15 bg-studio-bg hover:bg-studio-sec/50 text-zinc-200 text-xs font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Title Size */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>Title Size</span>
                          {songsState.titleFontSizeCustom && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeSongsState((prev) => ({
                                  ...prev,
                                  titleFontSizeCustom: undefined,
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
                                onChangeSongsState((prev) => ({
                                  ...prev,
                                  titleFontScale: opt.id,
                                  titleFontSizeCustom: undefined,
                                }))
                              }
                              className={`py-1 rounded-md border text-[11px] font-semibold transition-all ${
                                !songsState.titleFontSizeCustom && titScale === opt.id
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
                            aria-label="Decrease title font size"
                            onClick={() => updateCustomTit(activeTitPx - 2)}
                            className="w-7 h-6 rounded border border-white/15 bg-studio-bg hover:bg-studio-sec/50 text-zinc-200 text-xs font-bold"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            aria-label="Custom title font size"
                            min={12}
                            max={96}
                            value={activeTitPx}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (Number.isFinite(val)) updateCustomTit(val);
                            }}
                            className="flex-1 min-w-0 h-6 px-1.5 rounded border border-white/15 bg-studio-bg text-center text-[11px] font-mono-tabular text-zinc-100 focus:outline-none focus:border-studio-pri"
                          />
                          <span className="text-[10px] text-zinc-500">px</span>
                          <button
                            type="button"
                            aria-label="Increase title font size"
                            onClick={() => updateCustomTit(activeTitPx + 2)}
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
                    <span>BG Opacity</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {Math.round(songsState.bgOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(songsState.bgOpacity * 100)}
                    onChange={(e) =>
                      onChangeSongsState((prev) => ({
                        ...prev,
                        bgOpacity: parseInt(e.target.value, 10) / 100,
                      }))
                    }
                    className="w-full accent-studio-pri cursor-pointer"
                  />
                </div>
              </div>

              {/* Text Effects: Shadow, Stroke & Text Opacity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1.5 border-t border-white/[0.06]">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Text Effects</label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      aria-pressed={songsState.textShadow ?? true}
                      onClick={() =>
                        onChangeSongsState((prev) => ({
                          ...prev,
                          textShadow: !(prev.textShadow ?? true),
                        }))
                      }
                      className={`py-1 px-2 rounded-md border text-[11px] font-medium transition-all ${
                        songsState.textShadow ?? true
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                      }`}
                    >
                      Shadow
                    </button>
                    <button
                      type="button"
                      aria-pressed={Boolean(songsState.textStroke)}
                      onClick={() =>
                        onChangeSongsState((prev) => ({
                          ...prev,
                          textStroke: !prev.textStroke,
                        }))
                      }
                      className={`py-1 px-2 rounded-md border text-[11px] font-medium transition-all ${
                        songsState.textStroke
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/45 hover:text-white'
                      }`}
                    >
                      Stroke
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span>Text Opacity</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {Math.round((songsState.textOpacity ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((songsState.textOpacity ?? 1) * 100)}
                    onChange={(e) =>
                      onChangeSongsState((prev) => ({
                        ...prev,
                        textOpacity: parseInt(e.target.value, 10) / 100,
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
                        onChangeSongsState((prev) => ({ ...prev, accentColor: sw.hex }))
                      }
                      style={{ backgroundColor: sw.hex }}
                      className={`w-4 h-4 rounded-full border transition-transform ${
                        songsState.accentColor.toLowerCase() === sw.hex.toLowerCase()
                          ? 'border-white scale-110 ring-2 ring-studio-pri/60'
                          : 'border-white/25 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={songsState.showTitleHeader}
                    onChange={(e) =>
                      onChangeSongsState((prev) => ({
                        ...prev,
                        showTitleHeader: e.target.checked,
                      }))
                    }
                    className="rounded border-white/20 bg-zinc-900 accent-studio-pri"
                  />
                  <span>Show Song Title</span>
                </label>
              </div>

              {/* Song Search Bar & Database Keywords (Moved to Bottom of Accent) */}
              <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-zinc-300">Song Search</span>
                  {query.trim() ? (
                    <span className="font-mono-tabular text-[10.5px] text-studio-pri-hi">
                      {filteredSongs.length} of {songs.length} matched
                    </span>
                  ) : (
                    <span className="text-[10px] text-zinc-500 truncate">
                      title, lyrics, initials (ag), author:, v1, chorus
                    </span>
                  )}
                </div>

                <form onSubmit={handleSubmitSongSearch} className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      placeholder="Search title, lyrics, author:name, v2, chorus..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs bg-studio-bg border border-white/15 rounded-md text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        aria-label="Clear song search"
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
      )}
    </FloatingStudioWindow>
  );
};
