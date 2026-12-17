import { zipSync } from 'fflate';
import type { CoasterConfig, MeshPart } from '../types/coaster';
import { buildUnifiedStlMesh } from './coasterBuilder';
import { encodeBinaryStl, encodeMultiColor3mf } from './meshCodecs';

export { encodeBinaryStl, encodeMultiColor3mf };

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'custom-coaster';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportUnifiedStl(config: CoasterConfig): Promise<void> {
  const unified = await buildUnifiedStlMesh(config);
  const stlBuffer = encodeBinaryStl([unified], config.projectName);
  const blob = new Blob([stlBuffer], { type: 'application/octet-stream' });
  triggerDownload(blob, `${sanitizeFilename(config.projectName)}.stl`);
}

export function exportMultiColor3mf(parts: MeshPart[], projectName: string): void {
  const data = encodeMultiColor3mf(parts, projectName);
  const bytes = new Uint8Array(data.length);
  bytes.set(data);
  const blob = new Blob([bytes.buffer], {
    type: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
  });
  triggerDownload(blob, `${sanitizeFilename(projectName)}.3mf`);
}

export function exportSeparateStlsZip(parts: MeshPart[], projectName: string): void {
  const files: Record<string, Uint8Array> = {};
  const baseSlug = sanitizeFilename(projectName);

  parts.forEach((part, index) => {
    const partSlug = sanitizeFilename(part.name);
    const stlBuffer = encodeBinaryStl([part], `${projectName} - ${part.name}`);
    files[`${String(index + 1).padStart(2, '0')}-${partSlug}.stl`] = new Uint8Array(stlBuffer);
  });

  const zipped = zipSync(files, { level: 6 });
  const bytes = new Uint8Array(zipped.length);
  bytes.set(zipped);
  const blob = new Blob([bytes.buffer], { type: 'application/zip' });
  triggerDownload(blob, `${baseSlug}-parts-stl.zip`);
}

export function exportProjectJson(config: CoasterConfig): void {
  const blob = new Blob([JSON.stringify(config, null, 2)], {
    type: 'application/json',
  });
  triggerDownload(blob, `${sanitizeFilename(config.projectName)}.coaster.json`);
}
