import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(rootDir, 'build');
const publicDir = path.join(rootDir, 'public');
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

// Minimal CRC32 + PNG encoder (RGBA8)
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function blendOver(dst, idx, r, g, b, a) {
  if (a <= 0) return;
  const srcA = clamp(a, 0, 1);
  const dstA = dst[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  dst[idx] = Math.round((r * srcA + dst[idx] * dstA * (1 - srcA)) / outA);
  dst[idx + 1] = Math.round((g * srcA + dst[idx + 1] * dstA * (1 - srcA)) / outA);
  dst[idx + 2] = Math.round((b * srcA + dst[idx + 2] * dstA * (1 - srcA)) / outA);
  dst[idx + 3] = Math.round(outA * 255);
}

// Signed distance for a rounded box centered at (0,0) with half-size b and corner radius r
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Signed distance for a 4-pointed compass star (symmetric in quadrants)
function sdCompassStar(px, py, outerR, innerR) {
  const ax = Math.abs(px);
  const ay = Math.abs(py);
  // Two triangles in the first quadrant: (0, outerR)-(innerR, innerR)-(0,0) and (outerR,0)-(innerR,innerR)-(0,0)
  // Edge from (0, outerR) to (innerR, innerR) and from (innerR, innerR) to (outerR, 0)
  const lineSd = (x, y, x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    // Outward normal pointing away from origin
    const nx = dy / len;
    const ny = -dx / len;
    return (x - x1) * nx + (y - y1) * ny;
  };
  const d1 = lineSd(ax, ay, innerR, innerR, 0, outerR);
  const d2 = lineSd(ax, ay, outerR, 0, innerR, innerR);
  return ax >= ay ? d2 : d1;
}

function renderCoasterIcon(size, { fullBleed = false, transparentPlate = false, coasterScale = 1 } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size / 1024;
  const aa = 1.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const rawUx = (x + 0.5) / s;
      const rawUy = (y + 0.5) / s;
      const cx = rawUx - 512;
      const cy = rawUy - 512;

      // 1. Dark app plate (rounded square for desktop, full-bleed for iOS & maskable, transparent for Android adaptive foreground)
      let aPlate = 1;
      if (transparentPlate) {
        aPlate = 1;
      } else if (fullBleed) {
        const grad = clamp((rawUx + rawUy) / 2048, 0, 1);
        const r = 24 + (9 - 24) * grad;
        const g = 34 + (13 - 34) * grad;
        const b = 54 + (22 - 54) * grad;
        blendOver(rgba, idx, r, g, b, 1);
      } else {
        const dPlate = sdRoundedBox(cx, cy, 448, 448, 200);
        aPlate = 1 - smoothstep(-aa, aa, dPlate);
        if (aPlate > 0) {
          const grad = clamp((rawUx + rawUy) / 2048, 0, 1);
          const r = 24 + (9 - 24) * grad;
          const g = 34 + (13 - 34) * grad;
          const b = 54 + (22 - 54) * grad;
          blendOver(rgba, idx, r, g, b, aPlate);

          // Subtle rim border on app plate
          const aBorder = (1 - smoothstep(0, 12, Math.abs(dPlate + 7))) * aPlate * 0.65;
          blendOver(rgba, idx, 62, 82, 114, aBorder);
        }
      }

      // Apply optional inner coaster scale (used for Android adaptive icon safe zone)
      const ux = 512 + (rawUx - 512) / coasterScale;
      const uy = 512 + (rawUy - 512) / coasterScale;

      // 2. Coaster drop shadow
      const dShadow = Math.hypot(ux - 512, uy - 542) - 330;
      const aShadow = (1 - smoothstep(-10, 42, dShadow)) * 0.62 * aPlate;
      blendOver(rgba, idx, 4, 7, 14, aShadow);

      // 3. Coaster 3D Gold Rim
      const rDist = Math.hypot(ux - 512, uy - 500);
      const dOuter = rDist - 326;
      const aOuter = 1 - smoothstep(-aa, aa, dOuter);
      if (aOuter > 0) {
        const gT = clamp((ux - 200 + (uy - 200)) / 1200, 0, 1);
        const gr = 252 + (196 - 252) * gT;
        const gg = 193 + (102 - 193) * gT;
        const gb = 48 + (16 - 48) * gT;
        blendOver(rgba, idx, gr, gg, gb, aOuter);
      }

      // 4. Coaster Inner Face
      const dInner = rDist - 270;
      const aInner = 1 - smoothstep(-aa, aa, dInner);
      if (aInner > 0) {
        const lightDist = Math.hypot(ux - 440, uy - 410) / 480;
        const lt = clamp(lightDist, 0, 1);
        const fr = 48 + (20 - 48) * lt;
        const fg = 61 + (28 - 61) * lt;
        const fb = 88 + (44 - 88) * lt;
        blendOver(rgba, idx, fr, fg, fb, aInner);
      }

      // 5. Dashed engraved text-ring accent inside coaster
      const ringBand = Math.abs(rDist - 226) - 6.5;
      const aRing = 1 - smoothstep(-aa, aa, ringBand);
      if (aRing > 0) {
        const angle = Math.atan2(uy - 500, ux - 512);
        const dash = Math.sin(angle * 16);
        if (dash > -0.15) {
          const dashAlpha = smoothstep(-0.15, 0.05, dash) * aRing * 0.58;
          blendOver(rgba, idx, 245, 168, 45, dashAlpha);
        }
      }

      // 6. Center 4-point Compass Star Emblem
      const dStar = sdCompassStar(ux - 512, uy - 500, 168, 42);
      const aStar = 1 - smoothstep(-aa, aa, dStar);
      if (aStar > 0) {
        const gT = clamp((ux - 340 + (uy - 330)) / 680, 0, 1);
        blendOver(
          rgba,
          idx,
          253 + (214 - 253) * gT,
          202 + (120 - 202) * gT,
          68 + (22 - 68) * gT,
          aStar
        );
      }

      // 7. Center cutout ring + warm pearl dot
      const dCut = rDist - 38;
      const aCut = 1 - smoothstep(-aa, aa, dCut);
      blendOver(rgba, idx, 21, 28, 44, aCut);

      const dDot = rDist - 18;
      const aDot = 1 - smoothstep(-aa, aa, dDot);
      blendOver(rgba, idx, 254, 243, 199, aDot);
    }
  }

  return encodePng(size, size, rgba);
}

// Build Windows ICO directly from PNG-encoded frames (standard Vista+ PNG-in-ICO format)
function encodeIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  let offset = header.length;
  pngEntries.forEach(({ size, data }, i) => {
    const base = 6 + i * 16;
    header[base] = size >= 256 ? 0 : size;
    header[base + 1] = size >= 256 ? 0 : size;
    header[base + 2] = 0; // palette
    header[base + 3] = 0; // reserved
    header.writeUInt16LE(1, base + 4); // color planes
    header.writeUInt16LE(32, base + 6); // bpp
    header.writeUInt32LE(data.length, base + 8);
    header.writeUInt32LE(offset, base + 12);
    offset += data.length;
  });

  return Buffer.concat([header, ...pngEntries.map((e) => e.data)]);
}

// Build Apple ICNS directly from PNG-encoded frames (standard macOS 10.7+ PNG-in-ICNS format)
function encodeIcns(pngEntries) {
  const chunks = pngEntries.map(({ type, data }) => {
    const hdr = Buffer.alloc(8);
    hdr.write(type, 0, 4, 'ascii');
    hdr.writeUInt32BE(8 + data.length, 4);
    return Buffer.concat([hdr, data]);
  });
  const totalLen = 8 + chunks.reduce((sum, c) => sum + c.length, 0);
  const fileHdr = Buffer.alloc(8);
  fileHdr.write('icns', 0, 4, 'ascii');
  fileHdr.writeUInt32BE(totalLen, 4);
  return Buffer.concat([fileHdr, ...chunks]);
}

console.log('[icons] Rendering crisp multi-resolution CoasterCraft 3D icons...');
const rendered = new Map();
for (const sz of [16, 32, 48, 64, 128, 256, 512, 1024]) {
  rendered.set(sz, renderCoasterIcon(sz));
}

// 512x512 PNG for Linux & BrowserWindow
fs.writeFileSync(path.join(buildDir, 'icon.png'), rendered.get(512));

// Multi-resolution Windows ICO (256, 128, 64, 48, 32, 16)
fs.writeFileSync(
  path.join(buildDir, 'icon.ico'),
  encodeIco([256, 128, 64, 48, 32, 16].map((size) => ({ size, data: rendered.get(size) })))
);

// Multi-resolution macOS ICNS (16..1024 including Retina @2x slots)
fs.writeFileSync(
  path.join(buildDir, 'icon.icns'),
  encodeIcns([
    { type: 'icp4', data: rendered.get(16) },
    { type: 'icp5', data: rendered.get(32) },
    { type: 'icp6', data: rendered.get(64) },
    { type: 'ic07', data: rendered.get(128) },
    { type: 'ic08', data: rendered.get(256) },
    { type: 'ic09', data: rendered.get(512) },
    { type: 'ic10', data: rendered.get(1024) },
    { type: 'ic11', data: rendered.get(32) },  // 16x16@2x
    { type: 'ic12', data: rendered.get(64) },  // 32x32@2x
    { type: 'ic13', data: rendered.get(256) }, // 128x128@2x
    { type: 'ic14', data: rendered.get(512) }, // 256x256@2x
  ])
);

fs.rmSync(path.join(buildDir, '.icon-tmp'), { recursive: true, force: true });
fs.rmSync(path.join(buildDir, 'icon-1024.png'), { force: true });

// Mobile / PWA icons in public/ (180 Apple touch, 192 & 512 standard, 512 maskable)
fs.writeFileSync(
  path.join(publicDir, 'apple-touch-icon.png'),
  renderCoasterIcon(180, { fullBleed: true })
);
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), renderCoasterIcon(192));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), rendered.get(512));
fs.writeFileSync(
  path.join(publicDir, 'pwa-maskable-512x512.png'),
  renderCoasterIcon(512, { fullBleed: true })
);

// Native iOS AppIcon (1024x1024 opaque full-bleed for Xcode / App Store)
const iosAppIconPath = path.join(
  rootDir,
  'ios',
  'App',
  'App',
  'Assets.xcassets',
  'AppIcon.appiconset',
  'AppIcon-512@2x.png'
);
if (fs.existsSync(path.dirname(iosAppIconPath))) {
  fs.writeFileSync(iosAppIconPath, renderCoasterIcon(1024, { fullBleed: true }));
}

// Native Android mipmap icons (legacy square, round, and adaptive foreground)
const androidResDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res');
if (fs.existsSync(androidResDir)) {
  const androidDensities = [
    { dir: 'mipmap-mdpi', launcher: 48, foreground: 108 },
    { dir: 'mipmap-hdpi', launcher: 72, foreground: 162 },
    { dir: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
    { dir: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
    { dir: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
  ];
  for (const { dir, launcher, foreground } of androidDensities) {
    const targetDir = path.join(androidResDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    fs.writeFileSync(path.join(targetDir, 'ic_launcher.png'), renderCoasterIcon(launcher));
    fs.writeFileSync(
      path.join(targetDir, 'ic_launcher_round.png'),
      renderCoasterIcon(launcher, { fullBleed: true })
    );
    fs.writeFileSync(
      path.join(targetDir, 'ic_launcher_foreground.png'),
      renderCoasterIcon(foreground, { transparentPlate: true, coasterScale: 0.72 })
    );
  }
}

console.log(
  '[icons] Generated desktop (build/), PWA (public/), Android (android/), and iOS (ios/) icons'
);
