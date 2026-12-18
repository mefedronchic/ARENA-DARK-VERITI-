import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);
const read = () => page.evaluate(() => {
  const g = window.__game;
  const p = document.getElementById('pause-screen');
  return { state: g.state, pause: p ? p.style.display || getComputedStyle(p).display : 'нет', lock: !!document.pointerLockElement };
});
console.log('после newGame:', JSON.stringify(await read()));
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
});
console.log('сразу после hideAll:', JSON.stringify(await read()));
await page.waitForTimeout(200);
console.log('через 200мс:', JSON.stringify(await read()));
await page.waitForTimeout(500);
console.log('через 700мс:', JSON.stringify(await read()));
await browser.close();
