import React, { useEffect, useState } from 'react';
import {
  Layers,
  Plus,
  Play,
  Trash2,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import {
  BibleDisplayState,
  ShowProfile,
  SongsDisplayState,
  StudioPreferences,
} from '../types/broadcast';
import { formatResolutionDisplay, getFrameRateLabel } from './ProductionSetupModal';

export const SHOW_PROFILES_STORAGE_KEY = 'switchboard_show_profiles_v1';

interface ShowProfilesModalProps {
  open: boolean;
  onClose: () => void;
  studioPreferences: StudioPreferences;
  bibleState: BibleDisplayState;
  songsState: SongsDisplayState;
  onApplyProfile: (profile: ShowProfile) => void;
  onShowToast?: (msg: string) => void;
}

const STARTER_PROFILES: ShowProfile[] = [
  {
    id: 'starter-sunday-main',
    name: 'Sunday Main',
    updatedAt: new Date().toISOString(),
    outputSize: '1920x1080',
    masterFrameRate: 'NTSC 30p',
    outputAspectRatio: 'Widescreen',
    bibleVersion: 'KJV',
    bibleLayout: 'lower-third',
    bibleFontScale: 'md',
    bibleVerseFontScale: 'md',
    bibleFx: 'fade',
    bibleShowVerseNumber: true,
    bibleDualVersionEnabled: false,
    bibleSecondaryVersion: null,
    bibleAutoSplitLong: true,
    songsLayout: 'lower-third',
    songsFx: 'fade',
    songsFontScale: 'md',
  },
  {
    id: 'starter-bible-study',
    name: 'Bible Study',
    updatedAt: new Date().toISOString(),
    outputSize: '1920x1080',
    masterFrameRate: 'PAL 25p',
    outputAspectRatio: 'Widescreen',
    bibleVersion: 'ESV',
    bibleLayout: 'full-screen',
    bibleFontScale: 'lg',
    bibleVerseFontScale: 'md',
    bibleFx: 'type-on',
    bibleShowVerseNumber: true,
    bibleDualVersionEnabled: true,
    bibleSecondaryVersion: 'KJV',
    bibleAutoSplitLong: true,
    songsLayout: 'full-screen',
    songsFx: 'fade',
    songsFontScale: 'lg',
  },
  {
    id: 'starter-youth-stream',
    name: 'Youth Stream',
    updatedAt: new Date().toISOString(),
    outputSize: '1280x720',
    masterFrameRate: '60p',
    outputAspectRatio: 'Widescreen',
    bibleVersion: 'NASB',
    bibleLayout: 'lower-third',
    bibleFontScale: 'md',
    bibleVerseFontScale: 'lg',
    bibleFx: 'zoom-type-on',
    bibleShowVerseNumber: true,
    bibleDualVersionEnabled: false,
    bibleSecondaryVersion: null,
    bibleAutoSplitLong: true,
    songsLayout: 'center-band',
    songsFx: 'zoom-in',
    songsFontScale: 'lg',
  },
];

function loadProfiles(): ShowProfile[] {
  try {
    const raw = localStorage.getItem(SHOW_PROFILES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ShowProfile[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fall back to starters
  }
  return STARTER_PROFILES;
}

export const ShowProfilesModal: React.FC<ShowProfilesModalProps> = ({
  open,
  onClose,
  studioPreferences,
  bibleState,
  songsState,
  onApplyProfile,
  onShowToast,
}) => {
  const [profiles, setProfiles] = useState<ShowProfile[]>(() => loadProfiles());
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_PROFILES_STORAGE_KEY, JSON.stringify(profiles));
    } catch {
      // ignore storage quota errors
    }
  }, [profiles]);

  if (!open) return null;

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newName.trim() || `Profile ${profiles.length + 1}`;
    const created: ShowProfile = {
      id: `profile-${Date.now()}`,
      name: label,
      updatedAt: new Date().toISOString(),
      outputSize: studioPreferences.outputSize,
      masterFrameRate: studioPreferences.masterFrameRate,
      outputAspectRatio: studioPreferences.outputAspectRatio,
      bibleVersion: bibleState.version,
      bibleLayout: bibleState.layout,
      bibleFontScale: bibleState.fontScale,
      bibleVerseFontScale: bibleState.verseFontScale ?? 'md',
      bibleFx: bibleState.fx ?? 'none',
      bibleShowVerseNumber: bibleState.showVerseNumber !== false,
      bibleDualVersionEnabled: Boolean(bibleState.dualVersionEnabled),
      bibleSecondaryVersion: bibleState.secondaryVersion ?? null,
      bibleAutoSplitLong: Boolean(bibleState.autoSplitLong),
      songsLayout: songsState.layout,
      songsFx: songsState.fx ?? 'none',
      songsFontScale: songsState.fontScale,
    };
    setProfiles((prev) => [created, ...prev]);
    setNewName('');
    onShowToast?.(`Saved show profile "${label}"`);
  };

  const handleCommitRename = (id: string) => {
    const trimmed = editingName.trim();
    if (trimmed) {
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === id ? { ...p, name: trimmed, updatedAt: new Date().toISOString() } : p
        )
      );
    }
    setEditingId(null);
    setEditingName('');
  };

  const handleDelete = (profile: ShowProfile) => {
    setProfiles((prev) => prev.filter((p) => p.id !== profile.id));
    onShowToast?.(`Deleted profile "${profile.name}"`);
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-studio-card border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-white/10 bg-studio-elev flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-studio-sec/80 border border-studio-pri/60 flex items-center justify-center text-studio-pri-hi">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-display font-bold text-white leading-tight">
                Show Profiles
              </h2>
              <p className="text-[11px] text-zinc-400">
                Save and switch production, Bible, and Songs setups in one click
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close show profiles"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Save current setup form */}
        <form
          onSubmit={handleSaveCurrent}
          className="px-5 py-3 border-b border-white/[0.08] bg-studio-bg/70 flex items-center gap-2"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Name current setup (e.g. Wednesday Prayer)..."
            className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg bg-studio-card border border-white/15 text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-studio-sec hover:bg-studio-pri text-white border border-studio-pri/65 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Current</span>
          </button>
        </form>

        {/* Profiles List */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 space-y-2.5">
          {profiles.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              No show profiles saved yet. Name your current setup above to save it.
            </div>
          ) : (
            profiles.map((profile) => {
              const isEditing = editingId === profile.id;
              return (
                <div
                  key={profile.id}
                  className="p-3 rounded-xl bg-studio-bg border border-white/10 hover:border-studio-pri/45 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleCommitRename(profile.id);
                            if (e.key === 'Escape') {
                              setEditingId(null);
                              setEditingName('');
                            }
                          }}
                          autoFocus
                          className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-studio-card border border-studio-pri text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleCommitRename(profile.id)}
                          className="p-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white"
                          title="Save name"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditingName('');
                          }}
                          className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="text-sm font-semibold text-white truncate">
                        {profile.name}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-tabular">
                      <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-200">
                        {formatResolutionDisplay(profile.outputSize)} · {getFrameRateLabel(profile.masterFrameRate)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-studio-sec/35 border border-studio-pri/35 text-studio-pri-hi">
                        Bible: {profile.bibleVersion}
                        {profile.bibleDualVersionEnabled && profile.bibleSecondaryVersion
                          ? `+${profile.bibleSecondaryVersion}`
                          : ''}{' '}
                        · {profile.bibleLayout} · FX:{profile.bibleFx}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-500/30 text-emerald-300">
                        Songs: {profile.songsLayout} · FX:{profile.songsFx}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyProfile(profile);
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-studio-sec hover:bg-studio-pri text-white border border-studio-pri/60 text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Play className="w-3 h-3" />
                      <span>Apply</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(profile.id);
                        setEditingName(profile.name);
                      }}
                      title="Rename profile"
                      className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(profile)}
                      title="Delete profile"
                      className="p-1.5 rounded-lg bg-zinc-900 hover:bg-rose-700 text-zinc-400 hover:text-white border border-white/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
