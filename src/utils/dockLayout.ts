export interface DockLayoutState {
  locked: boolean;
  /** Preview monitor relative flex weight (default 1.0) */
  previewFlex: number;
  /** Center Transition & T-Bar Console width in px (default 206) */
  centerWidth: number;
  /** Program monitor relative flex weight (default 1.0) */
  programFlex: number;
  /** Vertical 9:16 monitor width in px (default 200) */
  verticalWidth: number;
  /** Optional explicit MonitorDeck height in px; null = natural height */
  monitorDeckHeight: number | null;
  /** Right-side Audio Mixer & Studio Tools dock width in px (default 440) */
  studioDockWidth: number;
  /** Optional explicit Virtual Set panel height in px; null = compact auto height */
  virtualSetHeight: number | null;
}

export const DOCK_LAYOUT_STORAGE_KEY = 'switchboard_dock_layout_v1';

export const DEFAULT_DOCK_LAYOUT: Readonly<DockLayoutState> = Object.freeze({
  locked: true,
  previewFlex: 1,
  centerWidth: 206,
  programFlex: 1,
  verticalWidth: 200,
  monitorDeckHeight: null,
  studioDockWidth: 440,
  virtualSetHeight: null,
});

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function loadDockLayout(): DockLayoutState {
  if (typeof window === 'undefined') return { ...DEFAULT_DOCK_LAYOUT };
  try {
    const raw = window.localStorage.getItem(DOCK_LAYOUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DOCK_LAYOUT };
    const parsed = JSON.parse(raw) as Partial<DockLayoutState>;
    return {
      locked: typeof parsed.locked === 'boolean' ? parsed.locked : DEFAULT_DOCK_LAYOUT.locked,
      previewFlex:
        typeof parsed.previewFlex === 'number'
          ? clampNum(parsed.previewFlex, 0.5, 2.5)
          : DEFAULT_DOCK_LAYOUT.previewFlex,
      centerWidth:
        typeof parsed.centerWidth === 'number'
          ? clampNum(Math.round(parsed.centerWidth), 160, 380)
          : DEFAULT_DOCK_LAYOUT.centerWidth,
      programFlex:
        typeof parsed.programFlex === 'number'
          ? clampNum(parsed.programFlex, 0.5, 2.5)
          : DEFAULT_DOCK_LAYOUT.programFlex,
      verticalWidth:
        typeof parsed.verticalWidth === 'number'
          ? clampNum(Math.round(parsed.verticalWidth), 140, 380)
          : DEFAULT_DOCK_LAYOUT.verticalWidth,
      monitorDeckHeight:
        typeof parsed.monitorDeckHeight === 'number'
          ? clampNum(Math.round(parsed.monitorDeckHeight), 200, 720)
          : null,
      studioDockWidth:
        typeof parsed.studioDockWidth === 'number'
          ? clampNum(Math.round(parsed.studioDockWidth), 260, 780)
          : DEFAULT_DOCK_LAYOUT.studioDockWidth,
      virtualSetHeight:
        typeof parsed.virtualSetHeight === 'number'
          ? clampNum(Math.round(parsed.virtualSetHeight), 150, 380)
          : null,
    };
  } catch {
    return { ...DEFAULT_DOCK_LAYOUT };
  }
}

export function saveDockLayout(layout: DockLayoutState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DOCK_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage quota errors
  }
}
