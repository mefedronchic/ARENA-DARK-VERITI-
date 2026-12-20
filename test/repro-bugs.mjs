// Воспроизведение багов: фонарик (F) и свеча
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

// --- БАГ 1: фонарик через F (как игрок: pressed-код) ---
const flash = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
  // симуляция нажатия F через реальный обработчик ввода
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', bubbles: true }));
  g.updatePlaying(1 / 60);
  g.input.endFrame();
  const on1 = g.flashlight.on;
  const int1 = g.flashlight.light.intensity;
  const camInScene = !!g.flashlight.light.parent && !!g.scene.getObjectById(g.flashlight.light.parent.id);
  // родитель света = камера; есть ли камера в сцене?
  let cam = g.flashlight.light.parent;
  let cameraInScene = false;
  while (cam) { if (cam === g.scene) { cameraInScene = true; break; } cam = cam.parent; }
  return { on: on1, intensity: int1, cameraInScene, lightParent: g.flashlight.light.parent?.type };
});
console.log('FLASHLIGHT:', JSON.stringify(flash));

// --- БАГ 2: зажигаем свечу ---
const candle = await page.evaluate(() => {
  const g = window.__game;
  g.player.addItem('candle', 1);
  const idx = g.player.inventory.findIndex((s) => s && s.id === 'candle');
  g.player.selectSlot(idx);
  const before = g.candles.length;
  try {
    g.player.useSelected();
  } catch (e) {
    return { useError: e.message, stack: (e.stack || '').split('\n').slice(0, 4).join(' | ') };
  }
  return { used: true, candlesBefore: before, candlesAfter: g.candles.length };
});
console.log('CANDLE-USE:', JSON.stringify(candle));

// --- шагаем кадры после свечи: не падает ли RAF ---
const frames = await page.evaluate(async () => {
  const g = window.__game;
  let count = 0;
  try {
    for (let i = 0; i < 120; i++) { g.updatePlaying(1 / 60); count++; }
  } catch (e) {
    return { count, error: e.message, stack: (e.stack || '').split('\n').slice(0, 5).join(' | ') };
  }
  // проверка живости RAF: растёт ли счётчик кадров самой игры
  const n0 = g._frameCount ?? -1;
  await new Promise((r) => setTimeout(r, 500));
  const n1 = g._frameCount ?? -1;
  return { count, rafAlive: n1 !== n0, n0, n1, candles: g.candles.length };
});
console.log('FRAMES:', JSON.stringify(frames));

console.log('--- ERRORS (' + errors.length + ') ---');
errors.slice(0, 8).forEach((e) => console.log(e));
await browser.close();
