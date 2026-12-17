import * as THREE from 'three';
import { Font, type FontData } from 'three/examples/jsm/loaders/FontLoader.js';
import opentype, {
  type Font as OpenTypeFont,
  type Path as OpenTypePath,
} from 'opentype.js';

// Built-in Three.js typeface JSON fonts (bundled locally, zero network dependency)
import helvetikerBold from 'three/examples/fonts/helvetiker_bold.typeface.json';
import helvetikerRegular from 'three/examples/fonts/helvetiker_regular.typeface.json';
import optimerBold from 'three/examples/fonts/optimer_bold.typeface.json';
import optimerRegular from 'three/examples/fonts/optimer_regular.typeface.json';
import gentilisBold from 'three/examples/fonts/gentilis_bold.typeface.json';
import gentilisRegular from 'three/examples/fonts/gentilis_regular.typeface.json';
import droidSansBold from 'three/examples/fonts/droid/droid_sans_bold.typeface.json';
import droidSerifBold from 'three/examples/fonts/droid/droid_serif_bold.typeface.json';
import droidSansMono from 'three/examples/fonts/droid/droid_sans_mono_regular.typeface.json';

import type { BaseConfig, TextLayer } from '../types/coaster';
import type { CrossSection, ManifoldToplevel, SimplePolygon, Vec2 } from 'manifold-3d';

interface FontOption {
  id: string;
  name: string;
  category: 'Sans' | 'Serif' | 'Mono' | 'Custom';
}

export const BUILTIN_FONTS: FontOption[] = [
  { id: 'helvetiker-bold', name: 'Helvetiker Bold', category: 'Sans' },
  { id: 'helvetiker-regular', name: 'Helvetiker Regular', category: 'Sans' },
  { id: 'droid-sans-bold', name: 'Droid Sans Bold', category: 'Sans' },
  { id: 'optimer-bold', name: 'Optimer Bold', category: 'Serif' },
  { id: 'optimer-regular', name: 'Optimer Regular', category: 'Serif' },
  { id: 'gentilis-bold', name: 'Gentilis Bold', category: 'Serif' },
  { id: 'gentilis-regular', name: 'Gentilis Regular', category: 'Serif' },
  { id: 'droid-serif-bold', name: 'Droid Serif Bold', category: 'Serif' },
  { id: 'droid-sans-mono', name: 'Droid Sans Mono', category: 'Mono' },
];

const THREE_FONT_MAP: Record<string, Font> = {
  'helvetiker-bold': new Font(helvetikerBold as unknown as FontData),
  'helvetiker-regular': new Font(helvetikerRegular as unknown as FontData),
  'droid-sans-bold': new Font(droidSansBold as unknown as FontData),
  'optimer-bold': new Font(optimerBold as unknown as FontData),
  'optimer-regular': new Font(optimerRegular as unknown as FontData),
  'gentilis-bold': new Font(gentilisBold as unknown as FontData),
  'gentilis-regular': new Font(gentilisRegular as unknown as FontData),
  'droid-serif-bold': new Font(droidSerifBold as unknown as FontData),
  'droid-sans-mono': new Font(droidSansMono as unknown as FontData),
};

const parsedCustomFonts = new Map<string, OpenTypeFont>();

export function registerCustomFont(id: string, buffer: ArrayBuffer): void {
  const font = opentype.parse(buffer);
  if (parsedCustomFonts.size >= 24) {
    const oldestKey = parsedCustomFonts.keys().next().value;
    if (oldestKey) parsedCustomFonts.delete(oldestKey);
  }
  parsedCustomFonts.set(id, font);
}

export function signedArea(poly: SimplePolygon): number {
  let area = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % n];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

export function cleanPolygon(pts: Vec2[]): SimplePolygon {
  const out: SimplePolygon = [];
  for (const p of pts) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-4) {
      out.push([p[0], p[1]]);
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-4) {
      out.pop();
    }
  }
  return out;
}

function toVec2Array(points: THREE.Vector2[]): SimplePolygon {
  return cleanPolygon(points.map((p) => [p.x, p.y]));
}

export function shapesToPolygons(
  shapes: THREE.Shape[],
  curveSegments = 12
): SimplePolygon[][] {
  const groups: SimplePolygon[][] = [];
  for (const shape of shapes) {
    const outer = toVec2Array(shape.getPoints(curveSegments));
    if (outer.length < 3 || Math.abs(signedArea(outer)) < 1e-5) continue;
    if (signedArea(outer) < 0) outer.reverse();

    const group: SimplePolygon[] = [outer];
    for (const hole of shape.holes) {
      const h = toVec2Array(hole.getPoints(curveSegments));
      if (h.length < 3 || Math.abs(signedArea(h)) < 1e-5) continue;
      if (signedArea(h) > 0) h.reverse();
      group.push(h);
    }
    groups.push(group);
  }
  return groups;
}

interface GlyphMesh2D {
  polygons: SimplePolygon[];
  advance: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function getThreeFontGlyph(font: Font, char: string, size: number): GlyphMesh2D {
  const data = font.data as FontData;
  const scale = size / data.resolution;
  const glyph = data.glyphs[char] ?? data.glyphs['?'];
  const advance = glyph ? glyph.ha * scale : size * 0.4;

  if (char === ' ' || !glyph) {
    return { polygons: [], advance, minX: 0, maxX: advance, minY: 0, maxY: size };
  }

  const shapes = font.generateShapes(char, size);
  const groups = shapesToPolygons(shapes, 10);
  const polygons = groups.flat();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of polygons) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = advance;
    minY = 0;
    maxY = size;
  }

  return { polygons, advance, minX, maxX, minY, maxY };
}

function opentypePathToPolygons(path: OpenTypePath, curveSteps = 10): SimplePolygon[] {
  const shapes: THREE.ShapePath = new THREE.ShapePath();
  let hasSubpath = false;

  for (const cmd of path.commands) {
    switch (cmd.type) {
      case 'M':
        shapes.moveTo(cmd.x, -cmd.y);
        hasSubpath = true;
        break;
      case 'L':
        if (hasSubpath) shapes.lineTo(cmd.x, -cmd.y);
        break;
      case 'Q':
        if (hasSubpath) shapes.quadraticCurveTo(cmd.x1, -cmd.y1, cmd.x, -cmd.y);
        break;
      case 'C':
        if (hasSubpath) {
          shapes.bezierCurveTo(cmd.x1, -cmd.y1, cmd.x2, -cmd.y2, cmd.x, -cmd.y);
        }
        break;
      case 'Z':
        if (shapes.currentPath) shapes.currentPath.closePath();
        break;
    }
  }

  const threeShapes = shapes.toShapes(true);
  return shapesToPolygons(threeShapes, curveSteps).flat();
}

function getOpentypeGlyph(font: OpenTypeFont, char: string, size: number): GlyphMesh2D {
  const scale = size / font.unitsPerEm;
  const glyph = font.charToGlyph(char);
  const advance = (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale;

  if (char === ' ') {
    return { polygons: [], advance, minX: 0, maxX: advance, minY: 0, maxY: size };
  }

  const path = glyph.getPath(0, 0, size);
  const polygons = opentypePathToPolygons(path, 10);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of polygons) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = advance;
    minY = 0;
    maxY = size;
  }

  return { polygons, advance, minX, maxX, minY, maxY };
}

function transformPolygon(
  poly: SimplePolygon,
  dx: number,
  dy: number,
  rotRad: number,
  tx: number,
  ty: number
): SimplePolygon {
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  return poly.map(([px, py]) => {
    const x = px + dx;
    const y = py + dy;
    return [x * cos - y * sin + tx, x * sin + y * cos + ty];
  });
}

function getGlyphAdvanceOnly(
  customFont: OpenTypeFont | undefined,
  threeFont: Font,
  char: string,
  size: number
): number {
  if (customFont) {
    const scale = size / customFont.unitsPerEm;
    const glyph = customFont.charToGlyph(char);
    return (glyph.advanceWidth ?? customFont.unitsPerEm * 0.5) * scale;
  }
  const data = threeFont.data as FontData;
  const scale = size / data.resolution;
  const glyph = data.glyphs[char] ?? data.glyphs['?'];
  return glyph ? glyph.ha * scale : size * 0.4;
}

export const MAX_SINGLE_TURN_DEG = 360;

type ChemicalTokenKind =
  | 'char'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-both'
  | 'arrow-eq'
  | 'dot'
  | 'delta';

interface RenderedToken {
  kind: ChemicalTokenKind;
  char?: string;
  script: 'normal' | 'sub' | 'sup';
}

const UNICODE_SUB_MAP: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₍': '(', '₎': ')',
};

const UNICODE_SUP_MAP: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁽': '(', '⁾': ')',
};

const SUB_SCALE = 0.66;
const SUP_SCALE = 0.62;

/**
 * Tokenizes a text string into normal, subscript, superscript, and 3D chemical
 * symbol/arrow tokens. Preserves leading and trailing spaces verbatim.
 */
export function tokenizeText(text: string, chemicalMode = false): RenderedToken[] {
  const chars = Array.from(text);
  const tokens: RenderedToken[] = [];

  if (!chemicalMode) {
    for (const ch of chars) {
      if (UNICODE_SUB_MAP[ch]) {
        tokens.push({ kind: 'char', char: UNICODE_SUB_MAP[ch], script: 'sub' });
      } else if (UNICODE_SUP_MAP[ch]) {
        tokens.push({ kind: 'char', char: UNICODE_SUP_MAP[ch], script: 'sup' });
      } else if (ch === '→') {
        tokens.push({ kind: 'arrow-right', script: 'normal' });
      } else if (ch === '←') {
        tokens.push({ kind: 'arrow-left', script: 'normal' });
      } else if (ch === '↔') {
        tokens.push({ kind: 'arrow-both', script: 'normal' });
      } else if (ch === '⇌') {
        tokens.push({ kind: 'arrow-eq', script: 'normal' });
      } else if (ch === '·') {
        tokens.push({ kind: 'dot', script: 'normal' });
      } else if (ch === 'Δ') {
        tokens.push({ kind: 'delta', script: 'normal' });
      } else {
        tokens.push({ kind: 'char', char: ch, script: 'normal' });
      }
    }
    return tokens;
  }

  let i = 0;
  // Tracks whether an immediately following digit belongs to a chemical formula subscript
  // (after a chemical letter or closing bracket/paren, NOT after whitespace/operator/arrow)
  let afterFormulaAtom = false;

  while (i < chars.length) {
    const ch = chars[i];
    const next = chars[i + 1];
    const next2 = chars[i + 2];

    // Multi-char ASCII chemical arrows
    if (ch === '<' && next === '=' && next2 === '>') {
      tokens.push({ kind: 'arrow-eq', script: 'normal' });
      afterFormulaAtom = false;
      i += 3;
      continue;
    }
    if (ch === '<' && next === '-' && next2 === '>') {
      tokens.push({ kind: 'arrow-both', script: 'normal' });
      afterFormulaAtom = false;
      i += 3;
      continue;
    }
    if (ch === '-' && next === '>') {
      tokens.push({ kind: 'arrow-right', script: 'normal' });
      afterFormulaAtom = false;
      i += 2;
      continue;
    }
    if (ch === '<' && next === '-') {
      tokens.push({ kind: 'arrow-left', script: 'normal' });
      afterFormulaAtom = false;
      i += 2;
      continue;
    }

    // Unicode arrows & chemical symbols
    if (ch === '→') {
      tokens.push({ kind: 'arrow-right', script: 'normal' });
      afterFormulaAtom = false;
      i++;
      continue;
    }
    if (ch === '←') {
      tokens.push({ kind: 'arrow-left', script: 'normal' });
      afterFormulaAtom = false;
      i++;
      continue;
    }
    if (ch === '↔') {
      tokens.push({ kind: 'arrow-both', script: 'normal' });
      afterFormulaAtom = false;
      i++;
      continue;
    }
    if (ch === '⇌') {
      tokens.push({ kind: 'arrow-eq', script: 'normal' });
      afterFormulaAtom = false;
      i++;
      continue;
    }
    if (ch === '·' || ch === '*') {
      tokens.push({ kind: 'dot', script: 'normal' });
      afterFormulaAtom = false;
      i++;
      continue;
    }
    if (ch === 'Δ') {
      tokens.push({ kind: 'delta', script: 'normal' });
      afterFormulaAtom = false;
      i++;
      continue;
    }

    // Explicit superscript: ^{...} or ^2+ / ^3- / ^+ / ^- / ^x
    if (ch === '^' && i + 1 < chars.length) {
      if (next === '{') {
        const closeIdx = chars.indexOf('}', i + 2);
        if (closeIdx !== -1) {
          for (let k = i + 2; k < closeIdx; k++) {
            tokens.push({ kind: 'char', char: chars[k], script: 'sup' });
          }
          i = closeIdx + 1;
          afterFormulaAtom = false;
          continue;
        }
      }
      // Consume optional digits followed by optional +/- charge (e.g. ^2+, ^3-, ^+, ^-)
      let j = i + 1;
      while (j < chars.length && /[0-9]/.test(chars[j])) j++;
      if (j < chars.length && (chars[j] === '+' || chars[j] === '-')) {
        j++;
      }
      if (j === i + 1) {
        // Single character superscript (e.g. ^o)
        j = i + 2;
      }
      for (let k = i + 1; k < j; k++) {
        tokens.push({ kind: 'char', char: chars[k], script: 'sup' });
      }
      i = j;
      afterFormulaAtom = false;
      continue;
    }

    // Explicit subscript: _{...} or _2 / _x
    if (ch === '_' && i + 1 < chars.length) {
      if (next === '{') {
        const closeIdx = chars.indexOf('}', i + 2);
        if (closeIdx !== -1) {
          for (let k = i + 2; k < closeIdx; k++) {
            tokens.push({ kind: 'char', char: chars[k], script: 'sub' });
          }
          i = closeIdx + 1;
          afterFormulaAtom = false;
          continue;
        }
      }
      let j = i + 1;
      while (j < chars.length && /[0-9]/.test(chars[j])) j++;
      if (j === i + 1) j = i + 2;
      for (let k = i + 1; k < j; k++) {
        tokens.push({ kind: 'char', char: chars[k], script: 'sub' });
      }
      i = j;
      afterFormulaAtom = false;
      continue;
    }

    // Unicode subscript / superscript characters
    if (UNICODE_SUB_MAP[ch]) {
      tokens.push({ kind: 'char', char: UNICODE_SUB_MAP[ch], script: 'sub' });
      i++;
      continue;
    }
    if (UNICODE_SUP_MAP[ch]) {
      tokens.push({ kind: 'char', char: UNICODE_SUP_MAP[ch], script: 'sup' });
      afterFormulaAtom = false;
      i++;
      continue;
    }

    // Auto-subscript digits immediately following a chemical element letter or closing bracket
    if (/[0-9]/.test(ch) && afterFormulaAtom) {
      while (i < chars.length && /[0-9]/.test(chars[i])) {
        tokens.push({ kind: 'char', char: chars[i], script: 'sub' });
        i++;
      }
      continue;
    }

    // Standard character
    tokens.push({ kind: 'char', char: ch, script: 'normal' });
    if (/[A-Za-z)\]]/.test(ch)) {
      afterFormulaAtom = true;
    } else {
      afterFormulaAtom = false;
    }
    i++;
  }

  return tokens;
}

function buildChemicalSymbolGlyph(kind: ChemicalTokenKind, size: number): GlyphMesh2D {
  const capH = size * 0.72;
  const midY = capH * 0.5;
  const t = Math.max(size * 0.13, 0.36);
  const halfT = t * 0.5;

  if (kind === 'arrow-right') {
    const adv = size * 1.15;
    const x0 = adv * 0.08;
    const xShaft = adv * 0.64;
    const xTip = adv * 0.94;
    const headHalf = t * 1.55;
    const poly: SimplePolygon = [
      [x0, midY - halfT],
      [xShaft, midY - halfT],
      [xShaft, midY - headHalf],
      [xTip, midY],
      [xShaft, midY + headHalf],
      [xShaft, midY + halfT],
      [x0, midY + halfT],
    ];
    return { polygons: [poly], advance: adv, minX: x0, maxX: xTip, minY: midY - headHalf, maxY: midY + headHalf };
  }

  if (kind === 'arrow-left') {
    const adv = size * 1.15;
    const xTip = adv * 0.06;
    const xShaft = adv * 0.36;
    const x1 = adv * 0.92;
    const headHalf = t * 1.55;
    const poly: SimplePolygon = [
      [xTip, midY],
      [xShaft, midY - headHalf],
      [xShaft, midY - halfT],
      [x1, midY - halfT],
      [x1, midY + halfT],
      [xShaft, midY + halfT],
      [xShaft, midY + headHalf],
    ];
    return { polygons: [poly], advance: adv, minX: xTip, maxX: x1, minY: midY - headHalf, maxY: midY + headHalf };
  }

  if (kind === 'arrow-both') {
    const adv = size * 1.32;
    const xTipL = adv * 0.05;
    const xShaftL = adv * 0.30;
    const xShaftR = adv * 0.70;
    const xTipR = adv * 0.95;
    const headHalf = t * 1.45;
    const poly: SimplePolygon = [
      [xTipL, midY],
      [xShaftL, midY - headHalf],
      [xShaftL, midY - halfT],
      [xShaftR, midY - halfT],
      [xShaftR, midY - headHalf],
      [xTipR, midY],
      [xShaftR, midY + headHalf],
      [xShaftR, midY + halfT],
      [xShaftL, midY + halfT],
      [xShaftL, midY + headHalf],
    ];
    return { polygons: [poly], advance: adv, minX: xTipL, maxX: xTipR, minY: midY - headHalf, maxY: midY + headHalf };
  }

  if (kind === 'arrow-eq') {
    // Reversible equilibrium harpoons (⇌)
    const adv = size * 1.28;
    const ht = Math.max(t * 0.78, 0.32);
    const gap = Math.max(ht * 0.85, 0.32);
    const x0 = adv * 0.06;
    const x1 = adv * 0.94;
    const barbW = adv * 0.24;
    const barbH = ht * 1.65;

    // Upper right-pointing harpoon
    const yUpBot = midY + gap * 0.5;
    const yUpTop = yUpBot + ht;
    const topPoly: SimplePolygon = [
      [x0, yUpBot],
      [x1, yUpBot],
      [x1 - barbW, yUpTop + barbH],
      [x1 - barbW, yUpTop],
      [x0, yUpTop],
    ];

    // Lower left-pointing harpoon
    const yDnTop = midY - gap * 0.5;
    const yDnBot = yDnTop - ht;
    const botPoly: SimplePolygon = [
      [x0, yDnTop],
      [x0 + barbW, yDnBot - barbH],
      [x0 + barbW, yDnBot],
      [x1, yDnBot],
      [x1, yDnTop],
    ];

    return {
      polygons: [topPoly, botPoly],
      advance: adv,
      minX: x0,
      maxX: x1,
      minY: yDnBot - barbH,
      maxY: yUpTop + barbH,
    };
  }

  if (kind === 'dot') {
    const adv = size * 0.44;
    const r = Math.max(size * 0.11, 0.36);
    const cx = adv * 0.5;
    const steps = 16;
    const poly: SimplePolygon = [];
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      poly.push([cx + r * Math.cos(a), midY + r * Math.sin(a)]);
    }
    return { polygons: [poly], advance: adv, minX: cx - r, maxX: cx + r, minY: midY - r, maxY: midY + r };
  }

  // Delta triangle (Δ) for heat
  const adv = size * 0.86;
  const pad = adv * 0.08;
  const xL = pad;
  const xR = adv - pad;
  const xM = adv * 0.5;
  const yB = 0;
  const yT = capH;
  const outer: SimplePolygon = [
    [xL, yB],
    [xR, yB],
    [xM, yT],
  ];
  // CW inner hole
  const inset = t * 1.05;
  const inner: SimplePolygon = [
    [xM, yT - inset * 1.7],
    [xR - inset * 1.4, yB + inset * 0.85],
    [xL + inset * 1.4, yB + inset * 0.85],
  ];
  const polygons = signedArea(inner) < -1e-4 ? [outer, inner] : [outer];
  return { polygons, advance: adv, minX: xL, maxX: xR, minY: yB, maxY: yT };
}

function getTokenAdvance(
  customFont: OpenTypeFont | undefined,
  threeFont: Font,
  token: RenderedToken,
  size: number
): number {
  if (token.kind !== 'char') {
    return buildChemicalSymbolGlyph(token.kind, size).advance;
  }
  const scale =
    token.script === 'sub' ? SUB_SCALE : token.script === 'sup' ? SUP_SCALE : 1;
  return getGlyphAdvanceOnly(customFont, threeFont, token.char ?? ' ', size * scale);
}

function getTokenGlyph(
  customFont: OpenTypeFont | undefined,
  threeFont: Font,
  token: RenderedToken,
  size: number
): { glyph: GlyphMesh2D; yShift: number } {
  const capH = size * 0.72;
  if (token.kind !== 'char') {
    return { glyph: buildChemicalSymbolGlyph(token.kind, size), yShift: 0 };
  }
  const ch = token.char ?? ' ';
  const scale =
    token.script === 'sub' ? SUB_SCALE : token.script === 'sup' ? SUP_SCALE : 1;
  const yShift =
    token.script === 'sub'
      ? -capH * 0.24
      : token.script === 'sup'
      ? capH * 0.46
      : 0;
  const effSize = size * scale;
  const glyph = customFont
    ? getOpentypeGlyph(customFont, ch, effSize)
    : getThreeFontGlyph(threeFont, ch, effSize);
  return { glyph, yShift };
}

interface RingTextLayout {
  fontSize: number;
  letterSpacing: number;
  radius: number;
  outerEdgeRadius: number;
  actualSpanDeg: number;
  clampedTo360: boolean;
}

/**
 * Returns the inner printable boundary radius of the coaster in mm
 * (inside the outer rim if enabled, or inside the top edge bevel).
 */
export function getCoasterBorderInnerRadius(base: BaseConfig): number {
  const outerR = base.diameter * 0.5;
  if (base.rim.enabled && base.rim.height > 0.1 && base.rim.width > 0.5) {
    return Math.max(8, outerR - Math.max(base.rim.width, base.bevelSize + 1.0));
  }
  return Math.max(8, outerR - Math.max(base.bevelSize + 0.15, 0.3));
}

/**
 * Computes exact single-ring layout metrics (font size, letter spacing, centerline radius,
 * and angular span) from the coaster border offset, strictly guaranteeing the text
 * fits within a single 360-degree turn (capped at MAX_SINGLE_TURN_DEG = 350°).
 */
export function computeRingTextLayout(
  layer: TextLayer,
  base?: BaseConfig
): RingTextLayout {
  const baseFontSize = layer.fontSize;
  const baseSpacing = layer.letterSpacing;

  if (layer.curveRadius === 0) {
    return {
      fontSize: baseFontSize,
      letterSpacing: baseSpacing,
      radius: 0,
      outerEdgeRadius: 0,
      actualSpanDeg: 0,
      clampedTo360: false,
    };
  }

  // Strictly single ring: flatten line breaks into spaces while preserving leading/trailing spaces
  const ringText = (layer.text ?? '').replace(/\r?\n/g, ' ');
  const borderInnerR = base
    ? getCoasterBorderInnerRadius(base)
    : Math.max(12, Math.abs(layer.curveRadius) + baseFontSize * 0.36);

  const borderOffset =
    layer.borderOffset !== undefined
      ? Math.max(0, layer.borderOffset)
      : Math.max(0, borderInnerR - (Math.abs(layer.curveRadius) + baseFontSize * 0.36));

  const outerLimitR = Math.max(8, borderInnerR - borderOffset);

  if (!ringText.trim()) {
    const r = Math.max(6, outerLimitR - baseFontSize * 0.36);
    return {
      fontSize: baseFontSize,
      letterSpacing: baseSpacing,
      radius: Number(r.toFixed(2)),
      outerEdgeRadius: Number(outerLimitR.toFixed(2)),
      actualSpanDeg: 0,
      clampedTo360: false,
    };
  }

  const customFont = parsedCustomFonts.get(layer.fontId);
  const threeFont = THREE_FONT_MAP[layer.fontId] ?? THREE_FONT_MAP['helvetiker-bold'];

  const refSize = 10;
  const tokens = tokenizeText(ringText, Boolean(layer.chemicalMode));
  const hasSup = tokens.some((t) => t.script === 'sup');
  const outerExtentFactor = hasSup ? 0.5 : 0.36;

  let rawAdvanceAtRef = 0;
  for (const tok of tokens) {
    rawAdvanceAtRef += getTokenAdvance(customFont, threeFont, tok, refSize);
  }

  const unitWidth = rawAdvanceAtRef / refSize;
  const spacingRef = Math.max(baseFontSize, 6);
  const spacingRatio = baseSpacing / spacingRef;

  const targetDeg = layer.autoFitArc
    ? Math.min(MAX_SINGLE_TURN_DEG, Math.max(30, layer.arcSpanDeg ?? 180))
    : MAX_SINGLE_TURN_DEG;
  const isFullCircleTarget = targetDeg >= 359;
  const hasBoundarySpace = /^\s|\s$/.test(ringText);

  // For a full 360° ring, include one wrap-around spacing interval between last & first glyph.
  // If the user explicitly added leading/trailing spaces, honor their spaces without adding extra forced padding.
  const wrapGapRatio = hasBoundarySpace
    ? Math.max(spacingRatio, 0)
    : Math.max(spacingRatio, 0.08);
  const fullTurnPerMm = Math.max(
    1e-4,
    unitWidth + Math.max(0, tokens.length - 1) * spacingRatio + wrapGapRatio
  );
  const openArcPerMm = Math.max(
    1e-4,
    unitWidth + Math.max(0, tokens.length - 1) * spacingRatio
  );
  const activePerMm = isFullCircleTarget ? fullTurnPerMm : openArcPerMm;

  // Closed-form hard ceiling so text fits cleanly within a single 360° turn
  const maxTurnRad = (MAX_SINGLE_TURN_DEG * Math.PI) / 180;
  const sMaxTurn =
    (outerLimitR * maxTurnRad) / (fullTurnPerMm + outerExtentFactor * maxTurnRad);
  const maxNiceSize = Math.max(2, Math.min(20, outerLimitR * 0.42));

  let effectiveSize = baseFontSize;
  let clampedTo360 = false;

  if (layer.autoFitArc) {
    const targetRad = (targetDeg * Math.PI) / 180;
    const sSolved =
      (outerLimitR * targetRad) / (activePerMm + outerExtentFactor * targetRad);
    effectiveSize = Math.min(sSolved, sMaxTurn, maxNiceSize);
    if (sSolved > sMaxTurn + 1e-4) {
      clampedTo360 = true;
    }
  } else {
    // Manual font size requested — still strictly enforce single 360° turn fit
    if (baseFontSize > sMaxTurn) {
      effectiveSize = sMaxTurn;
      clampedTo360 = true;
    } else {
      const manualR = Math.max(6, outerLimitR - outerExtentFactor * baseFontSize);
      const manualWrapGap = hasBoundarySpace
        ? Math.max(baseSpacing, 0)
        : Math.max(baseSpacing, baseFontSize * 0.08);
      const manualWidth =
        unitWidth * baseFontSize +
        Math.max(0, tokens.length - 1) * baseSpacing +
        manualWrapGap;
      const maxArcLen = manualR * maxTurnRad;
      if (manualWidth > maxArcLen) {
        effectiveSize = sMaxTurn;
        clampedTo360 = true;
      }
    }
  }

  effectiveSize = Math.max(1.2, Math.min(effectiveSize, sMaxTurn));

  const effectiveSpacing =
    layer.autoFitArc || clampedTo360
      ? baseSpacing * (effectiveSize / spacingRef)
      : baseSpacing;

  const radius = Math.max(6, outerLimitR - outerExtentFactor * effectiveSize);
  const effectiveWrapGap =
    isFullCircleTarget || clampedTo360
      ? hasBoundarySpace
        ? Math.max(effectiveSpacing, 0)
        : Math.max(effectiveSpacing, effectiveSize * 0.08)
      : 0;
  const actualWidth =
    unitWidth * effectiveSize +
    Math.max(0, tokens.length - 1) * effectiveSpacing +
    effectiveWrapGap;
  const actualSpanDeg = Math.min(360, (actualWidth / radius) * (180 / Math.PI));

  return {
    fontSize: Number(effectiveSize.toFixed(2)),
    letterSpacing: Number(effectiveSpacing.toFixed(2)),
    radius: Number(radius.toFixed(2)),
    outerEdgeRadius: Number(outerLimitR.toFixed(2)),
    actualSpanDeg: Number(actualSpanDeg.toFixed(1)),
    clampedTo360,
  };
}

function buildSingleRingPolygons(
  ringText: string,
  fontId: string,
  effectiveFontSize: number,
  effectiveSpacing: number,
  signedRadius: number,
  rotationDeg: number,
  tx: number,
  ty: number,
  chemicalMode: boolean
): SimplePolygon[] {
  const customFont = parsedCustomFonts.get(fontId);
  const threeFont = THREE_FONT_MAP[fontId] ?? THREE_FONT_MAP['helvetiker-bold'];

  const tokens = tokenizeText(ringText, chemicalMode);
  if (tokens.length === 0) return [];

  const rendered = tokens.map((tok) =>
    getTokenGlyph(customFont, threeFont, tok, effectiveFontSize)
  );
  const totalWidth =
    rendered.reduce((sum, item) => sum + item.glyph.advance, 0) +
    Math.max(0, rendered.length - 1) * effectiveSpacing;

  const sign = signedRadius >= 0 ? 1 : -1;
  const r = Math.max(6, Math.abs(signedRadius));
  const capHeight = effectiveFontSize * 0.72;
  const allPolygons: SimplePolygon[] = [];
  let cursor = 0;

  for (const { glyph: g, yShift } of rendered) {
    const glyphCenter = cursor + g.advance * 0.5;
    const arcOffset = glyphCenter - totalWidth * 0.5;

    if (sign > 0) {
      // Top / clockwise ring starting centered at 12 o'clock
      const theta = Math.PI * 0.5 - arcOffset / r;
      const cx = r * Math.cos(theta);
      const cy = r * Math.sin(theta);
      const rot = theta - Math.PI * 0.5;
      for (const poly of g.polygons) {
        allPolygons.push(
          transformPolygon(poly, -g.advance * 0.5, -capHeight * 0.5 + yShift, rot, cx, cy)
        );
      }
    } else {
      // Bottom arc upright along 6 o'clock
      const theta = -Math.PI * 0.5 + arcOffset / r;
      const cx = r * Math.cos(theta);
      const cy = r * Math.sin(theta);
      const rot = theta + Math.PI * 0.5;
      for (const poly of g.polygons) {
        allPolygons.push(
          transformPolygon(poly, -g.advance * 0.5, -capHeight * 0.5 + yShift, rot, cx, cy)
        );
      }
    }

    cursor += g.advance + effectiveSpacing;
  }

  if (allPolygons.length === 0) return [];
  const rotRad = (rotationDeg * Math.PI) / 180;
  return allPolygons.map((poly) => transformPolygon(poly, 0, 0, rotRad, tx, ty));
}

export function buildTextCrossSection(
  wasm: ManifoldToplevel,
  layer: TextLayer,
  base?: BaseConfig
): CrossSection | null {
  const rawText = layer.text ?? '';
  if (!rawText.trim()) return null;

  const customFont = parsedCustomFonts.get(layer.fontId);
  const threeFont = THREE_FONT_MAP[layer.fontId] ?? THREE_FONT_MAP['helvetiker-bold'];
  const chemMode = Boolean(layer.chemicalMode);

  let finalPolys: SimplePolygon[] = [];

  if (layer.curveRadius !== 0) {
    // Strictly one single ring of text, preserving leading/trailing spaces and guaranteed <= 360°
    const ringText = rawText.replace(/\r?\n/g, ' ');
    const layout = computeRingTextLayout(layer, base);
    const sign = layer.curveRadius >= 0 ? 1 : -1;
    finalPolys = buildSingleRingPolygons(
      ringText,
      layer.fontId,
      layout.fontSize,
      layout.letterSpacing,
      sign * layout.radius,
      layer.rotation,
      layer.x,
      layer.y,
      chemMode
    );
  } else {
    const lines = rawText.split('\n');
    const lineStep = layer.fontSize * layer.lineHeight;
    const rawPolys: SimplePolygon[] = [];

    lines.forEach((line, lineIdx) => {
      const tokens = tokenizeText(line, chemMode);
      const rendered = tokens.map((tok) =>
        getTokenGlyph(customFont, threeFont, tok, layer.fontSize)
      );
      const totalWidth =
        rendered.reduce((sum, item) => sum + item.glyph.advance, 0) +
        Math.max(0, rendered.length - 1) * layer.letterSpacing;
      let cursor = -totalWidth * 0.5;
      const yOffset = -lineIdx * lineStep;

      for (const { glyph: g, yShift } of rendered) {
        for (const poly of g.polygons) {
          rawPolys.push(poly.map(([px, py]) => [px + cursor, py + yOffset + yShift]));
        }
        cursor += g.advance + layer.letterSpacing;
      }
    });

    if (rawPolys.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const poly of rawPolys) {
        for (const [x, y] of poly) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const rotRad = (layer.rotation * Math.PI) / 180;
      finalPolys = rawPolys.map((poly) =>
        transformPolygon(
          poly.map(([x, y]) => [x - cx, y - cy]),
          0,
          0,
          rotRad,
          layer.x,
          layer.y
        )
      );
    }
  }

  if (finalPolys.length === 0) return null;

  const cs = wasm.CrossSection.ofPolygons(finalPolys, 'NonZero');
  if (cs.isEmpty()) {
    cs.delete();
    return null;
  }
  return cs;
}
