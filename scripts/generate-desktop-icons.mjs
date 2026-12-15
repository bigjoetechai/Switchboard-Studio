import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const BUILD_DIR = path.resolve('build');
fs.mkdirSync(BUILD_DIR, { recursive: true });

// Precompute CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function renderSwitchboardIconRGBA(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size;
  const radius = s * 0.21;

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const nx = x / s;
      const ny = y / s;

      // Rounded square mask with smooth antialiasing
      const cx = Math.max(radius, Math.min(s - 1 - radius, x));
      const cy = Math.max(radius, Math.min(s - 1 - radius, y));
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > radius + 1.2) {
        rgba[idx + 3] = 0;
        continue;
      }
      const edgeAlpha = dist <= radius - 0.5 ? 1 : Math.max(0, Math.min(1, (radius + 1.0 - dist) / 1.5));

      // Deep studio slate gradient background
      let r = Math.round(9 + nx * 12 + ny * 10);
      let g = Math.round(14 + nx * 16 + ny * 14);
      let b = Math.round(28 + nx * 24 + ny * 26);

      // Subtle inner border glow
      if (dist >= radius - s * 0.025) {
        r = Math.min(255, r + 26);
        g = Math.min(255, g + 56);
        b = Math.min(255, b + 88);
      }

      // Broadcast Preview (left monitor, emerald) & Program (right monitor, crimson)
      const inLeftMon = nx >= 0.14 && nx <= 0.46 && ny >= 0.22 && ny <= 0.48;
      const inRightMon = nx >= 0.54 && nx <= 0.86 && ny >= 0.22 && ny <= 0.48;
      if (inLeftMon) {
        const border = nx < 0.165 || nx > 0.435 || ny < 0.245 || ny > 0.455;
        r = border ? 16 : 15;
        g = border ? 185 : 35;
        b = border ? 129 : 52;
      } else if (inRightMon) {
        const border = nx < 0.565 || nx > 0.835 || ny < 0.245 || ny > 0.455;
        r = border ? 239 : 48;
        g = border ? 68 : 20;
        b = border ? 68 : 34;
      }

      // Center T-bar vertical track & glowing sky-blue handle
      const inTrack = nx >= 0.48 && nx <= 0.52 && ny >= 0.55 && ny <= 0.83;
      const inHandle = nx >= 0.37 && nx <= 0.63 && ny >= 0.63 && ny <= 0.72;
      if (inTrack) {
        r = 56;
        g = 74;
        b = 104;
      }
      if (inHandle) {
        r = 29;
        g = 161;
        b = 242;
      }

      // Bottom switcher bus buttons (4 pads left, 4 pads right)
      if (ny >= 0.57 && ny <= 0.81) {
        const colLeft = nx >= 0.14 && nx <= 0.31;
        const colRight = nx >= 0.69 && nx <= 0.86;
        if (colLeft || colRight) {
          const row1 = ny >= 0.57 && ny <= 0.66;
          const row2 = ny >= 0.72 && ny <= 0.81;
          if (row1 || row2) {
            if (colLeft && row1) {
              r = 16; g = 185; b = 129; // Emerald tally
            } else if (colRight && row1) {
              r = 239; g = 68; b = 68; // Red PGM tally
            } else {
              r = 44; g = 62; b = 92; // Switcher keycap
            }
          }
        }
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }
  return rgba;
}

function encodePng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(pngEntries) {
  // Modern Windows ICO supports PNG-encoded images directly (Vista+)
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;
  for (const { size, png } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngEntries.map((e) => e.png)]);
}

const png512 = encodePng(512, renderSwitchboardIconRGBA(512));
fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), png512);

const icoSizes = [256, 128, 64, 48, 32, 16];
const icoEntries = icoSizes.map((sz) => ({
  size: sz,
  png: encodePng(sz, renderSwitchboardIconRGBA(sz)),
}));
const icoBuf = encodeIco(icoEntries);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuf);

console.log(`Generated build/icon.png (${png512.length} bytes) and build/icon.ico (${icoBuf.length} bytes)`);
