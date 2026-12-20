#!/usr/bin/env node
// Приведение артефактов electron-builder к единому именованию релиза:
//   node scripts/package-artifacts.mjs --platform linux|windows --version v1.0.0 --out release-assets
// Архитектура определяется по имени файла (arm64/aarch64 → arm64, иначе x64).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const get = (k) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : null;
};
const platform = get('platform');
const version = get('version');
const out = get('out') || 'release-assets';
if (!platform || !version) {
  console.error('Нужны --platform и --version');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'desktop/dist');
const outDir = path.join(root, out);
fs.mkdirSync(outDir, { recursive: true });

const NAME = 'The-Last-Elevator';
const files = fs.existsSync(dist) ? fs.readdirSync(dist) : [];
const copied = [];

const isArm = (f) => /arm64|aarch64/i.test(f);
const put = (src, target) => {
  const dest = path.join(outDir, target);
  fs.copyFileSync(src, dest);
  copied.push(target);
  console.log(`✓ ${path.basename(src)} → ${target}`);
};

for (const f of files) {
  const full = path.join(dist, f);
  const arch = isArm(f) ? 'arm64' : 'x64';

  if (platform === 'linux') {
    if (f.endsWith('.AppImage')) {
      const a = isArm(f) ? 'arm64' : 'x86_64';
      put(full, `${NAME}-${version}-Linux-${a}.AppImage`);
    } else if (f.endsWith('.deb')) {
      const a = isArm(f) ? 'arm64' : 'amd64';
      put(full, `${NAME}-${version}-Linux-${a}.deb`);
    } else if (f === 'linux-unpacked') {
      // упаковка в tar.gz делается отдельной командой (см. workflow)
    }
  }

  if (platform === 'windows') {
    if (/setup.*\.exe$/i.test(f)) {
      put(full, `${NAME}-${version}-Windows-${arch}-Setup.exe`);
    } else if (f.endsWith('.zip')) {
      put(full, `${NAME}-${version}-Windows-${arch}-Portable.zip`);
    }
  }
}

if (copied.length === 0) {
  console.error('Артефакты не найдены в', dist, '→', files.join(', ') || '(пусто)');
  process.exit(1);
}
console.log(`Итого: ${copied.length} файл(ов) в ${out}`);
