import { DesktopCaptureSource, DesktopDisplayInfo } from './broadcast';

export interface SwitchboardDesktopBridge {
  isDesktop: boolean;
  platform: string;
  arch: string;
  getDisplays: () => Promise<DesktopDisplayInfo[]>;
  openExternalDisplay: (opts: {
    displayIndex: number;
    sourceUrl: string;
    customBounds?: { x: number; y: number; width: number; height: number } | null;
    hideCursor?: boolean;
    onTop?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  closeExternalDisplay: () => Promise<{ ok: boolean }>;
  getDesktopCaptureSources: () => Promise<DesktopCaptureSource[]>;
  selectCaptureSource: (sourceId: string) => Promise<{ ok: boolean }>;
  pickRecordingFolder: () => Promise<{ ok: boolean; folderPath?: string; label?: string }>;
  setAlwaysOnTop: (enabled: boolean) => Promise<{ ok: boolean }>;
  minimizeWindow: () => Promise<{ ok: boolean }>;
  setConfirmOnClose: (enabled: boolean) => Promise<{ ok: boolean }>;
  getLanConfig: () => Promise<{ enabled: boolean; lanUrl?: string; port?: number }>;
  setLanAccess: (enabled: boolean) => Promise<{ ok: boolean; requiresRestart?: boolean; lanUrl?: string }>;
}

declare global {
  interface Window {
    switchboardDesktop?: SwitchboardDesktopBridge;
  }
}

export {};
