import { strFromU8, unzipSync } from 'fflate';
import type {
  PptxAnimationKind,
  PptxDeck,
  PptxElementAnimation,
  PptxShapeElement,
  PptxSlide,
  PptxSlideTransition,
  PptxTextRun,
  PptxTransitionKind,
} from '../types/broadcast';

const MAX_PPTX_FILE_BYTES = 120 * 1024 * 1024; // 120 MB
const MAX_ZIP_ENTRIES = 1200;
const MAX_XML_ENTRY_BYTES = 8 * 1024 * 1024;
const EMU_PER_PIXEL_HINT = 9525;

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
};

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    binary += String.fromCharCode(...slice);
  }
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

function getAttr(tagAttrs: string, name: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tagAttrs.match(re);
  if (!m) return undefined;
  return decodeXmlEntities(m[1] ?? m[2] ?? '');
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

function resolveZipPath(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.replace(/^\/+/, '');
  const parts = [...baseDir.split('/').filter(Boolean), ...target.split('/')];
  const resolved: string[] = [];
  for (const part of parts) {
    if (part === '.' || part === '') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

function parseRelsMap(xml: string): Record<string, string> {
  const map: Record<string, string> = {};
  const re = /<Relationship\b([^>]*)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const id = getAttr(m[1], 'Id');
    const target = getAttr(m[1], 'Target');
    if (id && target) map[id] = target;
  }
  return map;
}

function extractSolidHex(xmlBlock: string): string | undefined {
  const srgb = xmlBlock.match(/<a:srgbClr\b([^>]*)/i);
  if (srgb) {
    const val = getAttr(srgb[1], 'val');
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) return `#${val}`;
  }
  const scheme = xmlBlock.match(/<a:schemeClr\b([^>]*)/i);
  if (scheme) {
    const val = (getAttr(scheme[1], 'val') || '').toLowerCase();
    const map: Record<string, string> = {
      tx1: '#F8FAFC',
      dk1: '#0F172A',
      bg1: '#0B1220',
      lt1: '#FFFFFF',
      tx2: '#CBD5E1',
      dk2: '#1E293B',
      bg2: '#1E293B',
      lt2: '#E2E8F0',
      accent1: '#0EA5E9',
      accent2: '#F97316',
      accent3: '#10B981',
      accent4: '#F59E0B',
      accent5: '#8B5CF6',
      accent6: '#EC4899',
    };
    if (map[val]) return map[val];
  }
  return undefined;
}

function parseSpeedMs(spd?: string, dur?: string): number {
  if (dur && /^\d+$/.test(dur)) {
    const parsed = Number(dur);
    if (parsed >= 50 && parsed <= 10000) return parsed;
  }
  switch ((spd || '').toLowerCase()) {
    case 'fast':
      return 400;
    case 'slow':
      return 1200;
    default:
      return 700;
  }
}

function parseSlideTransition(slideXml: string): PptxSlideTransition {
  const m = slideXml.match(/<p:transition\b([^>]*)>([\s\S]*?)<\/p:transition>/i);
  if (!m) {
    // Check self-closing transition
    const selfClose = slideXml.match(/<p:transition\b([^>]*)\/>/i);
    if (selfClose) {
      return {
        kind: 'fade',
        durationMs: parseSpeedMs(getAttr(selfClose[1], 'spd'), getAttr(selfClose[1], 'p14:dur')),
      };
    }
    return { kind: 'none', durationMs: 0 };
  }
  const attrs = m[1];
  const inner = m[2];
  const durationMs = parseSpeedMs(getAttr(attrs, 'spd'), getAttr(attrs, 'p14:dur'));

  const tagMatch = inner.match(
    /<p:(fade|push|wipe|cover|pull|zoom|dissolve|split|blinds|circle|randomBar|cut|flash)\b([^>]*)/i
  );
  if (!tagMatch) return { kind: 'fade', durationMs };
  const rawName = tagMatch[1].toLowerCase();
  const tagAttrs = tagMatch[2] || '';
  const dirRaw = (getAttr(tagAttrs, 'dir') || 'l').toLowerCase();
  const dir: 'l' | 'r' | 'u' | 'd' =
    dirRaw === 'r' ? 'r' : dirRaw === 'u' ? 'u' : dirRaw === 'd' ? 'd' : 'l';

  let kind: PptxTransitionKind = 'fade';
  if (rawName === 'cut') kind = 'none';
  else if (rawName === 'push') kind = 'push';
  else if (rawName === 'wipe') kind = 'wipe';
  else if (rawName === 'cover') kind = 'cover';
  else if (rawName === 'pull') kind = 'pull';
  else if (rawName === 'zoom') kind = 'zoom';
  else if (rawName === 'dissolve') kind = 'dissolve';
  else if (rawName === 'split') kind = 'split';
  else if (rawName === 'blinds') kind = 'blinds';
  else if (rawName === 'circle') kind = 'circle';
  else if (rawName === 'randombar') kind = 'random-bar';
  else kind = 'fade';

  return { kind, dir, durationMs };
}

function mapPresetIdToAnimKind(
  presetId: number,
  effectFilter?: string,
  effectClass: 'entr' | 'emph' | 'exit' = 'entr'
): PptxAnimationKind {
  const f = (effectFilter || '').toLowerCase();
  if (f.includes('fade')) return 'fade';
  if (f.includes('wipe')) return 'wipe';
  if (f.includes('zoom') || f.includes('plus') || f.includes('box')) return 'zoom';
  if (f.includes('fly')) return 'fly-left';
  if (effectClass === 'emph') {
    if (presetId === 8 || f.includes('spin')) return 'spin';
    return 'pulse';
  }
  switch (presetId) {
    case 1:
      return 'appear';
    case 2:
      return 'fly-up';
    case 10:
      return 'fade';
    case 22:
      return 'wipe';
    case 23:
    case 53:
      return 'zoom';
    case 26:
      return 'bounce';
    case 16:
    case 42:
      return 'fly-left';
    default:
      return 'fade';
  }
}

function parseSlideAnimations(slideXml: string): { animations: PptxElementAnimation[]; maxStep: number } {
  const timingMatch = slideXml.match(/<p:timing\b[^>]*>([\s\S]*?)<\/p:timing>/i);
  if (!timingMatch) return { animations: [], maxStep: 0 };
  const timing = timingMatch[1];

  const animations: PptxElementAnimation[] = [];
  const seen = new Set<string>();
  let stepCounter = 0;

  // Walk each <p:cTn ... presetClass="..."> animation trigger node
  const nodeRe = /<p:cTn\b([^>]*presetClass="(entr|emph|exit)"[^>]*)>([\s\S]*?)<\/p:par>/gi;
  let m: RegExpExecArray | null;
  while ((m = nodeRe.exec(timing)) !== null) {
    const attrs = m[1];
    const body = m[3];
    const effectClass = (m[2] as 'entr' | 'emph' | 'exit') || 'entr';
    const presetId = Number(getAttr(attrs, 'presetID') || '10');
    const presetSubtype = Number(getAttr(attrs, 'presetSubtype') || '0');
    const nodeType = (getAttr(attrs, 'nodeType') || '').toLowerCase();
    if (nodeType === 'clickeffect') stepCounter += 1;

    const spTgtMatch = body.match(/<p:spTgt\b([^>]*)\/?>/i);
    const targetId = spTgtMatch ? getAttr(spTgtMatch[1], 'spid') : undefined;
    if (!targetId) continue;

    const durMatch = body.match(/<p:cTn\b[^>]*dur="(\d+)"/i);
    const durationMs = durMatch
      ? Math.max(150, Math.min(4000, Number(durMatch[1])))
      : 600;
    const delayMatch = body.match(/<p:cond\b[^>]*delay="(\d+)"/i);
    const delayMs = delayMatch
      ? Math.max(0, Math.min(10000, Number(delayMatch[1])))
      : 0;

    const filterMatch = body.match(/<p:animEffect\b[^>]*filter="([^"]+)"/i);
    let kind = mapPresetIdToAnimKind(presetId, filterMatch?.[1], effectClass);

    // Respect presetSubtype direction for Fly In/Out (1=top, 2=right, 4=bottom, 8=left)
    if (presetId === 2) {
      if (presetSubtype === 1) kind = 'fly-down';
      else if (presetSubtype === 2) kind = 'fly-left';
      else if (presetSubtype === 4) kind = 'fly-up';
      else if (presetSubtype === 8) kind = 'fly-right';
    }

    const key = `${targetId}:${effectClass}:${stepCounter}`;
    if (seen.has(key)) continue;
    seen.add(key);

    animations.push({
      targetId,
      effectClass,
      kind,
      delayMs,
      durationMs,
      step: stepCounter,
    });
  }

  // Fallback for simpler <p:animEffect> without presetClass wrapper
  if (animations.length === 0) {
    const simpleRe = /<p:animEffect\b([^>]*)>[\s\S]*?<p:spTgt\b([^>]*)\/?>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = simpleRe.exec(timing)) !== null) {
      const targetId = getAttr(sm[2], 'spid');
      if (!targetId) continue;
      const filter = getAttr(sm[1], 'filter');
      animations.push({
        targetId,
        effectClass: 'entr',
        kind: mapPresetIdToAnimKind(10, filter, 'entr'),
        delayMs: 0,
        durationMs: 600,
        step: 0,
      });
    }
  }

  const maxStep = animations.reduce((acc, a) => Math.max(acc, a.step), 0);
  return { animations, maxStep };
}

function parseTransform(block: string, slideW: number, slideH: number): {
  x: number;
  y: number;
  w: number;
  h: number;
} | null {
  const xfrmMatch = block.match(/<a:xfrm\b[^>]*>([\s\S]*?)<\/a:xfrm>/i);
  if (!xfrmMatch) return null;
  const xfrm = xfrmMatch[1];
  const offMatch = xfrm.match(/<a:off\b([^>]*)\/?>/i);
  const extMatch = xfrm.match(/<a:ext\b([^>]*)\/?>/i);
  if (!offMatch || !extMatch) return null;
  const x = Number(getAttr(offMatch[1], 'x') ?? 0) / Math.max(1, slideW);
  const y = Number(getAttr(offMatch[1], 'y') ?? 0) / Math.max(1, slideH);
  const w = Number(getAttr(extMatch[1], 'cx') ?? 0) / Math.max(1, slideW);
  const h = Number(getAttr(extMatch[1], 'cy') ?? 0) / Math.max(1, slideH);
  if (!Number.isFinite(x) || !Number.isFinite(y) || w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

function parseParagraphs(txBody: string, slideH: number): {
  paragraphs: PptxTextRun[][];
  align: 'left' | 'center' | 'right';
} {
  const paragraphs: PptxTextRun[][] = [];
  let align: 'left' | 'center' | 'right' = 'left';
  const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(txBody)) !== null) {
    const pXml = pm[1];
    const pPrMatch = pXml.match(/<a:pPr\b([^>]*)/i);
    if (pPrMatch) {
      const algn = getAttr(pPrMatch[1], 'algn');
      if (algn === 'ctr') align = 'center';
      else if (algn === 'r') align = 'right';
    }
    const runs: PptxTextRun[] = [];
    const rRe = /<a:r\b[^>]*>([\s\S]*?)<\/a:r>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rRe.exec(pXml)) !== null) {
      const rXml = rm[1];
      const tMatch = rXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/i);
      if (!tMatch) continue;
      const text = decodeXmlEntities(tMatch[1]);
      if (!text) continue;
      const rPrMatch = rXml.match(/<a:rPr\b([^>]*)(?:\/>|>([\s\S]*?)<\/a:rPr>)/i);
      const rPrAttrs = rPrMatch?.[1] || '';
      const rPrInner = rPrMatch?.[2] || '';
      const szRaw = Number(getAttr(rPrAttrs, 'sz') || '2400'); // hundredths of pt
      const pt = szRaw / 100;
      const slideHeightPx = Math.max(360, slideH / EMU_PER_PIXEL_HINT);
      const fontSizePx = Math.max(0.018, Math.min(0.18, (pt * 1.333) / slideHeightPx));
      const bold = getAttr(rPrAttrs, 'b') === '1' || getAttr(rPrAttrs, 'b') === 'true';
      const italic = getAttr(rPrAttrs, 'i') === '1' || getAttr(rPrAttrs, 'i') === 'true';
      const color = extractSolidHex(rPrInner) || undefined;
      runs.push({ text, bold, italic, fontSizePx, color });
    }
    if (runs.length > 0) paragraphs.push(runs);
  }
  return { paragraphs, align };
}

function getZipText(entries: Record<string, Uint8Array>, key: string): string | null {
  const normalized = Object.keys(entries).find(
    (k) => k.toLowerCase() === key.toLowerCase()
  );
  if (!normalized) return null;
  const data = entries[normalized];
  if (data.byteLength > MAX_XML_ENTRY_BYTES) return null;
  return strFromU8(data);
}

function getZipBytes(entries: Record<string, Uint8Array>, key: string): Uint8Array | null {
  const normalized = Object.keys(entries).find(
    (k) => k.toLowerCase() === key.toLowerCase()
  );
  return normalized ? entries[normalized] : null;
}

function mediaBytesToDataUrl(path: string, bytes: Uint8Array): string | undefined {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const mime = MIME_BY_EXT[ext];
  if (!mime || bytes.byteLength > 8 * 1024 * 1024) return undefined;
  return `data:${mime};base64,${uint8ToBase64(bytes)}`;
}

export function parsePptxBytes(rawBytes: Uint8Array, fileName = 'presentation.pptx'): PptxDeck {
  if (rawBytes.byteLength > MAX_PPTX_FILE_BYTES) {
    throw new Error('PowerPoint file is too large (max 120 MB).');
  }
  // Check ZIP magic bytes (PK\x03\x04)
  if (
    rawBytes.byteLength < 4 ||
    rawBytes[0] !== 0x50 ||
    rawBytes[1] !== 0x4b
  ) {
    throw new Error(
      'This file is not an OpenXML (.pptx/.ppsx) package. Convert legacy .ppt or .pdf decks to .pptx or slide images.'
    );
  }

  let entryCount = 0;
  const entries = unzipSync(rawBytes, {
    filter: () => {
      entryCount += 1;
      return entryCount <= MAX_ZIP_ENTRIES;
    },
  });

  const warnings: string[] = [];
  if (entryCount > MAX_ZIP_ENTRIES) {
    warnings.push('Large deck truncated for safety.');
  }

  const presXml = getZipText(entries, 'ppt/presentation.xml');
  if (!presXml) {
    throw new Error('Invalid PowerPoint file: missing ppt/presentation.xml.');
  }

  // Slide size in EMUs (default 16:9 12192000x6858000)
  const sldSzMatch = presXml.match(/<p:sldSz\b([^>]*)\/?>/i);
  const slideW = Math.max(1000, Number(sldSzMatch ? getAttr(sldSzMatch[1], 'cx') : 12192000) || 12192000);
  const slideH = Math.max(1000, Number(sldSzMatch ? getAttr(sldSzMatch[1], 'cy') : 6858000) || 6858000);

  const presRelsXml = getZipText(entries, 'ppt/_rels/presentation.xml.rels') || '';
  const presRels = parseRelsMap(presRelsXml);

  // Ordered slide paths
  const orderedSlidePaths: string[] = [];
  const sldIdRe = /<p:sldId\b([^>]*)\/?>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = sldIdRe.exec(presXml)) !== null) {
    const rid = getAttr(sm[1], 'r:id');
    const relTarget = rid ? presRels[rid] : undefined;
    if (relTarget) {
      orderedSlidePaths.push(resolveZipPath('ppt', relTarget));
    }
  }
  if (orderedSlidePaths.length === 0) {
    Object.keys(entries)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .forEach((k) => orderedSlidePaths.push(k));
  }

  const slides: PptxSlide[] = [];
  let transitionCount = 0;
  let animationCount = 0;

  orderedSlidePaths.slice(0, 200).forEach((slidePath, idx) => {
    const slideXml = getZipText(entries, slidePath);
    if (!slideXml) return;

    const slideFile = slidePath.split('/').pop() || `slide${idx + 1}.xml`;
    const slideDir = slidePath.split('/').slice(0, -1).join('/');
    const relsXml = getZipText(entries, `${slideDir}/_rels/${slideFile}.rels`) || '';
    const rels = parseRelsMap(relsXml);

    // Background color or embedded background image
    let bgColor = '#0F172A';
    let bgImageDataUrl: string | undefined;
    const bgMatch = slideXml.match(/<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i);
    if (bgMatch) {
      const bgBlock = bgMatch[1];
      bgColor = extractSolidHex(bgBlock) || bgColor;
      const blipMatch = bgBlock.match(/<a:blip\b([^>]*)\/?>/i);
      const rid = blipMatch ? getAttr(blipMatch[1], 'r:embed') : undefined;
      if (rid && rels[rid]) {
        const mediaPath = resolveZipPath(slideDir, rels[rid]);
        const mediaBytes = getZipBytes(entries, mediaPath);
        if (mediaBytes) bgImageDataUrl = mediaBytesToDataUrl(mediaPath, mediaBytes);
      }
    }

    const elements: PptxShapeElement[] = [];

    // Pictures
    const picRe = /<p:pic\b[^>]*>([\s\S]*?)<\/p:pic>/gi;
    let picM: RegExpExecArray | null;
    while ((picM = picRe.exec(slideXml)) !== null) {
      const picXml = picM[1];
      const idMatch = picXml.match(/<p:cNvPr\b([^>]*)\/?>/i);
      const id = (idMatch ? getAttr(idMatch[1], 'id') : undefined) || `pic-${elements.length}`;
      const xfrm = parseTransform(picXml, slideW, slideH);
      const blipMatch = picXml.match(/<a:blip\b([^>]*)\/?>/i);
      const rid = blipMatch ? getAttr(blipMatch[1], 'r:embed') : undefined;
      if (!xfrm || !rid || !rels[rid]) continue;
      const mediaPath = resolveZipPath(slideDir, rels[rid]);
      const mediaBytes = getZipBytes(entries, mediaPath);
      const imageDataUrl = mediaBytes ? mediaBytesToDataUrl(mediaPath, mediaBytes) : undefined;
      if (!imageDataUrl) continue;
      elements.push({ id, kind: 'image', ...xfrm, imageDataUrl });
    }

    // Shapes & Text boxes
    const spRe = /<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/gi;
    let spM: RegExpExecArray | null;
    while ((spM = spRe.exec(slideXml)) !== null) {
      const spXml = spM[1];
      const idMatch = spXml.match(/<p:cNvPr\b([^>]*)\/?>/i);
      const id = (idMatch ? getAttr(idMatch[1], 'id') : undefined) || `sp-${elements.length}`;
      const xfrm = parseTransform(spXml, slideW, slideH);
      if (!xfrm) continue;

      const spPrMatch = spXml.match(/<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/i);
      const spPr = spPrMatch?.[1] || '';
      const prstGeomMatch = spPr.match(/<a:prstGeom\b([^>]*)/i);
      const prst = prstGeomMatch ? (getAttr(prstGeomMatch[1], 'prst') || 'rect') : 'rect';
      const fillColor = spPr.includes('<a:noFill') ? undefined : extractSolidHex(spPr);

      const txBodyMatch = spXml.match(/<p:txBody\b[^>]*>([\s\S]*?)<\/p:txBody>/i);
      const parsedText = txBodyMatch ? parseParagraphs(txBodyMatch[1], slideH) : undefined;
      const hasText = Boolean(parsedText && parsedText.paragraphs.length > 0);
      if (!fillColor && !hasText) continue;

      const kind: PptxShapeElement['kind'] =
        prst === 'ellipse'
          ? 'ellipse'
          : prst === 'roundRect'
          ? 'roundRect'
          : hasText && !fillColor
          ? 'text'
          : 'rect';

      elements.push({
        id,
        kind,
        ...xfrm,
        fillColor,
        paragraphs: parsedText?.paragraphs,
        align: parsedText?.align,
      });
    }

    const transition = parseSlideTransition(slideXml);
    const { animations, maxStep } = parseSlideAnimations(slideXml);
    if (transition.kind !== 'none') transitionCount += 1;
    animationCount += animations.length;

    slides.push({
      index: idx,
      name: `Slide ${idx + 1}`,
      bgColor,
      bgImageDataUrl,
      elements,
      transition,
      animations,
      maxStep,
    });
  });

  if (slides.length === 0) {
    throw new Error('No slides found inside the PowerPoint package.');
  }

  return {
    fileName,
    width: slideW,
    height: slideH,
    slides,
    transitionCount,
    animationCount,
    warnings,
  };
}

export async function parsePptxFile(file: File): Promise<PptxDeck> {
  const buf = await file.arrayBuffer();
  return parsePptxBytes(new Uint8Array(buf), file.name);
}
