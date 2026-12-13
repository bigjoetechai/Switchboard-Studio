import React, { useState } from 'react';
import {
  ListOrdered,
  Music,
  BookOpen,
  Video,
  Type,
  Plus,
  Play,
  ChevronUp,
  ChevronDown,
  Trash2,
  SkipBack,
  SkipForward,
  EyeOff,
} from 'lucide-react';
import {
  BibleScriptureItem,
  BroadcastInput,
  SavedGraphicPreset,
  ServiceCueItem,
  SongItem,
} from '../types/broadcast';
import { FloatingStudioWindow } from './FloatingStudioWindow';

interface ServiceRunSheetWindowProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
  onFocus: () => void;
  zIndex: number;
  isFocused: boolean;
  cues: ServiceCueItem[];
  activeCueIndex: number;
  inputs: BroadcastInput[];
  songs: SongItem[];
  currentBibleScripture: BibleScriptureItem | null;
  graphicPresets: SavedGraphicPreset[];
  onTriggerCue: (index: number) => void;
  onStepCue: (delta: -1 | 1) => void;
  onAddCue: (cue: Omit<ServiceCueItem, 'id'>) => void;
  onMoveCue: (index: number, delta: -1 | 1) => void;
  onRemoveCue: (id: string) => void;
  onClearCues: () => void;
  onHideAllGraphics: () => void;
}

export const ServiceRunSheetWindow: React.FC<ServiceRunSheetWindowProps> = ({
  open,
  minimized,
  onMinimize,
  onClose,
  onFocus,
  zIndex,
  isFocused,
  cues,
  activeCueIndex,
  inputs,
  songs,
  currentBibleScripture,
  graphicPresets,
  onTriggerCue,
  onStepCue,
  onAddCue,
  onMoveCue,
  onRemoveCue,
  onClearCues,
  onHideAllGraphics,
}) => {
  const [addKind, setAddKind] = useState<'song' | 'bible' | 'input' | 'graphic'>('song');
  const [selectedSongId, setSelectedSongId] = useState<string>(songs[0]?.id || '');
  const [selectedInputId, setSelectedInputId] = useState<string>(inputs[0]?.id || '');
  const [selectedGraphicId, setSelectedGraphicId] = useState<string>(graphicPresets[0]?.id || '');

  const handleQuickAdd = () => {
    if (addKind === 'song') {
      const song = songs.find((s) => s.id === selectedSongId) || songs[0];
      if (!song) return;
      onAddCue({
        kind: 'song',
        title: song.title,
        subtitle: `${song.slides.length} slides${song.author ? ` · ${song.author}` : ''}`,
        songId: song.id,
      });
    } else if (addKind === 'bible') {
      if (!currentBibleScripture) return;
      onAddCue({
        kind: 'bible',
        title: `${currentBibleScripture.reference} (${currentBibleScripture.version})`,
        subtitle: currentBibleScripture.text.slice(0, 72),
        scripture: currentBibleScripture,
      });
    } else if (addKind === 'input') {
      const inp = inputs.find((i) => i.id === selectedInputId) || inputs[0];
      if (!inp) return;
      onAddCue({
        kind: 'input',
        title: `${inp.number}. ${inp.name}`,
        subtitle: `Switch to ${inp.type.toUpperCase()}`,
        inputId: inp.id,
      });
    } else if (addKind === 'graphic') {
      const preset = graphicPresets.find((g) => g.id === selectedGraphicId) || graphicPresets[0];
      if (!preset) return;
      onAddCue({
        kind: 'graphic',
        title: preset.name,
        subtitle: preset.config.headline || preset.config.subtitle,
        graphicConfig: { ...preset.config },
      });
    }
  };

  const renderKindIcon = (kind: ServiceCueItem['kind']) => {
    if (kind === 'song') return <Music className="w-3.5 h-3.5 text-studio-pri-hi" />;
    if (kind === 'bible') return <BookOpen className="w-3.5 h-3.5 text-emerald-400" />;
    if (kind === 'input') return <Video className="w-3.5 h-3.5 text-amber-400" />;
    return <Type className="w-3.5 h-3.5 text-sky-400" />;
  };

  return (
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={onMinimize}
      onClose={onClose}
      onFocus={onFocus}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Service Run Sheet"
      subtitle="Unified queue for Songs, Scripture, Inputs, and Lower-Thirds"
      icon={<ListOrdered className="w-4 h-4" />}
      initialWidth={620}
      initialHeight={540}
      minWidth={460}
      minHeight={360}
      initialOffsetX={36}
      initialOffsetY={16}
      headerRight={
        <div className="flex items-center gap-1.5">
          <span className="text-[10.5px] font-mono-tabular text-zinc-400">
            {cues.length} {cues.length === 1 ? 'cue' : 'cues'}
          </span>
          {cues.length > 0 && (
            <button
              type="button"
              onClick={onClearCues}
              className="px-2 py-0.5 text-[10.5px] rounded border border-white/10 bg-zinc-900/90 hover:bg-rose-600/85 hover:border-rose-400/50 text-zinc-300 hover:text-white transition-colors"
            >
              Clear All
            </button>
          )}
        </div>
      }
    >
      <div className="flex-1 min-h-0 flex flex-col bg-studio-bg">
        {/* Quick Add Bar */}
        <div className="shrink-0 p-2.5 bg-studio-card/90 border-b border-white/[0.08] flex flex-col gap-2">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'song', label: 'Song', icon: Music },
                { id: 'bible', label: 'Scripture', icon: BookOpen },
                { id: 'input', label: 'Input', icon: Video },
                { id: 'graphic', label: 'Graphic', icon: Type },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAddKind(item.id)}
                  className={`flex-1 py-1 px-2 text-[11px] rounded-md border flex items-center justify-center gap-1 transition-all ${
                    addKind === item.id
                      ? 'bg-studio-sec/85 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'bg-zinc-950/75 text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/20'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {addKind === 'song' && (
              <select
                value={selectedSongId || songs[0]?.id || ''}
                onChange={(e) => setSelectedSongId(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-studio-pri"
              >
                {songs.length === 0 ? (
                  <option value="">No songs in library</option>
                ) : (
                  songs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.slides.length} slides)
                    </option>
                  ))
                )}
              </select>
            )}

            {addKind === 'bible' && (
              <div className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/10 rounded-md text-zinc-200 truncate">
                {currentBibleScripture
                  ? `${currentBibleScripture.reference} (${currentBibleScripture.version}) — ${currentBibleScripture.text}`
                  : 'Select a verse in Bible Studio first to queue it'}
              </div>
            )}

            {addKind === 'input' && (
              <select
                value={selectedInputId || inputs[0]?.id || ''}
                onChange={(e) => setSelectedInputId(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-studio-pri"
              >
                {inputs.map((inp) => (
                  <option key={inp.id} value={inp.id}>
                    {inp.number}. {inp.name} ({inp.type.toUpperCase()})
                  </option>
                ))}
              </select>
            )}

            {addKind === 'graphic' && (
              <select
                value={selectedGraphicId || graphicPresets[0]?.id || ''}
                onChange={(e) => setSelectedGraphicId(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-studio-pri"
              >
                {graphicPresets.length === 0 ? (
                  <option value="">No saved templates</option>
                ) : (
                  graphicPresets.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.category})
                    </option>
                  ))
                )}
              </select>
            )}

            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={
                (addKind === 'song' && songs.length === 0) ||
                (addKind === 'bible' && !currentBibleScripture) ||
                (addKind === 'graphic' && graphicPresets.length === 0)
              }
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/55 disabled:opacity-40 flex items-center gap-1 shrink-0 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Cue</span>
            </button>
          </div>
        </div>

        {/* Ordered Cue List */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2.5 space-y-1.5">
          {cues.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10 text-zinc-400">
              <ListOrdered className="w-8 h-8 text-studio-pri/60 mb-2" />
              <p className="text-xs font-medium text-zinc-200">Your Service Run Sheet is empty</p>
              <p className="text-[11px] text-zinc-400 mt-1 max-w-xs">
                Queue songs, scriptures, camera/video inputs, and saved lower-thirds above so you can run the whole service in order.
              </p>
            </div>
          ) : (
            cues.map((cue, idx) => {
              const isActive = idx === activeCueIndex;
              return (
                <div
                  key={cue.id}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border transition-all ${
                    isActive
                      ? 'bg-studio-sec/45 border-studio-pri/70 shadow-[0_0_0_1px_rgba(139,92,246,0.25)]'
                      : 'bg-studio-card/75 border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  <span className="w-5 text-center text-[10px] font-mono-tabular text-zinc-400 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>

                  <div className="w-7 h-7 rounded-md bg-zinc-950/80 border border-white/10 flex items-center justify-center shrink-0">
                    {renderKindIcon(cue.kind)}
                  </div>

                  <button
                    type="button"
                    onClick={() => onTriggerCue(idx)}
                    className="flex-1 min-w-0 text-left"
                    title="Click to fire this cue live"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-white truncate">{cue.title}</span>
                      <span className="text-[9px] font-mono-tabular uppercase tracking-wider text-zinc-400 shrink-0">
                        {cue.kind}
                      </span>
                      {isActive && (
                        <span className="px-1.5 py-0.5 text-[9px] font-mono-tabular font-semibold bg-studio-pri text-white rounded shrink-0">
                          LIVE
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-zinc-400 truncate mt-0.5">{cue.subtitle}</p>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTriggerCue(idx)}
                      title="Trigger Cue Live"
                      className="p-1.5 rounded bg-studio-sec/80 hover:bg-studio-pri text-white border border-studio-pri/50 transition-colors"
                    >
                      <Play className="w-3 h-3 fill-current" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveCue(idx, -1)}
                      title="Move Up"
                      className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === cues.length - 1}
                      onClick={() => onMoveCue(idx, 1)}
                      title="Move Down"
                      className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveCue(cue.id)}
                      title="Remove Cue"
                      className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Cue Transport */}
        <div className="shrink-0 px-3 py-2 bg-studio-card/95 border-t border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => onStepCue(-1)}
              className="px-2.5 py-1.5 text-xs rounded-md bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border border-white/10 disabled:opacity-40 flex items-center gap-1 transition-all"
            >
              <SkipBack className="w-3.5 h-3.5" />
              <span>Prev Cue</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => onStepCue(1)}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/55 disabled:opacity-40 flex items-center gap-1 transition-all"
            >
              <span>Next Cue</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onHideAllGraphics}
            className="px-2.5 py-1.5 text-xs rounded-md bg-zinc-900 hover:bg-rose-600/80 text-zinc-200 hover:text-white border border-white/10 flex items-center gap-1 transition-all"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Clear Overlays</span>
          </button>
        </div>
      </div>
    </FloatingStudioWindow>
  );
};
