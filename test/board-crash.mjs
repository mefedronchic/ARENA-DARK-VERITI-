// Посадка в лифт на спецэтажах: входим в кабину, выполняем задание, летим дальше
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
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message + ' | ' + (e.stack || '').split('\n')[1]));

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);

const floors = [7, 1, 3, 13, 24, 33, 39, 50, 66, 77, 88, 99, 100];
const results = [];
for (const n of floors) {
  const before = errors.length;
  const r = await page.evaluate((n) => {
    const g = window.__game;
    g.input.onLockChange = () => {};
    g.ui.hideAll();
    g.state = 'playing';
    const dt = 1 / 60;
    const step = (k) => { for (let i = 0; i < k; i++) g.updatePlaying(dt); };
    const out = { floor: n, steps: [] };
    try {
      g.loadFloorInto(n, 4242);
      out.steps.push('load');

      // 1) просто заходим в лифт (задание активно)
      g.player.position.set(0, 0, 1.0); // внутри кабины
      step(60);
      out.steps.push('board-active');

      // 2) выполняем задание принудительно
      const spec = g.currentFloor.taskSpec;
      if (spec && g.taskSystem.state === 'active') {
        if (spec.kind === 'restore_power') g.taskSystem.onPowerRestored();
        else if (spec.kind === 'find_item') g.taskSystem.onItemPicked(spec.itemId);
        else if (spec.kind === 'kill') g.taskSystem.onMonsterKilled();
        else g.taskSystem.complete(); // interact_n / anomaly / survive / exit
        out.steps.push('task:' + g.taskSystem.state);
      }

      // 3) заходим в лифт с выполненным заданием -> finishFloor
      g.player.position.set(0, 0, 0.5);
      step(30);
      out.steps.push('board-done:' + g.taskSystem.state);

      // 4) если поездка не стартовала сама — форсируем
      if (!g.travel) {
        const next = Math.min(n + 1, 100);
        g.startTravel(next, g.floorSeed + 1);
        out.steps.push('travel-start');
      }
      step(60);
      out.steps.push('travel-mid:' + (g.travel ? g.travel.phase : 'none'));
      // догоняем до конца поездки
      for (let i = 0; i < 600 && g.travel; i++) g.updatePlaying(dt);
      out.steps.push('travel-end:' + (g.travel ? 'STUCK' : 'ok') + ':floor' + g.currentFloorNumber);
      step(30);
      out.steps.push('final');
    } catch (e) {
      out.error = e.message;
      out.stack = (e.stack || '').split('\n').slice(0, 4).join(' | ');
    }
    return out;
  }, n);
  results.push({ ...r, newErrors: errors.slice(before) });
  console.log(JSON.stringify(results[results.length - 1]));
}
const failed = results.filter((r) => r.error || r.newErrors.length);
console.log('---');
console.log(failed.length === 0 ? 'BOARD-TOUR: ALL OK' : `BOARD-TOUR: ${failed.length} FAILED`);
await browser.close();
process.exit(failed.length ? 1 : 0);
