import React, { useEffect, useRef, useState } from 'react';
import { Minus, X } from 'lucide-react';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

interface FloatingStudioWindowProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
  onFocus: () => void;
  zIndex: number;
  isFocused: boolean;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  headerRight?: React.ReactNode;
  initialWidth?: number;
  initialHeight?: number;
  initialOffsetX?: number;
  initialOffsetY?: number;
  minWidth?: number;
  minHeight?: number;
  standout?: boolean;
  children: React.ReactNode;
}

export const FloatingStudioWindow: React.FC<FloatingStudioWindowProps> = ({
  open,
  minimized,
  onMinimize,
  onClose,
  onFocus,
  zIndex,
  isFocused,
  title,
  subtitle,
  icon,
  headerRight,
  initialWidth = 920,
  initialHeight = 580,
  initialOffsetX = 0,
  initialOffsetY = 0,
  minWidth = 540,
  minHeight = 380,
  standout = false,
  children,
}) => {
  const [rect, setRect] = useState<{ x: number; y: number; width: number; height: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 820;
    const w = Math.min(initialWidth, Math.max(minWidth, vw - 40));
    const h = Math.min(initialHeight, Math.max(minHeight, vh - 56));
    const x = Math.max(16, Math.round((vw - w) / 2) + initialOffsetX);
    const y = Math.max(20, Math.round((vh - h) / 2) + initialOffsetY);
    return { x, y, width: w, height: h };
  });

  const dragRef = useRef<{
    mode: 'move' | ResizeDir;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  // Keep window reachable if browser viewport shrinks
  useEffect(() => {
    const onResizeViewport = () => {
      setRect((prev) => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const clampedX = Math.max(-(prev.width - 140), Math.min(vw - 140, prev.x));
        const clampedY = Math.max(0, Math.min(vh - 44, prev.y));
        return clampedX === prev.x && clampedY === prev.y
          ? prev
          : { ...prev, x: clampedX, y: clampedY };
      });
    };
    window.addEventListener('resize', onResizeViewport);
    return () => window.removeEventListener('resize', onResizeViewport);
  }, []);

  const beginPointerOp = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | ResizeDir
  ) => {
    if (e.button !== 0) return;
    // Ignore drags started on interactive controls inside header
    if (mode === 'move') {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, input, select, textarea, a, label')) {
        return;
      }
    }
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.x,
      origY: rect.y,
      origW: rect.width,
      origH: rect.height,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const op = dragRef.current;
    if (!op) return;

    const dx = e.clientX - op.startX;
    const dy = e.clientY - op.startY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (op.mode === 'move') {
      // Allow dragging freely across the entire browser viewport (even outside the 1415x770 studio frame)
      const nextX = Math.max(-(op.origW - 140), Math.min(vw - 140, op.origX + dx));
      const nextY = Math.max(0, Math.min(vh - 44, op.origY + dy));
      setRect((prev) => ({ ...prev, x: nextX, y: nextY }));
      return;
    }

    let nextX = op.origX;
    let nextY = op.origY;
    let nextW = op.origW;
    let nextH = op.origH;
    const dir = op.mode;

    if (dir.includes('e')) {
      nextW = Math.max(minWidth, Math.min(vw + 240, op.origW + dx));
    }
    if (dir.includes('s')) {
      nextH = Math.max(minHeight, Math.min(vh + 120, op.origH + dy));
    }
    if (dir.includes('w')) {
      const proposedW = op.origW - dx;
      if (proposedW >= minWidth) {
        nextW = proposedW;
        nextX = op.origX + dx;
      } else {
        nextW = minWidth;
        nextX = op.origX + (op.origW - minWidth);
      }
    }
    if (dir.includes('n')) {
      const proposedH = op.origH - dy;
      const clampedY = Math.max(0, op.origY + dy);
      const actualDy = clampedY - op.origY;
      if (op.origH - actualDy >= minHeight) {
        nextH = op.origH - actualDy;
        nextY = clampedY;
      } else {
        nextH = minHeight;
        nextY = op.origY + (op.origH - minHeight);
      }
    }

    setRect({ x: nextX, y: nextY, width: nextW, height: nextH });
  };

  const endPointerOp = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  if (!open || minimized) return null;

  return (
    <div
      onPointerDown={onFocus}
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        zIndex,
      }}
      className={`fixed flex flex-col rounded-xl bg-studio-card overflow-hidden select-none transition-shadow duration-150 ${
        standout
          ? isFocused
            ? 'border-2 border-studio-pri-hi shadow-[0_32px_96px_rgba(0,0,0,0.96),0_0_0_2px_rgba(255,255,255,0.14),0_0_36px_var(--t-glow-2)]'
            : 'border-2 border-studio-pri/65 shadow-[0_24px_70px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.1)]'
          : isFocused
          ? 'border border-studio-pri/80 shadow-[0_28px_80px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.12)]'
          : 'border border-white/25 shadow-[0_20px_54px_rgba(0,0,0,0.86)]'
      }`}
    >
      {/* Crisp top accent trim for standout studio windows */}
      {standout && (
        <div
          aria-hidden="true"
          className="h-[3px] w-full shrink-0 bg-gradient-to-r from-studio-pri via-studio-pri-hi to-sky-400"
        />
      )}

      {/* Draggable Floating Window Header */}
      <div
        onPointerDown={(e) => beginPointerOp(e, 'move')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className={`shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b cursor-grab active:cursor-grabbing ${
          standout
            ? 'bg-studio-elev border-studio-pri/45'
            : isFocused
            ? 'bg-studio-elev border-studio-pri/35'
            : 'bg-studio-elev border-white/12'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
              standout
                ? 'bg-studio-pri text-white border border-white/30 shadow-[0_2px_10px_var(--t-glow-2)]'
                : 'bg-studio-sec border border-studio-pri/60 text-studio-pri-hi'
            }`}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-display font-semibold text-white leading-none truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[10px] text-zinc-400 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {headerRight}

          {/* Window Minimize & Close Controls (Top Right) */}
          <div className="flex items-center gap-1 pl-1.5 ml-0.5 border-l border-white/10 shrink-0">
            <button
              type="button"
              onClick={onMinimize}
              title={`Minimize ${title}`}
              aria-label={`Minimize ${title}`}
              className="w-6 h-6 rounded-md bg-zinc-900/90 hover:bg-studio-sec/80 border border-white/10 hover:border-studio-pri/50 text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title={`Close ${title}`}
              aria-label={`Close ${title}`}
              className="w-6 h-6 rounded-md bg-zinc-900/90 hover:bg-rose-600/90 border border-white/10 hover:border-rose-400/60 text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Window Content Area */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden select-text">
        {children}
      </div>

      {/* 4 Edge Resize Handles */}
      <div
        onPointerDown={(e) => beginPointerOp(e, 'n')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className="absolute top-0 left-3 right-3 h-1.5 cursor-ns-resize z-20"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => beginPointerOp(e, 's')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize z-20"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => beginPointerOp(e, 'w')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className="absolute left-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => beginPointerOp(e, 'e')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className="absolute right-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20"
        aria-hidden="true"
      />

      {/* 4 Corner Resize Handles */}
      <div
        onPointerDown={(e) => beginPointerOp(e, 'nw')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className="absolute top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize z-30"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => beginPointerOp(e, 'ne')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className="absolute top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize z-30"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => beginPointerOp(e, 'sw')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        className="absolute bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize z-30"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => beginPointerOp(e, 'se')}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerOp}
        onPointerCancel={endPointerOp}
        title="Drag corner or edges to resize"
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-0.5"
        aria-hidden="true"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" className="text-studio-pri-hi/60">
          <path d="M9 1L1 9M9 5L5 9M9 8.5L8.5 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
};
