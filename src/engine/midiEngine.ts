import { MidiActionType, MidiMapping } from '../types/broadcast';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface MidiMessageEventData {
  channel: number; // 1..16
  messageType: 'cc' | 'note';
  ccOrNote: number; // 0..127
  value: number; // 0..127
}

export interface MidiActionCallbacks {
  onTBar: (norm01: number) => void;
  onCut: () => void;
  onAuto: () => void;
  onFtb: () => void;
  onMasterVolume: (vol0to15: number) => void;
  onMasterMute: () => void;
  onInputVolume: (inputId: string, vol0to15: number) => void;
  onInputMute: (inputId: string) => void;
}

interface WebMidiAccessLike {
  inputs: { forEach: (cb: (inp: WebMidiInputLike) => void) => void };
  onstatechange: (() => void) | null;
}

interface WebMidiInputLike {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
  state?: string;
  onmidimessage: ((e: { data: Uint8Array | null }) => void) | null;
}

export class StudioMidiEngine {
  private access: WebMidiAccessLike | null = null;
  private enabled = false;
  private mappings: MidiMapping[] = [];
  private callbacks: MidiActionCallbacks | null = null;
  private learnCallback: ((msg: MidiMessageEventData) => void) | null = null;
  private onDevicesChanged: ((devices: MidiDeviceInfo[]) => void) | null = null;

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof (navigator as Navigator & { requestMIDIAccess?: unknown }).requestMIDIAccess === 'function';
  }

  public setCallbacks(cb: MidiActionCallbacks) {
    this.callbacks = cb;
  }

  public setMappings(mappings: MidiMapping[]) {
    this.mappings = mappings;
  }

  public setDevicesListener(cb: (devices: MidiDeviceInfo[]) => void) {
    this.onDevicesChanged = cb;
  }

  public startLearn(cb: (msg: MidiMessageEventData) => void) {
    this.learnCallback = cb;
  }

  public cancelLearn() {
    this.learnCallback = null;
  }

  public getDevices(): MidiDeviceInfo[] {
    if (!this.access) return [];
    const list: MidiDeviceInfo[] = [];
    this.access.inputs.forEach((inp) => {
      list.push({
        id: inp.id,
        name: inp.name || 'MIDI Controller',
        manufacturer: inp.manufacturer || '',
        state: inp.state || 'connected',
      });
    });
    return list;
  }

  public async setEnabled(enable: boolean): Promise<{ ok: boolean; devices: MidiDeviceInfo[]; error?: string }> {
    this.enabled = enable;
    if (!enable) {
      this.detachInputs();
      return { ok: true, devices: [] };
    }
    if (!this.isSupported()) {
      return { ok: false, devices: [], error: 'Web MIDI is not supported in this browser.' };
    }
    try {
      if (!this.access) {
        const nav = navigator as unknown as {
          requestMIDIAccess: () => Promise<WebMidiAccessLike>;
        };
        const granted = await nav.requestMIDIAccess();
        this.access = granted;
        granted.onstatechange = () => {
          if (this.enabled) {
            this.attachInputs();
          }
          this.onDevicesChanged?.(this.getDevices());
        };
      }
      this.attachInputs();
      const devices = this.getDevices();
      this.onDevicesChanged?.(devices);
      return { ok: true, devices };
    } catch {
      return { ok: false, devices: [], error: 'MIDI permission denied or unavailable.' };
    }
  }

  private attachInputs() {
    if (!this.access) return;
    this.access.inputs.forEach((inp) => {
      inp.onmidimessage = (e) => {
        if (e.data) this.handleMidiMessage(e.data);
      };
    });
  }

  private detachInputs() {
    if (!this.access) return;
    this.access.inputs.forEach((inp) => {
      inp.onmidimessage = null;
    });
  }

  private handleMidiMessage(data: Uint8Array) {
    if (!data || data.length < 3) return;
    const status = data[0];
    const typeNibble = status & 0xf0;
    const channel = (status & 0x0f) + 1;
    const d1 = data[1];
    const d2 = data[2];

    let messageType: 'cc' | 'note' | null = null;
    if (typeNibble === 0xb0) {
      messageType = 'cc';
    } else if (typeNibble === 0x90 && d2 > 0) {
      messageType = 'note';
    } else {
      return;
    }

    const parsed: MidiMessageEventData = {
      channel,
      messageType,
      ccOrNote: d1,
      value: d2,
    };

    if (this.learnCallback) {
      const cb = this.learnCallback;
      this.learnCallback = null;
      cb(parsed);
      return;
    }

    if (!this.enabled || !this.callbacks) return;

    for (const m of this.mappings) {
      if (
        m.channel === parsed.channel &&
        m.messageType === parsed.messageType &&
        m.ccOrNote === parsed.ccOrNote
      ) {
        this.dispatchAction(m.action, parsed, m.targetInputId);
      }
    }
  }

  private dispatchAction(action: MidiActionType, msg: MidiMessageEventData, targetInputId?: string) {
    if (!this.callbacks) return;
    const norm = Math.max(0, Math.min(1, msg.value / 127));
    switch (action) {
      case 'tbar':
        this.callbacks.onTBar(norm);
        break;
      case 'cut':
        if (msg.messageType === 'note' || msg.value >= 64) this.callbacks.onCut();
        break;
      case 'auto':
        if (msg.messageType === 'note' || msg.value >= 64) this.callbacks.onAuto();
        break;
      case 'ftb':
        if (msg.messageType === 'note' || msg.value >= 64) this.callbacks.onFtb();
        break;
      case 'master-volume':
        this.callbacks.onMasterVolume(Number((norm * 1.5).toFixed(2)));
        break;
      case 'master-mute':
        if (msg.messageType === 'note' || msg.value >= 64) this.callbacks.onMasterMute();
        break;
      case 'input-volume':
        if (targetInputId) this.callbacks.onInputVolume(targetInputId, Number((norm * 1.5).toFixed(2)));
        break;
      case 'input-mute':
        if (targetInputId && (msg.messageType === 'note' || msg.value >= 64)) {
          this.callbacks.onInputMute(targetInputId);
        }
        break;
    }
  }
}

export const studioMidiEngine = new StudioMidiEngine();
