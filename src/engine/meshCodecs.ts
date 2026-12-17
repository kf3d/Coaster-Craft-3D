import { strToU8, zipSync } from 'fflate';
import type { MeshPart } from '../types/coaster';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHex3mf(hex: string): string {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 6) return `#${clean.toUpperCase()}FF`;
  if (clean.length === 8) return `#${clean.toUpperCase()}`;
  if (clean.length === 3) {
    const expanded = clean
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}FF`;
  }
  return '#CCCCCCFF';
}

function formatNum(v: number): string {
  const rounded = Math.abs(v) < 1e-6 ? 0 : Number(v.toFixed(4));
  return String(rounded);
}

/**
 * Generates a valid binary STL ArrayBuffer from one or more MeshParts.
 * Coordinates are in millimeters, Z-up, resting flat on Z = 0.
 */
export function encodeBinaryStl(parts: MeshPart[], headerLabel = 'CoasterCraft 3D'): ArrayBuffer {
  let totalTris = 0;
  for (const part of parts) {
    totalTris += Math.floor(part.indices.length / 3);
  }

  const bufferLength = 84 + totalTris * 50;
  const buffer = new ArrayBuffer(bufferLength);
  const view = new DataView(buffer);

  // 80-byte ASCII header
  const headerText = `${headerLabel} - Units: mm (Watertight Manifold)`.slice(0, 79);
  for (let i = 0; i < headerText.length; i++) {
    view.setUint8(i, headerText.charCodeAt(i));
  }

  // Triangle count
  view.setUint32(80, totalTris, true);

  let offset = 84;
  for (const part of parts) {
    const pos = part.positions;
    const idx = part.indices;

    for (let i = 0; i + 2 < idx.length; i += 3) {
      const i0 = idx[i] * 3;
      const i1 = idx[i + 1] * 3;
      const i2 = idx[i + 2] * 3;

      const ax = pos[i0];
      const ay = pos[i0 + 1];
      const az = pos[i0 + 2];
      const bx = pos[i1];
      const by = pos[i1 + 1];
      const bz = pos[i1 + 2];
      const cx = pos[i2];
      const cy = pos[i2 + 1];
      const cz = pos[i2 + 2];

      const ux = bx - ax;
      const uy = by - ay;
      const uz = bz - az;
      const vx = cx - ax;
      const vy = cy - ay;
      const vz = cz - az;

      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-12) {
        nx /= len;
        ny /= len;
        nz /= len;
      } else {
        nx = 0;
        ny = 0;
        nz = 1;
      }

      view.setFloat32(offset, nx, true);
      view.setFloat32(offset + 4, ny, true);
      view.setFloat32(offset + 8, nz, true);

      view.setFloat32(offset + 12, ax, true);
      view.setFloat32(offset + 16, ay, true);
      view.setFloat32(offset + 20, az, true);

      view.setFloat32(offset + 24, bx, true);
      view.setFloat32(offset + 28, by, true);
      view.setFloat32(offset + 32, bz, true);

      view.setFloat32(offset + 36, cx, true);
      view.setFloat32(offset + 40, cy, true);
      view.setFloat32(offset + 44, cz, true);

      view.setUint16(offset + 48, 0, true);
      offset += 50;
    }
  }

  return buffer;
}

/**
 * Generates a slicer-ready, multi-color 3MF archive (Core Spec 1.2.3).
 * Uses a single parent assembly <object> with <components> so Bambu Studio,
 * OrcaSlicer, PrusaSlicer, and Cura preserve exact Z positions and allow
 * per-part filament/color assignment.
 */
export function encodeMultiColor3mf(
  parts: MeshPart[],
  title = 'Custom Coaster'
): Uint8Array {
  const colorMap = new Map<string, number>();
  const baseMaterialLines: string[] = [];

  for (const part of parts) {
    const color = normalizeHex3mf(part.color);
    if (!colorMap.has(color)) {
      const idx = colorMap.size;
      colorMap.set(color, idx);
      baseMaterialLines.push(
        `      <base name="Filament ${idx + 1} (${color.slice(0, 7)})" displaycolor="${color}" />`
      );
    }
  }

  const objectXmlBlocks: string[] = [];
  const componentRefs: string[] = [];
  let nextId = 2;

  for (const part of parts) {
    const objId = nextId++;
    const color = normalizeHex3mf(part.color);
    const pindex = colorMap.get(color) ?? 0;

    const pos = part.positions;
    const idx = part.indices;
    const numVerts = pos.length / 3;

    const vertLines: string[] = new Array(numVerts);
    for (let i = 0; i < numVerts; i++) {
      const v3 = i * 3;
      vertLines[i] = `          <vertex x="${formatNum(pos[v3])}" y="${formatNum(
        pos[v3 + 1]
      )}" z="${formatNum(pos[v3 + 2])}" />`;
    }

    const triCount = Math.floor(idx.length / 3);
    const triLines: string[] = new Array(triCount);
    for (let i = 0; i < triCount; i++) {
      const t3 = i * 3;
      triLines[i] = `          <triangle v1="${idx[t3]}" v2="${idx[t3 + 1]}" v3="${
        idx[t3 + 2]
      }" />`;
    }

    objectXmlBlocks.push(
      `    <object id="${objId}" name="${escapeXml(
        part.name
      )}" type="model" pid="1" pindex="${pindex}">
      <mesh>
        <vertices>
${vertLines.join('\n')}
        </vertices>
        <triangles>
${triLines.join('\n')}
        </triangles>
      </mesh>
    </object>`
    );

    componentRefs.push(`        <component objectid="${objId}" />`);
  }

  const assemblyId = nextId;
  const safeTitle = escapeXml(title);

  let assemblyBlock = '';
  let buildItemId = 2;
  if (parts.length > 1) {
    assemblyBlock = `
    <object id="${assemblyId}" name="${safeTitle}" type="model">
      <components>
${componentRefs.join('\n')}
      </components>
    </object>`;
    buildItemId = assemblyId;
  }

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${safeTitle}</metadata>
  <metadata name="Application">CoasterCraft 3D</metadata>
  <resources>
    <basematerials id="1">
${baseMaterialLines.join('\n')}
    </basematerials>
${objectXmlBlocks.join('\n')}${assemblyBlock}
  </resources>
  <build>
    <item objectid="${buildItemId}" />
  </build>
</model>
`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>
`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.microsoft.com/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>
`;

  return zipSync(
    {
      '[Content_Types].xml': strToU8(contentTypesXml),
      '_rels/.rels': strToU8(relsXml),
      '3D/3dmodel.model': strToU8(modelXml),
    },
    { level: 6 }
  );
}
