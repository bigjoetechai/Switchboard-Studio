import React, { useCallback, useEffect, useRef } from 'react';

interface IntroSplashProps {
  onComplete: () => void;
}

export const IntroSplash: React.FC<IntroSplashProps> = ({ onComplete }) => {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedRef = useRef(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      finish();
    }, 3500);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        finish();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [finish]);

  return (
    <div
      role="presentation"
      onClick={finish}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) {
          finish();
        }
      }}
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden bg-studio-outer select-none animate-sb-intro-veil cursor-pointer"
    >
      {/* Subtle Broadcast Safe-Area Grid Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--t-border) 1px, transparent 1px), linear-gradient(to bottom, var(--t-border) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      {/* Ambient Radial Studio Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[540px] h-[540px] rounded-full blur-[120px] animate-sb-intro-glow"
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--t-pri) 46%, transparent) 0%, color-mix(in srgb, var(--t-sec) 26%, transparent) 45%, transparent 72%)',
        }}
      />

      {/* Horizontal Broadcast Calibration Sweep */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 h-px animate-sb-intro-scan-x"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, var(--t-pri-hi) 50%, transparent 100%)',
        }}
      />

      {/* Center Logo Lockup */}
      <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center">
        {/* Emblem + Orbital Broadcast Ring + Tally Pips */}
        <div className="relative flex items-center justify-center mb-6">
          {/* Outer SVG Signal Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 160 160"
            className="w-36 h-36 sm:w-40 sm:h-40 absolute pointer-events-none animate-sb-intro-ring"
          >
            <circle
              cx="80"
              cy="80"
              r="68"
              fill="none"
              stroke="var(--t-pri-hi)"
              strokeWidth="1.25"
              strokeDasharray="18 10 6 10"
              opacity="0.7"
            />
            <circle
              cx="80"
              cy="80"
              r="58"
              fill="none"
              stroke="var(--t-pri)"
              strokeWidth="1"
              opacity="0.4"
            />
          </svg>

          {/* Left Preview Tally Pip */}
          <span
            aria-hidden="true"
            className="absolute -left-12 sm:-left-16 flex items-center gap-1.5 animate-sb-intro-tally"
          >
            <span
              className="w-2 h-2 rounded-full shadow-[0_0_12px_var(--studio-preview-color)]"
              style={{ backgroundColor: 'var(--studio-preview-color)' }}
            />
            <span className="text-[9px] font-mono-tabular tracking-[0.2em] text-zinc-400">
              PVW
            </span>
          </span>

          {/* Switchboard Signature "s" Emblem */}
          <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-b from-studio-pri-hi via-studio-pri to-studio-sec border border-studio-pri-hi/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_18px_60px_var(--t-glow-2)] flex items-center justify-center overflow-hidden animate-sb-intro-emblem">
            <span className="relative z-10 text-white font-display font-extrabold text-5xl sm:text-6xl leading-none -mt-1 tracking-tight">
              s
            </span>
            {/* Diagonal Glass Sheen */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-sb-intro-sheen"
            />
          </div>

          {/* Right Program Tally Pip */}
          <span
            aria-hidden="true"
            className="absolute -right-12 sm:-right-16 flex items-center gap-1.5 animate-sb-intro-tally"
          >
            <span className="text-[9px] font-mono-tabular tracking-[0.2em] text-zinc-400">
              PGM
            </span>
            <span
              className="w-2 h-2 rounded-full shadow-[0_0_12px_var(--studio-output-color)]"
              style={{ backgroundColor: 'var(--studio-output-color)' }}
            />
          </span>
        </div>

        {/* Wordmark */}
        <h1 className="text-4xl sm:text-5xl font-display font-extrabold text-white leading-none animate-sb-intro-wordmark">
          Switchboard
        </h1>

        {/* Expanding Hairline Accent Rule */}
        <div
          aria-hidden="true"
          className="mt-4 h-[2px] w-44 sm:w-56 rounded-full animate-sb-intro-rule"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, var(--t-pri) 30%, var(--t-pri-hi) 50%, var(--t-pri) 70%, transparent 100%)',
          }}
        />

        {/* Subtitle */}
        <p className="mt-3 text-xs sm:text-sm tracking-[0.3em] uppercase text-studio-pri-hi/90 animate-sb-intro-tagline">
          Live Production Studio
        </p>
      </div>

      {/* Razor-Thin 7-Second Launch Progress Bar */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3px] bg-white/[0.06]">
        <div
          className="h-full w-full origin-left animate-sb-intro-progress"
          style={{
            background:
              'linear-gradient(90deg, var(--t-sec) 0%, var(--t-pri) 55%, var(--t-pri-hi) 100%)',
          }}
        />
      </div>

      {/* Subtle Skip Action */}
      <button
        type="button"
        onClick={finish}
        className="absolute bottom-5 right-5 z-20 px-3 py-1 text-[11px] font-medium text-zinc-400 hover:text-white bg-studio-card/70 hover:bg-studio-sec/80 border border-white/10 hover:border-studio-pri/50 rounded-md transition-colors"
      >
        Skip
      </button>
    </div>
  );
};
