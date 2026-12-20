// Гонка: поездка стартовала до таймера лавки (600мс) — лавка не должна заморозить поездку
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

// этаж7: выполняем задание, заходим в лифт, СРАЗУ едем (таймер лавки ещё висит)
await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {}; g.ui.hideAll(); g.state = 'playing';
  g.loadFloorInto(7, 4242);
  if (g.taskSystem.state === 'active') g.taskSystem.complete();
  g.player.position.set(0, 0, 0.5);
  // enter -> finishFloor на следующем кадре
  g.state = 'ui';
  for (let i = 0; i < 5; i++) g.updatePlaying(1 / 60);
  g.state = 'playing';
  // сразу кнопка панели — ДО срабатывания таймера лавки (600мс)
  g.elevator.callButton.userData.interact.interact(g.player, g);
});
// ждём срабатывания таймера лавки (600мс) в реальном времени
await page.waitForTimeout(1200);
const during = await page.evaluate(() => {
  const g = window.__game;
  return { travel: !!g.travel, state: g.state,
    shopVisible: document.getElementById('shop-screen')?.style.display === 'flex',
    pending: !!g._shopPending };
});
console.log('ВО ВРЕМЯ ПОЕЗДКИ (таймер лавки сработал):', JSON.stringify(during));

// доезжаем принудительными кадрами (headless ~1fps)
const after = await page.evaluate(() => {
  const g = window.__game;
  g.state = 'playing'; g.ui.hideAll();
  for (let i = 0; i < 1200 && g.travel; i++) g.updatePlaying(1 / 60);
  // даём открыться отложенной лавке (таймер уже прошёл — открытие по onArrival)
  return { travel: !!g.travel, floor: g.currentFloorNumber, state: g.state,
    shopVisible: document.getElementById('shop-screen')?.style.display === 'flex',
    pending: !!g._shopPending };
});
console.log('ПОСЛЕ ПРИБЫТИЯ:', JSON.stringify(after));

// закрываем лавку — играбельность восстановлена
await page.evaluate(() => {
  const g = window.__game;
  if (g._uiName === 'shop') g.closeShop();
  g.state = 'playing'; g.ui.hideAll();
  for (let i = 0; i < 30; i++) g.updatePlaying(1 / 60);
});
const final = await page.evaluate(() => ({ state: window.__game.state, floor: window.__game.currentFloorNumber }));
console.log('ПОСЛЕ ЗАКРЫТИЯ:', JSON.stringify(final));

// и пропуск этажа: панель при АКТИВНОМ задании
await page.evaluate(() => {
  const g = window.__game;
  g._shopPending = false;
  if (g._uiName === 'shop') g.closeShop();
  g.state = 'playing';
  g.loadFloorInto(8, 111);
  g.player.position.set(0, 0, 0.5);
  g.elevator.callButton.userData.interact.interact(g.player, g); // задание активно — пропуск
  g.state = 'playing';
  for (let i = 0; i < 1200 && g.travel; i++) g.updatePlaying(1 / 60);
  return null;
});
const skip = await page.evaluate(() => {
  const g = window.__game;
  return { floor: g.currentFloorNumber, task: g.taskSystem.spec?.kind, state: g.taskSystem.state, travel: !!g.travel };
});
console.log('ПРОПУСК ЭТАЖА АКТИВНЫМ ЗАДАНИЕМ:', JSON.stringify(skip));

console.log('--- ERRORS(' + errors.length + ') ---');
errors.forEach((e) => console.log(e));
await browser.close();
const ok = during.travel && during.state === 'playing' && !during.shopVisible
  && !after.travel && after.floor === 8 && after.shopVisible
  && final.state === 'playing' && skip.floor === 9 && errors.length === 0;
console.log(ok ? 'SHOP-RACE: ALL OK' : 'SHOP-RACE: FAILED');
process.exit(ok ? 0 : 1);
