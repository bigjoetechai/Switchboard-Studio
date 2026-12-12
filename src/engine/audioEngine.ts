import { AudioBusId, AudioBusState, AudioChannelConfig, AudioMasterSettings } from '../types/broadcast';

const AUDIO_BUS_IDS: AudioBusId[] = ['A', 'B', 'C', 'D'];

interface BusNodes {
  inputSum: GainNode;
  gainNode: GainNode;
  masterSend: GainNode;
  pflTap: GainNode;
  analyser: AnalyserNode;
  dataArray: Uint8Array<ArrayBuffer>;
}

interface ChannelNodes {
  sourceNode?: AudioNode;
  gainNode: GainNode;
  sendM: GainNode;
  busSends: Record<AudioBusId, GainNode>;
  pflTap: GainNode;
  panNode: StereoPannerNode;
  lowEq: BiquadFilterNode;
  highEq: BiquadFilterNode;
  analyser: AnalyserNode;
  dataArray: Uint8Array<ArrayBuffer>;
  attachedElement?: HTMLMediaElement | MediaStream;
  oscillator?: OscillatorNode;
  lastConfig?: AudioChannelConfig;
  lastOptions?: { isProgramActive: boolean; anySoloActive: boolean };
}

export class BroadcastAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private pflGain: GainNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private masterDataL: Uint8Array<ArrayBuffer> | null = null;
  private masterDataR: Uint8Array<ArrayBuffer> | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private buses: Partial<Record<AudioBusId, BusNodes>> = {};
  private channels = new Map<string, ChannelNodes>();
  private mediaElementSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

  private masterVolume = 1.0;
  private masterMuted = false;
  private ftbMuted = false;
  private settings: AudioMasterSettings = {
    limiterEnabled: true,
    duckingEnabled: true,
    duckingDepthDb: -12,
    pflVolume: 0.9,
    fadeAudioOnFtb: true,
  };
  private duckHoldUntil = 0;
  private duckActive = false;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      const effectiveMuted = this.masterMuted || (this.ftbMuted && this.settings.fadeAudioOnFtb);
      this.masterGain.gain.value = effectiveMuted ? 0 : this.masterVolume;

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.applyLimiterParams();

      this.pflGain = this.ctx.createGain();
      this.pflGain.gain.value = this.settings.pflVolume;
      // Headphone Cue Bus feeds local monitoring ONLY (never streamDest / recording)
      this.pflGain.connect(this.ctx.destination);

      this.splitter = this.ctx.createChannelSplitter(2);
      this.masterAnalyserL = this.ctx.createAnalyser();
      this.masterAnalyserL.fftSize = 256;
      this.masterAnalyserL.smoothingTimeConstant = 0.75;
      this.masterAnalyserR = this.ctx.createAnalyser();
      this.masterAnalyserR.fftSize = 256;
      this.masterAnalyserR.smoothingTimeConstant = 0.75;

      this.masterDataL = new Uint8Array(new ArrayBuffer(this.masterAnalyserL.frequencyBinCount));
      this.masterDataR = new Uint8Array(new ArrayBuffer(this.masterAnalyserR.frequencyBinCount));

      this.streamDest = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.ctx.destination);
      this.masterLimiter.connect(this.streamDest);
      this.masterLimiter.connect(this.splitter);
      this.splitter.connect(this.masterAnalyserL, 0);
      this.splitter.connect(this.masterAnalyserR, 1);

      // Initialize A, B, C, D audio sub-buses
      for (const busId of AUDIO_BUS_IDS) {
        const inputSum = this.ctx.createGain();
        inputSum.gain.value = 1;
        const gainNode = this.ctx.createGain();
        const busCfg = this.settings.buses?.[busId];
        gainNode.gain.value = busCfg?.muted ? 0 : busCfg?.volume ?? 1.0;

        const masterSend = this.ctx.createGain();
        masterSend.gain.value = busCfg?.sendToMaster ? 1 : 0;

        const pflTap = this.ctx.createGain();
        pflTap.gain.value = busCfg?.pfl ? 1 : 0;

        const analyser = this.ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.75;

        inputSum.connect(gainNode);
        gainNode.connect(analyser);
        gainNode.connect(masterSend);
        masterSend.connect(this.masterGain);
        gainNode.connect(pflTap);
        pflTap.connect(this.pflGain);

        this.buses[busId] = {
          inputSum,
          gainNode,
          masterSend,
          pflTap,
          analyser,
          dataArray: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
        };
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyLimiterParams() {
    if (!this.masterLimiter || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.settings.limiterEnabled) {
      this.masterLimiter.threshold.setTargetAtTime(-2.0, now, 0.01);
      this.masterLimiter.knee.setTargetAtTime(4.0, now, 0.01);
      this.masterLimiter.ratio.setTargetAtTime(14.0, now, 0.01);
      this.masterLimiter.attack.setTargetAtTime(0.003, now, 0.01);
      this.masterLimiter.release.setTargetAtTime(0.12, now, 0.01);
    } else {
      this.masterLimiter.threshold.setTargetAtTime(0, now, 0.01);
      this.masterLimiter.knee.setTargetAtTime(0, now, 0.01);
      this.masterLimiter.ratio.setTargetAtTime(1, now, 0.01);
    }
  }

  public getRecordingAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.streamDest?.stream ?? null;
  }

  public setMaster(
    volume: number,
    muted: boolean,
    options?: { ftbActive?: boolean; settings?: AudioMasterSettings }
  ) {
    this.masterVolume = volume;
    this.masterMuted = muted;
    if (typeof options?.ftbActive === 'boolean') {
      this.ftbMuted = options.ftbActive;
    }
    if (options?.settings) {
      this.settings = { ...options.settings };
      this.applyLimiterParams();
      if (this.pflGain && this.ctx) {
        this.pflGain.gain.setTargetAtTime(
          Math.max(0, Math.min(1.5, this.settings.pflVolume)),
          this.ctx.currentTime,
          0.02
        );
      }
      if (this.ctx && this.settings.buses) {
        const now = this.ctx.currentTime;
        for (const busId of AUDIO_BUS_IDS) {
          const bNode = this.buses[busId];
          const bCfg: AudioBusState | undefined = this.settings.buses[busId];
          if (!bNode || !bCfg) continue;
          const isEnabled = bCfg.enabled !== false;
          const targetGain =
            !isEnabled || bCfg.muted ? 0 : Math.max(0, Math.min(1.5, bCfg.volume));
          bNode.gainNode.gain.setTargetAtTime(targetGain, now, 0.025);
          bNode.masterSend.gain.setTargetAtTime(isEnabled && bCfg.sendToMaster ? 1 : 0, now, 0.02);
          bNode.pflTap.gain.setTargetAtTime(isEnabled && bCfg.pfl ? 1 : 0, now, 0.02);
        }
      }
    }
    if (this.masterGain && this.ctx) {
      const ftbBlocked = this.ftbMuted && this.settings.fadeAudioOnFtb;
      const target = muted || ftbBlocked ? 0 : Math.max(0, Math.min(1.5, volume));
      // Smooth 240ms broadcast ramp when FTB toggles, snappy 20ms for manual slider
      const tc = ftbBlocked || this.ftbMuted ? 0.08 : 0.025;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, tc);
    }
  }

  private getOrCreateChannel(inputId: string): ChannelNodes | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.pflGain) return null;

    let ch = this.channels.get(inputId);
    if (!ch) {
      const gainNode = ctx.createGain();
      const sendM = ctx.createGain();
      sendM.gain.value = 1;

      const busSends = {} as Record<AudioBusId, GainNode>;
      for (const busId of AUDIO_BUS_IDS) {
        const s = ctx.createGain();
        s.gain.value = 0;
        const bNode = this.buses[busId];
        if (bNode) {
          gainNode.connect(s);
          s.connect(bNode.inputSum);
        }
        busSends[busId] = s;
      }

      const pflTap = ctx.createGain();
      pflTap.gain.value = 0;
      const panNode = ctx.createStereoPanner();
      const lowEq = ctx.createBiquadFilter();
      lowEq.type = 'lowshelf';
      lowEq.frequency.value = 220;
      const highEq = ctx.createBiquadFilter();
      highEq.type = 'highshelf';
      highEq.frequency.value = 3800;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.75;

      lowEq.connect(highEq);
      highEq.connect(panNode);
      // Pre-fader tap feeds local PFL cue bus and pre-fader analyser for ducking trigger detection
      panNode.connect(analyser);
      panNode.connect(pflTap);
      pflTap.connect(this.pflGain);
      // Main post-fader bus routing: Master (M) + Sub-Buses A, B, C, D
      panNode.connect(gainNode);
      gainNode.connect(sendM);
      sendM.connect(this.masterGain);

      ch = {
        gainNode,
        sendM,
        busSends,
        pflTap,
        panNode,
        lowEq,
        highEq,
        analyser,
        dataArray: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
      };
      this.channels.set(inputId, ch);
    }
    return ch;
  }

  public attachMediaElement(inputId: string, el: HTMLMediaElement) {
    const ctx = this.ensureContext();
    const ch = this.getOrCreateChannel(inputId);
    if (!ctx || !ch || ch.attachedElement === el) return;

    try {
      let src = this.mediaElementSources.get(el);
      if (!src) {
        src = ctx.createMediaElementSource(el);
        this.mediaElementSources.set(el, src);
      }
      if (ch.sourceNode) {
        try {
          ch.sourceNode.disconnect();
        } catch {
          // ignore
        }
      }
      src.connect(ch.lowEq);
      ch.sourceNode = src;
      ch.attachedElement = el;
    } catch {
      // MediaElement already connected or CORS restricted
    }
  }

  public attachMediaStream(inputId: string, stream: MediaStream) {
    const ctx = this.ensureContext();
    const ch = this.getOrCreateChannel(inputId);
    if (!ctx || !ch || ch.attachedElement === stream) return;
    if (stream.getAudioTracks().length === 0) return;

    try {
      const src = ctx.createMediaStreamSource(stream);
      if (ch.sourceNode) {
        try {
          ch.sourceNode.disconnect();
        } catch {
          // ignore
        }
      }
      src.connect(ch.lowEq);
      ch.sourceNode = src;
      ch.attachedElement = stream;
    } catch {
      // ignore stream errors
    }
  }

  public setTestTone(inputId: string, enabled: boolean) {
    const ctx = this.ensureContext();
    const ch = this.getOrCreateChannel(inputId);
    if (!ctx || !ch) return;

    if (enabled && !ch.oscillator) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 1000;
      const toneTrim = ctx.createGain();
      toneTrim.gain.value = 0.08;
      osc.connect(toneTrim);
      toneTrim.connect(ch.lowEq);
      osc.start();
      ch.oscillator = osc;
    } else if (!enabled && ch.oscillator) {
      try {
        ch.oscillator.stop();
        ch.oscillator.disconnect();
      } catch {
        // ignore
      }
      ch.oscillator = undefined;
    }
  }

  public syncChannel(
    inputId: string,
    audio: AudioChannelConfig,
    options: { isProgramActive: boolean; anySoloActive: boolean }
  ) {
    const ch = this.channels.get(inputId);
    if (!ch || !this.ctx) return;

    ch.lastConfig = audio;
    ch.lastOptions = options;

    const afvBlocked = audio.afv && !options.isProgramActive;
    const soloBlocked = options.anySoloActive && !audio.solo;
    const baseGain =
      audio.muted || afvBlocked || soloBlocked ? 0 : Math.max(0, Math.min(1.5, audio.volume));
    const duckMult =
      this.settings.duckingEnabled && this.duckActive && audio.duckRole === 'target'
        ? Math.pow(10, this.settings.duckingDepthDb / 20)
        : 1;
    const effectiveGain = baseGain * duckMult;

    ch.gainNode.gain.setTargetAtTime(
      effectiveGain,
      this.ctx.currentTime,
      this.duckActive && audio.duckRole === 'target' ? 0.05 : 0.03
    );
    const routeM = audio.buses ? audio.buses.M : true;
    ch.sendM.gain.setTargetAtTime(routeM ? 1 : 0, this.ctx.currentTime, 0.015);
    for (const busId of AUDIO_BUS_IDS) {
      const routeBus = Boolean(audio.buses?.[busId]);
      ch.busSends[busId]?.gain.setTargetAtTime(routeBus ? 1 : 0, this.ctx.currentTime, 0.015);
    }
    ch.pflTap.gain.setTargetAtTime(audio.pfl ? 1.0 : 0, this.ctx.currentTime, 0.02);
    ch.panNode.pan.setTargetAtTime(Math.max(-1, Math.min(1, audio.pan)), this.ctx.currentTime, 0.02);
    ch.lowEq.gain.setTargetAtTime(audio.eqLow, this.ctx.currentTime, 0.02);
    ch.highEq.gain.setTargetAtTime(audio.eqHigh, this.ctx.currentTime, 0.02);
  }

  public evaluateDucking() {
    if (!this.ctx || !this.settings.duckingEnabled) {
      if (this.duckActive) {
        this.duckActive = false;
        this.refreshAllChannelGains();
      }
      return false;
    }

    let triggerSpeaking = false;
    const now = performance.now();

    for (const [, ch] of this.channels) {
      const cfg = ch.lastConfig;
      const opts = ch.lastOptions;
      if (!cfg || !opts || cfg.duckRole !== 'trigger') continue;
      const afvBlocked = cfg.afv && !opts.isProgramActive;
      const soloBlocked = opts.anySoloActive && !cfg.solo;
      if (cfg.muted || afvBlocked || soloBlocked) continue;

      if (ch.attachedElement && this.ctx.state === 'running') {
        ch.analyser.getByteTimeDomainData(ch.dataArray);
        let peak = 0;
        for (let i = 0; i < ch.dataArray.length; i++) {
          const v = Math.abs(ch.dataArray[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        if (peak * cfg.volume > 0.035) {
          triggerSpeaking = true;
          break;
        }
      }
    }

    if (triggerSpeaking) {
      this.duckHoldUntil = now + 450;
    }

    const shouldDuck = triggerSpeaking || now < this.duckHoldUntil;
    if (shouldDuck !== this.duckActive) {
      this.duckActive = shouldDuck;
      this.refreshAllChannelGains();
    }
    return this.duckActive;
  }

  private refreshAllChannelGains() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const [, ch] of this.channels) {
      const cfg = ch.lastConfig;
      const opts = ch.lastOptions;
      if (!cfg || !opts) continue;
      const afvBlocked = cfg.afv && !opts.isProgramActive;
      const soloBlocked = opts.anySoloActive && !cfg.solo;
      const baseGain =
        cfg.muted || afvBlocked || soloBlocked ? 0 : Math.max(0, Math.min(1.5, cfg.volume));
      const duckMult =
        this.settings.duckingEnabled && this.duckActive && cfg.duckRole === 'target'
          ? Math.pow(10, this.settings.duckingDepthDb / 20)
          : 1;
      const tc = this.duckActive ? 0.04 : 0.22;
      ch.gainNode.gain.setTargetAtTime(baseGain * duckMult, now, tc);
    }
  }

  public isDuckingActive(): boolean {
    return this.duckActive && this.settings.duckingEnabled;
  }

  public getLimiterReductionDb(): number {
    if (!this.masterLimiter || !this.settings.limiterEnabled) return 0;
    return Math.min(0, this.masterLimiter.reduction || 0);
  }

  public getChannelLevel(inputId: string, simulatedActive = false, volume = 1, muted = false): number {
    const ch = this.channels.get(inputId);
    if (ch && ch.attachedElement && this.ctx && this.ctx.state === 'running') {
      ch.analyser.getByteTimeDomainData(ch.dataArray);
      let peak = 0;
      for (let i = 0; i < ch.dataArray.length; i++) {
        const v = Math.abs(ch.dataArray[i] - 128) / 128;
        if (v > peak) peak = v;
      }
      if (peak > 0.004) return Math.min(1, peak * 1.8 * (muted ? 0 : volume));
    }

    if (ch?.oscillator && !muted) {
      return Math.min(1, 0.42 * volume);
    }

    if (simulatedActive && !muted) {
      const t = performance.now() * 0.004;
      const wave = 0.25 + 0.18 * Math.sin(t + inputId.length) + 0.1 * Math.cos(t * 2.3);
      return Math.min(1, Math.max(0.03, wave * volume));
    }
    return 0;
  }

  public getMasterLevels(fallbackActivity = 0): { left: number; right: number } {
    const ftbBlocked = this.ftbMuted && this.settings.fadeAudioOnFtb;
    if (ftbBlocked) {
      return { left: 0, right: 0 };
    }

    if (
      this.masterAnalyserL &&
      this.masterAnalyserR &&
      this.masterDataL &&
      this.masterDataR &&
      this.ctx &&
      this.ctx.state === 'running'
    ) {
      this.masterAnalyserL.getByteTimeDomainData(this.masterDataL);
      this.masterAnalyserR.getByteTimeDomainData(this.masterDataR);

      let peakL = 0;
      let peakR = 0;
      for (let i = 0; i < this.masterDataL.length; i++) {
        const vl = Math.abs(this.masterDataL[i] - 128) / 128;
        const vr = Math.abs(this.masterDataR[i] - 128) / 128;
        if (vl > peakL) peakL = vl;
        if (vr > peakR) peakR = vr;
      }
      if (peakL > 0.004 || peakR > 0.004) {
        return {
          left: Math.min(1, peakL * 1.9),
          right: Math.min(1, peakR * 1.9),
        };
      }
    }

    if (this.masterMuted || fallbackActivity <= 0) {
      return { left: 0, right: 0 };
    }
    const t = performance.now() * 0.005;
    const base = fallbackActivity * this.masterVolume;
    return {
      left: Math.min(1, Math.max(0.02, base * (0.85 + 0.15 * Math.sin(t * 1.7)))),
      right: Math.min(1, Math.max(0.02, base * (0.82 + 0.18 * Math.cos(t * 1.4)))),
    };
  }

  public getBusLevels(
    fallbackActivity: Record<AudioBusId, number>
  ): Record<AudioBusId, number> {
    const out: Record<AudioBusId, number> = { A: 0, B: 0, C: 0, D: 0 };
    const t = performance.now() * 0.005;

    for (const busId of AUDIO_BUS_IDS) {
      const bCfg = this.settings.buses?.[busId];
      if (bCfg?.enabled === false || bCfg?.muted) {
        out[busId] = 0;
        continue;
      }
      const bNode = this.buses[busId];
      if (bNode && this.ctx && this.ctx.state === 'running') {
        bNode.analyser.getByteTimeDomainData(bNode.dataArray);
        let peak = 0;
        for (let i = 0; i < bNode.dataArray.length; i++) {
          const v = Math.abs(bNode.dataArray[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        if (peak > 0.004) {
          out[busId] = Math.min(1, peak * 1.85);
          continue;
        }
      }
      const fb = fallbackActivity[busId] ?? 0;
      if (fb > 0) {
        const vol = bCfg?.volume ?? 1.0;
        out[busId] = Math.min(1, Math.max(0.02, fb * vol * (0.85 + 0.15 * Math.sin(t + busId.charCodeAt(0)))));
      }
    }
    return out;
  }

  public disposeChannel(inputId: string) {
    const ch = this.channels.get(inputId);
    if (!ch) return;
    if (ch.oscillator) {
      try {
        ch.oscillator.stop();
        ch.oscillator.disconnect();
      } catch {
        // ignore
      }
    }
    try {
      ch.gainNode.disconnect();
      ch.sendM.disconnect();
      for (const busId of AUDIO_BUS_IDS) {
        ch.busSends[busId]?.disconnect();
      }
      ch.pflTap.disconnect();
    } catch {
      // ignore
    }
    this.channels.delete(inputId);
  }
}

export const audioEngine = new BroadcastAudioEngine();
