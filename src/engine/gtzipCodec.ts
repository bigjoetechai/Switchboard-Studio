import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import {
  GTClockMode,
  GTDataRow,
  GTEasingType,
  GTLayer,
  GTLayerAnimation,
  GTLayerType,
  GTPolygonShape,
  GTTransitionEffect,
  TitleConfig,
} from '../types/broadcast';
import {
  convertLegacyTitleToGTConfig,
  DEFAULT_GT_ANIMATION,
  GT_FONT_FAMILIES,
  GT_STAGE_H,
  GT_STAGE_W,
  makeGTLayerId,
} from './gtTitleEngine';

export interface GTImportResult {
  config: TitleConfig;
  format: 'gtzip' | 'gt-xml' | 'gtjson';
  sourceName: string;
  layerCount: number;
  imageCount: number;
  warnings: string[];
}

const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 256;
const MAX_ENTRY_BYTES = 24 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 96 * 1024 * 1024;

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

const NAMED_COLORS: Record<string, string> = {
  transparent: 'rgba(0,0,0,0)',
  black: '#000000',
  white: '#FFFFFF',
  red: '#EF4444',
  crimson: '#DC2626',
  darkred: '#991B1B',
  blue: '#2563EB',
  dodgerblue: '#1E90FF',
  deepskyblue: '#00BFFF',
  skyblue: '#38BDF8',
  navy: '#0F172A',
  darkblue: '#0B132B',
  midnightblue: '#191970',
  cyan: '#06B6D4',
  aqua: '#00FFFF',
  teal: '#0D9488',
  green: '#22C55E',
  lime: '#84CC16',
  emerald: '#10B981',
  yellow: '#EAB308',
  gold: '#F59E0B',
  orange: '#F97316',
  purple: '#9333EA',
  violet: '#8B5CF6',
  magenta: '#D946EF',
  pink: '#EC4899',
  gray: '#64748B',
  grey: '#64748B',
  darkgray: '#334155',
  darkgrey: '#334155',
  lightgray: '#CBD5E1',
  lightgrey: '#CBD5E1',
  silver: '#CBD5E1',
  slategray: '#475569',
  slategrey: '#475569',
};

function normalizeArchivePath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

function baseName(p: string): string {
  const n = normalizeArchivePath(p);
  const idx = n.lastIndexOf('/');
  return idx >= 0 ? n.slice(idx + 1) : n;
}

function getExt(p: string): string {
  const b = baseName(p);
  const idx = b.lastIndexOf('.');
  return idx >= 0 ? b.slice(idx + 1).toLowerCase() : '';
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; ext: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const b64 = match[2];
  const ext =
    mime === 'image/jpeg'
      ? 'jpg'
      : mime === 'image/svg+xml'
      ? 'svg'
      : mime === 'image/webp'
      ? 'webp'
      : mime === 'image/gif'
      ? 'gif'
      : mime === 'image/bmp'
      ? 'bmp'
      : 'png';
  try {
    if (typeof Buffer !== 'undefined') {
      return { bytes: new Uint8Array(Buffer.from(b64, 'base64')), ext };
    }
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return { bytes: out, ext };
  } catch {
    return null;
  }
}

/**
 * Convert WPF / vMix GT color strings (#AARRGGBB, #ARGB, #RRGGBB, #RGB, named, rgb/rgba)
 * into canvas-friendly CSS color + separate alpha factor.
 */
export function parseGTColor(
  raw: string | null | undefined,
  fallback = '#FFFFFF'
): { color: string; alpha: number; isTransparent: boolean } {
  if (!raw) return { color: fallback, alpha: 1, isTransparent: false };
  const s = raw.trim();
  if (!s) return { color: fallback, alpha: 1, isTransparent: false };
  const lower = s.toLowerCase();
  if (lower === 'none' || lower === 'transparent') {
    return { color: 'rgba(0,0,0,0)', alpha: 0, isTransparent: true };
  }
  if (NAMED_COLORS[lower]) {
    return {
      color: NAMED_COLORS[lower],
      alpha: lower === 'transparent' ? 0 : 1,
      isTransparent: lower === 'transparent',
    };
  }
  if (lower.startsWith('rgb(') || lower.startsWith('rgba(')) {
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (m) {
      const a = m[4] !== undefined ? Math.max(0, Math.min(1, parseFloat(m[4]))) : 1;
      return { color: s, alpha: a, isTransparent: a <= 0.001 };
    }
    return { color: s, alpha: 1, isTransparent: false };
  }
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (/^[0-9a-fA-F]{3}$/.test(hex)) {
      const r = hex[0] + hex[0];
      const g = hex[1] + hex[1];
      const b = hex[2] + hex[2];
      return { color: `#${r}${g}${b}`.toUpperCase(), alpha: 1, isTransparent: false };
    }
    if (/^[0-9a-fA-F]{4}$/.test(hex)) {
      // WPF #ARGB
      const a = parseInt(hex[0] + hex[0], 16) / 255;
      const r = parseInt(hex[1] + hex[1], 16);
      const g = parseInt(hex[2] + hex[2], 16);
      const b = parseInt(hex[3] + hex[3], 16);
      return {
        color: a >= 0.995
          ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`.toUpperCase()
          : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`,
        alpha: a,
        isTransparent: a <= 0.001,
      };
    }
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      return { color: `#${hex.toUpperCase()}`, alpha: 1, isTransparent: false };
    }
    if (/^[0-9a-fA-F]{8}$/.test(hex)) {
      // WPF / vMix GT uses #AARRGGBB (alpha FIRST)
      const a = parseInt(hex.slice(0, 2), 16) / 255;
      const rgbHex = hex.slice(2).toUpperCase();
      if (a <= 0.001) {
        return { color: 'rgba(0,0,0,0)', alpha: 0, isTransparent: true };
      }
      if (a >= 0.995) {
        return { color: `#${rgbHex}`, alpha: 1, isTransparent: false };
      }
      const r = parseInt(rgbHex.slice(0, 2), 16);
      const g = parseInt(rgbHex.slice(2, 4), 16);
      const b = parseInt(rgbHex.slice(4, 6), 16);
      return { color: `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`, alpha: a, isTransparent: false };
    }
  }
  return { color: s, alpha: 1, isTransparent: false };
}

/** Convert CSS color (#RGB, #RRGGBB, rgba(...)) to WPF/vMix #AARRGGBB hex. */
export function toWpfArgbHex(raw: string | undefined, opacityMultiplier = 1): string {
  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
  if (!raw) return '#FFFFFFFF';
  const s = raw.trim();
  const lower = s.toLowerCase();
  if (lower === 'transparent' || lower === 'none') return '#00000000';
  if (lower.startsWith('rgba(') || lower.startsWith('rgb(')) {
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (m) {
      const a = (m[4] !== undefined ? parseFloat(m[4]) : 1) * opacityMultiplier;
      return `#${clampByte(a * 255)}${clampByte(parseFloat(m[1]))}${clampByte(parseFloat(m[2]))}${clampByte(parseFloat(m[3]))}`;
    }
  }
  const named = NAMED_COLORS[lower];
  const hexSrc = named && named.startsWith('#') ? named.slice(1) : s.startsWith('#') ? s.slice(1) : '';
  if (/^[0-9a-fA-F]{3}$/.test(hexSrc)) {
    const r = hexSrc[0] + hexSrc[0];
    const g = hexSrc[1] + hexSrc[1];
    const b = hexSrc[2] + hexSrc[2];
    return `#${clampByte(255 * opacityMultiplier)}${r}${g}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(hexSrc)) {
    return `#${clampByte(255 * opacityMultiplier)}${hexSrc}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{8}$/.test(hexSrc)) {
    const origA = parseInt(hexSrc.slice(0, 2), 16) / 255;
    return `#${clampByte(origA * opacityMultiplier * 255)}${hexSrc.slice(2)}`.toUpperCase();
  }
  return `#${clampByte(255 * opacityMultiplier)}FFFFFF`;
}

function xmlEscape(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getAttr(el: Element, ...names: string[]): string | undefined {
  for (const name of names) {
    const direct = el.getAttribute(name);
    if (direct !== null && direct !== '') return direct;
  }
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (wanted.has(attr.name.toLowerCase()) && attr.value !== '') {
      return attr.value;
    }
    const local = attr.localName?.toLowerCase();
    if (local && wanted.has(local) && attr.value !== '') {
      return attr.value;
    }
  }
  return undefined;
}

function getChildElement(el: Element, ...names: string[]): Element | undefined {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  for (let i = 0; i < el.children.length; i++) {
    const ch = el.children[i];
    const tag = ch.tagName.toLowerCase();
    const local = (ch.localName || tag.split(':').pop() || tag).toLowerCase();
    if (wanted.has(tag) || wanted.has(local)) return ch;
  }
  return undefined;
}

function getChildElements(el: Element, ...names: string[]): Element[] {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  const out: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    const ch = el.children[i];
    const tag = ch.tagName.toLowerCase();
    const local = (ch.localName || tag.split(':').pop() || tag).toLowerCase();
    if (wanted.has(tag) || wanted.has(local)) out.push(ch);
  }
  return out;
}

function getChildText(el: Element, ...names: string[]): string | undefined {
  const ch = getChildElement(el, ...names);
  if (!ch) return undefined;
  const txt = ch.textContent?.trim();
  return txt ? txt : undefined;
}

function parseNum(raw: string | undefined, fallback = 0): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = parseFloat(raw.replace(/[^\d.eE+-]/g, ''));
  return Number.isFinite(n) ? n : fallback;
}

function parseBool(raw: string | undefined, fallback = false): boolean {
  if (raw === undefined) return fallback;
  const l = raw.trim().toLowerCase();
  if (l === 'true' || l === '1' || l === 'yes' || l === 'visible' || l === 'on') return true;
  if (l === 'false' || l === '0' || l === 'no' || l === 'hidden' || l === 'collapsed' || l === 'off') return false;
  return fallback;
}

function parseDurationMs(raw: string | undefined, fallback = 450): number {
  if (!raw) return fallback;
  const s = raw.trim().toLowerCase();
  if (!s) return fallback;
  // WPF TimeSpan format hh:mm:ss(.fff) or mm:ss
  if (s.includes(':')) {
    const parts = s.split(':').map((p) => parseFloat(p) || 0);
    if (parts.length === 3) return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
    if (parts.length === 2) return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  if (s.endsWith('ms')) return Math.max(0, Math.round(parseFloat(s)));
  if (s.endsWith('s')) return Math.max(0, Math.round(parseFloat(s) * 1000));
  const num = parseFloat(s);
  if (!Number.isFinite(num)) return fallback;
  // Values <= 15 are typically seconds in vMix GT / XAML
  return num > 0 && num <= 15 ? Math.round(num * 1000) : Math.max(0, Math.round(num));
}

function parseFontWeight(raw: string | undefined, boldAttr?: string): number {
  if (parseBool(boldAttr, false)) return 700;
  if (!raw) return 600;
  const l = raw.trim().toLowerCase();
  const num = parseInt(l, 10);
  if (Number.isFinite(num) && num >= 100 && num <= 900) return num;
  if (l === 'black' || l === 'heavy' || l === 'ultrabold' || l === 'extrabold') return 900;
  if (l === 'bold') return 700;
  if (l === 'semibold' || l === 'demibold') return 600;
  if (l === 'medium') return 500;
  if (l === 'light' || l === 'thin' || l === 'extralight') return 300;
  return 400;
}

function mapFontFamily(raw: string | undefined): string {
  if (!raw) return GT_FONT_FAMILIES[0].value;
  const clean = raw.replace(/['"]/g, '').trim();
  if (!clean) return GT_FONT_FAMILIES[0].value;
  const lower = clean.toLowerCase();
  if (lower.includes('impact')) return GT_FONT_FAMILIES[1].value;
  if (lower.includes('mono') || lower.includes('consolas') || lower.includes('courier')) return GT_FONT_FAMILIES[4].value;
  if (lower.includes('georgia') || lower.includes('times') || lower.includes('serif')) return GT_FONT_FAMILIES[3].value;
  if (lower.includes('trebuchet') || lower.includes('futura') || lower.includes('gill')) return GT_FONT_FAMILIES[5].value;
  if (lower.includes('inter')) return GT_FONT_FAMILIES[0].value;
  return `"${clean}", ${GT_FONT_FAMILIES[0].value}`;
}

function mapTransitionEffect(raw: string | undefined, dir?: string, fallback: GTTransitionEffect = 'none'): GTTransitionEffect {
  if (!raw) return fallback;
  const combined = `${raw} ${dir || ''}`.toLowerCase();
  if (combined.includes('none') || combined.includes('cut') || combined.includes('instant')) return 'none';
  if (combined.includes('bounce')) return 'bounce-in';
  if (combined.includes('rotate') || combined.includes('spin')) return 'rotate-in';
  if (combined.includes('flip')) {
    return combined.includes('vert') || combined.includes('y') ? 'flip-y' : 'flip-x';
  }
  if (combined.includes('zoom') || combined.includes('scale')) {
    return combined.includes('out') ? 'zoom-out' : 'zoom-in';
  }
  if (combined.includes('reveal') || combined.includes('wipe') || combined.includes('clip')) {
    return combined.includes('right') ? 'reveal-right' : 'reveal-left';
  }
  if (combined.includes('fly') || combined.includes('slide') || combined.includes('move') || combined.includes('push')) {
    if (combined.includes('right')) return 'fly-right';
    if (combined.includes('down') || combined.includes('top')) return 'fly-down';
    if (combined.includes('up') || combined.includes('bottom')) return 'fly-up';
    return 'fly-left';
  }
  if (combined.includes('fade') || combined.includes('alpha') || combined.includes('opacity') || combined.includes('dissolve')) {
    return 'fade';
  }
  return fallback;
}

function mapEasing(raw: string | undefined): GTEasingType {
  if (!raw) return 'ease-out';
  const l = raw.toLowerCase();
  if (l.includes('bounce') || l.includes('elastic')) return 'bounce';
  if (l.includes('back') || l.includes('overshoot')) return 'back-out';
  if (l.includes('inout') || l.includes('in-out') || l.includes('sine') || l.includes('smooth')) return 'ease-in-out';
  if (l.includes('linear')) return 'linear';
  return 'ease-out';
}

function extractBrush(
  el: Element,
  attrNames: string[],
  childNames: string[],
  fallbackColor: string
): {
  fillType: 'solid' | 'gradient' | 'none';
  fillColor: string;
  gradientColor2?: string;
  gradientAngle?: number;
  alpha: number;
} {
  // Check attribute string first
  const attrVal = getAttr(el, ...attrNames);
  if (attrVal) {
    const parsed = parseGTColor(attrVal, fallbackColor);
    if (parsed.isTransparent) {
      return { fillType: 'none', fillColor: fallbackColor, alpha: 0 };
    }
    return { fillType: 'solid', fillColor: parsed.color, alpha: parsed.alpha };
  }

  // Check child brush container (e.g. <Fill><LinearGradientBrush>...</LinearGradientBrush></Fill>)
  const child = getChildElement(el, ...childNames);
  if (!child) {
    return { fillType: 'solid', fillColor: fallbackColor, alpha: 1 };
  }

  const childType = (getAttr(child, 'Type', 'Kind', 'Mode') || '').toLowerCase();
  if (childType === 'none' || childType === 'transparent') {
    return { fillType: 'none', fillColor: fallbackColor, alpha: 0 };
  }

  const gradEl =
    child.localName?.toLowerCase().includes('gradient')
      ? child
      : getChildElement(child, 'LinearGradientBrush', 'LinearGradient', 'GradientBrush', 'Gradient');

  if (gradEl || childType === 'gradient') {
    const src = gradEl || child;
    const stops = getChildElements(src, 'GradientStop', 'Stop', 'ColorStop');
    if (stops.length >= 2) {
      const c1 = parseGTColor(getAttr(stops[0], 'Color', 'Value') || stops[0].textContent, fallbackColor);
      const c2 = parseGTColor(
        getAttr(stops[stops.length - 1], 'Color', 'Value') || stops[stops.length - 1].textContent,
        c1.color
      );
      let angle = parseNum(getAttr(src, 'Angle', 'Rotation'), NaN);
      if (!Number.isFinite(angle)) {
        const sp = (getAttr(src, 'StartPoint') || '0,0').split(',').map((n) => parseFloat(n) || 0);
        const ep = (getAttr(src, 'EndPoint') || '1,0').split(',').map((n) => parseFloat(n) || 0);
        angle = Math.round((Math.atan2(ep[1] - sp[1], ep[0] - sp[0]) * 180) / Math.PI);
      }
      return {
        fillType: 'gradient',
        fillColor: c1.color,
        gradientColor2: c2.color,
        gradientAngle: angle,
        alpha: Math.max(c1.alpha, c2.alpha),
      };
    }
    const c1Attr = getAttr(src, 'Color1', 'StartColor', 'From', 'Color');
    const c2Attr = getAttr(src, 'Color2', 'EndColor', 'To');
    if (c1Attr && c2Attr) {
      const c1 = parseGTColor(c1Attr, fallbackColor);
      const c2 = parseGTColor(c2Attr, c1.color);
      return {
        fillType: 'gradient',
        fillColor: c1.color,
        gradientColor2: c2.color,
        gradientAngle: parseNum(getAttr(src, 'Angle', 'Rotation'), 90),
        alpha: Math.max(c1.alpha, c2.alpha),
      };
    }
  }

  const solidEl = getChildElement(child, 'SolidColorBrush', 'SolidBrush', 'Color');
  const rawColor =
    (solidEl ? getAttr(solidEl, 'Color', 'Value') || solidEl.textContent : undefined) ||
    getAttr(child, 'Color', 'Value', 'FillColor', 'Hex') ||
    child.textContent?.trim();

  if (rawColor) {
    const parsed = parseGTColor(rawColor, fallbackColor);
    if (parsed.isTransparent) {
      return { fillType: 'none', fillColor: fallbackColor, alpha: 0 };
    }
    return { fillType: 'solid', fillColor: parsed.color, alpha: parsed.alpha };
  }

  return { fillType: 'solid', fillColor: fallbackColor, alpha: 1 };
}

function parseGeometry(
  el: Element,
  offsetX: number,
  offsetY: number,
  stageW: number,
  stageH: number
): { x: number; y: number; width: number; height: number; rotation: number; skewX: number } {
  let x = parseNum(getAttr(el, 'X', 'Left', 'Canvas.Left', 'PosX'), 0);
  let y = parseNum(getAttr(el, 'Y', 'Top', 'Canvas.Top', 'PosY'), 0);
  let width = parseNum(getAttr(el, 'Width', 'W'), NaN);
  let height = parseNum(getAttr(el, 'Height', 'H'), NaN);
  let rotation = parseNum(getAttr(el, 'Rotation', 'Angle', 'RotateAngle', 'RotationZ'), 0);
  let skewX = parseNum(getAttr(el, 'SkewX', 'ShearX'), 0);

  // Bounds / Rect="x,y,w,h"
  const rectAttr = getAttr(el, 'Bounds', 'Rect', 'Frame');
  if (rectAttr) {
    const p = rectAttr.split(/[,\s]+/).map((n) => parseFloat(n));
    if (p.length >= 4 && p.every(Number.isFinite)) {
      x = p[0];
      y = p[1];
      width = p[2];
      height = p[3];
    }
  }

  // Location="x,y" or Size="w,h"
  const locAttr = getAttr(el, 'Location', 'Position', 'Origin');
  if (locAttr && locAttr.includes(',')) {
    const [lx, ly] = locAttr.split(',').map((n) => parseFloat(n));
    if (Number.isFinite(lx)) x = lx;
    if (Number.isFinite(ly)) y = ly;
  }
  const sizeAttr = getAttr(el, 'Size');
  if (sizeAttr && sizeAttr.includes(',')) {
    const [sw, sh] = sizeAttr.split(',').map((n) => parseFloat(n));
    if (Number.isFinite(sw)) width = sw;
    if (Number.isFinite(sh)) height = sh;
  }

  // WPF Margin="left,top,right,bottom"
  const marginAttr = getAttr(el, 'Margin');
  if (marginAttr && !getAttr(el, 'Canvas.Left', 'X', 'Left')) {
    const parts = marginAttr.split(/[,\s]+/).map((n) => parseFloat(n) || 0);
    if (parts.length >= 2) {
      x += parts[0];
      y += parts[1];
    }
  }

  // Child <Bounds>, <Location>, <Size>, <Position>
  const boundsChild = getChildElement(el, 'Bounds', 'Rect', 'Rectangle.Bounds');
  if (boundsChild) {
    x = parseNum(getAttr(boundsChild, 'X', 'Left'), x);
    y = parseNum(getAttr(boundsChild, 'Y', 'Top'), y);
    const bw = parseNum(getAttr(boundsChild, 'Width', 'W'), NaN);
    const bh = parseNum(getAttr(boundsChild, 'Height', 'H'), NaN);
    if (Number.isFinite(bw)) width = bw;
    if (Number.isFinite(bh)) height = bh;
  }
  const locChild = getChildElement(el, 'Location', 'Position');
  if (locChild) {
    x = parseNum(getAttr(locChild, 'X', 'Left'), x);
    y = parseNum(getAttr(locChild, 'Y', 'Top'), y);
  }
  const sizeChild = getChildElement(el, 'Size');
  if (sizeChild) {
    const sw = parseNum(getAttr(sizeChild, 'Width', 'W'), NaN);
    const sh = parseNum(getAttr(sizeChild, 'Height', 'H'), NaN);
    if (Number.isFinite(sw)) width = sw;
    if (Number.isFinite(sh)) height = sh;
  }

  // Child <RenderTransform> / <Transform>
  const txContainer = getChildElement(el, 'RenderTransform', 'Transform', 'TransformGroup', 'Layer.Transform');
  if (txContainer) {
    const checkTransform = (t: Element) => {
      const local = (t.localName || t.tagName).toLowerCase();
      if (local.includes('translate')) {
        x += parseNum(getAttr(t, 'X'), 0);
        y += parseNum(getAttr(t, 'Y'), 0);
      } else if (local.includes('rotate')) {
        rotation += parseNum(getAttr(t, 'Angle', 'Rotation'), 0);
      } else if (local.includes('skew')) {
        skewX += parseNum(getAttr(t, 'AngleX', 'SkewX'), 0);
      } else if (local.includes('scale')) {
        const sx = parseNum(getAttr(t, 'ScaleX', 'X'), 1);
        const sy = parseNum(getAttr(t, 'ScaleY', 'Y'), 1);
        if (Number.isFinite(width) && sx > 0) width *= sx;
        if (Number.isFinite(height) && sy > 0) height *= sy;
      }
      for (let i = 0; i < t.children.length; i++) checkTransform(t.children[i]);
    };
    checkTransform(txContainer);
  }

  const finalW = Number.isFinite(width) && width > 0 ? Math.round(width) : Math.round(stageW * 0.4);
  const finalH = Number.isFinite(height) && height > 0 ? Math.round(height) : Math.round(stageH * 0.12);

  return {
    x: Math.round(offsetX + x),
    y: Math.round(offsetY + y),
    width: Math.max(4, finalW),
    height: Math.max(4, finalH),
    rotation: Math.round(rotation * 10) / 10,
    skewX: Math.round(skewX * 10) / 10,
  };
}

function parseShadow(el: Element): Pick<GTLayer, 'shadowEnabled' | 'shadowColor' | 'shadowBlur' | 'shadowOffsetX' | 'shadowOffsetY'> {
  const eff = getChildElement(el, 'DropShadowEffect', 'Shadow', 'Layer.Effect', 'Effect');
  const shadowNode =
    eff && (eff.localName?.toLowerCase().includes('effect') && !eff.localName.toLowerCase().includes('dropshadow'))
      ? getChildElement(eff, 'DropShadowEffect', 'Shadow') || eff
      : eff;
  if (!shadowNode) return { shadowEnabled: false };

  const enabledAttr = getAttr(shadowNode, 'Enabled', 'IsEnabled', 'Visible');
  if (enabledAttr !== undefined && !parseBool(enabledAttr, true)) {
    return { shadowEnabled: false };
  }

  const blur = parseNum(getAttr(shadowNode, 'BlurRadius', 'Blur', 'Radius'), 14);
  const depth = parseNum(getAttr(shadowNode, 'ShadowDepth', 'Depth', 'Distance'), NaN);
  const dirDeg = parseNum(getAttr(shadowNode, 'Direction', 'Angle'), 315);
  let offX = parseNum(getAttr(shadowNode, 'OffsetX', 'X'), 0);
  let offY = parseNum(getAttr(shadowNode, 'OffsetY', 'Y'), 4);
  if (Number.isFinite(depth)) {
    const rad = (dirDeg * Math.PI) / 180;
    offX = Math.round(Math.cos(rad) * depth);
    offY = Math.round(-Math.sin(rad) * depth);
  }
  const colorRaw = getAttr(shadowNode, 'Color', 'ShadowColor') || '#000000';
  const opacity = parseNum(getAttr(shadowNode, 'Opacity'), 0.65);
  const parsed = parseGTColor(colorRaw, '#000000');
  const finalAlpha = Math.max(0.05, Math.min(1, parsed.alpha * opacity));
  const rgbaColor =
    parsed.color.startsWith('#') && parsed.color.length === 7
      ? `rgba(${parseInt(parsed.color.slice(1, 3), 16)}, ${parseInt(parsed.color.slice(3, 5), 16)}, ${parseInt(parsed.color.slice(5, 7), 16)}, ${Number(finalAlpha.toFixed(2))})`
      : parsed.color;

  return {
    shadowEnabled: true,
    shadowColor: rgbaColor,
    shadowBlur: Math.max(0, Math.round(blur)),
    shadowOffsetX: Math.round(offX),
    shadowOffsetY: Math.round(offY),
  };
}

function parseAnimation(el: Element): GTLayerAnimation {
  const anim = DEFAULT_GT_ANIMATION({ transitionIn: 'fade', transitionOut: 'fade' });

  const inAttr = getAttr(el, 'TransitionIn', 'InTransition', 'InAnimation', 'AnimationIn');
  const outAttr = getAttr(el, 'TransitionOut', 'OutTransition', 'OutAnimation', 'AnimationOut');
  if (inAttr) anim.transitionIn = mapTransitionEffect(inAttr, getAttr(el, 'InDirection', 'Direction'), 'fade');
  if (outAttr) anim.transitionOut = mapTransitionEffect(outAttr, getAttr(el, 'OutDirection'), 'fade');

  const inDur = getAttr(el, 'InDuration', 'TransitionInDuration');
  const outDur = getAttr(el, 'OutDuration', 'TransitionOutDuration');
  if (inDur) anim.inDurationMs = parseDurationMs(inDur, anim.inDurationMs);
  if (outDur) anim.outDurationMs = parseDurationMs(outDur, anim.outDurationMs);

  const animNodes = getChildElements(el, 'Animation', 'Transition', 'InAnimation', 'OutAnimation', 'Storyboard', 'Animations');
  const visitAnim = (node: Element, inheritedKind?: string) => {
    const tag = (node.localName || node.tagName).toLowerCase();
    const kind = (getAttr(node, 'Type', 'Kind', 'Event', 'Trigger') || inheritedKind || tag).toLowerCase();
    const effectRaw = getAttr(node, 'Effect', 'Transition', 'Name', 'Preset');
    const dirRaw = getAttr(node, 'Direction', 'From', 'Side');
    const durRaw = getAttr(node, 'Duration', 'Length', 'Time');
    const delayRaw = getAttr(node, 'Delay', 'BeginTime', 'Start', 'Offset');
    const easingRaw = getAttr(node, 'Easing', 'EasingFunction', 'Curve');

    if (kind.includes('out') || kind.includes('exit') || kind.includes('hide')) {
      if (effectRaw) anim.transitionOut = mapTransitionEffect(effectRaw, dirRaw, anim.transitionOut);
      if (durRaw) anim.outDurationMs = parseDurationMs(durRaw, anim.outDurationMs);
      if (delayRaw) anim.outDelayMs = parseDurationMs(delayRaw, 0);
    } else if (kind.includes('loop') || kind.includes('continuous')) {
      const l = (effectRaw || '').toLowerCase();
      if (l.includes('shimmer') || l.includes('sheen')) anim.loopEffect = 'shimmer';
      else if (l.includes('pulse') || l.includes('breathe')) anim.loopEffect = 'pulse';
      else if (l.includes('float')) anim.loopEffect = 'float';
      else if (l.includes('glow')) anim.loopEffect = 'glow';
    } else if (effectRaw || durRaw || delayRaw || easingRaw) {
      if (effectRaw) anim.transitionIn = mapTransitionEffect(effectRaw, dirRaw, anim.transitionIn);
      if (durRaw) anim.inDurationMs = parseDurationMs(durRaw, anim.inDurationMs);
      if (delayRaw) anim.inDelayMs = parseDurationMs(delayRaw, 0);
      if (easingRaw) anim.inEasing = mapEasing(easingRaw);
    }

    for (let i = 0; i < node.children.length; i++) {
      visitAnim(node.children[i], kind.includes('out') ? 'out' : kind.includes('loop') ? 'loop' : kind);
    }
  };
  animNodes.forEach((n) => visitAnim(n));
  return anim;
}

function guessPolygonShape(el: Element, name: string): GTPolygonShape {
  const hint = `${getAttr(el, 'ShapeType', 'PolygonType', 'Kind', 'Shape') || ''} ${name}`.toLowerCase();
  if (hint.includes('triangle')) return 'triangle';
  if (hint.includes('chevron')) return 'chevron';
  if (hint.includes('arrow')) return 'arrow';
  if (hint.includes('diamond') || hint.includes('rhombus')) return 'diamond';
  if (hint.includes('star')) return 'star';
  if (hint.includes('ribbon') || hint.includes('banner')) return 'ribbon';
  if (hint.includes('slant') || hint.includes('parallelogram') || hint.includes('trapez')) return 'slant';

  const pts = getAttr(el, 'Points');
  if (pts) {
    const count = pts.trim().split(/[\s;]+/).filter((t) => t.includes(',')).length;
    if (count === 3) return 'triangle';
    if (count === 10) return 'star';
    if (count === 4) return 'slant';
    if (count === 6) return 'chevron';
  }
  return 'slant';
}

function deriveDataFieldKey(rawName: string, type: GTLayerType, explicit?: string): string | undefined {
  if (explicit && explicit.trim()) {
    return explicit.trim().replace(/\.(Text|Source|Value)$/i, '').replace(/[^a-zA-Z0-9_-]/g, '');
  }
  const clean = rawName.replace(/\.(Text|Source|Value)$/i, '').trim();
  const l = clean.toLowerCase();
  if (type === 'ticker' && !l) return 'ticker';
  if (type === 'text' || type === 'ticker' || type === 'badge' || type === 'counter' || type === 'qrcode') {
    if (l.includes('headline') || l.includes('title') || l.includes('name')) return 'headline';
    if (l.includes('subtitle') || l.includes('desc') || l.includes('role') || l.includes('sub')) return 'subtitle';
    if (l.includes('ticker') || l.includes('crawl') || l.includes('scroll')) return 'ticker';
    if (l.includes('score')) return 'scoreA';
    if (l.includes('qr') || l.includes('url')) return 'qrUrl';
    const slug = clean.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return slug ? slug.slice(0, 24) : undefined;
  }
  return undefined;
}

function resolveImageDataUrl(
  srcRaw: string | undefined,
  filesMap: Map<string, Uint8Array>,
  warnings: string[]
): { dataUrl?: string; matched: boolean } {
  if (!srcRaw) return { matched: false };
  const s = srcRaw.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif|bmp|svg\+xml);base64,/i.test(s)) {
    return { dataUrl: s, matched: true };
  }
  if (filesMap.size === 0) return { matched: false };

  const normalized = normalizeArchivePath(s).toLowerCase();
  const wantedBase = baseName(s).toLowerCase();
  let foundKey: string | undefined;

  for (const key of filesMap.keys()) {
    const kLow = key.toLowerCase();
    if (kLow === normalized || kLow.endsWith(`/${normalized}`)) {
      foundKey = key;
      break;
    }
  }
  if (!foundKey && wantedBase) {
    for (const key of filesMap.keys()) {
      if (baseName(key).toLowerCase() === wantedBase) {
        foundKey = key;
        break;
      }
    }
  }
  if (!foundKey) {
    warnings.push(`Embedded image not found in archive: ${srcRaw}`);
    return { matched: false };
  }

  const ext = getExt(foundKey);
  const mime = IMAGE_MIME_BY_EXT[ext];
  if (!mime) {
    warnings.push(`Unsupported image format skipped: ${foundKey}`);
    return { matched: false };
  }
  const bytes = filesMap.get(foundKey)!;
  return { dataUrl: `data:${mime};base64,${bytesToBase64(bytes)}`, matched: true };
}

function classifyElementType(el: Element): GTLayerType | 'group' | 'skip' {
  const local = (el.localName || el.tagName.split(':').pop() || el.tagName).toLowerCase();
  const explicitType = (getAttr(el, 'Type', 'ElementType', 'LayerType', 'Kind', 'ObjectType') || '').toLowerCase();

  if (
    local === 'document' ||
    local === 'composition' ||
    local === 'gtdocument' ||
    local === 'layers' ||
    local === 'layer.items' ||
    local === 'items' ||
    local === 'objects' ||
    local === 'compositionobjects' ||
    local === 'shapes' ||
    local === 'children' ||
    local === 'elements' ||
    local === 'group' ||
    local === 'grid' ||
    local === 'canvas' ||
    local === 'stackpanel' ||
    local === 'dockpanel' ||
    local === 'viewbox' ||
    local === 'pages' ||
    local === 'page' ||
    local === 'content' ||
    (local === 'title' && el.children.length > 0) ||
    (local === 'layer' && el.children.length > 0 && !explicitType && !getAttr(el, 'Text', 'Source', 'File', 'ImageFile', 'BitmapFile'))
  ) {
    return 'group';
  }

  if (
    local.includes('metadata') ||
    local.includes('properties') ||
    local.includes('settings') ||
    local.includes('resources') ||
    local.includes('storyboard') ||
    local.includes('datasource') ||
    local.includes('datarow') ||
    local.includes('background') ||
    local.includes('effect') ||
    local.includes('transform') ||
    local.includes('brush') ||
    local.includes('animation') ||
    local === 'state' ||
    local === 'size' ||
    local === 'bounds' ||
    local === 'location' ||
    local === 'position' ||
    (local === 'title' && el.children.length === 0) ||
    local === 'info'
  ) {
    return 'skip';
  }

  const probe = `${explicitType} ${local}`;
  if (probe.includes('ticker') || probe.includes('marquee') || probe.includes('scroll')) return 'ticker';
  if (probe.includes('qrcode') || probe === 'qr') return 'qrcode';
  if (probe.includes('badge') || probe.includes('livetag')) return 'badge';
  if (probe.includes('clock') || probe.includes('datetime') || probe.includes('timer') || probe.includes('countdown') || probe.includes('stopwatch')) return 'clock';
  if (probe.includes('counter') || probe.includes('score')) return 'counter';
  if (probe.includes('image') || probe.includes('bitmap') || probe.includes('picture') || probe.includes('logo') || probe.includes('media')) return 'image';
  if (probe.includes('text') || probe.includes('label') || probe.includes('richtext')) return 'text';
  if (probe.includes('ellipse') || probe.includes('circle') || probe.includes('oval')) return 'ellipse';
  if (probe.includes('line') || probe.includes('rule') || probe.includes('separator')) return 'line';
  if (
    probe.includes('polygon') ||
    probe.includes('triangle') ||
    probe.includes('star') ||
    probe.includes('chevron') ||
    probe.includes('arrow') ||
    probe.includes('ribbon') ||
    probe.includes('path')
  ) {
    return 'polygon';
  }
  if (probe.includes('rect') || probe.includes('shape') || probe.includes('border') || probe.includes('panel') || probe.includes('box') || probe.includes('layer')) {
    return 'rectangle';
  }
  return 'skip';
}

function parseClockMode(el: Element, name: string): GTClockMode {
  const hint = `${getAttr(el, 'ClockMode', 'Mode', 'Format') || ''} ${name}`.toLowerCase();
  if (hint.includes('countdown') || hint.includes('remaining')) return 'countdown';
  if (hint.includes('stopwatch') || hint.includes('elapsed')) return 'stopwatch';
  if (hint.includes('date') || hint.includes('mmm') || hint.includes('ddd') || hint.includes('yyyy')) return 'date';
  if (hint.includes('12') || hint.includes('tt') || hint.includes('am/pm')) return 'clock-12';
  return 'clock-24';
}

function extractTextValue(el: Element): string {
  const direct = getAttr(el, 'Text', 'Value', 'Content', 'Caption', 'TextValue');
  if (direct !== undefined) return direct;
  const childTxt = getChildText(el, 'Text', 'TextValue', 'Value', 'Content');
  if (childTxt !== undefined) return childTxt;
  const runs = getChildElements(el, 'Run', 'Span');
  if (runs.length > 0) {
    return runs.map((r) => getAttr(r, 'Text') || r.textContent || '').join('');
  }
  // Plain text inside <TextBlock>Hello</TextBlock>
  const own = Array.from(el.childNodes)
    .filter((n) => n.nodeType === 3)
    .map((n) => n.textContent || '')
    .join('')
    .trim();
  return own;
}

function parseDataRowsFromXml(root: Element): GTDataRow[] {
  const rows: GTDataRow[] = [];
  const containers = getChildElements(root, 'DataRows', 'DataSources', 'Data', 'Rows');
  containers.forEach((container) => {
    const rowEls = getChildElements(container, 'Row', 'DataRow', 'Item', 'Entry');
    rowEls.forEach((r, idx) => {
      const values: Record<string, string> = {};
      for (let i = 0; i < r.attributes.length; i++) {
        const a = r.attributes[i];
        if (a.name.toLowerCase() !== 'id' && a.name.toLowerCase() !== 'label') {
          values[a.name] = a.value;
        }
      }
      for (let i = 0; i < r.children.length; i++) {
        const ch = r.children[i];
        const key = getAttr(ch, 'Key', 'Name', 'Field') || ch.localName || ch.tagName;
        const val = getAttr(ch, 'Value') ?? ch.textContent ?? '';
        if (key) values[key] = val.trim();
      }
      if (Object.keys(values).length > 0) {
        rows.push({
          id: getAttr(r, 'Id') || `gt-row-${idx + 1}`,
          label: getAttr(r, 'Label', 'Name') || Object.values(values)[0]?.slice(0, 22) || `Row ${idx + 1}`,
          values,
        });
      }
    });
  });
  return rows;
}

export function parseGTXmlDocument(
  xmlText: string,
  filesMap: Map<string, Uint8Array> = new Map(),
  sourceName = 'GT Title'
): { config: TitleConfig; imageCount: number; warnings: string[] } {
  const warnings: string[] = [];
  let imageCount = 0;

  if (typeof DOMParser === 'undefined') {
    throw new Error('XML parser is unavailable in this environment.');
  }
  const cleanXml = xmlText.replace(/^\uFEFF/, '').trim();
  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanXml, 'application/xml');
  const parseErr = doc.getElementsByTagName('parsererror')[0];
  if (parseErr) {
    throw new Error(`Invalid GT XML syntax: ${parseErr.textContent?.slice(0, 120) || 'parse error'}`);
  }

  const root = doc.documentElement;
  if (!root) {
    throw new Error('GT XML document is empty.');
  }

  const sizeEl = getChildElement(root, 'Size', 'Resolution', 'Dimensions');
  const stateEl = getChildElement(root, 'State', 'Properties', 'Settings');
  const stageWRaw =
    getAttr(root, 'Width', 'CompositionWidth', 'CanvasWidth', 'StageWidth') ||
    (sizeEl ? getAttr(sizeEl, 'Width', 'W') : undefined) ||
    getChildText(root, 'CompositionWidth', 'CanvasWidth', 'StageWidth', 'Width') ||
    (stateEl ? getChildText(stateEl, 'CompositionWidth', 'CanvasWidth', 'Width') : undefined);
  const stageHRaw =
    getAttr(root, 'Height', 'CompositionHeight', 'CanvasHeight', 'StageHeight') ||
    (sizeEl ? getAttr(sizeEl, 'Height', 'H') : undefined) ||
    getChildText(root, 'CompositionHeight', 'CanvasHeight', 'StageHeight', 'Height') ||
    (stateEl ? getChildText(stateEl, 'CompositionHeight', 'CanvasHeight', 'Height') : undefined);
  const stageW = Math.max(320, Math.min(7680, Math.round(parseNum(stageWRaw, GT_STAGE_W))));
  const stageH = Math.max(240, Math.min(7680, Math.round(parseNum(stageHRaw, GT_STAGE_H))));

  const layers: GTLayer[] = [];

  const visitElement = (el: Element, offsetX: number, offsetY: number, parentOpacity: number, parentVisible: boolean) => {
    const kind = classifyElementType(el);
    if (kind === 'skip') return;

    const visibleAttr = getAttr(el, 'Visible', 'Visibility', 'IsVisible');
    const visible = parentVisible && (visibleAttr !== undefined ? parseBool(visibleAttr, true) : true);
    const localOpacity = parseNum(getAttr(el, 'Opacity', 'Alpha'), 1);
    const opacity = Math.max(0, Math.min(1, parentOpacity * (localOpacity > 1 ? localOpacity / 100 : localOpacity)));

    if (kind === 'group') {
      const gx = parseNum(getAttr(el, 'X', 'Left', 'Canvas.Left'), 0);
      const gy = parseNum(getAttr(el, 'Y', 'Top', 'Canvas.Top'), 0);
      for (let i = 0; i < el.children.length; i++) {
        visitElement(el.children[i], offsetX + gx, offsetY + gy, opacity, visible);
      }
      return;
    }

    const name = getAttr(el, 'Name', 'Title', 'Label', 'x:Name', 'Id') || `${kind.charAt(0).toUpperCase() + kind.slice(1)} ${layers.length + 1}`;
    const locked = parseBool(getAttr(el, 'Locked', 'IsLocked'), false);
    const geom = parseGeometry(el, offsetX, offsetY, stageW, stageH);
    const shadow = parseShadow(el);
    const animation = parseAnimation(el);

    const strokeChild = getChildElement(el, 'Stroke', 'Border');
    const strokeAttr =
      getAttr(el, 'Stroke', 'BorderBrush', 'OutlineColor', 'StrokeColor') ||
      (strokeChild ? getAttr(strokeChild, 'Color', 'Brush', 'StrokeColor') : undefined);
    const strokeBrush = strokeAttr ? parseGTColor(strokeAttr, 'transparent') : undefined;
    const strokeWidth = parseNum(
      getAttr(el, 'StrokeThickness', 'StrokeWidth', 'BorderThickness', 'OutlineThickness') ||
        (strokeChild ? getAttr(strokeChild, 'Thickness', 'Width', 'StrokeThickness') : undefined),
      0
    );
    const borderRadius = parseNum(getAttr(el, 'BorderRadius', 'CornerRadius', 'RadiusX', 'RadiusY', 'Radius'), 0);
    const dashRaw = (getAttr(el, 'DashPattern', 'StrokeDashArray') || '').toLowerCase();
    const dashPattern: GTLayer['dashPattern'] =
      dashRaw.includes('dot') ? 'dotted' : dashRaw.includes('dash') || /[\d.]+\s+[\d.]+/.test(dashRaw) ? 'dashed' : 'solid';

    const base: GTLayer = {
      id: makeGTLayerId(kind.slice(0, 3)),
      name,
      type: kind,
      visible,
      locked,
      ...geom,
      opacity,
      fillType: 'solid',
      fillColor: '#FFFFFF',
      strokeColor: strokeBrush && !strokeBrush.isTransparent ? strokeBrush.color : undefined,
      strokeWidth: strokeWidth > 0 ? Math.round(strokeWidth) : undefined,
      borderRadius: borderRadius > 0 ? Math.round(borderRadius) : undefined,
      dashPattern,
      ...shadow,
      animation,
    };

    if (kind === 'text' || kind === 'ticker' || kind === 'badge' || kind === 'counter' || kind === 'clock') {
      const fontEl = getChildElement(el, 'Font', 'Typography');
      const fill = extractBrush(
        el,
        kind === 'badge'
          ? ['Background', 'Fill', 'FillColor', 'Color']
          : ['Foreground', 'ForeColor', 'TextColor', 'Fill', 'Color', 'FontColor'],
        kind === 'badge' ? ['Background', 'Fill', 'Brush'] : ['Foreground', 'Fill', 'Brush', 'TextColor'],
        kind === 'badge' ? '#DC2626' : '#FFFFFF'
      );
      base.fillType = fill.fillType;
      base.fillColor = fill.fillColor;
      if (fill.gradientColor2) base.gradientColor2 = fill.gradientColor2;
      if (fill.gradientAngle !== undefined) base.gradientAngle = fill.gradientAngle;
      if (!fill.fillColor.toLowerCase().startsWith('rgba(') && fill.alpha > 0 && fill.alpha < 0.995) {
        base.opacity = Math.max(0, Math.min(1, base.opacity * fill.alpha));
      }

      const fontFamilyRaw =
        getAttr(el, 'FontFamily', 'FontName', 'Font') ||
        (fontEl ? getAttr(fontEl, 'Family', 'Name', 'FontFamily', 'FontName') : undefined);
      base.fontFamily = mapFontFamily(fontFamilyRaw);
      base.fontSize = Math.max(
        10,
        Math.round(parseNum(getAttr(el, 'FontSize', 'TextSize') || (fontEl ? getAttr(fontEl, 'Size', 'FontSize') : undefined), kind === 'ticker' ? 32 : 44))
      );
      base.fontWeight = parseFontWeight(
        getAttr(el, 'FontWeight', 'Weight') || (fontEl ? getAttr(fontEl, 'Weight', 'FontWeight') : undefined),
        getAttr(el, 'Bold') || (fontEl ? getAttr(fontEl, 'Bold') : undefined)
      );
      const fontStyle = (getAttr(el, 'FontStyle') || (fontEl ? getAttr(fontEl, 'Style') : '') || '').toLowerCase();
      base.fontItalic = fontStyle.includes('italic') || parseBool(getAttr(el, 'Italic') || (fontEl ? getAttr(fontEl, 'Italic') : undefined), false);
      base.textUnderline =
        (getAttr(el, 'TextDecorations') || '').toLowerCase().includes('underline') ||
        parseBool(getAttr(el, 'Underline') || (fontEl ? getAttr(fontEl, 'Underline') : undefined), false);

      const hAlign = (getAttr(el, 'TextAlignment', 'HorizontalAlignment', 'Align', 'TextAlign') || 'left').toLowerCase();
      base.textAlign = hAlign.includes('center') ? 'center' : hAlign.includes('right') ? 'right' : 'left';
      const vAlign = (getAttr(el, 'VerticalAlignment', 'VAlign') || 'middle').toLowerCase();
      base.verticalAlign = vAlign.includes('top') ? 'top' : vAlign.includes('bottom') ? 'bottom' : 'middle';

      const caseAttr = (getAttr(el, 'TextTransform', 'Case', 'CharacterCasing') || 'none').toLowerCase();
      base.textTransform =
        caseAttr.includes('upper') ? 'uppercase' : caseAttr.includes('lower') ? 'lowercase' : caseAttr.includes('cap') ? 'capitalize' : 'none';
      base.autoFit = parseBool(getAttr(el, 'AutoSize', 'AutoFit', 'ShrinkToFit'), true);

      const ls = parseNum(getAttr(el, 'LetterSpacing', 'CharacterSpacing'), 0);
      if (ls !== 0) base.letterSpacing = ls;
      const lh = parseNum(getAttr(el, 'LineHeight'), 0);
      if (lh > 0) base.lineHeight = lh > 5 ? Number((lh / base.fontSize).toFixed(2)) : lh;

      const textOutlineColor = getAttr(el, 'OutlineColor', 'TextStrokeColor');
      const textOutlineW = parseNum(getAttr(el, 'OutlineThickness', 'TextStrokeWidth'), 0);
      if (textOutlineColor && textOutlineW > 0) {
        base.textStrokeColor = parseGTColor(textOutlineColor, '#000000').color;
        base.textStrokeWidth = textOutlineW;
      }

      const txt = extractTextValue(el);
      base.text = txt || (kind === 'badge' ? 'LIVE' : kind === 'ticker' ? 'Live broadcast coverage' : name);
      base.dataFieldKey = deriveDataFieldKey(name, kind, getAttr(el, 'DataFieldKey', 'DataSource', 'Field', 'Binding'));

      if (kind === 'ticker') {
        base.tickerSpeed = Math.max(20, Math.round(parseNum(getAttr(el, 'Speed', 'TickerSpeed', 'PixelsPerSecond'), 130)));
        const dir = (getAttr(el, 'Direction', 'TickerDirection') || 'left').toLowerCase();
        base.tickerDirection = dir.includes('right') ? 'right' : 'left';
        base.tickerSeparator = getAttr(el, 'Separator', 'TickerSeparator') || '   •   ';
        const bg = getAttr(el, 'Background', 'TickerBgColor');
        if (bg) base.tickerBgColor = parseGTColor(bg, 'transparent').color;
      } else if (kind === 'clock') {
        base.clockMode = parseClockMode(el, name);
        base.clockPrefix = getAttr(el, 'Prefix', 'ClockPrefix');
        base.clockSuffix = getAttr(el, 'Suffix', 'ClockSuffix');
        base.countdownDurationSec = Math.max(1, Math.round(parseNum(getAttr(el, 'Duration', 'Seconds', 'CountdownSeconds'), 300)));
        base.clockRunning = true;
        base.clockStartedAtMs = Date.now();
        const bg = getAttr(el, 'Background', 'CounterBgColor');
        if (bg) base.counterBgColor = parseGTColor(bg, 'transparent').color;
      } else if (kind === 'counter') {
        base.counterValue = parseInt(txt || getAttr(el, 'InitialValue', 'StartValue') || '0', 10) || 0;
        base.counterMinDigits = Math.max(1, parseInt(getAttr(el, 'MinDigits', 'Digits') || '1', 10) || 1);
        const bg = getAttr(el, 'Background', 'CounterBgColor');
        base.counterBgColor = bg ? parseGTColor(bg, '#1E293B').color : '#1E293B';
      } else if (kind === 'badge') {
        base.badgeDotColor = parseGTColor(getAttr(el, 'DotColor', 'BadgeDotColor'), '#FFFFFF').color;
        base.badgePulse = parseBool(getAttr(el, 'Pulse', 'BadgePulse'), true);
      }
    } else if (kind === 'rectangle' || kind === 'ellipse' || kind === 'polygon' || kind === 'line') {
      const fill = extractBrush(el, ['Fill', 'Background', 'Color', 'FillColor'], ['Fill', 'Background', 'Brush'], '#0F172A');
      base.fillType = fill.fillType;
      base.fillColor = fill.fillColor;
      if (fill.gradientColor2) base.gradientColor2 = fill.gradientColor2;
      if (fill.gradientAngle !== undefined) base.gradientAngle = fill.gradientAngle;
      if (kind === 'polygon') {
        base.polygonShape = guessPolygonShape(el, name);
      }
      if (kind === 'line') {
        base.strokeWidth = Math.max(2, base.strokeWidth || base.height || 4);
        if (!base.fillColor || base.fillType === 'none') {
          base.fillColor = base.strokeColor || '#38BDF8';
          base.fillType = 'solid';
        }
      }
    } else if (kind === 'image') {
      const src =
        getAttr(el, 'Source', 'ImageSource', 'ImageFile', 'BitmapFile', 'MediaFile', 'Asset', 'File', 'FileName', 'Path', 'Src', 'Uri') ||
        getChildText(el, 'Source', 'ImageFile', 'BitmapFile', 'File', 'FileName', 'Path', 'Uri');
      const resolved = resolveImageDataUrl(src, filesMap, warnings);
      if (resolved.dataUrl) {
        base.imageDataUrl = resolved.dataUrl;
        imageCount += 1;
      }
      const stretch = (getAttr(el, 'Stretch', 'ImageFit', 'Fit') || 'Uniform').toLowerCase();
      base.imageFit = stretch.includes('uniformtofill') || stretch.includes('cover')
        ? 'cover'
        : stretch === 'fill'
        ? 'fill'
        : 'contain';
      base.fillType = 'none';
    } else if (kind === 'qrcode') {
      base.qrValue = extractTextValue(el) || getAttr(el, 'Url', 'QrValue') || 'https://switchboard.studio';
      base.qrBgColor = parseGTColor(getAttr(el, 'Background', 'QrBgColor'), '#FFFFFF').color;
      base.fillColor = parseGTColor(getAttr(el, 'Foreground', 'Fill', 'Color'), '#0F172A').color;
      base.dataFieldKey = deriveDataFieldKey(name, 'qrcode', getAttr(el, 'DataFieldKey', 'DataSource', 'Field'));
    }

    layers.push(base);
  };

  for (let i = 0; i < root.children.length; i++) {
    visitElement(root.children[i], 0, 0, 1, true);
  }

  // Fallback: if no layers matched child structure, check if root itself is a shape/text
  if (layers.length === 0) {
    warnings.push('No supported visual layers were found inside this GT XML file.');
  }

  const dataRows = parseDataRowsFromXml(root);
  const headLayer = layers.find((l) => l.dataFieldKey === 'headline') || layers.find((l) => l.type === 'text');
  const subLayer = layers.find((l) => l.dataFieldKey === 'subtitle') || layers.filter((l) => l.type === 'text')[1];
  const bgShape = layers.find((l) => l.type === 'rectangle' || l.type === 'ellipse' || l.type === 'polygon');
  const cleanTitle = sourceName.replace(/\.(gtzip|gt|xaml|xml)$/i, '');

  const config: TitleConfig = {
    template: 'gt-custom',
    gtMode: true,
    gtStageWidth: stageW,
    gtStageHeight: stageH,
    headline: headLayer?.text || cleanTitle || 'Imported GT Title',
    subtitle: subLayer?.text || '',
    accentColor: bgShape?.strokeColor || '#38BDF8',
    bgColor: bgShape?.fillColor || '#0F172A',
    textColor: headLayer?.fillColor || '#FFFFFF',
    gtLayers: layers,
    gtDataRows: dataRows.length > 0 ? dataRows : undefined,
    gtActiveRowIndex: dataRows.length > 0 ? 0 : undefined,
    gtAnimationState: 'in',
    gtAnimationTriggerMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
  };

  return { config, imageCount, warnings };
}

function hydrateAssetsIntoConfig(
  cfg: TitleConfig,
  assetRefs: Record<string, string> | undefined,
  filesMap: Map<string, Uint8Array>,
  warnings: string[]
): { config: TitleConfig; imageCount: number } {
  let imageCount = 0;
  const layers = (cfg.gtLayers || []).map((l) => {
    if (l.type !== 'image' || l.imageDataUrl) return l;
    const ref = assetRefs?.[l.id];
    if (!ref) return l;
    const resolved = resolveImageDataUrl(ref, filesMap, warnings);
    if (resolved.dataUrl) {
      imageCount += 1;
      return { ...l, imageDataUrl: resolved.dataUrl };
    }
    return l;
  });
  return { config: { ...cfg, gtLayers: layers }, imageCount };
}

/**
 * Parse a .gtzip, .gt, .xaml, .xml, .gtjson, or .json file into a Title Studio TitleConfig.
 */
export async function importGTTitleFile(file: File): Promise<GTImportResult> {
  const name = file.name || 'title.gtzip';
  const ext = getExt(name);
  const warnings: string[] = [];

  if (file.size > MAX_ARCHIVE_BYTES) {
    throw new Error('File exceeds the 64 MB GT Title import limit.');
  }

  // JSON / .gtjson
  if (ext === 'gtjson' || ext === 'json') {
    const text = await file.text();
    const parsed = JSON.parse(text) as TitleConfig;
    const normalized = convertLegacyTitleToGTConfig(parsed);
    return {
      config: {
        ...normalized,
        gtMode: true,
        gtAnimationState: 'in',
        gtAnimationTriggerMs: performance.now(),
      },
      format: 'gtjson',
      sourceName: name,
      layerCount: normalized.gtLayers?.length ?? 0,
      imageCount: (normalized.gtLayers || []).filter((l) => l.type === 'image' && Boolean(l.imageDataUrl)).length,
      warnings,
    };
  }

  // Plain XML / XAML / .gt
  if (ext === 'xml' || ext === 'xaml' || ext === 'gt') {
    const text = await file.text();
    const parsed = parseGTXmlDocument(text, new Map(), name);
    return {
      config: parsed.config,
      format: 'gt-xml',
      sourceName: name,
      layerCount: parsed.config.gtLayers?.length ?? 0,
      imageCount: parsed.imageCount,
      warnings: parsed.warnings,
    };
  }

  // .gtzip / .zip archive
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZipMagic = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;
  if (!isZipMagic) {
    // Some legacy ".gt" / misnamed ".gtzip" files are plain XML text
    const maybeText = strFromU8(buf.subarray(0, Math.min(buf.length, 256))).trim();
    if (maybeText.startsWith('<?xml') || maybeText.startsWith('<')) {
      const parsed = parseGTXmlDocument(strFromU8(buf), new Map(), name);
      return {
        config: parsed.config,
        format: 'gt-xml',
        sourceName: name,
        layerCount: parsed.config.gtLayers?.length ?? 0,
        imageCount: parsed.imageCount,
        warnings: parsed.warnings,
      };
    }
    throw new Error('This file is not a valid .gtzip archive or GT XML document.');
  }

  const rawEntries = unzipSync(buf, {
    filter: (entry) => {
      const norm = normalizeArchivePath(entry.name);
      if (!norm || norm.startsWith('__MACOSX/') || norm.endsWith('/')) return false;
      if (entry.originalSize > MAX_ENTRY_BYTES) {
        warnings.push(`Skipped oversized archive entry: ${norm}`);
        return false;
      }
      return true;
    },
  });

  const filesMap = new Map<string, Uint8Array>();
  let totalBytes = 0;
  let count = 0;
  for (const [rawKey, data] of Object.entries(rawEntries)) {
    count += 1;
    if (count > MAX_ENTRIES) {
      warnings.push(`Archive exceeded ${MAX_ENTRIES} entries; remaining files skipped.`);
      break;
    }
    totalBytes += data.length;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED) {
      throw new Error('GT Title archive uncompressed size exceeds 96 MB safety limit.');
    }
    const norm = normalizeArchivePath(rawKey);
    if (norm) filesMap.set(norm, data);
  }

  // 1) Prefer lossless Switchboard sidecar if present inside .gtzip
  for (const [pathKey, data] of filesMap.entries()) {
    if (baseName(pathKey).toLowerCase() === 'switchboard.json') {
      try {
        const wrapper = JSON.parse(strFromU8(data)) as {
          format?: string;
          config?: TitleConfig;
          assetRefs?: Record<string, string>;
        };
        const rawCfg = wrapper.config || (wrapper as unknown as TitleConfig);
        if (rawCfg && Array.isArray(rawCfg.gtLayers)) {
          const hydrated = hydrateAssetsIntoConfig(rawCfg, wrapper.assetRefs, filesMap, warnings);
          const normalized = convertLegacyTitleToGTConfig(hydrated.config);
          return {
            config: {
              ...normalized,
              gtMode: true,
              gtAnimationState: 'in',
              gtAnimationTriggerMs: performance.now(),
            },
            format: 'gtzip',
            sourceName: name,
            layerCount: normalized.gtLayers?.length ?? 0,
            imageCount: hydrated.imageCount,
            warnings,
          };
        }
      } catch {
        warnings.push('Could not parse switchboard.json metadata; falling back to GT XML.');
      }
    }
  }

  // 2) Locate primary GT XML / XAML document (prefer document.xml, template.xml, or root-level .xml/.xaml)
  const xmlCandidates = Array.from(filesMap.keys()).filter((k) => {
    const extK = getExt(k);
    if (extK !== 'xml' && extK !== 'xaml') return false;
    const b = baseName(k).toLowerCase();
    return b !== 'data.xml' && b !== 'manifest.xml' && b !== '[content_types].xml';
  });

  if (xmlCandidates.length === 0) {
    // Last resort: check for any .gtjson inside zip
    const jsonKey = Array.from(filesMap.keys()).find((k) => getExt(k) === 'gtjson' || getExt(k) === 'json');
    if (jsonKey) {
      const parsed = JSON.parse(strFromU8(filesMap.get(jsonKey)!)) as TitleConfig;
      const normalized = convertLegacyTitleToGTConfig(parsed);
      return {
        config: { ...normalized, gtMode: true, gtAnimationState: 'in', gtAnimationTriggerMs: performance.now() },
        format: 'gtzip',
        sourceName: name,
        layerCount: normalized.gtLayers?.length ?? 0,
        imageCount: 0,
        warnings,
      };
    }
    throw new Error('No document.xml or XAML title layout found inside this .gtzip file.');
  }

  xmlCandidates.sort((a, b) => {
    const score = (k: string) => {
      const base = baseName(k).toLowerCase();
      if (base === 'document.xml') return 0;
      if (base === 'template.xml' || base === 'title.xml') return 1;
      if (!k.includes('/')) return 2;
      return 3;
    };
    return score(a) - score(b);
  });

  const primaryXmlKey = xmlCandidates[0];
  const xmlText = strFromU8(filesMap.get(primaryXmlKey)!);
  const parsed = parseGTXmlDocument(xmlText, filesMap, name);

  // Merge external data.xml rows when present in real vMix .gtzip packages
  if (!parsed.config.gtDataRows || parsed.config.gtDataRows.length === 0) {
    const dataXmlKey = Array.from(filesMap.keys()).find((k) => baseName(k).toLowerCase() === 'data.xml');
    if (dataXmlKey && typeof DOMParser !== 'undefined') {
      try {
        const dataDoc = new DOMParser().parseFromString(
          strFromU8(filesMap.get(dataXmlKey)!).replace(/^\uFEFF/, '').trim(),
          'application/xml'
        );
        if (dataDoc.documentElement && !dataDoc.getElementsByTagName('parsererror')[0]) {
          const rows = parseDataRowsFromXml(dataDoc.documentElement);
          if (rows.length > 0) {
            parsed.config.gtDataRows = rows;
            parsed.config.gtActiveRowIndex = 0;
          }
        }
      } catch {
        // non-fatal optional sidecar
      }
    }
  }

  return {
    config: parsed.config,
    format: 'gtzip',
    sourceName: name,
    layerCount: parsed.config.gtLayers?.length ?? 0,
    imageCount: parsed.imageCount,
    warnings: parsed.warnings,
  };
}

/**
 * Serialize a Title Studio TitleConfig into a vMix-compatible GT XML document (`document.xml`).
 */
export function exportGTXmlString(
  config: TitleConfig,
  imageAssetMap: Record<string, string> = {}
): string {
  const normalized = convertLegacyTitleToGTConfig(config);
  const stageW = normalized.gtStageWidth && normalized.gtStageWidth > 0 ? normalized.gtStageWidth : GT_STAGE_W;
  const stageH = normalized.gtStageHeight && normalized.gtStageHeight > 0 ? normalized.gtStageHeight : GT_STAGE_H;
  const lines: string[] = [];

  lines.push('<?xml version="1.0" encoding="utf-8"?>');
  lines.push(`<Document Width="${stageW}" Height="${stageH}" Name="${xmlEscape(normalized.headline || 'Title Studio')}">`);
  lines.push('  <Layers>');

  for (const l of normalized.gtLayers || []) {
    const baseAttrs = [
      `Name="${xmlEscape(l.name)}"`,
      `Visible="${l.visible ? 'True' : 'False'}"`,
      `Locked="${l.locked ? 'True' : 'False'}"`,
      `X="${Math.round(l.x)}"`,
      `Y="${Math.round(l.y)}"`,
      `Width="${Math.round(l.width)}"`,
      `Height="${Math.round(l.height)}"`,
      `Opacity="${Number((l.opacity ?? 1).toFixed(3))}"`,
      `Rotation="${Number((l.rotation ?? 0).toFixed(2))}"`,
      l.skewX ? `SkewX="${Number(l.skewX.toFixed(2))}"` : '',
      l.borderRadius ? `CornerRadius="${Math.round(l.borderRadius)}"` : '',
      l.dataFieldKey ? `DataSource="${xmlEscape(l.dataFieldKey)}"` : '',
      l.animation?.transitionIn ? `TransitionIn="${xmlEscape(l.animation.transitionIn)}"` : '',
      l.animation?.inDurationMs !== undefined ? `InDuration="${l.animation.inDurationMs}ms"` : '',
      l.animation?.transitionOut ? `TransitionOut="${xmlEscape(l.animation.transitionOut)}"` : '',
      l.animation?.outDurationMs !== undefined ? `OutDuration="${l.animation.outDurationMs}ms"` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const tagName =
      l.type === 'text'
        ? 'TextBlock'
        : l.type === 'ticker'
        ? 'Ticker'
        : l.type === 'rectangle'
        ? 'Rectangle'
        : l.type === 'ellipse'
        ? 'Ellipse'
        : l.type === 'polygon'
        ? 'Polygon'
        : l.type === 'line'
        ? 'Line'
        : l.type === 'image'
        ? 'Image'
        : l.type === 'clock'
        ? 'Clock'
        : l.type === 'counter'
        ? 'Counter'
        : l.type === 'qrcode'
        ? 'QRCode'
        : 'Badge';

    const extraAttrs: string[] = [];
    if (l.type === 'text' || l.type === 'ticker' || l.type === 'badge' || l.type === 'clock' || l.type === 'counter') {
      extraAttrs.push(`FontFamily="${xmlEscape((l.fontFamily || 'Inter').split(',')[0].replace(/['"]/g, '').trim())}"`);
      extraAttrs.push(`FontSize="${Math.round(l.fontSize ?? 42)}"`);
      extraAttrs.push(`FontWeight="${l.fontWeight ?? 700}"`);
      if (l.fontItalic) extraAttrs.push('FontStyle="Italic"');
      if (l.textUnderline) extraAttrs.push('TextDecorations="Underline"');
      if (l.textAlign) extraAttrs.push(`TextAlignment="${l.textAlign}"`);
      if (l.verticalAlign) extraAttrs.push(`VerticalAlignment="${l.verticalAlign}"`);
      if (l.textTransform && l.textTransform !== 'none') extraAttrs.push(`TextTransform="${l.textTransform}"`);
      extraAttrs.push(`AutoFit="${l.autoFit !== false ? 'True' : 'False'}"`);
      if (l.text !== undefined) extraAttrs.push(`Text="${xmlEscape(l.text)}"`);
      if (l.type === 'badge') {
        extraAttrs.push(`Background="${toWpfArgbHex(l.fillColor)}"`);
        if (l.badgeDotColor) extraAttrs.push(`DotColor="${toWpfArgbHex(l.badgeDotColor)}"`);
        extraAttrs.push(`Pulse="${l.badgePulse !== false ? 'True' : 'False'}"`);
      } else {
        extraAttrs.push(`Foreground="${toWpfArgbHex(l.fillColor)}"`);
      }
      if (l.type === 'ticker') {
        extraAttrs.push(`Speed="${Math.round(l.tickerSpeed ?? 130)}"`);
        extraAttrs.push(`Direction="${l.tickerDirection || 'left'}"`);
        if (l.tickerSeparator) extraAttrs.push(`Separator="${xmlEscape(l.tickerSeparator)}"`);
        if (l.tickerBgColor) extraAttrs.push(`Background="${toWpfArgbHex(l.tickerBgColor)}"`);
      }
      if (l.type === 'clock') {
        extraAttrs.push(`ClockMode="${l.clockMode || 'clock-24'}"`);
        if (l.clockPrefix) extraAttrs.push(`Prefix="${xmlEscape(l.clockPrefix)}"`);
        if (l.clockSuffix) extraAttrs.push(`Suffix="${xmlEscape(l.clockSuffix)}"`);
        if (l.countdownDurationSec) extraAttrs.push(`Duration="${l.countdownDurationSec}"`);
        if (l.counterBgColor) extraAttrs.push(`Background="${toWpfArgbHex(l.counterBgColor)}"`);
      }
      if (l.type === 'counter') {
        extraAttrs.push(`Text="${l.counterValue ?? 0}"`);
        extraAttrs.push(`MinDigits="${l.counterMinDigits ?? 1}"`);
        if (l.counterBgColor) extraAttrs.push(`Background="${toWpfArgbHex(l.counterBgColor)}"`);
      }
    } else if (l.type === 'rectangle' || l.type === 'ellipse' || l.type === 'polygon' || l.type === 'line') {
      if (l.fillType !== 'gradient' && l.fillType !== 'none') {
        extraAttrs.push(`Fill="${toWpfArgbHex(l.fillColor)}"`);
      } else if (l.fillType === 'none') {
        extraAttrs.push('Fill="#00000000"');
      }
      if (l.strokeColor && (l.strokeWidth ?? 0) > 0) {
        extraAttrs.push(`Stroke="${toWpfArgbHex(l.strokeColor)}"`);
        extraAttrs.push(`StrokeThickness="${Math.round(l.strokeWidth ?? 2)}"`);
      } else if (l.type === 'line') {
        extraAttrs.push(`StrokeThickness="${Math.round(l.strokeWidth ?? l.height ?? 4)}"`);
      }
      if (l.type === 'polygon' && l.polygonShape) {
        extraAttrs.push(`ShapeType="${l.polygonShape}"`);
      }
    } else if (l.type === 'image') {
      const ref = imageAssetMap[l.id] || '';
      if (ref) extraAttrs.push(`Source="${xmlEscape(ref)}"`);
      extraAttrs.push(`Stretch="${l.imageFit === 'cover' ? 'UniformToFill' : l.imageFit === 'fill' ? 'Fill' : 'Uniform'}"`);
    } else if (l.type === 'qrcode') {
      extraAttrs.push(`Text="${xmlEscape(l.qrValue || 'https://switchboard.studio')}"`);
      extraAttrs.push(`Foreground="${toWpfArgbHex(l.fillColor)}"`);
      extraAttrs.push(`Background="${toWpfArgbHex(l.qrBgColor || '#FFFFFF')}"`);
    }

    const innerLines: string[] = [];
    if (l.fillType === 'gradient' && (l.type === 'rectangle' || l.type === 'ellipse' || l.type === 'polygon' || l.type === 'badge')) {
      innerLines.push('      <Fill>');
      innerLines.push(`        <LinearGradientBrush Angle="${Math.round(l.gradientAngle ?? 90)}">`);
      innerLines.push(`          <GradientStop Color="${toWpfArgbHex(l.fillColor)}" Offset="0" />`);
      innerLines.push(`          <GradientStop Color="${toWpfArgbHex(l.gradientColor2 || l.fillColor)}" Offset="1" />`);
      innerLines.push('        </LinearGradientBrush>');
      innerLines.push('      </Fill>');
    }
    if (l.shadowEnabled) {
      innerLines.push(
        `      <DropShadowEffect Color="${toWpfArgbHex(l.shadowColor || 'rgba(0,0,0,0.65)')}" BlurRadius="${Math.round(
          l.shadowBlur ?? 18
        )}" OffsetX="${Math.round(l.shadowOffsetX ?? 0)}" OffsetY="${Math.round(l.shadowOffsetY ?? 6)}" />`
      );
    }

    if (innerLines.length === 0) {
      lines.push(`    <${tagName} ${baseAttrs}${extraAttrs.length ? ' ' + extraAttrs.join(' ') : ''} />`);
    } else {
      lines.push(`    <${tagName} ${baseAttrs}${extraAttrs.length ? ' ' + extraAttrs.join(' ') : ''}>`);
      lines.push(...innerLines);
      lines.push(`    </${tagName}>`);
    }
  }

  lines.push('  </Layers>');

  if (normalized.gtDataRows && normalized.gtDataRows.length > 0) {
    lines.push('  <DataRows>');
    for (const row of normalized.gtDataRows) {
      lines.push(`    <Row Id="${xmlEscape(row.id)}" Label="${xmlEscape(row.label)}">`);
      for (const [k, v] of Object.entries(row.values)) {
        lines.push(`      <Field Name="${xmlEscape(k)}" Value="${xmlEscape(v)}" />`);
      }
      lines.push('    </Row>');
    }
    lines.push('  </DataRows>');
  }

  lines.push('</Document>');
  return lines.join('\n');
}

/**
 * Package a Title Studio TitleConfig into a downloadable `.gtzip` archive
 * containing `document.xml`, extracted `images/*`, optional `thumbnail.png`,
 * and a lossless `switchboard.json` sidecar (without duplicating image bytes).
 */
export function exportGTZipBlob(
  config: TitleConfig,
  opts?: { thumbnailPng?: Uint8Array | null }
): Blob {
  const normalized = convertLegacyTitleToGTConfig(config);
  const archiveFiles: Record<string, Uint8Array> = {};
  const assetRefs: Record<string, string> = {};

  const strippedLayers = (normalized.gtLayers || []).map((layer, idx) => {
    if (layer.type === 'image' && layer.imageDataUrl) {
      const extracted = dataUrlToBytes(layer.imageDataUrl);
      if (extracted) {
        const assetPath = `images/layer-${idx + 1}.${extracted.ext}`;
        archiveFiles[assetPath] = extracted.bytes;
        assetRefs[layer.id] = assetPath;
        return { ...layer, imageDataUrl: undefined };
      }
    }
    return layer;
  });

  archiveFiles['document.xml'] = strToU8(exportGTXmlString(normalized, assetRefs));
  archiveFiles['switchboard.json'] = strToU8(
    JSON.stringify(
      {
        format: 'switchboard-gtzip-v1',
        config: { ...normalized, gtLayers: strippedLayers },
        assetRefs,
      },
      null,
      2
    )
  );

  if (opts?.thumbnailPng && opts.thumbnailPng.length > 0) {
    archiveFiles['thumbnail.png'] = opts.thumbnailPng;
  }

  const zipped = zipSync(archiveFiles, { level: 6 });
  return new Blob([zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer], {
    type: 'application/zip',
  });
}
