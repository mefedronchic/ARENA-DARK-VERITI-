// Глубокий тест этажа 7 принудительными кадрами: глушители, погоня, смерть, охота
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
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));
page.on('dialog', (d) => d.accept()); // beforeunload-подтверждение при reload во время игры

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);

const r = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  g.state = 'playing';
  const dt = 1 / 60;
  const step = (n) => { g.state = 'ui'; for (let i = 0; i < n; i++) g.updatePlaying(dt); g.state = 'playing'; };
  const out = {};

  // ===== 1. Глушители: реальный API взаимодействия =====
  g.loadFloorInto(7, 4242);
  const dampers = g.currentFloor.builder.interactables.filter((m) => m.userData.interact?.type === 'damper');
  out.dampers = dampers.length;
  for (const d of dampers) d.userData.interact.interact(g.player, g);
  out.afterDampers = { task: g.taskSystem.state, prog: g.taskSystem.progress };

  // ===== 2. Посадка + finishFloor =====
  g.player.position.set(0, 0, 0.5);
  step(30);
  out.board = { task: g.taskSystem.state, finishing: g._finishing };

  // ===== 3. Погоня Слушателя: шум рядом, атака, смерть, возрождение =====
  g.loadFloorInto(7, 777);
  const L = g.monsters.find((m) => m.type === 'listener');
  out.listener = !!L;
  if (L) {
    L.position.set(1, 0, 6);
    // реальный шум: бег рядом
    for (let i = 0; i < 120; i++) {
      g.bus.emit('noise', { pos: g.player.position.clone().set(1, 0, 6.5), radius: 17, kind: 'step-run' });
      g.updatePlaying(dt);
    }
    out.chase = { state: L.state, hp: Math.round(g.player.health) };
    // вцепляется и бьёт
    L.position.copy(g.player.position).add({ x: 0.6, y: 0, z: 0 });
    for (let i = 0; i < 400 && !g.player.dead; i++) g.updatePlaying(dt);
    out.death = { dead: g.player.dead, state: g.state };
    if (g.player.dead) { g.respawn(); out.afterRespawn = { dead: g.player.dead, hp: g.player.health }; }
    step(60);
  }

  // ===== 4. Охота: таймер истёк, игрок В лифте =====
  g.loadFloorInto(7, 314);
  g.player.position.set(0, 0, 0.5);
  g.taskSystem.state = 'active';
  g.taskSystem.timeLeft = 0.02;
  step(20);
  out.huntInside = { hunt: g.huntActive, task: g.taskSystem.state };
  // finishFloor(true) придёт по setTimeout — ускоряем вручную
  step(10);
  g.finishFloor(true);
  step(10);
  out.afterHuntFail = { task: g.taskSystem.state, tokens: g.tokens };

  // ===== 5. Охота снаружи: аварийная кнопка =====
  g.loadFloorInto(7, 555);
  g.player.position.set(0, 0, 8);
  g.taskSystem.state = 'active';
  g.taskSystem.timeLeft = 0.02;
  step(20);
  out.huntOutside = { hunt: g.huntActive, task: g.taskSystem.state,
    emergency: g.currentFloor.builder.interactables.some((m) => m.userData.interact?.type === 'emergency') };
  const em = g.currentFloor.builder.interactables.find((m) => m.userData.interact?.type === 'emergency');
  if (em) em.userData.interact.interact(g.player, g);
  step(30);
  out.afterCall = { task: g.taskSystem.state };

  // ===== 6. Финальная поездка 7 -> 8 =====
  g.player.position.set(0, 0, 0.5);
  if (g.taskSystem.state === 'return') step(30);
  if (!g.travel) {
    g.taskSystem.state = 'return';
    step(30);
  }
  if (!g.travel) g.startTravel();
  for (let i = 0; i < 900 && g.travel; i++) g.updatePlaying(dt);
  out.travel = { travel: !!g.travel, floor: g.currentFloorNumber };
  step(60);
  out.final = { floor: g.currentFloorNumber, task: g.taskSystem.spec?.kind, state: g.state };
  return out;
});
console.log(JSON.stringify(r, null, 1));

// ===== 7. Сохранение/продолжение на этаже 7 =====
await page.evaluate(() => {
  const g = window.__game;
  g.loadFloorInto(7, 999);
  g.saveGame();
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Продолжить')).click());
await page.waitForTimeout(2500);
const cont = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  if (g.state === 'paused') g.resume();
  g.state = 'playing'; g.ui.hideAll();
  return { floor: g.currentFloorNumber, task: g.taskSystem.spec?.kind, hasFloor: !!g.currentFloor };
});
console.log('CONTINUE:', JSON.stringify(cont));

console.log('--- ERRORS(' + errors.length + ') ---');
errors.slice(0, 10).forEach((e) => console.log(e));
await browser.close();
const ok = r.dampers === 2 && r.afterDampers.task === 'return' && r.listener && !r.errors && cont.floor === 7 && errors.length === 0;
console.log(ok ? 'FLOOR7-DEEP: ALL OK' : 'FLOOR7-DEEP: CHECK ABOVE');
process.exit(errors.length ? 1 : 0);
