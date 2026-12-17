import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(rootDir, 'node_modules', 'manifold-3d', 'manifold.wasm');
const targetDir = path.join(rootDir, 'public');
const target = path.join(targetDir, 'manifold.wasm');

if (!fs.existsSync(source)) {
  console.warn('[sync-wasm] manifold.wasm not found yet at:', source);
  process.exit(0);
}

fs.mkdirSync(targetDir, { recursive: true });
fs.copyFileSync(source, target);
console.log('[sync-wasm] Copied manifold.wasm -> public/manifold.wasm');
