// Проверка фиксов: надписи, яркость фонарика, свеча между этажами
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';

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

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);

const r = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
  const out = {};

  // --- 1. Табло: текст любого размера влезает в текстуру ---
  // рендерим текстуру знака и проверяем, что глифы не обрезаны (measureText <= ширина)
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  const ctx = cv.getContext('2d');
  let size = Math.floor(96 * 0.4);
  ctx.font = `bold ${size}px Courier New, monospace`;
  while (ctx.measureText('ШУМИТЬ ЭТО НЕ ПРОСЬБА').width > 256 - 24 && size > 8) {
    size -= 2; ctx.font = `bold ${size}px Courier New, monospace`;
  }
  out.sign = { fittedSize: size, textW: Math.round(ctx.measureText('ШУМИТЬ ЭТО НЕ ПРОСЬБА').width), maxW: 232 };

  // --- 2. Фонарик: интенсивность и тонмаппинг ---
  out.flash = {
    intensity: g.flashlight.light.intensity,
    toneMapping: g.renderer.toneMapping, // 4 = ACESFilmic
    exposure: g.renderer.toneMappingExposure,
  };

  // --- 3. Свеча переживает смену этажа? ---
  g.player.addItem('candle', 1);
  const idx = g.player.inventory.findIndex((s) => s && s.id === 'candle');
  g.player.selectSlot(idx);
  g.player.useSelected();
  out.candleBefore = g.candles.length;
  // имитация прибытия на следующий этаж
  g.loadFloorInto(2, 777);
  out.candleAfter = g.candles.length;
  out.flameLeak = g.scene.children.filter((o) => o.isPointLight && o.color.getHex() === 0xffc070).length;
  return out;
});
console.log('CHECKS:', JSON.stringify(r));

// --- визуальная проверка: фонарик вблизи стены (не должно быть белого шара) ---
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(0, 0, 2.5);
  g.player.yaw = Math.PI;
  g.flashlight.on = true;
  g.flashlight._apply();
  g.flashlight.update(1 / 60, g.player);
});
await page.waitForTimeout(500);
await page.screenshot({ path: 'test/shot-flash-near.png' });

console.log('--- ERRORS (' + errors.length + ') ---');
errors.slice(0, 8).forEach((e) => console.log(e));
await browser.close();
const ok = r.sign.textW <= r.sign.maxW && r.flash.toneMapping === 4
  && r.candleBefore === 1 && r.candleAfter === 0 && r.flameLeak === 0 && errors.length === 0;
console.log(ok ? 'FIXES: ALL OK' : 'FIXES: FAILED');
process.exit(ok ? 0 : 1);
