/**
 * Switchboard OMT AudioWorkletProcessor
 * Receives planar float32 48 kHz PCM frames over MessagePort into a lock-free ring buffer.
 * Audio stays completely silenced while `muted` is true (muted unless the input is on Program).
 */
class OmtRingBufferProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.channels = 2;
    this.capacity = 48000; // 1 second ring buffer @ 48 kHz
    this.buffers = [new Float32Array(this.capacity), new Float32Array(this.capacity)];
    this.writeIndex = 0;
    this.readIndex = 0;
    this.available = 0;
    this.muted = true;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'mute') {
        this.muted = Boolean(msg.muted);
        return;
      }

      if (msg.type === 'clear') {
        this.writeIndex = 0;
        this.readIndex = 0;
        this.available = 0;
        return;
      }

      if (msg.type === 'audio' && msg.buffer instanceof ArrayBuffer) {
        const channels = Math.max(1, Math.min(2, msg.channels | 0));
        const samples = Math.max(0, msg.samplesPerChannel | 0);
        if (samples === 0) return;

        const src = new Float32Array(msg.buffer);
        const expectedLen = channels * samples;
        if (src.length < expectedLen) return;

        // If buffer is nearly full, drop oldest samples to keep latency low
        const overflow = this.available + samples - this.capacity;
        if (overflow > 0) {
          this.readIndex = (this.readIndex + overflow) % this.capacity;
          this.available -= overflow;
        }

        const plane0 = src.subarray(0, samples);
        const plane1 = channels > 1 ? src.subarray(samples, samples * 2) : plane0;
        const dst0 = this.buffers[0];
        const dst1 = this.buffers[1];

        for (let i = 0; i < samples; i++) {
          const idx = this.writeIndex;
          dst0[idx] = plane0[i];
          dst1[idx] = plane1[i];
          this.writeIndex = (idx + 1) % this.capacity;
        }
        this.available += samples;
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] || null;
    const blockLen = outL.length;

    if (this.muted || this.available === 0) {
      outL.fill(0);
      if (outR) outR.fill(0);
      // Still advance read pointer slowly when muted so buffered audio stays fresh
      if (this.muted && this.available > 0) {
        const skip = Math.min(blockLen, this.available);
        this.readIndex = (this.readIndex + skip) % this.capacity;
        this.available -= skip;
      }
      return true;
    }

    const toCopy = Math.min(blockLen, this.available);
    const src0 = this.buffers[0];
    const src1 = this.buffers[1];

    for (let i = 0; i < toCopy; i++) {
      const idx = this.readIndex;
      outL[i] = src0[idx];
      if (outR) outR[i] = src1[idx];
      this.readIndex = (idx + 1) % this.capacity;
    }
    this.available -= toCopy;

    if (toCopy < blockLen) {
      for (let i = toCopy; i < blockLen; i++) {
        outL[i] = 0;
        if (outR) outR[i] = 0;
      }
    }

    return true;
  }
}

registerProcessor('omt-ring-buffer-processor', OmtRingBufferProcessor);
