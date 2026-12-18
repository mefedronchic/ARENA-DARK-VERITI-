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
await page.evaluate(() => {
  const g = window.__game;
  window.__pc = [];
  const orig = g.pause.bind(g);
  g.pause = function (...a) {
    window.__pc.push({ state: g.state, stack: (new Error('pause()').stack || '').split('\n').slice(1, 5).join(' <- ') });
    return orig(...a);
  };
  g.input.onLockChange = () => { window.__pc.push({ via: 'onLockChange' }); };
  g.ui.hideAll();
  g.state = 'playing';
});
await page.waitForTimeout(400);
const pre = await page.evaluate(() => ({ pc: window.__pc, pause: document.getElementById('pause-screen').style.display, state: window.__game.state }));
console.log('PRE:', JSON.stringify(pre, null, 1));
await page.screenshot({ path: 'test/cp1.png' });
const post = await page.evaluate(() => ({ pc: window.__pc, pause: document.getElementById('pause-screen').style.display, state: window.__game.state }));
console.log('POST:', JSON.stringify(post, null, 1));
await browser.close();
