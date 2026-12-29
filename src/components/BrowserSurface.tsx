import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  MousePointer2,
  Keyboard,
  Volume2,
  VolumeX,
  Shield,
  Hand,
  Globe,
} from 'lucide-react';
import type { BroadcastInput } from '../types/broadcast';
import { buildBrowserProxyUrl, normalizeBrowserUrl } from '../utils/browserUrl';

interface ElectronWebviewElement extends HTMLElement {
  src: string;
  canGoBack?: () => boolean;
  canGoForward?: () => boolean;
  goBack?: () => void;
  goForward?: () => void;
  reload?: () => void;
  setAudioMuted?: (muted: boolean) => void;
}

interface BrowserSurfaceProps {
  input: BroadcastInput;
  role: 'preview' | 'program';
  onUpdateInput?: (id: string, updater: (inp: BroadcastInput) => BroadcastInput) => void;
}

/**
 * Renders a live Web Browser input on Preview or Program.
 * - Desktop (Electron): uses Chromium <webview> (no X-Frame-Options blocking, true audio mute/unmute).
 * - Web mode: uses sandboxed <iframe> with optional /api/browser/proxy fallback for blocked sites.
 */
export const BrowserSurface: React.FC<BrowserSurfaceProps> = ({
  input,
  role,
  onUpdateInput,
}) => {
  const isElectron =
    typeof window !== 'undefined' && Boolean(window.switchboardDesktop?.isDesktop);
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const normalizedUrl = normalizeBrowserUrl(input.sourceUrl);
  const interactive = role === 'preview' && Boolean(input.browserInteractive);
  const inputMode: 'mouse' | 'mouse-keyboard' =
    input.browserInputMode === 'mouse-keyboard' ? 'mouse-keyboard' : 'mouse';
  const audioEnabled = Boolean(input.browserAudioEnabled);
  const useProxy = !isElectron && Boolean(input.browserUseProxy);
  const reloadNonce = input.browserReloadNonce ?? 0;

  const [addressDraft, setAddressDraft] = useState<string>(input.sourceUrl || '');
  const [navNonce, setNavNonce] = useState<number>(0);

  useEffect(() => {
    setAddressDraft(input.sourceUrl || '');
  }, [input.id, input.sourceUrl]);

  // Keep Electron <webview> audio mute state synchronized
  useEffect(() => {
    if (!isElectron) return;
    const wv = webviewRef.current;
    if (!wv) return;
    const applyMute = () => {
      try {
        wv.setAudioMuted?.(!audioEnabled);
      } catch {
        // ignore before dom-ready
      }
    };
    applyMute();
    wv.addEventListener('dom-ready', applyMute);
    return () => {
      wv.removeEventListener('dom-ready', applyMute);
    };
  }, [isElectron, audioEnabled, normalizedUrl]);

  // Focus handling hint when switching into Mouse-Only vs Mouse+Keyboard
  useEffect(() => {
    if (!interactive || inputMode !== 'mouse') return;
    // Blur keyboard focus if leaving Mouse+Keyboard mode
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && (activeEl.tagName === 'IFRAME' || activeEl.tagName === 'WEBVIEW')) {
      activeEl.blur();
    }
  }, [interactive, inputMode]);

  const effectiveSrc = normalizedUrl
    ? useProxy
      ? buildBrowserProxyUrl(normalizedUrl)
      : normalizedUrl
    : null;

  const patchInput = (updater: (inp: BroadcastInput) => BroadcastInput) => {
    onUpdateInput?.(input.id, updater);
  };

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    const nextUrl = normalizeBrowserUrl(addressDraft);
    if (!nextUrl) return;
    setAddressDraft(nextUrl);
    patchInput((cur) => ({
      ...cur,
      sourceUrl: nextUrl,
      browserReloadNonce: (cur.browserReloadNonce ?? 0) + 1,
    }));
  };

  const handleBack = () => {
    if (isElectron && webviewRef.current?.canGoBack?.()) {
      webviewRef.current.goBack?.();
      return;
    }
    try {
      iframeRef.current?.contentWindow?.history.back();
    } catch {
      // Cross-origin iframe history navigation blocked by browser
    }
  };

  const handleForward = () => {
    if (isElectron && webviewRef.current?.canGoForward?.()) {
      webviewRef.current.goForward?.();
      return;
    }
    try {
      iframeRef.current?.contentWindow?.history.forward();
    } catch {
      // Cross-origin iframe history navigation blocked by browser
    }
  };

  const handleReload = () => {
    if (isElectron && webviewRef.current?.reload) {
      webviewRef.current.reload();
      return;
    }
    setNavNonce((n) => n + 1);
    patchInput((cur) => ({
      ...cur,
      browserReloadNonce: (cur.browserReloadNonce ?? 0) + 1,
    }));
  };

  const handleKeyDownCapture = (e: React.KeyboardEvent) => {
    if (interactive && inputMode === 'mouse') {
      // Mouse-only mode blocks keyboard typing inside the browser surface
      e.preventDefault();
      e.stopPropagation();
    } else if (interactive && inputMode === 'mouse-keyboard') {
      // Keep keystrokes inside the browser surface and away from global hotkeys
      e.stopPropagation();
    }
  };

  const iframeAllow = audioEnabled
    ? 'autoplay; encrypted-media; fullscreen; microphone; camera; clipboard-read; clipboard-write'
    : 'encrypted-media; fullscreen';

  return (
    <div
      className="absolute inset-0 flex flex-col bg-zinc-950"
      onClick={(e) => {
        if (interactive) e.stopPropagation();
      }}
    >
      {/* Compact Browser Control Bar on Preview Monitor */}
      {role === 'preview' && (
        <div
          className="relative z-20 shrink-0 h-7 px-1.5 flex items-center gap-1 bg-[#0b1220]/95 border-b border-white/15 text-[10px]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleBack}
            title="Back"
            className="w-5 h-5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleForward}
            title="Forward"
            className="w-5 h-5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 flex items-center justify-center shrink-0"
          >
            <ArrowRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleReload}
            title="Reload page"
            className="w-5 h-5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 flex items-center justify-center shrink-0"
          >
            <RotateCw className="w-3 h-3" />
          </button>

          <form onSubmit={handleNavigate} className="flex items-center gap-1 flex-1 min-w-0">
            <input
              type="text"
              value={addressDraft}
              onChange={(e) => setAddressDraft(e.target.value)}
              placeholder="Enter web address (e.g. bbc.com)"
              className="flex-1 min-w-0 h-5 px-1.5 rounded bg-zinc-950 border border-white/15 text-[10px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
            />
            <button
              type="submit"
              className="h-5 px-1.5 rounded bg-studio-sec hover:bg-studio-sec-hover text-white border border-studio-pri/50 font-medium shrink-0"
            >
              Go
            </button>
          </form>

          {/* Inside Navigation Toggle */}
          <button
            type="button"
            onClick={() =>
              patchInput((cur) => ({ ...cur, browserInteractive: !cur.browserInteractive }))
            }
            title={
              interactive
                ? 'Inside navigation active — click to lock'
                : 'Activate inside navigation to interact directly with the webpage'
            }
            className={`h-5 px-1.5 rounded border flex items-center gap-0.5 shrink-0 font-medium transition-colors ${
              interactive
                ? 'bg-emerald-700 text-white border-emerald-400/80'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <Hand className="w-2.5 h-2.5" />
            <span>{interactive ? 'Nav ON' : 'Nav'}</span>
          </button>

          {/* Mouse Only vs Mouse + Keyboard */}
          <button
            type="button"
            disabled={!interactive}
            onClick={() =>
              patchInput((cur) => ({
                ...cur,
                browserInputMode:
                  cur.browserInputMode === 'mouse-keyboard' ? 'mouse' : 'mouse-keyboard',
              }))
            }
            title={
              inputMode === 'mouse-keyboard'
                ? 'Mode: Mouse + Keyboard (global hotkeys paused while navigating)'
                : 'Mode: Mouse Only (switch to Mouse + Keyboard to type)'
            }
            className={`h-5 px-1.5 rounded border flex items-center gap-0.5 shrink-0 disabled:opacity-40 transition-colors ${
              inputMode === 'mouse-keyboard' && interactive
                ? 'bg-sky-700 text-white border-sky-400/80'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            {inputMode === 'mouse-keyboard' ? (
              <>
                <Keyboard className="w-2.5 h-2.5" />
                <span>M+KB</span>
              </>
            ) : (
              <>
                <MousePointer2 className="w-2.5 h-2.5" />
                <span>Mouse</span>
              </>
            )}
          </button>

          {/* Audio On/Off */}
          <button
            type="button"
            onClick={() =>
              patchInput((cur) => ({
                ...cur,
                browserAudioEnabled: !cur.browserAudioEnabled,
                audio: { ...cur.audio, muted: Boolean(cur.browserAudioEnabled) },
              }))
            }
            title={audioEnabled ? 'Browser audio ON — click to mute' : 'Browser audio muted — click to allow sound'}
            className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
              audioEnabled
                ? 'bg-emerald-700 text-white border-emerald-400/80'
                : 'bg-zinc-900 text-zinc-400 border-white/15 hover:text-white'
            }`}
          >
            {audioEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
          </button>

          {/* Web-mode Proxy toggle for sites blocking iframes */}
          {!isElectron && (
            <button
              type="button"
              onClick={() =>
                patchInput((cur) => ({
                  ...cur,
                  browserUseProxy: !cur.browserUseProxy,
                  browserReloadNonce: (cur.browserReloadNonce ?? 0) + 1,
                }))
              }
              title={
                useProxy
                  ? 'Proxy mode ON (bypasses X-Frame-Options) — click for Direct'
                  : 'Direct mode — click to enable Proxy if a site refuses to connect'
              }
              className={`h-5 px-1.5 rounded border flex items-center gap-0.5 shrink-0 transition-colors ${
                useProxy
                  ? 'bg-amber-600 text-white border-amber-400/80'
                  : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
              }`}
            >
              <Shield className="w-2.5 h-2.5" />
              <span>{useProxy ? 'Proxy' : 'Direct'}</span>
            </button>
          )}
        </div>
      )}

      {/* Viewport */}
      <div
        className="relative flex-1 min-h-0 bg-white overflow-hidden"
        onKeyDownCapture={handleKeyDownCapture}
        data-browser-nav-mode={interactive ? inputMode : 'locked'}
      >
        {!effectiveSrc ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-slate-950 text-zinc-300 px-4 text-center">
            <Globe className="w-7 h-7 text-studio-pri-hi opacity-80" />
            <div className="text-xs font-semibold text-white">No Web Address Set</div>
            <div className="text-[10.5px] text-zinc-400 max-w-xs">
              Enter a website address in the bar above (for example <span className="text-zinc-200">wikipedia.org</span>) and click Go.
            </div>
          </div>
        ) : isElectron ? (
          React.createElement('webview', {
            key: `${input.id}-${role}-${reloadNonce}-${navNonce}`,
            ref: (el: HTMLElement | null) => {
              webviewRef.current = el as ElectronWebviewElement | null;
            },
            src: effectiveSrc,
            allowpopups: 'true',
            className: `w-full h-full border-0 ${
              interactive ? 'pointer-events-auto' : 'pointer-events-none'
            }`,
          })
        ) : (
          <iframe
            key={`${input.id}-${role}-${useProxy ? 'p' : 'd'}-${reloadNonce}-${navNonce}-${audioEnabled ? 'a1' : 'a0'}`}
            ref={iframeRef}
            src={effectiveSrc}
            title={input.name || (role === 'preview' ? 'Browser Preview' : 'Browser Program')}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
            allow={iframeAllow}
            referrerPolicy="no-referrer"
            className={`w-full h-full border-0 bg-white ${
              interactive ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          />
        )}

        {/* Thin non-blocking indicator badge when mouse-only shield is active */}
        {interactive && inputMode === 'mouse' && (
          <div
            tabIndex={-1}
            className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[9px] text-zinc-200 pointer-events-none"
          >
            Mouse Only
          </div>
        )}
      </div>
    </div>
  );
};
