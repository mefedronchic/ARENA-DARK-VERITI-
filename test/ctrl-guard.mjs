// Проверка защиты от браузерных сочетаний: клавиша C, Ctrl+R, beforeunload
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
page.on('dialog', (d) => d.accept());

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);

const results = {};

// 1. Присед на C (без Ctrl) — кадры форсируем, headless RAF ≈1 fps
await page.keyboard.down('c');
await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 10; i++) g.updatePlaying(1 / 60); });
results.cCrouch = await page.evaluate(() => ({ crouching: window.__game.player.crouching, h: window.__game.player.camera.position.y }));
await page.keyboard.up('c');
await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 30; i++) g.updatePlaying(1 / 60); });
results.cReleased = await page.evaluate(() => ({ crouching: window.__game.player.crouching, h: window.__game.player.camera.position.y }));

// 2. Ctrl больше НЕ приседает (чтобы сочетание Ctrl+W не закрывало вкладку)
await page.keyboard.down('Control');
await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 10; i++) g.updatePlaying(1 / 60); });
results.ctrlNoCrouch = await page.evaluate(() => !window.__game.player.crouching);
await page.keyboard.up('Control');
await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 30; i++) g.updatePlaying(1 / 60); });

// 3. beforeunload-защита: активна во игре, снята в меню
results.guardPlaying = await page.evaluate(() => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
});
results.guardMenu = await page.evaluate(() => {
  const g = window.__game;
  const prev = g.state;
  g.state = 'menu';
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  g.state = prev;
  return e.defaultPrevented;
});

// 4. Ctrl+R заблокирован (страница не перезагрузилась)
await page.evaluate(() => { window.__marker = 42; });
await page.keyboard.down('Control');
await page.keyboard.press('r');
await page.keyboard.up('Control');
await page.waitForTimeout(900);
results.ctrlRBlocked = await page.evaluate(() => window.__marker === 42 && !!window.__game);

// 5. Полный экран / захват клавиатуры — без ошибок
results.fullscreen = await page.evaluate(() => ({
  fullscreenElement: !!document.fullscreenElement,
  hasKeyboardLock: !!(navigator.keyboard && navigator.keyboard.lock),
}));

// 6. Потеря захвата после grace-окна → пауза (Esc в реальности делает то же самое)
const lockInfo = await page.evaluate(() => ({ lock: !!document.pointerLockElement, grace: window.__game._lockGraceUntil || 0, now: performance.now() }));
results.preUnlock = lockInfo;
if (lockInfo.lock && lockInfo.now > lockInfo.grace) {
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForTimeout(400);
  results.pauseOnUnlock = await page.evaluate(() => window.__game.state === 'paused');
  // resume() проверяем синхронно: повторный захват в headless без жеста
  // может упасть с pointerlockerror и вернуть паузу — это не баг resume()
  results.resumed = await page.evaluate(() => {
    const g = window.__game;
    g.input.onLockChange = () => {}; // изолируем от headless-ошибки повторного захвата
    g.resume();
    return g.state === 'playing';
  });
} else {
  results.pauseOnUnlock = 'SKIP (нет захвата или grace)';
}

console.log('CTRL-GUARD:', JSON.stringify(results, null, 1));
console.log('ERRORS:', errors.length, JSON.stringify(errors));
await browser.close();
process.exit(errors.length ? 1 : 0);
