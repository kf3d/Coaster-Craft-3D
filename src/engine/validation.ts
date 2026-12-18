import DOMPurify from 'dompurify';
import type {
  BaseConfig,
  CoasterConfig,
  CoasterShape,
  DesignLayer,
  ExtrusionMode,
  SvgLayer,
  TextLayer,
} from '../types/coaster';

export const MAX_SVG_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_JSON_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_FONT_BYTES = 15 * 1024 * 1024; // 15 MB

const VALID_SHAPES = new Set<CoasterShape>([
  'circle',
  'rounded-square',
  'hexagon',
  'octagon',
  'squircle',
  'scalloped',
]);

const VALID_MODES = new Set<ExtrusionMode>(['raised', 'recessed', 'flush']);

// Strict allowlist of pure SVG geometry tags & attributes (no scripting, no external embeds)
const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'polygon',
  'polyline',
  'line',
  'defs',
  'clippath',
  'use',
  'title',
]);

// Non-geometry / executable subtrees whose entire contents must be discarded
const DROP_SUBTREE_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'applet',
  'style',
  'metadata',
  'desc',
  'audio',
  'video',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'xmlns',
  'viewbox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'transform',
  'fill',
  'fill-rule',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-opacity',
  'opacity',
  'id',
  'class',
  'clip-path',
  'style',
]);

const SAFE_STYLE_PROPS = new Set([
  'fill',
  'fill-rule',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-opacity',
  'opacity',
  'color',
  'display',
]);

const LOCAL_FRAGMENT_RE = /^#[A-Za-z_][A-Za-z0-9_.:-]*$/;
const SAFE_STYLE_VAL_RE = /^[A-Za-z0-9#.,%\s()-]+$/;

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeColor(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeInlineStyle(rawStyle: string): string {
  const safePairs: string[] = [];
  for (const decl of rawStyle.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (
      SAFE_STYLE_PROPS.has(prop) &&
      val.length > 0 &&
      val.length <= 64 &&
      SAFE_STYLE_VAL_RE.test(val) &&
      !/url\s*\(/i.test(val) &&
      !/expression\s*\(/i.test(val)
    ) {
      safePairs.push(`${prop}:${val}`);
    }
  }
  return safePairs.join(';');
}

/**
 * Pure allowlist SVG reconstructor used in non-DOM environments (Node CLI verification)
 * and as an extra allowlist pass on top of DOMPurify. Never uses regex denylist stripping
 * or DOMParser on untrusted strings; reconstructs markup strictly from allowlisted SVG tags
 * and geometry attributes.
 */
function reconstructAllowlistedSvg(raw: string): string {
  const out: string[] = [];
  const openStack: string[] = [];
  let skipDepth = 0;
  let i = 0;
  const n = raw.length;

  while (i < n) {
    const lt = raw.indexOf('<', i);
    if (lt === -1) break;

    // Skip comments, processing instructions, CDATA, DOCTYPE
    if (raw.startsWith('<!--', lt)) {
      const end = raw.indexOf('-->', lt + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (raw.startsWith('<![CDATA[', lt)) {
      const end = raw.indexOf(']]>', lt + 9);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (raw[lt + 1] === '?' || raw[lt + 1] === '!') {
      const end = raw.indexOf('>', lt + 2);
      i = end === -1 ? n : end + 1;
      continue;
    }

    // Find tag closing '>' respecting quoted attribute values
    let gt = lt + 1;
    let quote: string | null = null;
    while (gt < n) {
      const ch = raw[gt];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      gt++;
    }
    if (gt >= n) break;

    const tagContent = raw.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!tagContent) continue;

    // Closing tag
    if (tagContent.startsWith('/')) {
      const closeName = tagContent.slice(1).trim().toLowerCase();
      if (skipDepth > 0) {
        skipDepth--;
      } else if (ALLOWED_SVG_TAGS.has(closeName) && openStack[openStack.length - 1] === closeName) {
        openStack.pop();
        out.push(`</${closeName}>`);
      }
      continue;
    }

    const selfClosing = tagContent.endsWith('/');
    const body = selfClosing ? tagContent.slice(0, -1).trim() : tagContent;
    const nameMatch = /^([A-Za-z][A-Za-z0-9:_-]*)/.exec(body);
    if (!nameMatch) continue;

    const tagName = nameMatch[1].toLowerCase();
    const localTag = tagName.includes(':') ? tagName.slice(tagName.indexOf(':') + 1) : tagName;

    if (skipDepth > 0) {
      if (!selfClosing && DROP_SUBTREE_TAGS.has(localTag)) skipDepth++;
      continue;
    }

    if (DROP_SUBTREE_TAGS.has(localTag)) {
      if (!selfClosing) skipDepth++;
      continue;
    }

    if (!ALLOWED_SVG_TAGS.has(localTag)) {
      // Unwrap unknown non-dangerous containers (e.g., <a>, <switch>) while keeping valid geometry children
      continue;
    }

    // Parse attributes strictly against ALLOWED_SVG_ATTRS
    const attrSource = body.slice(nameMatch[0].length);
    const attrs: string[] = [];
    const attrRe = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(attrSource)) !== null) {
      const rawAttrName = m[1];
      const attrLower = rawAttrName.toLowerCase();
      const attrVal = (m[2] ?? m[3] ?? '').trim();

      if (attrLower === 'href' || attrLower === 'xlink:href') {
        // Only permit local SVG fragment references (#id) for <use>
        if (localTag === 'use' && LOCAL_FRAGMENT_RE.test(attrVal)) {
          attrs.push(`href="${escapeXmlAttr(attrVal)}"`);
        }
        continue;
      }

      if (!ALLOWED_SVG_ATTRS.has(attrLower)) continue;

      if (attrLower === 'style') {
        const cleanStyle = sanitizeInlineStyle(attrVal);
        if (cleanStyle) attrs.push(`style="${escapeXmlAttr(cleanStyle)}"`);
        continue;
      }

      if (attrLower === 'xmlns') {
        if (attrVal === 'http://www.w3.org/2000/svg') {
          attrs.push('xmlns="http://www.w3.org/2000/svg"');
        }
        continue;
      }

      // Preserve canonical SVG attribute casing for viewBox
      const outName = attrLower === 'viewbox' ? 'viewBox' : attrLower;
      attrs.push(`${outName}="${escapeXmlAttr(attrVal)}"`);
    }

    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    if (selfClosing) {
      out.push(`<${localTag}${attrStr}/>`);
    } else {
      openStack.push(localTag);
      out.push(`<${localTag}${attrStr}>`);
    }
  }

  while (openStack.length > 0) {
    out.push(`</${openStack.pop()}>`);
  }

  return out.join('').trim();
}

/**
 * Sanitizes user-supplied SVG markup using DOMPurify (when running in a browser DOM)
 * combined with a strict SVG geometry tag/attribute allowlist.
 */
export function sanitizeSvgMarkup(raw: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';

  let sanitized = raw;
  if (typeof window !== 'undefined' && DOMPurify.isSupported) {
    sanitized = DOMPurify.sanitize(raw, {
      USE_PROFILES: { svg: true, svgFilters: false },
      FORBID_TAGS: ['foreignObject', 'script', 'iframe', 'object', 'embed', 'a', 'image'],
      FORBID_ATTR: ['src', 'xlink:href'],
      ALLOWED_URI_REGEXP: /^#[A-Za-z_][A-Za-z0-9_.:-]*$/,
    });
  }

  return reconstructAllowlistedSvg(sanitized);
}

/**
 * Converts sanitized SVG markup into a safe data URL for rendering inside <img> tags,
 * where browsers strictly disallow script execution.
 */
export function svgToPreviewDataUrl(svgMarkup: string, tintColor = '#e2e8f0'): string {
  const safe = sanitizeSvgMarkup(svgMarkup);
  if (!safe) return '';
  const color = safeColor(tintColor, '#e2e8f0');
  const openEnd = safe.indexOf('>');
  if (openEnd === -1 || !safe.toLowerCase().startsWith('<svg')) return '';
  const tinted = `${safe.slice(0, openEnd)} style="color:${color};fill:${color};stroke:${color}"${safe.slice(openEnd)}`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tinted)}`;
}

/**
 * Validates and normalizes an untrusted CoasterConfig JSON object, clamping all
 * physical dimensions to safe printable ranges and sanitizing embedded SVG layers.
 */
export function validateAndNormalizeCoasterConfig(input: unknown): CoasterConfig | null {
  if (!input || typeof input !== 'object') return null;
  const obj = input as Record<string, unknown>;
  if (!obj.base || typeof obj.base !== 'object' || !Array.isArray(obj.layers)) {
    return null;
  }

  const rawBase = obj.base as Record<string, unknown>;
  const rawRim = (rawBase.rim && typeof rawBase.rim === 'object'
    ? rawBase.rim
    : {}) as Record<string, unknown>;
  const rawCork = (rawBase.corkRecess && typeof rawBase.corkRecess === 'object'
    ? rawBase.corkRecess
    : {}) as Record<string, unknown>;

  const shape: CoasterShape = VALID_SHAPES.has(rawBase.shape as CoasterShape)
    ? (rawBase.shape as CoasterShape)
    : 'circle';
  const diameter = clampNum(rawBase.diameter, 96, 65, 140);
  const thickness = clampNum(rawBase.thickness, 4.4, 2.5, 10);

  const base: BaseConfig = {
    shape,
    diameter,
    thickness,
    cornerRadius: clampNum(rawBase.cornerRadius, 12, 1, Math.floor(diameter * 0.45)),
    bevelSize: clampNum(rawBase.bevelSize, 0.6, 0, 1.5),
    color: safeColor(rawBase.color, '#1e2430'),
    rim: {
      enabled: Boolean(rawRim.enabled),
      width: clampNum(rawRim.width, 3.4, 1.5, 12),
      height: clampNum(rawRim.height, 1.0, 0.4, 4.5),
      color: safeColor(rawRim.color, '#d9913b'),
      useBaseColor: Boolean(rawRim.useBaseColor),
    },
    corkRecess: {
      enabled: Boolean(rawCork.enabled),
      depth: clampNum(rawCork.depth, 1.2, 0.4, Math.max(0.5, thickness - 1.2)),
      margin: clampNum(rawCork.margin, 6, 3, 20),
    },
  };

  const maxOffset = Number((diameter * 0.48).toFixed(1));
  let hasRingLayer = false;
  const layers: DesignLayer[] = [];

  for (let i = 0; i < Math.min(obj.layers.length, 40); i++) {
    const raw = obj.layers[i];
    if (!raw || typeof raw !== 'object') continue;
    const l = raw as Record<string, unknown>;
    const id =
      typeof l.id === 'string' && l.id.trim() ? l.id.slice(0, 64) : `layer-${i + 1}`;
    const name =
      typeof l.name === 'string' && l.name.trim() ? l.name.slice(0, 64) : `Layer ${i + 1}`;
    const mode: ExtrusionMode = VALID_MODES.has(l.mode as ExtrusionMode)
      ? (l.mode as ExtrusionMode)
      : 'raised';

    const common = {
      id,
      name,
      visible: l.visible !== false,
      mode,
      depth: clampNum(l.depth, 0.9, 0.2, 3.0),
      x: clampNum(l.x, 0, -maxOffset, maxOffset),
      y: clampNum(l.y, 0, -maxOffset, maxOffset),
      rotation: clampNum(l.rotation, 0, -180, 180),
      color: safeColor(l.color, '#f5f0e6'),
    };

    if (l.type === 'text') {
      let curveRadius = clampNum(l.curveRadius, 0, -100, 100);
      if (curveRadius !== 0) {
        if (hasRingLayer) {
          curveRadius = 0; // Strictly enforce single ring of text
        } else {
          hasRingLayer = true;
        }
      }
      const textLayer: TextLayer = {
        ...common,
        type: 'text',
        text: typeof l.text === 'string' ? l.text.slice(0, 300) : '',
        fontId: typeof l.fontId === 'string' ? l.fontId.slice(0, 64) : 'helvetiker-bold',
        fontSize: clampNum(l.fontSize, 8, 2, 36),
        letterSpacing: clampNum(l.letterSpacing, 0.8, -1, 6),
        lineHeight: clampNum(l.lineHeight, 1.2, 0.8, 2.0),
        curveRadius,
        borderOffset:
          l.borderOffset !== undefined ? clampNum(l.borderOffset, 3.5, 0, 50) : undefined,
        autoFitArc: Boolean(l.autoFitArc),
        arcSpanDeg:
          l.arcSpanDeg !== undefined ? clampNum(l.arcSpanDeg, 360, 30, 360) : undefined,
        chemicalMode: Boolean(l.chemicalMode),
      };
      layers.push(textLayer);
    } else if (l.type === 'svg' && typeof l.svgContent === 'string') {
      const sanitized = sanitizeSvgMarkup(l.svgContent);
      if (!sanitized.toLowerCase().includes('<svg')) continue;
      const svgLayer: SvgLayer = {
        ...common,
        type: 'svg',
        svgContent: sanitized,
        sourceName:
          typeof l.sourceName === 'string' && l.sourceName.trim()
            ? l.sourceName.slice(0, 64)
            : 'SVG Artwork',
        size: clampNum(l.size, 38, 2, diameter),
        widthMm: l.widthMm !== undefined ? clampNum(l.widthMm, 38, 2, diameter) : undefined,
        heightMm: l.heightMm !== undefined ? clampNum(l.heightMm, 38, 2, diameter) : undefined,
        lockAspect: l.lockAspect !== false,
        flipX: Boolean(l.flipX),
        flipY: Boolean(l.flipY),
      };
      layers.push(svgLayer);
    }
  }

  return {
    projectName:
      typeof obj.projectName === 'string' && obj.projectName.trim()
        ? obj.projectName.slice(0, 80)
        : 'Custom Coaster',
    base,
    layers,
  };
}
