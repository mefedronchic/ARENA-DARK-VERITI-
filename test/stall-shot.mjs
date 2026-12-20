// Визуал застревания: вид из кабины на люк + вид с крыши
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';

const execPath = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('dialog', (d) => d.accept());
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelectorAll('.menu-btn')].find((x) => x.textContent.includes('Новая игра')).click());
await page.waitForTimeout(1800);

const info = await page.evaluate(() => {
  const g = window.__game;
  g.input.onLockChange = () => {};
  g.ui.hideAll();
  const dt = 1 / 60;
  g._stallChance = 1;
  g.startTravel();
  for (let i = 0; i < 700 && !(g.travel && g.travel.stalled); i++) {
    g.state = 'playing';
    g.updatePlaying(dt);
  }
  // смотрим в потолок (pitch > 0 = вверх)
  g.player.pitch = 1.35;
  g.player.position.set(0, 0, 0.2);
  for (let i = 0; i < 5; i++) g.updatePlaying(dt);
  const api = g.raycastInteract();
  const plate = g.elevator.hatchPlate;
  return {
    stalled: !!(g.travel && g.travel.stalled),
    sceneVisible: g._stallScene.visible,
    plateVisible: plate.visible,
    platePos: plate.position.toArray().map((n) => +n.toFixed(2)),
    rayApi: api ? api.type : null,
    prompt: api && api.getPrompt ? api.getPrompt() : null,
  };
});
console.log('INSIDE:', JSON.stringify(info, null, 1));
await page.screenshot({ path: 'test/stall-inside2.png' });

// наверху
await page.evaluate(() => {
  const g = window.__game;
  g.elevator.interactables.find((m) => m.userData.interact?.type === 'hatch-in').userData.interact.interact(g.player, g);
  for (let i = 0; i < 30; i++) g.updatePlaying(1 / 60);
  g.player.pitch = -0.5; // смотрим вниз на люк/мотор
  for (let i = 0; i < 5; i++) g.updatePlaying(1 / 60);
});
await page.screenshot({ path: 'test/stall-roof2.png' });

const roof = await page.evaluate(() => {
  const g = window.__game;
  const api = g.raycastInteract();
  return { onRoof: g._onRoof, y: +g.player.position.y.toFixed(2), rayApi: api ? api.type : null };
});
console.log('ROOF:', JSON.stringify(roof));
await browser.close();
