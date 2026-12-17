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

const DANGEROUS_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'applet',
  'meta',
  'link',
  'base',
  'audio',
  'video',
]);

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

/**
 * Strips executable elements, event handler attributes, and unsafe URI schemes
 * from user-supplied SVG markup. Works in both browser (DOMParser) and Node.
 */
export function sanitizeSvgMarkup(raw: string): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw
    // Strip dangerous container tags & contents
    .replace(/<(script|foreignObject|iframe|object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[^>]*\/?>/gi, '')
    // Strip inline event handlers (onload, onerror, onclick, etc.)
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Strip javascript:/vbscript:/data:text/html URIs
    .replace(/\b(?:href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*')/gi, '');

  if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(cleaned, 'image/svg+xml');
      const root = doc.documentElement;
      if (root && root.nodeName.toLowerCase() === 'svg') {
        const walk = (el: Element) => {
          const children = Array.from(el.children);
          for (const child of children) {
            if (DANGEROUS_TAGS.has(child.localName.toLowerCase())) {
              child.remove();
            } else {
              walk(child);
            }
          }
          for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase();
            const val = attr.value.trim().toLowerCase();
            if (
              name.startsWith('on') ||
              ((name === 'href' || name === 'xlink:href' || name === 'src') &&
                (val.startsWith('javascript:') ||
                  val.startsWith('vbscript:') ||
                  val.startsWith('data:text/html')))
            ) {
              el.removeAttribute(attr.name);
            }
          }
        };
        walk(root);
        cleaned = new XMLSerializer().serializeToString(root);
      }
    } catch {
      // Fall back to regex-sanitized markup above
    }
  }

  return cleaned.trim();
}

/**
 * Converts SVG markup into a safe data URL for rendering inside <img> tags,
 * where browsers strictly disallow script execution.
 */
export function svgToPreviewDataUrl(svgMarkup: string, tintColor = '#e2e8f0'): string {
  const safe = sanitizeSvgMarkup(svgMarkup);
  if (!safe) return '';
  // Inject a default currentColor / fill tint on root <svg> so monochrome dark icons show cleanly on dark UI
  const tinted = safe.replace(
    /<svg\b([^>]*)>/i,
    (_m, attrs: string) =>
      `<svg${attrs} style="color:${tintColor};fill:${tintColor};stroke:${tintColor}">`
  );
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
