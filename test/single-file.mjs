// Проверка одиночного файла: открытие через file:// как при двойном клике
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const errors = [];
const execPath = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

const fileUrl = pathToFileURL(path.resolve('Последний-лифт.html')).href;
console.log('open:', fileUrl);
await page.goto(fileUrl, { waitUntil: 'load' });
await page.waitForTimeout(3500);

const menu = await page.evaluate(() => ({
  game: !!window.__game,
  state: window.__game?.state,
  title: document.querySelector('.menu-title')?.textContent?.slice(0, 20),
  buttons: document.querySelectorAll('.menu-btn').length,
}));
console.log('MENU:', JSON.stringify(menu));
await page.screenshot({ path: 'test/shot-single-file.png' });

// начать игру прямо из файла
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(2200);
const inGame = await page.evaluate(() => {
  const g = window.__game;
  return { state: g?.state, floor: g?.currentFloorNumber, hasFloor: !!g?.currentFloor };
});
console.log('GAME:', JSON.stringify(inGame));
await page.screenshot({ path: 'test/shot-single-game.png' });

console.log('--- ERRORS (' + errors.length + ') ---');
errors.slice(0, 10).forEach((e) => console.log(e));
await browser.close();
const ok = menu.game && menu.buttons === 7 && inGame.hasFloor && errors.length === 0;
console.log(ok ? 'SINGLE-FILE: OK' : 'SINGLE-FILE: FAILED');
process.exit(ok ? 0 : 1);
