import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

// OMT/1.0 frame type bitmask values from libomt.h
export const OMT_FRAME_TYPE_NONE = 0;
export const OMT_FRAME_TYPE_METADATA = 1;
export const OMT_FRAME_TYPE_VIDEO = 2;
export const OMT_FRAME_TYPE_AUDIO = 4;

// OMT/1.0 video codec / pixel format FourCC codes (little-endian uint32)
export function fourCC(code: string): number {
  return (
    (code.charCodeAt(0) & 0xff) |
    ((code.charCodeAt(1) & 0xff) << 8) |
    ((code.charCodeAt(2) & 0xff) << 16) |
    ((code.charCodeAt(3) & 0xff) << 24)
  ) >>> 0;
}

export const OMT_CODEC_BGRA = fourCC('BGRA');
export const OMT_CODEC_UYVY = fourCC('UYVY');
export const OMT_CODEC_P216 = fourCC('P216');
export const OMT_CODEC_VMX1 = fourCC('VMX1');

// OMT/1.0 preferred video format enum (libomt.h)
export const OMT_PREFERRED_VIDEO_BGRA = 0;
export const OMT_PREFERRED_VIDEO_UYVY = 1;
export const OMT_PREFERRED_VIDEO_UYVY_OR_BGRA = 2;

// OMT/1.0 receive flags
export const OMT_RECEIVE_FLAGS_NONE = 0;
export const OMT_RECEIVE_FLAGS_PREVIEW = 1;

// OMT/1.0 quality presets
export const OMT_QUALITY_DEFAULT = 0;
export const OMT_QUALITY_LOW = 1;
export const OMT_QUALITY_MEDIUM = 50;
export const OMT_QUALITY_HIGH = 100;

export interface OmtVideoFrame {
  width: number;
  height: number;
  stride: number;
  frameRateN: number;
  frameRateD: number;
  aspectRatio: number;
  timestamp: bigint;
  codec: number;
  /** Tightly packed BGRA pixels (width * height * 4 bytes) */
  data: Buffer;
}

export interface OmtAudioFrame {
  sampleRate: number;
  channels: number;
  samplesPerChannel: number;
  timestamp: bigint;
  /** Planar float32 PCM: [ch0 samples...][ch1 samples...] */
  data: Buffer;
}

export interface OmtMetadataFrame {
  timestamp: bigint;
  xml: string;
}

export interface OmtMediaFrame {
  type: number;
  video?: OmtVideoFrame;
  audio?: OmtAudioFrame;
  metadata?: OmtMetadataFrame;
}

export interface OmtLibraryPathInfo {
  platformArch: string;
  libomtPath: string;
  libvmxPath: string;
  isPackaged: boolean;
  exists: boolean;
}

export class OmtLibraryMissingError extends Error {
  public readonly info: OmtLibraryPathInfo;

  constructor(message: string, info: OmtLibraryPathInfo) {
    super(message);
    this.name = 'OmtLibraryMissingError';
    this.info = info;
  }
}

export function getNativeLibNames(platform: NodeJS.Platform = process.platform): {
  omt: string;
  vmx: string;
} {
  if (platform === 'win32') return { omt: 'libomt.dll', vmx: 'libvmx.dll' };
  if (platform === 'darwin') return { omt: 'libomt.dylib', vmx: 'libvmx.dylib' };
  return { omt: 'libomt.so', vmx: 'libvmx.so' };
}

/**
 * Resolves native libomt + libvmx library paths.
 * - LIBOMT_PATH env override takes precedence
 * - Packaged Electron builds load from process.resourcesPath/native/<platform>-<arch>/
 * - Development builds load from ./native/<platform>-<arch>/
 */
export function resolveOmtLibraryPaths(): OmtLibraryPathInfo {
  const platformArch = `${process.platform}-${process.arch}`;
  const names = getNativeLibNames();
  const procWithRes = process as NodeJS.Process & { resourcesPath?: string };
  const isPackaged =
    typeof procWithRes.resourcesPath === 'string' &&
    Boolean(procWithRes.resourcesPath) &&
    !procWithRes.resourcesPath.includes('node_modules');

  const envOverride = (process.env.LIBOMT_PATH || '').trim();
  if (envOverride) {
    const baseDir = fs.existsSync(envOverride) && fs.statSync(envOverride).isDirectory()
      ? envOverride
      : path.dirname(envOverride);
    const libomtPath = fs.existsSync(envOverride) && !fs.statSync(envOverride).isDirectory()
      ? envOverride
      : path.join(baseDir, names.omt);
    const libvmxPath = path.join(baseDir, names.vmx);
    return {
      platformArch,
      libomtPath,
      libvmxPath,
      isPackaged,
      exists: fs.existsSync(libomtPath),
    };
  }

  const baseDir = isPackaged
    ? path.join(procWithRes.resourcesPath!, 'native', platformArch)
    : path.resolve(process.cwd(), 'native', platformArch);

  const libomtPath = path.join(baseDir, names.omt);
  const libvmxPath = path.join(baseDir, names.vmx);
  return {
    platformArch,
    libomtPath,
    libvmxPath,
    isPackaged,
    exists: fs.existsSync(libomtPath),
  };
}

interface KoffiLike {
  struct: (name: string, fields: Record<string, unknown>) => unknown;
  pointer: (t: unknown) => unknown;
  load: (filePath: string) => {
    func: (sigOrName: string, ret?: string, args?: unknown[]) => (...params: unknown[]) => unknown;
  };
  decode: (ptr: unknown, type: unknown, length?: number) => unknown;
  sizeof: (t: unknown) => number;
}

export type OmtHandle = unknown;

/**
 * Low-level Koffi FFI wrapper around libomt (Open Media Transport C API).
 * Note: libomt depends on libvmx in the same directory for VMX codec decoding/encoding.
 */
export class OmtNativeBinding {
  public readonly paths: OmtLibraryPathInfo;
  private readonly koffi: KoffiLike;
  private readonly lib: {
    func: (sigOrName: string, ret?: string, args?: unknown[]) => (...params: unknown[]) => unknown;
  };
  private readonly mediaFrameStruct: unknown;
  private readonly fns: {
    discoveryGetAddresses: (countOut: Int32Array) => unknown;
    settingsGetString: (name: string, valueOut: Buffer, maxLen: number) => number;
    settingsSetString: (name: string, value: string) => void;
    receiveCreate: (address: string, frameTypes: number, preferredFormat: number, flags: number) => OmtHandle;
    receiveDestroy: (handle: OmtHandle) => void;
    receive: (handle: OmtHandle, frameTypes: number, timeoutMs: number, outFrame: Record<string, unknown>) => number;
    sendCreate: (name: string, quality: number) => OmtHandle;
    sendDestroy: (handle: OmtHandle) => void;
    send: (handle: OmtHandle, frame: Record<string, unknown>) => number;
  };

  private constructor(paths: OmtLibraryPathInfo, koffi: KoffiLike) {
    this.paths = paths;
    this.koffi = koffi;

    // Preload libvmx from the same folder if present so dynamic linker resolves VMX symbols.
    if (fs.existsSync(paths.libvmxPath)) {
      try {
        koffi.load(paths.libvmxPath);
      } catch (err) {
        console.warn(`[OMT] Warning: failed to preload ${paths.libvmxPath}:`, err);
      }
    }

    this.lib = koffi.load(paths.libomtPath);

    // Matches OMTMediaFrame layout in libomt.h (OMT/1.0)
    this.mediaFrameStruct = koffi.struct('OMTMediaFrame', {
      Type: 'int32',
      Timestamp: 'int64',
      Codec: 'uint32',
      Width: 'int32',
      Height: 'int32',
      Stride: 'int32',
      Flags: 'int32',
      FrameRateN: 'int32',
      FrameRateD: 'int32',
      AspectRatio: 'float',
      ColorSpace: 'int32',
      SampleRate: 'int32',
      Channels: 'int32',
      SamplesPerChannel: 'int32',
      Data: 'void *',
      DataLength: 'int32',
      CompressedData: 'void *',
      CompressedLength: 'int32',
      FrameMetadata: 'void *',
      FrameMetadataLength: 'int32',
    });

    const framePtr = koffi.pointer(this.mediaFrameStruct);

    // Bind core libomt.h exports
    this.fns = {
      discoveryGetAddresses: this.lib.func('char** omt_discovery_getaddresses(int *count)') as (
        countOut: Int32Array
      ) => unknown,
      settingsGetString: this.lib.func('int omt_settings_get_string(const char *name, char *value, int maxLength)') as (
        name: string,
        valueOut: Buffer,
        maxLen: number
      ) => number,
      settingsSetString: this.lib.func('void omt_settings_set_string(const char *name, const char *value)') as (
        name: string,
        value: string
      ) => void,
      receiveCreate: this.lib.func(
        'void* omt_receive_create(const char *address, int frameTypes, int preferredVideoFormat, int receiveFlags)'
      ) as (address: string, frameTypes: number, preferredFormat: number, flags: number) => OmtHandle,
      receiveDestroy: this.lib.func('void omt_receive_destroy(void *instance)') as (
        handle: OmtHandle
      ) => void,
      receive: this.lib.func('omt_receive', 'int', ['void *', 'int32', 'int32', framePtr]) as (
        handle: OmtHandle,
        frameTypes: number,
        timeoutMs: number,
        outFrame: Record<string, unknown>
      ) => number,
      sendCreate: this.lib.func('void* omt_send_create(const char *name, int quality)') as (
        name: string,
        quality: number
      ) => OmtHandle,
      sendDestroy: this.lib.func('void omt_send_destroy(void *instance)') as (
        handle: OmtHandle
      ) => void,
      send: this.lib.func('omt_send', 'int', ['void *', framePtr]) as (
        handle: OmtHandle,
        frame: Record<string, unknown>
      ) => number,
    };
  }

  public static load(): OmtNativeBinding {
    const paths = resolveOmtLibraryPaths();
    if (!paths.exists) {
      throw new OmtLibraryMissingError(
        `Native OMT library not found at ${paths.libomtPath}. Download libomt + libvmx for ${paths.platformArch} from https://github.com/openmediatransport/libomt/releases and place them in ${path.dirname(
          paths.libomtPath
        )} (see native/README.md).`,
        paths
      );
    }

    const req = createRequire(typeof __filename === 'string' ? __filename : import.meta.url);
    let koffiMod: KoffiLike;
    try {
      koffiMod = req('koffi') as KoffiLike;
    } catch {
      throw new OmtLibraryMissingError(
        'The optional "koffi" FFI package is not installed. Run "npm install koffi" to enable native libomt loading in Electron.',
        paths
      );
    }
    return new OmtNativeBinding(paths, koffiMod);
  }

  /** Set OMT discovery server (e.g. "omt://192.168.1.10:6399") for routed subnets where mDNS fails. */
  public setDiscoveryServer(serverAddress: string): void {
    this.fns.settingsSetString('DiscoveryServer', (serverAddress || '').trim());
  }

  public getDiscoveryServer(): string {
    const buf = Buffer.alloc(512);
    const len = this.fns.settingsGetString('DiscoveryServer', buf, buf.length);
    if (len <= 0) return '';
    return buf.subarray(0, Math.min(len, buf.length)).toString('utf8').replace(/\0.*$/, '');
  }

  public discoverAddresses(): string[] {
    const countArr = new Int32Array(1);
    const ptr = this.fns.discoveryGetAddresses(countArr);
    const count = countArr[0] || 0;
    if (!ptr || count <= 0) return [];
    try {
      const decoded = this.koffi.decode(ptr, 'char*', count) as string[];
      if (Array.isArray(decoded)) {
        return decoded.filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
      }
      return [];
    } catch {
      return [];
    }
  }

  public createReceiver(
    address: string,
    frameTypes = OMT_FRAME_TYPE_VIDEO | OMT_FRAME_TYPE_AUDIO | OMT_FRAME_TYPE_METADATA,
    preferredVideoFormat = OMT_PREFERRED_VIDEO_BGRA,
    flags = OMT_RECEIVE_FLAGS_NONE
  ): OmtHandle {
    const handle = this.fns.receiveCreate(address, frameTypes, preferredVideoFormat, flags);
    if (!handle) {
      throw new Error(`omt_receive_create failed for address "${address}".`);
    }
    return handle;
  }

  public destroyReceiver(handle: OmtHandle | null | undefined): void {
    if (!handle) return;
    try {
      this.fns.receiveDestroy(handle);
    } catch {
      // ignore teardown errors
    }
  }

  /**
   * Receives a single video, audio, or metadata frame from libomt.
   * Returned buffers are copied out of libomt's internal arena so callers may safely transfer them.
   */
  public receiveFrame(
    handle: OmtHandle,
    frameTypes: number,
    timeoutMs = 33
  ): OmtMediaFrame | null {
    const out: Record<string, unknown> = {
      Type: 0,
      Timestamp: 0n,
      Codec: 0,
      Width: 0,
      Height: 0,
      Stride: 0,
      Flags: 0,
      FrameRateN: 0,
      FrameRateD: 0,
      AspectRatio: 0,
      ColorSpace: 0,
      SampleRate: 0,
      Channels: 0,
      SamplesPerChannel: 0,
      Data: null,
      DataLength: 0,
      CompressedData: null,
      CompressedLength: 0,
      FrameMetadata: null,
      FrameMetadataLength: 0,
    };

    const resultType = Number(this.fns.receive(handle, frameTypes, timeoutMs, out));
    if (resultType <= 0) return null;

    if (resultType === OMT_FRAME_TYPE_VIDEO && out.Data && Number(out.DataLength) > 0) {
      const len = Number(out.DataLength);
      const rawBytes = this.koffi.decode(out.Data, 'uint8', len) as Uint8Array;
      const copy = Buffer.from(rawBytes);
      return {
        type: OMT_FRAME_TYPE_VIDEO,
        video: {
          width: Number(out.Width) || 0,
          height: Number(out.Height) || 0,
          stride: Number(out.Stride) || (Number(out.Width) || 0) * 4,
          frameRateN: Number(out.FrameRateN) || 30000,
          frameRateD: Number(out.FrameRateD) || 1001,
          aspectRatio: Number(out.AspectRatio) || 16 / 9,
          timestamp: BigInt((out.Timestamp as bigint | number) || 0),
          codec: Number(out.Codec) || OMT_CODEC_BGRA,
          data: copy,
        },
      };
    }

    if (resultType === OMT_FRAME_TYPE_AUDIO && out.Data && Number(out.DataLength) > 0) {
      const len = Number(out.DataLength);
      const rawBytes = this.koffi.decode(out.Data, 'uint8', len) as Uint8Array;
      const copy = Buffer.from(rawBytes);
      return {
        type: OMT_FRAME_TYPE_AUDIO,
        audio: {
          sampleRate: Number(out.SampleRate) || 48000,
          channels: Number(out.Channels) || 2,
          samplesPerChannel: Number(out.SamplesPerChannel) || 0,
          timestamp: BigInt((out.Timestamp as bigint | number) || 0),
          data: copy,
        },
      };
    }

    if (
      resultType === OMT_FRAME_TYPE_METADATA &&
      out.FrameMetadata &&
      Number(out.FrameMetadataLength) > 0
    ) {
      const len = Number(out.FrameMetadataLength);
      const rawBytes = this.koffi.decode(out.FrameMetadata, 'uint8', len) as Uint8Array;
      return {
        type: OMT_FRAME_TYPE_METADATA,
        metadata: {
          timestamp: BigInt((out.Timestamp as bigint | number) || 0),
          xml: Buffer.from(rawBytes).toString('utf8').replace(/\0.*$/, ''),
        },
      };
    }

    return null;
  }

  public createSender(name: string, quality = OMT_QUALITY_DEFAULT): OmtHandle {
    const cleanName = (name || 'Switchboard - OMT').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 64);
    const handle = this.fns.sendCreate(cleanName, quality);
    if (!handle) {
      throw new Error(`omt_send_create failed for source "${cleanName}".`);
    }
    return handle;
  }

  public destroySender(handle: OmtHandle | null | undefined): void {
    if (!handle) return;
    try {
      this.fns.sendDestroy(handle);
    } catch {
      // ignore teardown errors
    }
  }

  public sendVideoFrame(
    handle: OmtHandle,
    params: {
      width: number;
      height: number;
      stride?: number;
      fps?: number;
      data: Buffer | Uint8Array;
      timestamp?: bigint;
    }
  ): boolean {
    const stride = params.stride || params.width * 4;
    const fps = Math.max(1, Math.min(120, Math.round(params.fps || 30)));
    const frame: Record<string, unknown> = {
      Type: OMT_FRAME_TYPE_VIDEO,
      Timestamp: params.timestamp ?? BigInt(Date.now()) * 10000n,
      Codec: OMT_CODEC_BGRA,
      Width: params.width,
      Height: params.height,
      Stride: stride,
      Flags: 0,
      FrameRateN: fps * 1000,
      FrameRateD: 1000,
      AspectRatio: params.height > 0 ? params.width / params.height : 16 / 9,
      ColorSpace: 0,
      SampleRate: 0,
      Channels: 0,
      SamplesPerChannel: 0,
      Data: params.data,
      DataLength: params.data.byteLength,
      CompressedData: null,
      CompressedLength: 0,
      FrameMetadata: null,
      FrameMetadataLength: 0,
    };
    return Number(this.fns.send(handle, frame)) >= 0;
  }

  public sendAudioFrame(
    handle: OmtHandle,
    params: {
      sampleRate?: number;
      channels?: number;
      samplesPerChannel: number;
      data: Buffer | Uint8Array;
      timestamp?: bigint;
    }
  ): boolean {
    const frame: Record<string, unknown> = {
      Type: OMT_FRAME_TYPE_AUDIO,
      Timestamp: params.timestamp ?? BigInt(Date.now()) * 10000n,
      Codec: 0,
      Width: 0,
      Height: 0,
      Stride: 0,
      Flags: 0,
      FrameRateN: 0,
      FrameRateD: 0,
      AspectRatio: 0,
      ColorSpace: 0,
      SampleRate: params.sampleRate || 48000,
      Channels: params.channels || 2,
      SamplesPerChannel: params.samplesPerChannel,
      Data: params.data,
      DataLength: params.data.byteLength,
      CompressedData: null,
      CompressedLength: 0,
      FrameMetadata: null,
      FrameMetadataLength: 0,
    };
    return Number(this.fns.send(handle, frame)) >= 0;
  }

  public sendMetadata(handle: OmtHandle, xml: string): boolean {
    const buf = Buffer.from(xml || '', 'utf8');
    const frame: Record<string, unknown> = {
      Type: OMT_FRAME_TYPE_METADATA,
      Timestamp: BigInt(Date.now()) * 10000n,
      Codec: 0,
      Width: 0,
      Height: 0,
      Stride: 0,
      Flags: 0,
      FrameRateN: 0,
      FrameRateD: 0,
      AspectRatio: 0,
      ColorSpace: 0,
      SampleRate: 0,
      Channels: 0,
      SamplesPerChannel: 0,
      Data: null,
      DataLength: 0,
      CompressedData: null,
      CompressedLength: 0,
      FrameMetadata: buf,
      FrameMetadataLength: buf.byteLength,
    };
    return Number(this.fns.send(handle, frame)) >= 0;
  }

  /** Clean library shutdown hook (libomt handles global teardown once all handles are destroyed). */
  public shutdown(): void {
    // Individual senders and receivers are destroyed by omtWorker prior to shutdown().
  }
}
