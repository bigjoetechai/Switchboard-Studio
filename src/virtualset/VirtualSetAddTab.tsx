import React, { useEffect, useRef, useState } from 'react';
import { Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { VirtualSetInput, VirtualSetTemplateDefinition } from './types';
import { VIRTUAL_SET_TEMPLATES } from './templates';
import { renderTemplateThumbnail } from './proceduralArt';
import { parseImportedVirtualSet, type InputNameRef } from './serialization';

interface TemplateCardProps {
  template: VirtualSetTemplateDefinition;
  selected: boolean;
  onSelect: (templateId: string) => void;
}

const TemplateCard: React.FC<TemplateCardProps> = ({ template, selected, onSelect }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (canvasRef.current) {
      renderTemplateThumbnail(canvasRef.current, template);
    }
  }, [template]);

  const boxCount = template.layers.filter((l) => l.kind === 'box').length;

  return (
    <button
      type="button"
      onClick={() => onSelect(template.id)}
      className={`group text-left rounded-lg border p-1.5 transition-all cursor-pointer ${
        selected
          ? 'bg-emerald-600/15 border-emerald-400 ring-1 ring-emerald-400/50 text-white'
          : 'bg-zinc-950/85 border-white/10 hover:border-white/25 text-zinc-200'
      }`}
    >
      <div className="relative w-full aspect-video rounded overflow-hidden bg-zinc-900 border border-white/10">
        <canvas
          ref={canvasRef}
          width={256}
          height={144}
          className="w-full h-full block object-cover"
        />
        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[9px] font-mono-tabular rounded bg-zinc-950/85 text-zinc-200 border border-white/15">
          {boxCount} {boxCount === 1 ? 'Box' : 'Boxes'}
        </span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
        <span className="text-[11px] font-semibold truncate">{template.name}</span>
        {selected && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
      </div>
      <p className="text-[10px] text-zinc-400 leading-tight mt-0.5 px-0.5 line-clamp-2">
        {template.description}
      </p>
    </button>
  );
};

interface VirtualSetAddTabProps {
  selectedTemplateId: string;
  onSelectTemplateId: (templateId: string) => void;
  existingInputs: readonly InputNameRef[];
  nextNumber: number;
  onImportVirtualSet: (vs: VirtualSetInput, suggestedName: string, notice: string) => void;
}

/**
 * Template picker + JSON import panel displayed inside Add Input -> Virtual Set.
 */
export const VirtualSetAddTab: React.FC<VirtualSetAddTabProps> = ({
  selectedTemplateId,
  onSelectTemplateId,
  existingInputs,
  nextNumber,
  onImportVirtualSet,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const handleImportFile = async (file: File) => {
    setImportError(null);
    setImportStatus(null);
    try {
      const text = await file.text();
      const newId = `inp-vs-${Date.now()}`;
      const result = parseImportedVirtualSet(text, newId, nextNumber, existingInputs);
      const notice =
        result.missingSourceNames.length > 0
          ? `Imported "${result.suggestedName}" (${result.matchedCount} matched, missing: ${result.missingSourceNames.join(', ')})`
          : `Imported "${result.suggestedName}" (${result.matchedCount} input${result.matchedCount === 1 ? '' : 's'} linked)`;
      setImportStatus(notice);
      onImportVirtualSet(result.virtualSet, result.suggestedName, notice);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse Virtual Set JSON.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-white">Multi-Box Layout Templates</div>
          <div className="text-[10.5px] text-zinc-400">
            Blank boxes display numbered placeholders until you assign live inputs in Setup.
          </div>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.virtualset.json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-white/15 flex items-center gap-1.5 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
        </div>
      </div>

      {importError && (
        <div className="px-2.5 py-1.5 rounded-md bg-red-950/60 border border-red-500/40 text-[11px] text-red-200 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{importError}</span>
        </div>
      )}
      {importStatus && (
        <div className="px-2.5 py-1.5 rounded-md bg-emerald-950/60 border border-emerald-500/40 text-[11px] text-emerald-200 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{importStatus}</span>
        </div>
      )}

      {VIRTUAL_SET_TEMPLATES.length === 0 ? (
        <div className="px-4 py-7 rounded-lg border border-dashed border-white/15 bg-zinc-950/60 text-center space-y-1">
          <div className="text-xs font-semibold text-zinc-200">No Multiview samples loaded</div>
          <div className="text-[11px] text-zinc-400">
            Use <span className="text-zinc-200 font-medium">Import JSON</span> above to add a custom layout, or switch to <span className="text-zinc-200 font-medium">Studio Desk Sets</span>.
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
          {VIRTUAL_SET_TEMPLATES.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              template={tpl}
              selected={selectedTemplateId === tpl.id}
              onSelect={onSelectTemplateId}
            />
          ))}
        </div>
      )}
    </div>
  );
};
