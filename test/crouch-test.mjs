// Присед на C работает, Ctrl больше не приседает, Ctrl+W не роняет игру
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
const errors = [];
const execPath = await chromium.executablePath();
const browser = await pw.launch({ executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('dialog', (d) => d.accept());
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);
await page.evaluate(() => { const g = window.__game; g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing'; });
const step = async () => page.evaluate(() => { const g = window.__game; g.state = 'ui'; g.updatePlaying(1/60); g.state = 'playing'; });

// 1. присед на C + вперёд (W) — работает
await page.keyboard.down('c');
await page.keyboard.down('w');
for (let i = 0; i < 30; i++) await step();
await page.keyboard.up('w');
await page.keyboard.up('c');
const stC = await page.evaluate(() => {
  const g = window.__game;
  return { crouching: g.player.crouching, height: +g.player.height.toFixed(2), pos: g.player.position.toArray().map(n=>+n.toFixed(2)) };
});

// 2. Ctrl не приседает (клавиша не должна реагировать на Control)
await page.keyboard.down('Control');
for (let i = 0; i < 10; i++) await step();
const stCtrl = await page.evaluate(() => ({ crouching: window.__game.player.crouching }));
await page.keyboard.up('Control');
for (let i = 0; i < 30; i++) await step();

// 3. Ctrl+W не роняет игру (страница жива, ошибок нет)
await page.evaluate(() => { window.__marker = 42; });
await page.keyboard.down('Control');
await page.keyboard.down('w');
for (let i = 0; i < 30; i++) await step();
await page.keyboard.up('w');
await page.keyboard.up('Control');
const stCtrlW = await page.evaluate(() => ({ marker: window.__marker, alive: !!window.__game, crouching: window.__game.player.crouching }));

const ok = stC.crouching && stC.height < 1.3 && stC.pos[2] !== 0 &&
  !stCtrl.crouching && !stCtrlW.crouching && stCtrlW.marker === 42 && stCtrlW.alive;
console.log('C+W:', JSON.stringify(stC), '| Ctrl:', JSON.stringify(stCtrl), '| Ctrl+W:', JSON.stringify(stCtrlW));
console.log(ok ? 'CROUCH-TEST: ALL OK' : 'CROUCH-TEST: FAIL', '| ERRORS:', errors.length, errors.slice(0,3));
await browser.close();
process.exit(ok && !errors.length ? 0 : 1);
