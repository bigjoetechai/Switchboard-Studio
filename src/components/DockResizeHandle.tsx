import React, { useRef, useState } from 'react';

interface DockResizeHandleProps {
  /** 'vertical' resizes left/right neighbors; 'horizontal' resizes top/bottom neighbors. */
  orientation: 'vertical' | 'horizontal';
  label: string;
  onDragStart?: () => void;
  onDragDelta: (deltaPx: number) => void;
  onDragEnd?: () => void;
  onReset?: () => void;
  className?: string;
}

/**
 * Pointer-capture resize handle shown between docks when docks are unlocked.
 * Double-clicking resets the associated dock to its default size.
 */
export const DockResizeHandle: React.FC<DockResizeHandleProps> = ({
  orientation,
  label,
  onDragStart,
  onDragDelta,
  onDragEnd,
  onReset,
  className = '',
}) => {
  const [dragging, setDragging] = useState(false);
  const lastPosRef = useRef<number>(0);

  const isVertical = orientation === 'vertical';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    lastPosRef.current = isVertical ? e.clientX : e.clientY;
    setDragging(true);
    onDragStart?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const pos = isVertical ? e.clientX : e.clientY;
    const delta = pos - lastPosRef.current;
    if (delta !== 0) {
      lastPosRef.current = pos;
      onDragDelta(delta);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    setDragging(false);
    onDragEnd?.();
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      title={`${label} (drag to resize · double-click to reset)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onReset?.();
      }}
      className={`group shrink-0 flex items-center justify-center touch-none select-none z-20 transition-colors ${
        isVertical
          ? 'w-2 cursor-col-resize max-lg:hidden self-stretch'
          : 'h-2 cursor-row-resize w-full'
      } ${className}`}
    >
      <div
        className={`rounded-full transition-all ${
          isVertical ? 'w-[3px] h-10 group-hover:h-16' : 'h-[3px] w-16 group-hover:w-24'
        } ${
          dragging
            ? 'bg-studio-pri shadow-[0_0_8px_var(--t-glow)] scale-110'
            : 'bg-studio-pri/45 group-hover:bg-studio-pri'
        }`}
      />
    </div>
  );
};
