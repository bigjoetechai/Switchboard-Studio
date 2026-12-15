import { RecordingFormat } from '../types/broadcast';

export interface DiskRecordStatus {
  active: boolean;
  filePath?: string;
  fileName?: string;
  bytesWritten: number;
  freeBytes?: number;
  error?: string;
}

/**
 * Streams MediaRecorder chunks directly to the bundled local server + FFmpeg (/ws/record)
 * so desktop & local studio builds write true MP4 / MKV / MOV / AVI / FLV / MPG files directly to disk.
 */
export class DirectDiskRecorderEngine {
  private ws: WebSocket | null = null;
  private recorder: MediaRecorder | null = null;
  private active = false;

  public async start(options: {
    stream: MediaStream;
    format: RecordingFormat;
    bitrateKbps: number;
    filenamePrefix: string;
    folderPath?: string;
    onStatus: (status: DiskRecordStatus) => void;
  }): Promise<{ ok: boolean; error?: string; filePath?: string; fileName?: string }> {
    this.stop();

    return new Promise((resolve) => {
      let settled = false;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/record`);
        ws.binaryType = 'arraybuffer';
        this.ws = ws;

        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            this.stop();
            resolve({ ok: false, error: 'Direct FFmpeg recorder timed out' });
          }
        }, 7000);

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'start',
              format: options.format,
              bitrateKbps: options.bitrateKbps,
              filenamePrefix: options.filenamePrefix,
              folderPath: options.folderPath || '',
            })
          );
        };

        ws.onmessage = (evt) => {
          if (typeof evt.data !== 'string') return;
          try {
            const msg = JSON.parse(evt.data) as {
              type?: string;
              filePath?: string;
              fileName?: string;
              bytesWritten?: number;
              freeBytes?: number;
              message?: string;
            };

            if (msg.type === 'ready') {
              clearTimeout(timeout);
              const candidates = [
                'video/webm;codecs=vp8,opus',
                'video/webm;codecs=h264,opus',
                'video/webm',
              ];
              const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
              const rec = mimeType
                ? new MediaRecorder(options.stream, {
                    mimeType,
                    videoBitsPerSecond: Math.max(1000, options.bitrateKbps) * 1000,
                    audioBitsPerSecond: 160000,
                  })
                : new MediaRecorder(options.stream);

              rec.ondataavailable = async (e) => {
                if (e.data.size > 0 && ws.readyState === WebSocket.OPEN) {
                  try {
                    const ab = await e.data.arrayBuffer();
                    if (ws.readyState === WebSocket.OPEN) {
                      ws.send(ab);
                    }
                  } catch {
                    // ignore closed socket
                  }
                }
              };

              rec.start(400);
              this.recorder = rec;
              this.active = true;
              options.onStatus({
                active: true,
                filePath: msg.filePath,
                fileName: msg.fileName,
                bytesWritten: 0,
                freeBytes: msg.freeBytes,
              });
              if (!settled) {
                settled = true;
                resolve({ ok: true, filePath: msg.filePath, fileName: msg.fileName });
              }
            } else if (msg.type === 'progress') {
              options.onStatus({
                active: true,
                filePath: msg.filePath,
                fileName: msg.fileName,
                bytesWritten: msg.bytesWritten || 0,
                freeBytes: msg.freeBytes,
              });
            } else if (msg.type === 'error') {
              clearTimeout(timeout);
              options.onStatus({
                active: false,
                bytesWritten: 0,
                error: msg.message || 'FFmpeg disk recording error',
              });
              if (!settled) {
                settled = true;
                this.stop();
                resolve({ ok: false, error: msg.message || 'FFmpeg disk recording error' });
              }
            } else if (msg.type === 'stopped') {
              this.active = false;
              options.onStatus({
                active: false,
                filePath: msg.filePath,
                fileName: msg.fileName,
                bytesWritten: msg.bytesWritten || 0,
                freeBytes: msg.freeBytes,
              });
            }
          } catch {
            // ignore malformed frames
          }
        };

        ws.onerror = () => {
          clearTimeout(timeout);
          if (!settled) {
            settled = true;
            this.stop();
            resolve({ ok: false, error: 'Unable to reach local FFmpeg recording service' });
          }
        };

        ws.onclose = () => {
          this.active = false;
        };
      } catch {
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: 'Direct disk recorder unavailable' });
        }
      }
    });
  }

  public isActive(): boolean {
    return this.active;
  }

  public stop(): void {
    this.active = false;
    if (this.recorder) {
      try {
        if (this.recorder.state !== 'inactive') this.recorder.stop();
      } catch {
        // ignore
      }
      this.recorder = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'stop' }));
        }
        const sock = this.ws;
        window.setTimeout(() => {
          try {
            sock.close();
          } catch {
            // ignore
          }
        }, 600);
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}

export const directDiskRecorder = new DirectDiskRecorderEngine();
