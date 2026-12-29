/**
 * Core data model for Switchboard Virtual Set / Multi-Box inputs.
 * All coordinates are normalized to [0..1] relative to the composite frame
 * with origin (0, 0) at the top-left corner.
 */

export interface VirtualSetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type VirtualSetLayerKind = 'background' | 'borders' | 'box';

export interface VirtualSetLayer {
  id: string;
  /** Human-readable layer label shown in the Setup tab dropdown (e.g. "Background", "Box1"). */
  name: string;
  kind: VirtualSetLayerKind;
  sourceId: string | null;
  visible: boolean;
  rect: VirtualSetRect;
  /** Optional box index (1-based) for placeholder numbering on box layers. */
  boxNumber?: number;
}

export type VirtualSetSpeed = 'F' | 'M' | 'S' | 'C';

export type VirtualSetFitMode = 'fit' | 'crop';

export interface VirtualSetPresetDurations {
  F: number;
  M: number;
  S: number;
}

export interface VirtualSetCameraState {
  /** Active preset key: 'overviewA', 'overviewB', 'box1', 'box2', ... */
  view: 'overviewA' | 'overviewB' | 'box1' | 'box2' | string;
  /** Highlighted transition speed preset; null when user enters a custom duration. */
  speed: VirtualSetSpeed | null;
  /** Current transition duration in milliseconds (0 for instant cut). */
  durationMs: number;
  /** Optional custom view rect saved into Overview B (defaults to full overview). */
  overviewBRect?: VirtualSetRect;
  /** How target boxes whose aspect differs from the output frame are framed. */
  fitMode: VirtualSetFitMode;
  /** Configurable durations for Fast / Medium / Slow speed buttons. */
  presetDurationsMs: VirtualSetPresetDurations;
}

export interface VirtualSetInput {
  id: string;
  number: number;
  template: string;
  layers: VirtualSetLayer[];
  camera: VirtualSetCameraState;
}

export type VirtualSetBackdropStyle =
  | 'multi-diamond'
  | 'slate-grid'
  | 'studio-horizon'
  | 'cobalt-mesh'
  | 'prism-bars';

export interface VirtualSetTemplateDefinition {
  id: string;
  name: string;
  description: string;
  backdropStyle: VirtualSetBackdropStyle;
  accentColor: string;
  secondaryColor: string;
  borderColor: string;
  borderWidthPct: number;
  layers: VirtualSetLayer[];
}

export interface CameraTransform2D {
  scaleX: number;
  scaleY: number;
  translateX: number;
  translateY: number;
}

export interface CameraTransitionState {
  from: VirtualSetRect;
  to: VirtualSetRect;
  startTimeMs: number;
  durationMs: number;
}

export interface ExportedVirtualSetLayer {
  id: string;
  name: string;
  kind: VirtualSetLayerKind;
  sourceName: string | null;
  visible: boolean;
  rect: VirtualSetRect;
  boxNumber?: number;
}

export interface ExportedVirtualSetConfig {
  format: 'switchboard-virtualset';
  version: 1;
  template: string;
  name: string;
  exportedAt: string;
  layers: ExportedVirtualSetLayer[];
  camera: VirtualSetCameraState;
}
