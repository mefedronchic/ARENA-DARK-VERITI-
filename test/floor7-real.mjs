// Реальный поток посадки на этаже 7: задание -> вход -> лавка (реальный таймер) -> панель -> поездка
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
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]));

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
});

const seeds = [7, 42, 1234, 99999, 555, 20260, 31337, 8888, 121, 77777];
for (const seed of seeds) {
  const before = errors.length;
  const init = await page.evaluate((seed) => {
    const g = window.__game;
    g.travel = null;
    g.huntActive = false;
    g._finishing = false;
    g.currentFloorNumber = 7;
    g.floorSeed = seed;
    g.loadFloorInto(7, seed);
    g.ui.hideAll();
    g.state = 'playing';
    // выполняем задание и заходим в лифт
    if (g.taskSystem.state === 'active') g.taskSystem.complete();
    g.player.position.set(0, 0, 0.5);
    g.player.velocity.set(0, 0, 0);
    return { task: g.taskSystem.state, spec: g.currentFloor.taskSpec?.kind };
  }, seed);
  // ждём реальных таймеров: finishFloor -> лавка (600мс)
  await page.waitForTimeout(900);
  const shop = await page.evaluate(() => {
    const g = window.__game;
    return {
      state: g.state, ui: g._uiName,
      shopVisible: document.getElementById('shop-screen')?.style.display === 'flex',
      task: g.taskSystem.state, tokens: g.tokens,
    };
  });
  // закрываем лавку и едем
  await page.evaluate(() => {
    const g = window.__game;
    if (g.state === 'ui' || g._uiName === 'shop') g.closeShop();
    g.state = 'playing';
    g.ui.hideAll();
    // жмём кнопку панели лифта
    const btn = g.elevator.callButton;
    btn.userData.interact.interact(g.player, g);
  });
  // ждём окончания поездки (реальный RAF)
  let arrived = false;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500);
    const t = await page.evaluate(() => {
      const g = window.__game;
      return { travel: !!g.travel, floor: g.currentFloorNumber, state: g.state };
    });
    if (!t.travel && t.floor === 8) { arrived = t; break; }
    if (i === 39) arrived = t;
  }
  const after = await page.evaluate(() => {
    const g = window.__game;
    g.state = 'playing'; g.ui.hideAll();
    for (let i = 0; i < 60; i++) g.updatePlaying(1 / 60);
    return { floor: g.currentFloorNumber, hasFloor: !!g.currentFloor, task: g.taskSystem.spec?.kind };
  });
  const newErr = errors.slice(before);
  console.log(JSON.stringify({ seed, init, shop, arrived, after, errors: newErr }));
}
console.log('---');
console.log(errors.length === 0 ? 'FLOOR7-REAL: ALL OK' : `FLOOR7-REAL: ${errors.length} ERRORS`);
errors.slice(0, 10).forEach((e) => console.log(e));
await browser.close();
process.exit(errors.length ? 1 : 0);
