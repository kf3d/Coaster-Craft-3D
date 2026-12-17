import type {
  CrossSection,
  Manifold,
  ManifoldToplevel,
  SimplePolygon,
} from 'manifold-3d';
import type {
  BaseConfig,
  CoasterBuildResult,
  CoasterConfig,
  MeshPart,
} from '../types/coaster';
import { getManifold } from './manifoldInit';
import { buildTextCrossSection } from './fonts';
import { buildSvgCrossSection } from './svgParser';

const PLA_DENSITY_G_PER_CM3 = 1.24;

function createBaseCrossSection(
  wasm: ManifoldToplevel,
  base: BaseConfig
): CrossSection {
  const r = base.diameter * 0.5;

  switch (base.shape) {
    case 'circle':
      return wasm.CrossSection.circle(r, 96);

    case 'hexagon':
      return wasm.CrossSection.circle(r, 6);

    case 'octagon':
      // Rotate by 22.5 deg so flat sides align cleanly with top/bottom/left/right
      return wasm.CrossSection.circle(r, 8).rotate(22.5);

    case 'rounded-square': {
      const cr = Math.min(Math.max(base.cornerRadius, 1), r * 0.92);
      const inner = Math.max(0.5, base.diameter - cr * 2);
      const sq = wasm.CrossSection.square([inner, inner], true);
      const rounded = sq.offset(cr, 'Round', 2, 24);
      sq.delete();
      return rounded;
    }

    case 'squircle': {
      // Superellipse n = 4
      const n = 4;
      const steps = 120;
      const poly: SimplePolygon = [];
      for (let i = 0; i < steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        const x = r * Math.sign(ct) * Math.pow(Math.abs(ct), 2 / n);
        const y = r * Math.sign(st) * Math.pow(Math.abs(st), 2 / n);
        poly.push([x, y]);
      }
      return wasm.CrossSection.ofPolygons([poly], 'Positive');
    }

    case 'scalloped': {
      const petals = 12;
      const amp = r * 0.048;
      const meanR = r - amp;
      const steps = 180;
      const poly: SimplePolygon = [];
      for (let i = 0; i < steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const rad = meanR + amp * Math.cos(petals * theta);
        poly.push([rad * Math.cos(theta), rad * Math.sin(theta)]);
      }
      return wasm.CrossSection.ofPolygons([poly], 'Positive');
    }
  }
}

function buildBeveledBaseSolid(
  wasm: ManifoldToplevel,
  baseCS: CrossSection,
  base: BaseConfig
): Manifold {
  const h = base.thickness;
  const b = Math.min(Math.max(base.bevelSize, 0), h * 0.35, base.diameter * 0.08);

  if (b < 0.05) {
    return baseCS.extrude(h);
  }

  const isConvex = base.shape !== 'scalloped';

  if (isConvex) {
    // Mathematically exact 45-degree chamfered prism using convex hull of 4 thin slices
    const insetCS = baseCS.offset(-b, 'Round', 2, 16);
    const eps = 0.02;
    const s0 = insetCS.extrude(eps);
    const s1 = baseCS.extrude(eps).translate([0, 0, b]);
    const s2 = baseCS.extrude(eps).translate([0, 0, h - b - eps]);
    const s3 = insetCS.extrude(eps).translate([0, 0, h - eps]);
    const solid = wasm.Manifold.hull([s0, s1, s2, s3]);
    insetCS.delete();
    s0.delete();
    s1.delete();
    s2.delete();
    s3.delete();
    return solid;
  } else {
    // Non-convex scalloped shape: smooth 4-step bevels at top & bottom to preserve lobes
    const steps = 4;
    const parts: Manifold[] = [];
    const core = baseCS.extrude(h - 2 * b + 0.04).translate([0, 0, b - 0.02]);
    parts.push(core);

    for (let i = 0; i < steps; i++) {
      const frac = (i + 1) / steps;
      const inset = b * frac;
      const sliceH = b / steps;
      const cs = baseCS.offset(-inset, 'Round', 2, 12);
      if (!cs.isEmpty()) {
        // Bottom bevel step
        const zBot = b - sliceH * (i + 1);
        parts.push(cs.extrude(sliceH + 0.02).translate([0, 0, Math.max(0, zBot)]));
        // Top bevel step
        const zTop = h - b + sliceH * i;
        parts.push(cs.extrude(sliceH + 0.02).translate([0, 0, zTop - 0.02]));
      }
      cs.delete();
    }

    const solid = wasm.Manifold.union(parts);
    for (const p of parts) p.delete();
    return solid;
  }
}

function manifoldToMeshPart(
  manifold: Manifold,
  id: string,
  name: string,
  color: string
): MeshPart {
  const mesh = manifold.getMesh();
  const numVert = mesh.numVert;
  const numProp = mesh.numProp;
  const vertProps = mesh.vertProperties;
  const triVerts = mesh.triVerts;

  const positions = new Float32Array(numVert * 3);
  for (let i = 0; i < numVert; i++) {
    positions[i * 3] = vertProps[i * numProp];
    positions[i * 3 + 1] = vertProps[i * numProp + 1];
    positions[i * 3 + 2] = vertProps[i * numProp + 2];
  }

  const indices = new Uint32Array(triVerts.length);
  indices.set(triVerts);

  return { id, name, color, positions, indices };
}

interface BuiltManifoldParts {
  items: { id: string; name: string; color: string; manifold: Manifold }[];
  warnings: string[];
  allManifold: boolean;
}

async function buildManifoldParts(
  config: CoasterConfig,
  forUnifiedStl = false
): Promise<BuiltManifoldParts> {
  const wasm = await getManifold();
  const warnings: string[] = [];
  const { base, layers } = config;

  const baseCS = createBaseCrossSection(wasm, base);
  const topSafeInset = Math.max(base.bevelSize + 0.15, 0.3);
  const topSafeCS = baseCS.offset(-topSafeInset, 'Round', 2, 16);

  let baseManifold: Manifold;
  try {
    baseManifold = buildBeveledBaseSolid(wasm, baseCS, base);
  } catch (err) {
    baseCS.delete();
    topSafeCS.delete();
    throw err;
  }

  let rimManifold: Manifold | null = null;
  let rimInnerCS: CrossSection | null = null;
  const extraParts: { id: string; name: string; color: string; manifold: Manifold; mode: string }[] = [];
  let succeeded = false;

  try {

    // Optional Cork Pad Recess on bottom (Z = 0)
    let corkDepthUsed = 0;
    if (base.corkRecess.enabled && base.corkRecess.depth > 0.1) {
      const maxCorkDepth = Math.max(0, base.thickness - 1.4);
      corkDepthUsed = Math.min(base.corkRecess.depth, maxCorkDepth);
      if (corkDepthUsed < base.corkRecess.depth) {
        warnings.push(
          `Cork recess clamped to ${corkDepthUsed.toFixed(1)} mm to preserve coaster floor strength.`
        );
      }
      if (corkDepthUsed > 0.1) {
        const margin = Math.max(base.corkRecess.margin, base.bevelSize + 1.5);
        const corkCS = baseCS.offset(-margin, 'Round', 2, 16);
        try {
          if (!corkCS.isEmpty()) {
            const corkCut = corkCS.extrude(corkDepthUsed + 0.1).translate([0, 0, -0.1]);
            try {
              const nextBase = baseManifold.subtract(corkCut);
              baseManifold.delete();
              baseManifold = nextBase;
            } finally {
              corkCut.delete();
            }
          }
        } finally {
          corkCS.delete();
        }
      }
    }

    // Optional Outer Rim
    if (base.rim.enabled && base.rim.height > 0.1 && base.rim.width > 0.5) {
      const rimOuterCS = baseCS.offset(-Math.min(base.bevelSize * 0.85, 0.55), 'Round', 2, 16);
      rimInnerCS = baseCS.offset(-Math.max(base.rim.width, base.bevelSize + 1.0), 'Round', 2, 16);
      const rimRingCS = rimInnerCS.isEmpty()
        ? rimOuterCS
        : rimOuterCS.subtract(rimInnerCS);

      try {
        if (!rimRingCS.isEmpty()) {
          if (base.rim.useBaseColor || forUnifiedStl) {
            const rimSolid = rimRingCS
              .extrude(base.rim.height + 0.05)
              .translate([0, 0, base.thickness - 0.05]);
            try {
              const nextBase = baseManifold.add(rimSolid);
              baseManifold.delete();
              baseManifold = nextBase;
            } finally {
              rimSolid.delete();
            }
          } else {
            rimManifold = rimRingCS
              .extrude(base.rim.height)
              .translate([0, 0, base.thickness]);
          }
        }
      } finally {
        if (rimRingCS !== rimOuterCS) rimRingCS.delete();
        rimOuterCS.delete();
      }
    }

    // Safe inner clip area for layers (clipped to inside rim if rim enabled, else topSafeCS)
    const layerClipCS =
      rimInnerCS && !rimInnerCS.isEmpty() ? rimInnerCS : topSafeCS;

    const maxCarveDepth = Math.max(0.2, base.thickness - corkDepthUsed - 0.8);

    for (const layer of layers) {
      if (!layer.visible) continue;

      let rawCS: CrossSection | null = null;
      if (layer.type === 'text') {
        rawCS = buildTextCrossSection(wasm, layer, base);
      } else if (layer.type === 'svg') {
        rawCS = buildSvgCrossSection(wasm, layer);
      }

      if (!rawCS || rawCS.isEmpty()) {
        rawCS?.delete();
        continue;
      }

      const clippedCS = rawCS.intersect(layerClipCS);
      const rawArea = rawCS.area();
      const clippedArea = clippedCS.area();
      rawCS.delete();

      try {
        if (clippedCS.isEmpty()) {
          warnings.push(`"${layer.name}" lies outside the coaster print area.`);
          continue;
        }

        if (clippedArea < rawArea * 0.96) {
          warnings.push(`"${layer.name}" was neatly trimmed to stay inside the coaster rim.`);
        }

        if (layer.mode === 'recessed') {
          const d = Math.min(Math.max(layer.depth, 0.2), maxCarveDepth);
          if (d < layer.depth) {
            warnings.push(`"${layer.name}" engraving depth clamped to ${d.toFixed(1)} mm.`);
          }
          const cutSolid = clippedCS
            .extrude(d + 0.15)
            .translate([0, 0, base.thickness - d]);
          try {
            const nextBase = baseManifold.subtract(cutSolid);
            baseManifold.delete();
            baseManifold = nextBase;
          } finally {
            cutSolid.delete();
          }
        } else if (layer.mode === 'flush') {
          if (forUnifiedStl) {
            continue;
          }
          const d = Math.min(Math.max(layer.depth, 0.2), maxCarveDepth);
          if (d < layer.depth) {
            warnings.push(`"${layer.name}" inlay depth clamped to ${d.toFixed(1)} mm.`);
          }

          const pocketCut = clippedCS
            .extrude(d + 0.1)
            .translate([0, 0, base.thickness - d]);
          try {
            const nextBase = baseManifold.subtract(pocketCut);
            baseManifold.delete();
            baseManifold = nextBase;

            for (const existing of extraParts) {
              if (existing.mode === 'flush') {
                const updated = existing.manifold.subtract(pocketCut);
                existing.manifold.delete();
                existing.manifold = updated;
              }
            }
          } finally {
            pocketCut.delete();
          }

          const inlaySolid = clippedCS
            .extrude(d)
            .translate([0, 0, base.thickness - d]);
          extraParts.push({
            id: layer.id,
            name: layer.name,
            color: layer.color,
            manifold: inlaySolid,
            mode: 'flush',
          });
        } else {
          const d = Math.max(layer.depth, 0.2);
          if (forUnifiedStl) {
            const raisedSolid = clippedCS
              .extrude(d + 0.05)
              .translate([0, 0, base.thickness - 0.05]);
            try {
              const nextBase = baseManifold.add(raisedSolid);
              baseManifold.delete();
              baseManifold = nextBase;
            } finally {
              raisedSolid.delete();
            }
          } else {
            const raisedSolid = clippedCS.extrude(d).translate([0, 0, base.thickness]);

            for (const existing of extraParts) {
              if (existing.mode === 'raised') {
                const updated = existing.manifold.subtract(raisedSolid);
                existing.manifold.delete();
                existing.manifold = updated;
              }
            }

            extraParts.push({
              id: layer.id,
              name: layer.name,
              color: layer.color,
              manifold: raisedSolid,
              mode: 'raised',
            });
          }
        }
      } finally {
        clippedCS.delete();
      }
    }

    const items: { id: string; name: string; color: string; manifold: Manifold }[] = [
      {
        id: 'coaster-base',
        name: 'Coaster Base',
        color: base.color,
        manifold: baseManifold,
      },
    ];

    if (rimManifold && !rimManifold.isEmpty()) {
      items.push({
        id: 'coaster-rim',
        name: 'Outer Rim',
        color: base.rim.color,
        manifold: rimManifold,
      });
    } else {
      rimManifold?.delete();
      rimManifold = null;
    }

    for (const part of extraParts) {
      if (!part.manifold.isEmpty()) {
        items.push({
          id: part.id,
          name: part.name,
          color: part.color,
          manifold: part.manifold,
        });
      } else {
        part.manifold.delete();
      }
    }

    const allManifold = items.every((it) => it.manifold.status() === 'NoError');
    succeeded = true;
    return { items, warnings, allManifold };
  } finally {
    baseCS.delete();
    topSafeCS.delete();
    rimInnerCS?.delete();
    if (!succeeded) {
      baseManifold?.delete();
      rimManifold?.delete();
      for (const p of extraParts) {
        try {
          p.manifold.delete();
        } catch {
          // ignore
        }
      }
    }
  }
}

export async function buildCoaster(config: CoasterConfig): Promise<CoasterBuildResult> {
  const t0 = performance.now();
  const { items, warnings, allManifold } = await buildManifoldParts(config);

  let totalTriangles = 0;
  let totalVolumeMm3 = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const parts: MeshPart[] = [];

  for (const item of items) {
    const bbox = item.manifold.boundingBox();
    minX = Math.min(minX, bbox.min[0]);
    minY = Math.min(minY, bbox.min[1]);
    minZ = Math.min(minZ, bbox.min[2]);
    maxX = Math.max(maxX, bbox.max[0]);
    maxY = Math.max(maxY, bbox.max[1]);
    maxZ = Math.max(maxZ, bbox.max[2]);

    totalVolumeMm3 += Math.max(0, item.manifold.volume());
    const meshPart = manifoldToMeshPart(item.manifold, item.id, item.name, item.color);
    totalTriangles += meshPart.indices.length / 3;
    parts.push(meshPart);
    item.manifold.delete();
  }

  const volumeCm3 = totalVolumeMm3 / 1000;
  const estimatedGramsPla = volumeCm3 * PLA_DENSITY_G_PER_CM3;
  const buildTimeMs = Math.round(performance.now() - t0);

  return {
    parts,
    stats: {
      partCount: parts.length,
      triangleCount: Math.round(totalTriangles),
      volumeCm3: Number(volumeCm3.toFixed(2)),
      estimatedGramsPla: Number(estimatedGramsPla.toFixed(1)),
      boundingBoxMm: [
        Number((maxX - minX).toFixed(1)),
        Number((maxY - minY).toFixed(1)),
        Number((maxZ - minZ).toFixed(1)),
      ],
      isManifold: allManifold,
      buildTimeMs,
      warnings,
    },
  };
}

/**
 * Builds a single boolean-unioned watertight mesh specifically for unified STL export.
 * Slightly overlaps seated parts by 0.02 mm before union so Manifold fuses touching faces
 * into one guaranteed single-shell watertight solid with zero coplanar artifacts.
 */
export async function buildUnifiedStlMesh(config: CoasterConfig): Promise<MeshPart> {
  const { items } = await buildManifoldParts(config, true);

  try {
    return manifoldToMeshPart(
      items[0].manifold,
      'coaster-unified',
      config.projectName,
      config.base.color
    );
  } finally {
    for (const item of items) {
      item.manifold.delete();
    }
  }
}
