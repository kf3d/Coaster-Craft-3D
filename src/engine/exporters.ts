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

export type ExportOutcome = 'downloaded' | 'shared' | 'cancelled';

function isMobileShareEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if ('coasterDesktop' in window && window.coasterDesktop) return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const mobileUa = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return coarsePointer || mobileUa;
}

async function triggerDownload(blob: Blob, filename: string): Promise<ExportOutcome> {
  // On phones & tablets, use the native OS Share Sheet when supported so users
  // can Save to Files, AirDrop, or share straight to Google Drive / slicers.
  if (
    isMobileShareEnvironment() &&
    typeof File !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    const candidates = [
      new File([blob], filename, { type: blob.type || 'application/octet-stream' }),
      new File([blob], filename, { type: 'application/octet-stream' }),
    ];
    for (const file of candidates) {
      let shareable = false;
      try {
        shareable = navigator.canShare({ files: [file] });
      } catch {
        shareable = false;
      }
      if (!shareable) continue;
      try {
        await navigator.share({
          files: [file],
          title: filename,
        });
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Share failed (e.g. user activation expired after async STL build) — fall through to download
        break;
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export async function exportUnifiedStl(config: CoasterConfig): Promise<ExportOutcome> {
  const unified = await buildUnifiedStlMesh(config);
  const stlBuffer = encodeBinaryStl([unified], config.projectName);
  const blob = new Blob([stlBuffer], { type: 'application/octet-stream' });
  return triggerDownload(blob, `${sanitizeFilename(config.projectName)}.stl`);
}

export async function exportMultiColor3mf(
  parts: MeshPart[],
  projectName: string
): Promise<ExportOutcome> {
  const data = encodeMultiColor3mf(parts, projectName);
  const bytes = new Uint8Array(data.length);
  bytes.set(data);
  const blob = new Blob([bytes.buffer], {
    type: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
  });
  return triggerDownload(blob, `${sanitizeFilename(projectName)}.3mf`);
}

export async function exportSeparateStlsZip(
  parts: MeshPart[],
  projectName: string
): Promise<ExportOutcome> {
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
  return triggerDownload(blob, `${baseSlug}-parts-stl.zip`);
}

export async function exportProjectJson(config: CoasterConfig): Promise<ExportOutcome> {
  const blob = new Blob([JSON.stringify(config, null, 2)], {
    type: 'application/json',
  });
  return triggerDownload(blob, `${sanitizeFilename(config.projectName)}.coaster.json`);
}
