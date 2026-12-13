import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Radio,
  Wifi,
  WifiOff,
  Lock,
  Scissors,
  Sparkles,
  EyeOff,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Music,
  ListOrdered,
  ShieldAlert,
} from 'lucide-react';
import { RemoteCommand, RemoteStudioSnapshot } from '../types/broadcast';

type ConnectionPhase =
  | 'connecting'
  | 'auth_required'
  | 'disabled'
  | 'studio_offline'
  | 'connected';

export const RemoteControllerView: React.FC = () => {
  const [phase, setPhase] = useState<ConnectionPhase>('connecting');
  const [snapshot, setSnapshot] = useState<RemoteStudioSnapshot | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [bannerError, setBannerError] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const connect = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/remote?role=remote`);
    wsRef.current = ws;
    setPhase('connecting');

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          snapshot?: RemoteStudioSnapshot;
          error?: string;
          message?: string;
        };
        if (msg.type === 'auth_required') {
          setPhase('auth_required');
          if (msg.error) setAuthError(msg.error);
        } else if (msg.type === 'disabled') {
          setPhase('disabled');
        } else if (msg.type === 'studio_offline') {
          setPhase('studio_offline');
        } else if (msg.type === 'snapshot' && msg.snapshot) {
          setSnapshot(msg.snapshot);
          setPhase('connected');
          setAuthError('');
          setBannerError('');
        } else if (msg.type === 'error' && msg.message) {
          setBannerError(msg.message);
          window.setTimeout(() => setBannerError(''), 3000);
        }
      } catch {
        // ignore malformed message
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        reconnectTimerRef.current = window.setTimeout(() => {
          connect();
        }, 2000);
      }
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [connect]);

  const sendCommand = (command: RemoteCommand) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (snapshot?.readOnly) return;
    ws.send(JSON.stringify({ type: 'command', command }));
  };

  const handleSubmitPin = (e: React.FormEvent) => {
    e.preventDefault();
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    setAuthError('');
    ws.send(JSON.stringify({ type: 'auth', passcode: pinInput }));
  };

  const programInput = snapshot?.inputs.find((i) => i.id === snapshot.programId);
  const previewInput = snapshot?.inputs.find((i) => i.id === snapshot.previewId);

  return (
    <div className="min-h-screen w-full bg-[#0A0F1F] text-[#F8FAFC] flex flex-col font-sans select-none">
      {/* Sticky Mobile Top Bar */}
      <header className="sticky top-0 z-20 px-4 py-3 bg-[#11182E]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md bg-violet-600/30 border border-violet-400/50 flex items-center justify-center text-violet-300 shrink-0">
            <Radio className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight text-white truncate">
              Switchboard Remote
            </h1>
            <p className="text-[10px] text-zinc-400 font-mono-tabular">
              {phase === 'connected'
                ? snapshot?.readOnly
                  ? 'CONNECTED · READ-ONLY TALLY'
                  : 'CONNECTED · LIVE CONTROL'
                : phase === 'auth_required'
                ? 'PASSCODE REQUIRED'
                : phase === 'disabled'
                ? 'DISABLED BY STUDIO'
                : phase === 'studio_offline'
                ? 'WAITING FOR STUDIO'
                : 'CONNECTING...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {snapshot?.isStreaming && (
            <span className="px-2 py-0.5 text-[10px] font-mono-tabular font-bold bg-red-600 text-white rounded">
              LIVE
            </span>
          )}
          {snapshot?.isRecording && (
            <span className="px-2 py-0.5 text-[10px] font-mono-tabular font-bold bg-amber-600 text-white rounded">
              REC
            </span>
          )}
          {phase === 'connected' ? (
            <Wifi className="w-4 h-4 text-emerald-400" />
          ) : (
            <WifiOff className="w-4 h-4 text-zinc-500" />
          )}
        </div>
      </header>

      {bannerError && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-rose-950/90 border border-rose-500/50 text-xs text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{bannerError}</span>
        </div>
      )}

      {/* PIN Auth Screen */}
      {phase === 'auth_required' && (
        <main className="flex-1 flex items-center justify-center p-6">
          <form
            onSubmit={handleSubmitPin}
            className="w-full max-w-sm bg-[#161B33] border border-white/15 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-violet-600/25 border border-violet-400/50 flex items-center justify-center text-violet-300">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">Studio Passcode Required</h2>
                <p className="text-[11px] text-zinc-400">
                  Enter the PIN configured in Settings → Web Controller
                </p>
              </div>
            </div>

            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter PIN / Passcode"
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-950 border border-white/15 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-400"
            />

            {authError && <p className="text-xs text-rose-400">{authError}</p>}

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
            >
              Unlock Remote Controller
            </button>
          </form>
        </main>
      )}

      {/* Disabled or Offline States */}
      {(phase === 'disabled' || phase === 'studio_offline' || phase === 'connecting') && (
        <main className="flex-1 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm bg-[#161B33] border border-white/10 rounded-xl p-6 space-y-3">
            <WifiOff className="w-8 h-8 text-violet-400 mx-auto" />
            <h2 className="text-sm font-bold text-white">
              {phase === 'disabled'
                ? 'Web Controller Disabled'
                : phase === 'studio_offline'
                ? 'Waiting for Switchboard Studio'
                : 'Connecting to Studio...'}
            </h2>
            <p className="text-xs text-zinc-400">
              {phase === 'disabled'
                ? 'Enable Web Controller in Switchboard Settings → Web Controller on the main studio computer.'
                : 'Keep the main Switchboard studio window open on the same server to control switching, Bible, and lyrics remotely.'}
            </p>
            <button
              type="button"
              onClick={connect}
              className="px-4 py-2 rounded-lg bg-violet-600/80 hover:bg-violet-500 text-white text-xs font-semibold"
            >
              Reconnect
            </button>
          </div>
        </main>
      )}

      {/* Live Connected Control Deck */}
      {phase === 'connected' && snapshot && (
        <main className="flex-1 p-4 max-w-2xl w-full mx-auto space-y-4 pb-10">
          {snapshot.readOnly && (
            <div className="px-3 py-2 rounded-lg bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200 text-center">
              Read-Only Tally Mode is active — switching controls are locked.
            </div>
          )}

          {/* Tally Readout */}
          <section className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-red-950/45 border border-red-500/50">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-red-300">
                PROGRAM (LIVE)
              </div>
              <div className="text-sm font-bold text-white truncate mt-1">
                {programInput ? `${programInput.number}. ${programInput.name}` : 'None'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-950/45 border border-emerald-500/50">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-emerald-300">
                PREVIEW (NEXT)
              </div>
              <div className="text-sm font-bold text-white truncate mt-1">
                {previewInput ? `${previewInput.number}. ${previewInput.name}` : 'None'}
              </div>
            </div>
          </section>

          {/* Primary Switcher Actions */}
          <section className="grid grid-cols-4 gap-2">
            <button
              type="button"
              disabled={snapshot.readOnly}
              onClick={() => sendCommand({ action: 'cut' })}
              className="py-3.5 rounded-xl bg-zinc-800 active:scale-95 hover:bg-zinc-700 disabled:opacity-40 border border-white/15 flex flex-col items-center justify-center gap-1 text-xs font-bold"
            >
              <Scissors className="w-4 h-4" />
              <span>CUT</span>
            </button>
            <button
              type="button"
              disabled={snapshot.readOnly}
              onClick={() => sendCommand({ action: 'auto' })}
              className="py-3.5 rounded-xl bg-violet-600 active:scale-95 hover:bg-violet-500 disabled:opacity-40 border border-violet-400/50 flex flex-col items-center justify-center gap-1 text-xs font-bold"
            >
              <Sparkles className="w-4 h-4" />
              <span>AUTO</span>
            </button>
            <button
              type="button"
              disabled={snapshot.readOnly}
              onClick={() => sendCommand({ action: 'ftb' })}
              className={`py-3.5 rounded-xl active:scale-95 disabled:opacity-40 border flex flex-col items-center justify-center gap-1 text-xs font-bold ${
                snapshot.ftbActive
                  ? 'bg-red-600 border-red-400 text-white'
                  : 'bg-zinc-900 border-white/15 text-zinc-200'
              }`}
            >
              <EyeOff className="w-4 h-4" />
              <span>FTB</span>
            </button>
            <button
              type="button"
              disabled={snapshot.readOnly}
              onClick={() => sendCommand({ action: 'mute' })}
              className={`py-3.5 rounded-xl active:scale-95 disabled:opacity-40 border flex flex-col items-center justify-center gap-1 text-xs font-bold ${
                snapshot.masterMuted
                  ? 'bg-rose-600 border-rose-400 text-white'
                  : 'bg-zinc-900 border-white/15 text-zinc-200'
              }`}
            >
              {snapshot.masterMuted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
              <span>{snapshot.masterMuted ? 'MUTED' : 'MUTE'}</span>
            </button>
          </section>

          {/* Lyrics, Bible & Run Sheet Remote Deck */}
          <section className="p-3.5 rounded-xl bg-[#161B33] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-violet-300">
                Lyrics & Scripture Deck
              </span>
              <button
                type="button"
                disabled={snapshot.readOnly}
                onClick={() => sendCommand({ action: 'hide-gfx' })}
                className="px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-rose-600/80 disabled:opacity-40 border border-white/15 text-[11px] text-zinc-200 flex items-center gap-1"
              >
                <EyeOff className="w-3 h-3" />
                <span>Clear Live</span>
              </button>
            </div>

            {/* Songs Row */}
            <div className="p-2.5 rounded-lg bg-zinc-950/70 border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Music className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span className="text-xs font-semibold truncate">
                    {snapshot.songTitle || 'No Song Selected'}
                  </span>
                </div>
                <span className="text-[10px] font-mono-tabular text-zinc-400 shrink-0">
                  {snapshot.songSlideCount > 0
                    ? `${snapshot.songSlideIndex + 1}/${snapshot.songSlideCount}`
                    : '—'}
                </span>
              </div>
              {snapshot.songSlideText && (
                <p className="text-xs text-zinc-300 line-clamp-2">{snapshot.songSlideText}</p>
              )}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'songs-step', delta: -1 })}
                  className="py-2 rounded-lg bg-zinc-900 active:scale-95 disabled:opacity-40 border border-white/10 flex items-center justify-center gap-1 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'songs-toggle' })}
                  className={`py-2 rounded-lg active:scale-95 disabled:opacity-40 border text-xs font-semibold ${
                    snapshot.songsActive
                      ? 'bg-violet-600 border-violet-400 text-white'
                      : 'bg-zinc-900 border-white/10 text-zinc-200'
                  }`}
                >
                  {snapshot.songsActive ? 'Songs LIVE' : 'Show Songs'}
                </button>
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'songs-step', delta: 1 })}
                  className="py-2 rounded-lg bg-zinc-900 active:scale-95 disabled:opacity-40 border border-white/10 flex items-center justify-center gap-1 text-xs"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Bible Row */}
            <div className="p-2.5 rounded-lg bg-zinc-950/70 border border-white/[0.08] space-y-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold truncate">
                  {snapshot.bibleReference || 'No Scripture Loaded'}
                </span>
              </div>
              {snapshot.bibleText && (
                <p className="text-xs text-zinc-300 line-clamp-2">{snapshot.bibleText}</p>
              )}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'bible-step', delta: -1 })}
                  className="py-2 rounded-lg bg-zinc-900 active:scale-95 disabled:opacity-40 border border-white/10 flex items-center justify-center gap-1 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'bible-toggle' })}
                  className={`py-2 rounded-lg active:scale-95 disabled:opacity-40 border text-xs font-semibold ${
                    snapshot.bibleActive
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-zinc-900 border-white/10 text-zinc-200'
                  }`}
                >
                  {snapshot.bibleActive ? 'Bible LIVE' : 'Show Bible'}
                </button>
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'bible-step', delta: 1 })}
                  className="py-2 rounded-lg bg-zinc-900 active:scale-95 disabled:opacity-40 border border-white/10 flex items-center justify-center gap-1 text-xs"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Service Run Sheet Step */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 min-w-0 text-xs text-zinc-300">
                <ListOrdered className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                <span className="truncate">{snapshot.activeCueTitle || 'Run Sheet'}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'cue-step', delta: -1 })}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 disabled:opacity-40 border border-white/10 text-xs"
                >
                  Prev Cue
                </button>
                <button
                  type="button"
                  disabled={snapshot.readOnly}
                  onClick={() => sendCommand({ action: 'cue-step', delta: 1 })}
                  className="px-2.5 py-1.5 rounded-lg bg-violet-600 disabled:opacity-40 border border-violet-400/50 text-xs font-semibold"
                >
                  Next Cue
                </button>
              </div>
            </div>
          </section>

          {/* Inputs Grid */}
          <section className="space-y-2">
            <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-zinc-400">
              Inputs (Tap for Preview · Cut for Live)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {snapshot.inputs.map((inp) => {
                const isPgm = inp.id === snapshot.programId;
                const isPvw = inp.id === snapshot.previewId;
                return (
                  <div
                    key={inp.id}
                    className={`rounded-xl p-2.5 border flex flex-col justify-between gap-2 ${
                      isPgm
                        ? 'bg-red-950/50 border-red-500'
                        : isPvw
                        ? 'bg-emerald-950/50 border-emerald-500'
                        : 'bg-[#161B33] border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={snapshot.readOnly}
                      onClick={() => sendCommand({ action: 'preview', inputId: inp.id })}
                      className="text-left disabled:opacity-60"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-mono-tabular text-zinc-400">
                          {String(inp.number).padStart(2, '0')}
                        </span>
                        {isPgm && (
                          <span className="px-1.5 py-0.5 text-[9px] font-mono-tabular bg-red-600 text-white rounded">
                            PGM
                          </span>
                        )}
                        {isPvw && !isPgm && (
                          <span className="px-1.5 py-0.5 text-[9px] font-mono-tabular bg-emerald-600 text-white rounded">
                            PVW
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-white truncate mt-1">
                        {inp.name}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={snapshot.readOnly}
                      onClick={() => sendCommand({ action: 'program', inputId: inp.id })}
                      className="w-full py-1.5 rounded-lg bg-zinc-950/80 hover:bg-red-600/80 disabled:opacity-40 border border-white/10 text-[11px] font-semibold text-zinc-200 hover:text-white transition-colors"
                    >
                      CUT LIVE
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </main>
      )}
    </div>
  );
};
