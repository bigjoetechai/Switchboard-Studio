import fs from 'fs';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

function toUnpackedAsarPath(filePath: string): string {
  if (!filePath) return filePath;
  return filePath.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

function isExistingFile(filePath: string | undefined | null): filePath is string {
  if (!filePath || typeof filePath !== 'string') return false;
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function ensureExecutableIfPosix(filePath: string): void {
  if (process.platform === 'win32') return;
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
  } catch {
    try {
      fs.chmodSync(filePath, 0o755);
    } catch {
      // ignore read-only mount permissions
    }
  }
}

let cachedFfmpegPath: string | null = null;
let cachedFfprobePath: string | null = null;
let ffmpegIsBundled = false;
let ffprobeIsBundled = false;

export function resolveFfmpegBinary(): string {
  if (cachedFfmpegPath) return cachedFfmpegPath;

  const envPath = process.env.FFMPEG_PATH?.trim();
  if (isExistingFile(envPath)) {
    ensureExecutableIfPosix(envPath);
    cachedFfmpegPath = envPath;
    ffmpegIsBundled = true;
    return cachedFfmpegPath;
  }

  try {
    const rawPath = require('ffmpeg-static') as string | null;
    if (typeof rawPath === 'string' && rawPath.length > 0) {
      const unpacked = toUnpackedAsarPath(rawPath);
      const candidate = isExistingFile(unpacked)
        ? unpacked
        : isExistingFile(rawPath)
        ? rawPath
        : null;
      if (candidate) {
        ensureExecutableIfPosix(candidate);
        cachedFfmpegPath = candidate;
        ffmpegIsBundled = true;
        return cachedFfmpegPath;
      }
    }
  } catch {
    // Fall back to system ffmpeg on PATH
  }

  cachedFfmpegPath = 'ffmpeg';
  ffmpegIsBundled = false;
  return cachedFfmpegPath;
}

export function resolveFfprobeBinary(): string {
  if (cachedFfprobePath) return cachedFfprobePath;

  const envPath = process.env.FFPROBE_PATH?.trim();
  if (isExistingFile(envPath)) {
    ensureExecutableIfPosix(envPath);
    cachedFfprobePath = envPath;
    ffprobeIsBundled = true;
    return cachedFfprobePath;
  }

  try {
    const mod = require('ffprobe-static') as { path?: string } | null;
    const rawPath = mod?.path;
    if (typeof rawPath === 'string' && rawPath.length > 0) {
      const unpacked = toUnpackedAsarPath(rawPath);
      const candidate = isExistingFile(unpacked)
        ? unpacked
        : isExistingFile(rawPath)
        ? rawPath
        : null;
      if (candidate) {
        ensureExecutableIfPosix(candidate);
        cachedFfprobePath = candidate;
        ffprobeIsBundled = true;
        return cachedFfprobePath;
      }
    }
  } catch {
    // Fall back to system ffprobe on PATH
  }

  cachedFfprobePath = 'ffprobe';
  ffprobeIsBundled = false;
  return cachedFfprobePath;
}

export function getMediaBinaryStatus(): {
  ffmpegBundled: boolean;
  ffprobeBundled: boolean;
} {
  resolveFfmpegBinary();
  resolveFfprobeBinary();
  return {
    ffmpegBundled: ffmpegIsBundled,
    ffprobeBundled: ffprobeIsBundled,
  };
}
