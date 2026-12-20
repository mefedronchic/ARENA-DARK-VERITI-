#!/usr/bin/env node
// CI smoke-тест: сборка -> локальный сервер -> запуск игры в браузере ->
// главное меню (7 кнопок) -> старт новой игры -> проверка ошибок.
// Использует системный Chrome (SMOKE_BROWSER=chrome, есть на GitHub runners)
// или штатный headless Chromium из @sparticuz/chromium (локально).
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4199;
const BASE = `http://localhost:${PORT}`;

let errors = 0;
const ok = (m) => console.log('  OK:', m);
const fail = (m) => { errors++; console.error('  FAIL:', m); };

// ---------- 1. сборка ----------
console.log('[1/4] npm run build');
let r = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (r.status !== 0) { console.error('СБОРКА ПРОВАЛЕНА'); process.exit(1); }
r = spawnSync('npm', ['run', 'single'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (r.status !== 0) { console.error('СБОРКА SINGLE ПРОВАЛЕНА'); process.exit(1); }

// ---------- 2. сервер превью ----------
console.log('[2/4] локальный сервер на :' + PORT);
const server = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', 'preview', '--port', String(PORT), '--strictPort'],
  { cwd: root, stdio: 'ignore', detached: true }
);
const killServer = () => { try { process.kill(-server.pid, 'SIGKILL'); } catch { try { server.kill('SIGKILL'); } catch {} } };
process.on('exit', killServer);

let up = false;
for (let i = 0; i < 60; i++) {
  try {
    const res = await fetch(BASE + '/');
    if (res.ok) { up = true; break; }
  } catch {}
  await new Promise((res) => setTimeout(res, 500));
}
if (!up) { console.error('СЕРВЕР НЕ ПОДНЯЛСЯ'); killServer(); process.exit(1); }

// ---------- 3. запуск браузера ----------
console.log('[3/4] запуск браузера');
const useChrome = process.env.SMOKE_BROWSER === 'chrome';
const baseArgs = ['--no-sandbox', '--disable-dev-shm-usage',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

async function launchWithFallback() {
  if (useChrome) {
    // 1) канал chrome (предустановлен на GitHub runners)
    try {
      const b = await chromium.launch({ headless: true, channel: 'chrome', args: baseArgs });
      console.log('  браузер: системный Chrome (channel)');
      return b;
    } catch (e) { console.log('  channel chrome не запустился:', String(e).slice(0, 200)); }
    // 2) явный путь
    const { existsSync } = await import('node:fs');
    for (const p of ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome',
      '/opt/google/chrome/chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium']) {
      if (existsSync(p)) {
        try {
          const b = await chromium.launch({ headless: true, executablePath: p, args: baseArgs });
          console.log('  браузер:', p);
          return b;
        } catch (e) { console.log('  не запустился', p, String(e).slice(0, 120)); }
      }
    }
    console.log('  Chrome не найден — пробуем sparticuz chromium');
  }
  const { default: chromiumPkg } = await import('@sparticuz/chromium');
  const opts = {
    headless: true,
    executablePath: await chromiumPkg.executablePath(),
    args: [...chromiumPkg.args, '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--no-sandbox'],
  };
  process.env.LD_LIBRARY_PATH = '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader';
  const b = await chromium.launch(opts);
  console.log('  браузер: sparticuz chromium');
  return b;
}

const browser = await launchWithFallback();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('dialog', (d) => d.accept().catch(() => {}));

// ---------- 4. сценарий ----------
console.log('[4/4] сценарий: меню -> новая игра');
await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 });
const gameReady = await page.waitForFunction(() => window.__game && window.__game.ui,
  { timeout: 45000 }).then(() => true).catch(() => false);
if (!gameReady) {
  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 400)).catch(() => '?');
  const errs = await page.evaluate(() => (window.__lastWebGLError || 'нет данных')).catch(() => '?');
  fail(`window.__game не появился. Страница: ${JSON.stringify(bodyText)} | WebGL: ${errs}`);
}

await page.evaluate(() => {
  if (window.__game) { window.__game.__frozen = false; window.__game._frozen = false; }
});

// главное меню: 7 кнопок
const btnCount = await page.$$eval('.menu-btn', (els) => els.length).catch(() => -1);
if (btnCount >= 7) ok(`главное меню: ${btnCount} кнопок`);
else {
  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 400)).catch(() => '?');
  fail(`кнопок меню: ${btnCount} (нужно 7). Страница: ${JSON.stringify(bodyText)}`);
}

// старт новой игры кликом по кнопке (end-to-end)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра'));
  if (b) b.click();
});
for (let i = 0; i < 30; i++) {
  const st = await page.evaluate(() => window.__game.state);
  if (st !== 'menu') break;
  await page.evaluate(() => window.__game.updatePlaying());
  await new Promise((res) => setTimeout(res, 40));
}
const state = await page.evaluate(() => window.__game.state).catch(() => '?');
if (state === 'playing' || state === 'elevator') ok(`игра запущена (state=${state})`);
else fail(`state=${state} после старта`);

// прогон кадров без ошибок
for (let i = 0; i < 12; i++) {
  await page.evaluate(() => window.__game.updatePlaying());
  await new Promise((res) => setTimeout(res, 30));
}
ok('12 кадров прогнаны');

if (pageErrors.length) fail(`ошибки страницы: ${pageErrors.slice(0, 3).join(' | ')}`);
else ok('ошибок страницы нет');

await browser.close();
killServer();

console.log(errors === 0 ? '\nCI-SMOKE: OK' : `\nCI-SMOKE: ${errors} ПРОВАЛОК`);
process.exit(errors === 0 ? 0 : 1);
