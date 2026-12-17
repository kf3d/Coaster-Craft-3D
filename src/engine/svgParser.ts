import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import type { CrossSection, ManifoldToplevel, SimplePolygon } from 'manifold-3d';
import type { SvgLayer } from '../types/coaster';
import { cleanPolygon, shapesToPolygons, signedArea } from './fonts';

const svgLoader = new SVGLoader();

interface ParsedSvgGeometry {
  filledGroups: SimplePolygon[][];
  strokeTriangles: SimplePolygon[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

const parsedSvgCache = new Map<string, ParsedSvgGeometry | null>();

function extractStrokePolygons(
  subPath: THREE.Path,
  strokeWidth: number,
  curveSegments = 12
): SimplePolygon[] {
  const pts = subPath.getPoints(curveSegments);
  if (pts.length < 2) return [];

  const style = SVGLoader.getStrokeStyle(Math.max(strokeWidth, 1), '#000', 'round', 'round', 4);
  const geom = SVGLoader.pointsToStroke(pts, style);
  if (!geom) return [];

  const pos = geom.getAttribute('position');
  if (!pos || pos.count < 3) {
    geom.dispose();
    return [];
  }

  const polys: SimplePolygon[] = [];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    const tri: SimplePolygon = [
      [pos.getX(i), pos.getY(i)],
      [pos.getX(i + 1), pos.getY(i + 1)],
      [pos.getX(i + 2), pos.getY(i + 2)],
    ];
    const area = signedArea(tri);
    if (Math.abs(area) < 1e-6) continue;
    if (area < 0) tri.reverse();
    polys.push(tri);
  }
  geom.dispose();
  return polys;
}

function parseSvgGeometry(svgContent: string): ParsedSvgGeometry | null {
  const markup = svgContent?.trim();
  if (!markup) return null;

  if (parsedSvgCache.has(markup)) {
    return parsedSvgCache.get(markup) ?? null;
  }

  let data;
  try {
    data = svgLoader.parse(markup);
  } catch {
    parsedSvgCache.set(markup, null);
    return null;
  }

  const filledGroups: SimplePolygon[][] = [];
  const strokeTriangles: SimplePolygon[] = [];

  for (const path of data.paths) {
    const style = path.userData?.style ?? {};
    const fill = style.fill;
    const stroke = style.stroke;
    const fillOpacity = style.fillOpacity !== undefined ? parseFloat(style.fillOpacity) : 1;
    const strokeOpacity = style.strokeOpacity !== undefined ? parseFloat(style.strokeOpacity) : 1;

    const hasFill = fill !== 'none' && fill !== 'transparent' && fillOpacity > 0.01;
    const hasStroke =
      stroke && stroke !== 'none' && stroke !== 'transparent' && strokeOpacity > 0.01;

    if (hasFill) {
      const shapes = SVGLoader.createShapes(path);
      const groups = shapesToPolygons(shapes, 14);
      for (const g of groups) {
        filledGroups.push(g);
      }
    }

    if (hasStroke && (!hasFill || parseFloat(style.strokeWidth ?? '0') > 0)) {
      const strokeW = parseFloat(style.strokeWidth ?? '2') || 2;
      for (const subPath of path.subPaths) {
        const tris = extractStrokePolygons(subPath, strokeW, 12);
        for (const t of tris) {
          strokeTriangles.push(t);
        }
      }
    }
  }

  if (filledGroups.length === 0 && strokeTriangles.length === 0) {
    for (const path of data.paths) {
      const shapes = SVGLoader.createShapes(path);
      const groups = shapesToPolygons(shapes, 14);
      for (const g of groups) {
        filledGroups.push(g);
      }
    }
  }

  if (filledGroups.length === 0 && strokeTriangles.length === 0) {
    parsedSvgCache.set(markup, null);
    return null;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const updateBounds = (poly: SimplePolygon) => {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  };

  for (const g of filledGroups) g.forEach(updateBounds);
  strokeTriangles.forEach(updateBounds);

  const width = maxX - minX;
  const height = maxY - minY;
  if (!Number.isFinite(width) || !Number.isFinite(height) || Math.max(width, height) <= 1e-6) {
    parsedSvgCache.set(markup, null);
    return null;
  }

  const parsed: ParsedSvgGeometry = {
    filledGroups,
    strokeTriangles,
    minX,
    maxX,
    minY,
    maxY,
    width: Math.max(width, 1e-4),
    height: Math.max(height, 1e-4),
  };

  if (parsedSvgCache.size > 40) {
    parsedSvgCache.clear();
  }
  parsedSvgCache.set(markup, parsed);
  return parsed;
}

interface SvgRenderedDimensions {
  widthMm: number;
  heightMm: number;
  aspect: number; // natural width / height
}

/**
 * Computes the exact physical dimensions (in mm) of an SvgLayer on the coaster.
 */
export function computeSvgDimensionsMm(layer: SvgLayer): SvgRenderedDimensions {
  const parsed = parseSvgGeometry(layer.svgContent);
  const aspect = parsed ? parsed.width / parsed.height : 1;
  const lockAspect = layer.lockAspect ?? true;

  if (!lockAspect && layer.widthMm && layer.heightMm) {
    return {
      widthMm: Number(layer.widthMm.toFixed(1)),
      heightMm: Number(layer.heightMm.toFixed(1)),
      aspect,
    };
  }

  if (layer.widthMm && layer.widthMm > 0) {
    return {
      widthMm: Number(layer.widthMm.toFixed(1)),
      heightMm: Number((layer.widthMm / aspect).toFixed(1)),
      aspect,
    };
  }

  if (layer.heightMm && layer.heightMm > 0) {
    return {
      widthMm: Number((layer.heightMm * aspect).toFixed(1)),
      heightMm: Number(layer.heightMm.toFixed(1)),
      aspect,
    };
  }

  const maxDim = Math.max(1, layer.size);
  if (aspect >= 1) {
    return {
      widthMm: Number(maxDim.toFixed(1)),
      heightMm: Number((maxDim / aspect).toFixed(1)),
      aspect,
    };
  }
  return {
    widthMm: Number((maxDim * aspect).toFixed(1)),
    heightMm: Number(maxDim.toFixed(1)),
    aspect,
  };
}

export function buildSvgCrossSection(
  wasm: ManifoldToplevel,
  layer: SvgLayer
): CrossSection | null {
  const parsed = parseSvgGeometry(layer.svgContent);
  if (!parsed) return null;

  const { filledGroups, strokeTriangles, minX, maxX, minY, maxY, width, height } = parsed;
  const dims = computeSvgDimensionsMm(layer);

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const scaleX = dims.widthMm / width;
  const scaleY = dims.heightMm / height;

  const sx = (layer.flipX ? -1 : 1) * scaleX;
  // Flip Y because SVG +Y is downward while 3D XY plane +Y is upward
  const sy = (layer.flipY ? 1 : -1) * scaleY;
  const rotRad = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);

  const mapPoly = (poly: SimplePolygon, flipOrientation: boolean): SimplePolygon => {
    const mapped = cleanPolygon(
      poly.map(([px, py]) => {
        const lx = (px - cx) * sx;
        const ly = (py - cy) * sy;
        return [
          lx * cos - ly * sin + layer.x,
          lx * sin + ly * cos + layer.y,
        ];
      })
    );
    if (flipOrientation) mapped.reverse();
    return mapped;
  };

  const reflects = sx * sy < 0;
  const sections: CrossSection[] = [];
  try {
    for (const group of filledGroups) {
      const transformed = group
        .map((p) => mapPoly(p, reflects))
        .filter((p) => p.length >= 3 && Math.abs(signedArea(p)) > 1e-5);
      if (transformed.length === 0) continue;
      const cs = wasm.CrossSection.ofPolygons(transformed, 'NonZero');
      if (!cs.isEmpty()) {
        sections.push(cs);
      } else {
        cs.delete();
      }
    }

    if (strokeTriangles.length > 0) {
      const transformedTris = strokeTriangles
        .map((t) => mapPoly(t, reflects))
        .filter((p) => p.length >= 3 && Math.abs(signedArea(p)) > 1e-5);
      if (transformedTris.length > 0) {
        const strokeCs = wasm.CrossSection.ofPolygons(transformedTris, 'Positive');
        if (!strokeCs.isEmpty()) {
          sections.push(strokeCs);
        } else {
          strokeCs.delete();
        }
      }
    }

    if (sections.length === 0) return null;
    if (sections.length === 1) return sections[0];

    const merged = wasm.CrossSection.union(sections);
    for (const s of sections) s.delete();
    if (merged.isEmpty()) {
      merged.delete();
      return null;
    }
    return merged;
  } catch {
    for (const s of sections) {
      try {
        s.delete();
      } catch {
        // ignore
      }
    }
    return null;
  }
}
