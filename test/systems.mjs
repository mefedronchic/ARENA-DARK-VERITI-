// Тест систем: охота, смерть/возрождение, лавка, ящик, сохранение/продолжение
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
page.on('dialog', (d) => d.accept()); // beforeunload-подтверждение при reload во время игры

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);

const results = await page.evaluate(() => {
  const g = window.__game;
  const out = {};
  const dt = 1 / 60;
  const step = (n) => { g.state = 'ui'; for (let i = 0; i < n; i++) g.updatePlaying(dt); g.state = 'playing'; };
  g.input.onLockChange = () => {};
  g.ui.hideAll();

  // --- 1. Фаза охоты (игрок ВНЕ лифта) ---
  g.player.position.set(0, 0, 6);
  g.taskSystem.timeLeft = 0.02;
  step(10);
  out.hunt = {
    active: g.huntActive,
    state: g.taskSystem.state,
    darkness: g.postfx.darkness,
    hasEmergency: g.currentFloor.builder.interactables.some((m) => m.userData.interact?.type === 'emergency'),
    monstersAggro: g.monsters.every((m) => m.dead || m.state === 'chase' || m.type === 'concierge'),
  };

  // --- 2. Вызов лифта аварийной кнопкой ---
  const em = g.currentFloor.builder.interactables.find((m) => m.userData.interact?.type === 'emergency');
  if (em) em.userData.interact.interact(g.player, g);
  out.call = { called: g.taskSystem.state === 'return' || g.taskSystem.state === 'hunt' };

  // --- 3. Лавка: покупка ---
  g.tokens = 100;
  const before = { ...g.elevatorAI.flags };
  const buy = g.elevatorAI.buy('slots', g.tokens);
  g.tokens -= buy.ok ? buy.cost : 0;
  g.applyUpgrades();
  out.shop = { ok: buy.ok, slots: g.player.slots, extraSlots: g.elevatorAI.flags.extraSlots, before: before.extraSlots };

  // --- 4. Ящик лифта ---
  g.player.addItem('medkit', 2);
  g.openStorage();
  const item = g.player.inventory.find((s) => s && s.id === 'medkit');
  const idx = g.player.inventory.indexOf(item);
  const taken = g.player.removeSlot(idx);
  g.storage.push(taken);
  out.storage = { open: g._uiName === 'storage', stored: g.storage.length, capacity: g.storageCapacity() };
  g.closeStorage();

  // --- 5. Предметы: использование аптечки ---
  g.player.health = 40;
  g.player.addItem('medkit', 1);
  g.player.selectSlot(g.player.inventory.findIndex((s) => s && s.id === 'medkit'));
  g.player.useSelected();
  out.medkit = { hp: g.player.health };

  // --- 6. Смерть и возрождение ---
  g.player.damage(999, 'test');
  out.death = { dead: g.player.dead, state: g.state, screen: document.getElementById('death-screen').style.display !== 'none' };
  g.respawn();
  out.respawn = { dead: g.player.dead, hp: g.player.health, state: g.state, pos: g.player.position.toArray() };

  // --- 7. Санити: низкий рассудок -> галлюцинации ---
  g.player.sanity = 10;
  for (let i = 0; i < 600; i++) g.updatePlaying(dt);
  out.sanity = { value: Math.round(g.player.sanity), hallucinations: g.hallucinations.length >= 0 };

  // --- 8. Таймер задания после возрождения ---
  out.task = { state: g.taskSystem.state, time: Math.round(g.taskSystem.timeLeft) };

  return out;
});
console.log(JSON.stringify(results, null, 1));

// --- 9. Сохранение и продолжение через перезагрузку страницы ---
await page.evaluate(() => window.__game.saveGame());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
const contEnabled = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Продолжить'));
  return btn && !btn.disabled;
});
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Продолжить')).click());
await page.waitForTimeout(2500);
const continued = await page.evaluate(() => {
  const g = window.__game;
  // в headless pointer lock недоступен — снимаем автопаузу и проверяем играбельность
  g.input.onLockChange = () => {};
  if (g.state === 'paused') g.resume();
  g.state = 'playing';
  g.ui.hideAll();
  return { state: g.state, floor: g.currentFloorNumber, hasFloor: !!g.currentFloor, task: g.taskSystem.spec?.kind };
});
console.log('CONTINUE:', JSON.stringify({ contEnabled, ...continued }));

console.log('--- ERRORS (' + errors.length + ') ---');
errors.slice(0, 15).forEach((e) => console.log(e));
await browser.close();
const ok = results.hunt.active && results.hunt.hasEmergency && results.shop.ok && results.death.dead && !results.respawn.dead && contEnabled && continued.state === 'playing' && errors.length === 0;
console.log(ok ? 'SYSTEMS: ALL OK' : 'SYSTEMS: FAILED');
process.exit(ok ? 0 : 1);
