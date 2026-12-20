#!/usr/bin/env node
// Синхронизация версии проекта: node scripts/set-version.mjs v1.2.3
// Обновляет package.json (корень), desktop/package.json и android build.gradle.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = process.argv[2] || '';
const m = arg.match(/^v?(\d+)\.(\d+)\.(\d+)/);
if (!m) {
  console.error('Использование: node scripts/set-version.mjs vX.Y.Z');
  process.exit(1);
}
const [, ma, mi, pa] = m;
const version = `${ma}.${mi}.${pa}`;
const versionCode = Number(ma) * 10000 + Number(mi) * 100 + Number(pa);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function updateJson(file, fn) {
  const p = path.join(root, file);
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  fn(j);
  fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
  console.log(`✓ ${file} → ${j.version}`);
}

updateJson('package.json', (j) => { j.version = version; });
updateJson('desktop/package.json', (j) => { j.version = version; });

const gradle = path.join(root, 'android/app/build.gradle');
let g = fs.readFileSync(gradle, 'utf8');
g = g.replace(/versionCode project\.hasProperty\('versionCode'\)[^\n]*/,
  `versionCode project.hasProperty('versionCode') ? project.versionCode.toInteger() : ${versionCode}`);
g = g.replace(/versionName project\.hasProperty\('versionName'\)[^\n]*/,
  `versionName project.hasProperty('versionName') ? project.versionName : '${version}'`);
fs.writeFileSync(gradle, g);
console.log(`✓ android/app/build.gradle → versionCode ${versionCode}, versionName ${version}`);
