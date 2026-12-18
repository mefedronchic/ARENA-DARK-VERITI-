// Смоук-тест: запускает игру в headless-chromium, собирает ошибки консоли
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';

const errors = [];
const logs = [];

const execPath = await chromium.executablePath();

const browser = await pw.launch({
  executablePath: execPath,
  headless: true,
  env: {
    ...process.env,
    LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader',
    VK_ICD_FILENAMES: '/tmp/swiftshader/vk_swiftshader_icd.json',
  },
  args: [
    ...chromium.args,
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
    '--disable-dev-shm-usage',
  ],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (msg) => {
  const t = msg.type();
  const text = msg.text();
  if (t === 'error' || t === 'warning') logs.push(`[${t}] ${text}`);
  if (t === 'error') errors.push(text);
});
page.on('pageerror', (err) => errors.push('PAGEERROR: ' + err.message + '\n' + (err.stack || '')));

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(2500);

// главное меню должно быть видно
const menuVisible = await page.evaluate(() => {
  const m = document.getElementById('main-menu');
  return m && getComputedStyle(m).display !== 'none';
});
console.log('MENU_VISIBLE:', menuVisible);

await page.screenshot({ path: 'test/shot-menu.png' });

// жмём «Новая игра»
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.menu-btn')];
  const b = btns.find((x) => x.textContent.includes('Новая игра'));
  b.click();
});
await page.waitForTimeout(3000);
await page.screenshot({ path: 'test/shot-game.png' });

const state1 = await page.evaluate(() => {
  const g = window.__game;
  return {
    state: g.state,
    floor: g.currentFloorNumber,
    hasFloor: !!g.currentFloor,
    monsters: g.monsters.length,
    task: g.taskSystem.spec?.kind,
    playerPos: g.player.position.toArray().map((v) => +v.toFixed(2)),
    colliders: g.getActiveColliders().length,
    interactables: g.currentFloor ? g.currentFloor.builder.interactables.length : 0,
    hudVisible: !document.getElementById('hud').classList.contains('hidden'),
  };
});
console.log('STATE_AFTER_NEWGAME:', JSON.stringify(state1, null, 2));

// в headless pointer lock недоступен — отключаем автопаузу по unlock и снимаем паузу
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  if (g.state === 'paused') g.resume();
  g.state = 'playing';
});
await page.waitForTimeout(400);
await page.keyboard.down('KeyW');
await page.waitForTimeout(1200);
await page.keyboard.up('KeyW');
await page.keyboard.press('KeyF');   // фонарик
await page.keyboard.press('Tab');    // инвентарь
await page.waitForTimeout(600);
await page.screenshot({ path: 'test/shot-inventory.png' });
await page.keyboard.press('Tab');    // закрыть
await page.waitForTimeout(300);

const state2 = await page.evaluate(() => {
  const g = window.__game;
  return {
    state: g.state,
    playerPos: g.player.position.toArray().map((v) => +v.toFixed(2)),
    flashlight: g.flashlight.on,
    battery: +g.player.battery.toFixed(1),
  };
});
console.log('STATE_AFTER_INPUT:', JSON.stringify(state2, null, 2));

// поездка: вызываем startTravel напрямую (E по панели требует прицела)
await page.evaluate(() => { window.__game.startTravel(); });
try {
  await page.waitForFunction(() => !window.__game.travel, { timeout: 25000 });
} catch { /* проверим состояние ниже */ }
await page.waitForTimeout(1500);
await page.screenshot({ path: 'test/shot-floor.png' });

const state3 = await page.evaluate(() => {
  const g = window.__game;
  return {
    state: g.state,
    floor: g.currentFloorNumber,
    travel: !!g.travel,
    doorsOpen: g.elevator.doorsOpen,
    task: g.taskSystem.spec?.kind,
    taskState: g.taskSystem.state,
    monsters: g.monsters.length,
    timeLeft: Math.round(g.taskSystem.timeLeft),
  };
});
console.log('STATE_AFTER_TRAVEL:', JSON.stringify(state3, null, 2));

// проверка коллизий и прохода через двери: изолированный прогон (state=ui)
const colTest = await page.evaluate(() => {
  const g = window.__game;
  g.state = 'ui';
  g.input.keys.clear();
  const dt = 1 / 60;
  const step = (n) => { for (let i = 0; i < n; i++) g.updatePlaying(dt); };

  // 1) выход из лифта через открытые двери (назад, т.к. yaw=0 смотрит в -z)
  g.player.yaw = 0; g.player.pitch = 0;
  g.player.velocity.set(0, 0, 0);
  g.player.position.set(0, 0, 0.5);
  g.input.keys.add('KeyS');
  step(400);
  g.input.keys.delete('KeyS');
  const zOut = +g.player.position.z.toFixed(3);

  // 2) влево к стене коридора
  g.player.velocity.set(0, 0, 0);
  g.player.position.set(-1.0, 0, 6);
  g.player.yaw = 0;
  g.input.keys.add('KeyA');
  step(240);
  g.input.keys.delete('KeyA');
  const xLeft = +g.player.position.x.toFixed(3);

  // 3) вправо к противоположной стене
  g.player.velocity.set(0, 0, 0);
  g.input.keys.add('KeyD');
  step(300);
  g.input.keys.delete('KeyD');
  const xRight = +g.player.position.x.toFixed(3);

  // 4) вперёд к торцевой стене этажа
  g.player.velocity.set(0, 0, 0);
  g.player.position.set(0, 0, 8);
  g.input.keys.add('KeyW');
  step(900);
  g.input.keys.delete('KeyW');
  const zFar = +g.player.position.z.toFixed(3);

  g.input.keys.clear();
  g.state = 'playing';
  return {
    zOut, xLeft, xRight, zFar,
    exitOk: zOut > 3,
    leftOk: xLeft > -1.45 && xLeft < -1.0,
    rightOk: xRight < 1.45 && xRight > 1.0,
    farOk: zFar < 30,
    travelDone: !g.travel,
    floor: g.currentFloorNumber,
  };
});
console.log('COLLISION_TEST:', JSON.stringify(colTest, null, 2));

// сохранение / продолжение
const saveOk = await page.evaluate(() => {
  window.__game.saveGame();
  return window.__game.saveExists();
});
console.log('SAVE_OK:', saveOk);

await page.screenshot({ path: 'test/shot-final.png' });

console.log('--- ERRORS (' + errors.length + ') ---');
errors.slice(0, 20).forEach((e) => console.log(e));
console.log('--- WARN/ERR LOGS (' + logs.length + ') ---');
logs.slice(0, 15).forEach((l) => console.log(l));

await browser.close();
process.exit(errors.length ? 1 : 0);
