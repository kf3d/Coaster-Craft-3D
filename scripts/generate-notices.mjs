import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readText(relPath) {
  const full = path.join(rootDir, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`[generate-notices] Missing expected file: ${relPath}`);
  }
  return fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n').trim();
}

function readVersion(pkgName) {
  const pkg = JSON.parse(readText(path.join('node_modules', pkgName, 'package.json')));
  return pkg.version;
}

const divider = '='.repeat(78);

const sections = [
  {
    title: 'CoasterCraft 3D — Third-Party Software Notices & Licenses',
    body: [
      'This application incorporates third-party open-source software and font data.',
      'All bundled runtime components are distributed under permissive open-source',
      'or free font licenses. The full copyright notices and license texts follow.',
      '',
      'Note: In packaged desktop distributions, Electron also bundles:',
      '  - LICENSE.electron.txt   (Electron MIT License)',
      '  - LICENSES.chromium.html (Chromium, V8, Node.js, ANGLE, and related notices)',
    ].join('\n'),
  },
  {
    title: `Electron (${readVersion('electron')}) — MIT License`,
    url: 'https://www.electronjs.org/',
    body: readText('node_modules/electron/LICENSE'),
  },
  {
    title: `React, React DOM (${readVersion('react')}) & scheduler (${readVersion('scheduler')}) — MIT License`,
    url: 'https://react.dev/',
    body: readText('node_modules/react/LICENSE'),
  },
  {
    title: `Three.js (${readVersion('three')}) — MIT License`,
    url: 'https://threejs.org/',
    body: readText('node_modules/three/LICENSE'),
  },
  {
    title: `manifold-3d (${readVersion('manifold-3d')}) — Apache License 2.0`,
    url: 'https://github.com/elalish/manifold',
    body: [
      'Includes Clipper2 (Boost Software License 1.0) compiled into manifold.wasm.',
      '',
      readText('node_modules/manifold-3d/LICENSE'),
    ].join('\n'),
  },
  {
    title: `fflate (${readVersion('fflate')}) — MIT License`,
    url: 'https://github.com/101arrowz/fflate',
    body: readText('node_modules/fflate/LICENSE'),
  },
  {
    title: `DOMPurify (${readVersion('dompurify')}) — Apache License 2.0 / MPL-2.0`,
    url: 'https://github.com/cure53/DOMPurify',
    body: readText('node_modules/dompurify/LICENSE'),
  },
  {
    title: `opentype.js (${readVersion('opentype.js')}) — MIT License`,
    url: 'https://opentype.js.org/',
    body: readText('node_modules/opentype.js/LICENSE'),
  },
  {
    title: `lucide-react (${readVersion('lucide-react')}) — ISC License`,
    url: 'https://lucide.dev/',
    body: readText('node_modules/lucide-react/LICENSE'),
  },
  {
    title: `Tailwind CSS (${readVersion('tailwindcss')}) — MIT License`,
    url: 'https://tailwindcss.com/',
    body: readText('node_modules/tailwindcss/LICENSE'),
  },
  {
    title: `Capacitor (@capacitor/core ${readVersion('@capacitor/core')}, @capacitor/filesystem ${readVersion('@capacitor/filesystem')}, @capacitor/share ${readVersion('@capacitor/share')}) — MIT License`,
    url: 'https://capacitorjs.com/',
    body: readText('node_modules/@capacitor/core/LICENSE'),
  },
  {
    title: 'MgOpen Typefaces (Helvetiker, Optimer, Gentilis typeface.json) — MAGENTA Ltd. Font License',
    url: 'https://threejs.org/ (bundled via three/examples/fonts/)',
    body: readText('node_modules/three/examples/fonts/LICENSE'),
  },
  {
    title: 'Droid Typefaces (Droid Sans, Droid Serif, Droid Sans Mono) — Apache License 2.0',
    url: 'https://android.googlesource.com/ (bundled via three/examples/fonts/droid/)',
    body: readText('node_modules/three/examples/fonts/droid/NOTICE'),
  },
];

const output = sections
  .map((sec, idx) => {
    if (idx === 0) {
      return `${divider}\n${sec.title}\n${divider}\n\n${sec.body}\n`;
    }
    const headerLines = [divider, sec.title];
    if (sec.url) headerLines.push(`Project: ${sec.url}`);
    headerLines.push(divider);
    return `${headerLines.join('\n')}\n\n${sec.body}\n`;
  })
  .join('\n');

const outPath = path.join(rootDir, 'THIRD-PARTY-NOTICES.txt');
fs.writeFileSync(outPath, output, 'utf8');
console.log(
  `[generate-notices] Wrote THIRD-PARTY-NOTICES.txt (${(Buffer.byteLength(output) / 1024).toFixed(1)} KB, ${sections.length - 1} components)`
);
