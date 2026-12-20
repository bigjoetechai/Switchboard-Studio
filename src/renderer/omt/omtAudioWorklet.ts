/**
 * Renderer helper managing the OMT AudioWorklet ring buffer player.
 * Audio stays muted by default unless the OMT input is actively routed to Program.
 */
export class OmtAudioWorkletPlayer {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private gainNode: GainNode | null = null;
  private initPromise: Promise<void> | null = null;
  private muted = true;
  private volume = 1;
  private disposed = false;

  async ensureReady(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.node) return true;
    if (!this.initPromise) {
      this.initPromise = this.init().catch((err) => {
        console.warn('[OMT Audio] AudioWorklet initialization failed:', err);
        this.initPromise = null;
      });
    }
    await this.initPromise;
    return Boolean(this.node);
  }

  private async init() {
    if (typeof window === 'undefined' || !window.AudioContext) return;
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('/omt-audio-worklet.js');
    if (this.disposed) {
      await ctx.close().catch(() => {});
      return;
    }
    const node = new AudioWorkletNode(ctx, 'omt-ring-buffer-processor', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    const gain = ctx.createGain();
    gain.gain.value = this.muted ? 0 : this.volume;
    node.connect(gain);
    gain.connect(ctx.destination);

    node.port.postMessage({ type: 'mute', muted: this.muted });
    this.ctx = ctx;
    this.node = node;
    this.gainNode = gain;
  }

  pushPlanarFloat32(buffer: ArrayBuffer, channels: number, samplesPerChannel: number) {
    if (!this.node || this.disposed) return;
    if (this.ctx?.state === 'suspended' && !this.muted) {
      void this.ctx.resume().catch(() => {});
    }
    this.node.port.postMessage(
      {
        type: 'audio',
        channels,
        samplesPerChannel,
        buffer,
      },
      [buffer]
    );
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.node) {
      this.node.port.postMessage({ type: 'mute', muted });
    }
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
    if (!muted && this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1.5, volume));
    if (this.gainNode && this.ctx && !this.muted) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  dispose() {
    this.disposed = true;
    try {
      this.node?.port.postMessage({ type: 'clear' });
      this.node?.disconnect();
      this.gainNode?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
    }
    this.node = null;
    this.gainNode = null;
    this.ctx = null;
  }
}
