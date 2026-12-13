import React from 'react';
import { X } from 'lucide-react';
import { BroadcastInput, OverlayChannelState } from '../types/broadcast';

interface MultiViewerViewProps {
  open: boolean;
  onClose: () => void;
  inputs: BroadcastInput[];
  previewId: string;
  programId: string;
  overlays: OverlayChannelState[];
  registerMvCanvas: (slotKey: string, canvas: HTMLCanvasElement | null) => void;
  onSelectPreview: (id: string) => void;
  onCutToProgram: (id: string) => void;
  onCut: () => void;
  onAuto: () => void;
}

export const MultiViewerView: React.FC<MultiViewerViewProps> = ({
  open,
  onClose,
  inputs,
  previewId,
  programId,
  overlays,
  registerMvCanvas,
  onSelectPreview,
  onCutToProgram,
  onCut,
  onAuto,
}) => {
  if (!open) return null;

  const visibleInputs = inputs.slice(0, 8);

  return (
    <div className="fixed inset-0 z-40 bg-studio-bg flex flex-col">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-studio-card/95 backdrop-blur-xl border-b border-white/[0.08] shadow-lg">
        <div className="flex items-center gap-3">
          <span className="text-sm font-display font-semibold text-white">
            Broadcast MultiViewer · 10-Up Control Wall
          </span>
          <span className="text-xs text-zinc-400">
            Click input for Preview · Double-click to Cut to Program
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCut}
            className="px-3 py-1.5 text-xs font-semibold bg-zinc-800 hover:bg-studio-sec/72 hover:backdrop-blur-md text-white border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-lg transition-all"
          >
            CUT (Space)
          </button>
          <button
            type="button"
            onClick={onAuto}
            className="px-3 py-1.5 text-xs font-semibold bg-studio-sec/80 hover:bg-studio-sec-hover/88 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_10px_var(--t-glow-2)] rounded-lg transition-all"
          >
            AUTO (Enter)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md text-zinc-200 hover:text-white border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-lg flex items-center gap-1 transition-all"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit MultiView</span>
          </button>
        </div>
      </div>

      {/* Main Wall */}
      <div className="flex-1 p-3.5 flex flex-col gap-3.5 overflow-y-auto">
        {/* Top Row: Preview & Program */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="bg-zinc-900/80 border border-emerald-500/60 ring-1 ring-emerald-500/40 rounded-xl overflow-hidden flex flex-col shadow-lg shadow-black/40">
            <div className="px-3 py-1.5 bg-emerald-950 flex items-center justify-between border-b border-emerald-800/60">
              <span className="text-xs font-mono-tabular font-semibold text-emerald-300">PREVIEW</span>
              <span className="text-xs text-emerald-50">
                {inputs.find((i) => i.id === previewId)?.name}
              </span>
            </div>
            <div className="aspect-video bg-black">
              <canvas
                ref={(el) => registerMvCanvas('__mv_preview__', el)}
                width={640}
                height={360}
                className="w-full h-full block object-contain"
              />
            </div>
          </div>

          <div className="bg-zinc-900/80 border border-red-500/70 ring-1 ring-red-500/50 rounded-xl overflow-hidden flex flex-col shadow-lg shadow-black/40">
            <div className="px-3 py-1.5 bg-red-950 flex items-center justify-between border-b border-red-800/60">
              <span className="text-xs font-mono-tabular font-semibold text-red-300">PROGRAM</span>
              <span className="text-xs text-red-50">
                {inputs.find((i) => i.id === programId)?.name}
              </span>
            </div>
            <div className="aspect-video bg-black">
              <canvas
                ref={(el) => registerMvCanvas('__mv_program__', el)}
                width={640}
                height={360}
                className="w-full h-full block object-contain"
              />
            </div>
          </div>
        </div>

        {/* Bottom 8-Up Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {visibleInputs.map((inp) => {
            const isProgram = inp.id === programId;
            const isPreview = inp.id === previewId;
            const isOvl = overlays.some((o) => o.active && o.inputId === inp.id);
            const border = isProgram
              ? 'ring-2 ring-red-500 border-transparent'
              : isPreview
              ? 'ring-2 ring-emerald-500 border-transparent'
              : 'border-white/[0.08] hover:border-white/25';

            return (
              <div
                key={inp.id}
                onClick={() => onSelectPreview(inp.id)}
                onDoubleClick={() => onCutToProgram(inp.id)}
                className={`bg-zinc-900/80 border ${border} rounded-xl overflow-hidden cursor-pointer flex flex-col transition-all duration-150`}
              >
                <div className="aspect-video bg-black relative">
                  <canvas
                    ref={(el) => registerMvCanvas(inp.id, el)}
                    width={320}
                    height={180}
                    className="w-full h-full block object-cover"
                  />
                  <div className="absolute bottom-0 inset-x-0 px-2.5 py-1.5 bg-gradient-to-t from-black/90 via-black/60 to-transparent flex items-center justify-between">
                    <span className="text-[11px] font-medium text-white truncate">
                      {inp.number}. {inp.name}
                    </span>
                    <span className="text-[10px] font-mono-tabular font-bold">
                      {isProgram ? (
                        <span className="text-red-400">PGM</span>
                      ) : isPreview ? (
                        <span className="text-emerald-400">PVW</span>
                      ) : isOvl ? (
                        <span className="text-amber-400">OVL</span>
                      ) : null}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
