import React, { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/700.css';
import App from './App.tsx';
import './index.css';

// Lazy-load secondary standalone routes so main studio preview doesn't burst-load all 6 apps at once
const RemoteControllerView = lazy(() =>
  import('./components/RemoteControllerView.tsx').then((m) => ({ default: m.RemoteControllerView }))
);
const NdiReceiverView = lazy(() =>
  import('./components/NdiReceiverView.tsx').then((m) => ({ default: m.NdiReceiverView }))
);
const OmtReceiverView = lazy(() =>
  import('./components/OmtReceiverView.tsx').then((m) => ({ default: m.OmtReceiverView }))
);
const TelestratorControllerView = lazy(() =>
  import('./components/TelestratorControllerView.tsx').then((m) => ({
    default: m.TelestratorControllerView,
  }))
);
const TeleprompterRemoteView = lazy(() =>
  import('./components/TeleprompterRemoteView.tsx').then((m) => ({
    default: m.TeleprompterRemoteView,
  }))
);
const GuestCallView = lazy(() =>
  import('./components/GuestCallView.tsx').then((m) => ({ default: m.GuestCallView }))
);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class StudioErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error || 'Unexpected display error'),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Switchboard UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = () => {
    try {
      const keysToClear: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('switchboard_')) keysToClear.push(key);
      }
      keysToClear.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen w-full bg-[#090c13] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-rose-500/40 bg-[#121622] p-6 space-y-4 shadow-2xl">
          <div className="text-base font-bold text-white">Switchboard encountered a display error</div>
          <p className="text-xs text-zinc-300 leading-relaxed break-words">
            {this.state.message || 'An unexpected error prevented the studio interface from rendering.'}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-sky-600 hover:bg-sky-500 text-white"
            >
              Reload Studio
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-zinc-800 hover:bg-zinc-700 border border-white/15 text-zinc-200"
            >
              Reset Saved State &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}

const pathname = window.location.pathname.replace(/\/+$/, '');
const isRemoteRoute = pathname === '/remote';
const isNdiRoute = pathname === '/ndi';
const isOmtRoute = pathname === '/omt';
const isTelestratorRoute = pathname === '/telestrator';
const isPrompterRoute = pathname === '/prompter';
const isCallRoute = pathname === '/call' || pathname.startsWith('/call/');

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StudioErrorBoundary>
      {isRemoteRoute || isNdiRoute || isOmtRoute || isTelestratorRoute || isPrompterRoute || isCallRoute ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#0a0d14] text-zinc-300 flex items-center justify-center text-sm">
              Loading Switchboard...
            </div>
          }
        >
          {isRemoteRoute ? (
            <RemoteControllerView />
          ) : isNdiRoute ? (
            <NdiReceiverView />
          ) : isOmtRoute ? (
            <OmtReceiverView />
          ) : isTelestratorRoute ? (
            <TelestratorControllerView />
          ) : isPrompterRoute ? (
            <TeleprompterRemoteView />
          ) : (
            <GuestCallView />
          )}
        </Suspense>
      ) : (
        <App />
      )}
    </StudioErrorBoundary>
  );
}
