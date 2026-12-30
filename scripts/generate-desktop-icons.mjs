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

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpColor(c0, c1, t) {
  return [
    lerp(c0[0], c1[0], t),
    lerp(c0[1], c1[1], t),
    lerp(c0[2], c1[2], t),
  ];
}

// Evaluate cubic Bezier curve at t in [0, 1]
function cubicBezier(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return [
    mt2 * mt * p0[0] + 3 * mt2 * t * p1[0] + 3 * mt * t2 * p2[0] + t2 * t * p3[0],
    mt2 * mt * p0[1] + 3 * mt2 * t * p1[1] + 3 * mt * t2 * p2[1] + t2 * t * p3[1],
  ];
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Build a dense smooth centerline polyline for the bold geometric lowercase "s"
// matching the in-app Inter ExtraBold Switchboard header logo badge.
function buildLowercaseSSpine() {
  const segs = [
    // Upper hook sweeping right -> top -> left
    [[0.665, 0.355], [0.645, 0.255], [0.575, 0.232], [0.495, 0.232]],
    // Upper left bowl sweeping down into the diagonal spine
    [[0.495, 0.232], [0.390, 0.232], [0.335, 0.295], [0.335, 0.365]],
    // Smooth S-curve crossing the center
    [[0.335, 0.365], [0.335, 0.455], [0.425, 0.478], [0.515, 0.502]],
    // Lower right belly
    [[0.515, 0.502], [0.618, 0.530], [0.680, 0.572], [0.680, 0.655]],
    // Bottom curve sweeping right -> bottom -> left
    [[0.680, 0.655], [0.680, 0.745], [0.605, 0.785], [0.500, 0.785]],
    // Lower left hook tail
    [[0.500, 0.785], [0.405, 0.785], [0.335, 0.748], [0.318, 0.665]],
  ];
  const pts = [];
  const stepsPerSeg = 22;
  for (let i = 0; i < segs.length; i++) {
    const [p0, p1, p2, p3] = segs[i];
    const start = i === 0 ? 0 : 1;
    for (let k = start; k <= stepsPerSeg; k++) {
      pts.push(cubicBezier(p0, p1, p2, p3, k / stepsPerSeg));
    }
  }
  return pts;
}

const S_SPINE = buildLowercaseSSpine();

function distanceToSSpine(nx, ny) {
  let minD = Infinity;
  for (let i = 0; i < S_SPINE.length - 1; i++) {
    const a = S_SPINE[i];
    const b = S_SPINE[i + 1];
    const d = distToSegment(nx, ny, a[0], a[1], b[0], b[1]);
    if (d < minD) minD = d;
  }
  return minD;
}

// Rounded-square SDF (centered at 0.5, 0.5)
function roundedSquareSdf(nx, ny, halfSize, radius) {
  const qx = Math.abs(nx - 0.5) - (halfSize - radius);
  const qy = Math.abs(ny - 0.5) - (halfSize - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

// Exact Switchboard in-app header logo badge colors (default twitter-dark theme from src/index.css)
// bg-gradient-to-b from-studio-pri-hi via-studio-pri to-studio-sec
const COL_TOP = [255, 136, 94]; // --t-pri-hi: oklch(0.7500 0.1550 40)
const COL_MID = [224, 93, 56];  // --t-pri:    oklch(0.6397 0.1720 36.4421)
const COL_BOT = [45, 56, 84];   // --t-sec:    oklch(0.3450 0.0520 267.5)
const STROKE_RADIUS = 0.068;

function renderSwitchboardIconRGBA(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const halfSize = 0.48;
  const cornerRadius = 0.105; // matches Tailwind rounded-md on w-7 h-7 badge (~22% corner)
  const borderWidth = 0.022;
  const aa = 1.0 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      const sd = roundedSquareSdf(nx, ny, halfSize, cornerRadius);
      if (sd > aa * 1.5) {
        rgba[idx + 3] = 0;
        continue;
      }
      const badgeAlpha = Math.max(0, Math.min(1, 0.5 - sd / aa));

      // 3-stop vertical gradient matching bg-gradient-to-b from-studio-pri-hi via-studio-pri to-studio-sec
      const gy = Math.max(0, Math.min(1, (ny - (0.5 - halfSize)) / (halfSize * 2)));
      const bg = gy < 0.5
        ? lerpColor(COL_TOP, COL_MID, gy * 2)
        : lerpColor(COL_MID, COL_BOT, (gy - 0.5) * 2);
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      // Subtle rim border (border-studio-pri-hi/55)
      if (sd >= -borderWidth) {
        const rimT = Math.max(0, Math.min(1, (sd + borderWidth) / borderWidth)) * 0.55;
        r = lerp(r, COL_TOP[0], rimT);
        g = lerp(g, COL_TOP[1], rimT);
        b = lerp(b, COL_TOP[2], rimT);
      }

      // Subtle top inner glass highlight (shadow-[inset_0_1px_0_rgba(255,255,255,0.3)])
      if (sd < -borderWidth * 0.5 && ny < 0.085) {
        const hi = Math.max(0, Math.min(1, (0.085 - ny) / 0.045)) * 0.28;
        r = lerp(r, 255, hi);
        g = lerp(g, 255, hi);
        b = lerp(b, 255, hi);
      }

      // Crisp centered white bold lowercase "s" with slight soft shadow
      const dShadow = distanceToSSpine(nx, ny - 0.016);
      const shadowCov = Math.max(0, Math.min(1, (STROKE_RADIUS + 0.025 - dShadow) / 0.055)) * 0.24;
      r = lerp(r, 15, shadowCov);
      g = lerp(g, 18, shadowCov);
      b = lerp(b, 30, shadowCov);

      const dS = distanceToSSpine(nx, ny);
      const sAlpha = Math.max(0, Math.min(1, (STROKE_RADIUS + aa * 0.75 - dS) / (aa * 1.5)));
      r = lerp(r, 255, sAlpha);
      g = lerp(g, 255, sAlpha);
      b = lerp(b, 255, sAlpha);

      rgba[idx] = Math.round(Math.max(0, Math.min(255, r)));
      rgba[idx + 1] = Math.round(Math.max(0, Math.min(255, g)));
      rgba[idx + 2] = Math.round(Math.max(0, Math.min(255, b)));
      rgba[idx + 3] = Math.round(badgeAlpha * 255);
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
    raw[y * (stride + 1)] = 0;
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
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;
  for (const { size, png } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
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
