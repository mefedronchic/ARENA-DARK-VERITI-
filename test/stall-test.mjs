// Застревание в шахте: шанс, люк на крыше, ремонт руками, возврат, прибытие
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

const r = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  const dt = 1 / 60;
  const step = (n, stop) => {
    for (let i = 0; i < n; i++) {
      g.state = 'playing';
      g.updatePlaying(dt);
      if (stop && stop()) break;
    }
  };
  const out = {};
  const from = g.currentFloorNumber;

  // --- 1. шанс 100%: поездка обязательно застревает ---
  g._stallChance = 1;
  g.startTravel();
  step(700, () => !!(g.travel && g.travel.stalled));
  out.stalled = !!(g.travel && g.travel.stalled);
  out.floorHidden = g.currentFloor ? !g.currentFloor.group.visible : null;
  out.panelBlocked = g.elevator.stalled === true;
  out.plateAlways = g.elevator.hatchPlate.visible === true; // люк виден всегда
  out.hatchPrompt = (() => {
    const h = g.elevator.interactables.find((m) => m.userData.interact?.type === 'hatch-in');
    return h ? h.userData.interact.getPrompt() : null;
  })();
  // взгляд вверх → raycast отдаёт люк (даже если прицел мимо, напр. на зеркало)
  g.player.pitch = 1.3;
  out.rayUp = (() => { const a = g.raycastInteract(); return a ? a.type : null; })();
  g.player.pitch = 0;

  // --- 2. люк: из кабины наверх ---
  const hatchIn = g.elevator.interactables.find((m) => m.userData.interact?.type === 'hatch-in');
  hatchIn.userData.interact.interact(g.player, g);
  out.onRoof = g._onRoof === true && g.player.position.y > 2.5;
  // приземление на крышу (гравитация + платформа)
  step(60);
  out.landed = { y: +g.player.position.y.toFixed(3), grounded: g.player.grounded };
  out.onRoofColliders = (() => {
    const list = g.getActiveColliders();
    return list.includes(g._stallRoofBB);
  })();

  // --- 3. ремонт руками: 3 этапа ---
  const motor = g._stallInteractables.find((m) => m.userData.interact.type === 'motor');
  motor.userData.interact.interact(g.player, g);
  motor.userData.interact.interact(g.player, g);
  motor.userData.interact.interact(g.player, g);
  out.repaired = g._stallRepaired === true && g._stallRepair === 3;
  out.motorPrompt = motor.userData.interact.getPrompt();

  // --- 4. спуск → поездка возобновляется ---
  const holeOut = g._stallInteractables.find((m) => m.userData.interact.type === 'hatch-out');
  holeOut.userData.interact.interact(g.player, g);
  out.resumed = !!(g.travel && !g.travel.stalled && g._onRoof === false);
  out.inside = { y: +g.player.position.y.toFixed(2) };
  out.sceneHidden = !g._stallScene.visible;
  out.floorBack = g.currentFloor ? g.currentFloor.group.visible : null;

  // --- 5. прибытие ---
  step(1000, () => !g.travel);
  out.arrived = !g.travel && g.currentFloorNumber === from + 1;
  out.floorVisible = g.currentFloor ? g.currentFloor.group.visible : null;
  out.playerInside = g.player.position.y < 1;
  out.state = g.state;
  return out;
});
console.log(JSON.stringify(r, null, 1));

// --- 6. шанс 0%: обычной поездки без застревания ---
const r2 = await page.evaluate(() => {
  const g = window.__game;
  const dt = 1 / 60;
  g._stallChance = 0;
  g.startTravel();
  let sawStall = false;
  for (let i = 0; i < 800 && g.travel; i++) {
    g.state = 'playing';
    g.updatePlaying(dt);
    if (g.travel && g.travel.stalled) sawStall = true;
  }
  return { done: !g.travel, sawStall, floor: g.currentFloorNumber };
});
console.log('NO-CHANCE:', JSON.stringify(r2));

const ok = r.stalled && r.floorHidden && r.panelBlocked && !!r.hatchPrompt &&
  r.plateAlways && r.rayUp === 'hatch-in' &&
  r.onRoof && r.landed.y > 2.7 && r.landed.grounded && r.onRoofColliders &&
  r.repaired && r.resumed && r.sceneHidden && r.floorBack &&
  r.arrived && r.floorVisible && r.playerInside &&
  r2.done && !r2.sawStall && !errors.length;
console.log(ok ? 'STALL-TEST: ALL OK' : 'STALL-TEST: FAIL', '| ERRORS:', errors.length, errors.slice(0, 4));
await browser.close();
process.exit(ok ? 0 : 1);
