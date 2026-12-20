// Сенсорное управление: активация, джойстик, кнопки, обзор, пауза
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';

const errors = [];
const execPath = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: execPath, headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2/lib:/tmp/swiftshader' },
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true });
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
  const out = {};

  // --- включение через настройку ---
  g.settings.set('touchControls', 'on');
  g.touch.update();
  out.active = g.touch.active === true;
  out.touchMode = g.input.touchMode === true;
  out.bodyClass = document.body.classList.contains('touch-mode');
  out.shown = g.touch.root.classList.contains('enabled');

  const mkTouch = (id, x, y, target) => new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y });
  const fire = (type, touches, target) => {
    target.dispatchEvent(new TouchEvent(type, {
      touches: type === 'touchend' || type === 'touchcancel' ? [] : touches,
      targetTouches: type === 'touchend' || type === 'touchcancel' ? [] : touches,
      changedTouches: touches,
      bubbles: true, cancelable: true,
    }));
  };

  // --- обзор: тянем пальцем по зоне ---
  const look = g.touch.elLook;
  fire('touchstart', [mkTouch(1, 500, 200, look)], look);
  fire('touchmove', [mkTouch(1, 560, 230, look)], look);
  out.lookDX = g.input.mouseDX;
  out.lookDY = g.input.mouseDY;
  fire('touchend', [mkTouch(1, 560, 230, look)], look);
  g.input.mouseDX = 0; g.input.mouseDY = 0;

  // --- джойстик: вперёд ---
  const joy = g.touch.elJoy;
  const jr = joy.getBoundingClientRect();
  const cx = jr.left + jr.width / 2, cy = jr.top + jr.height / 2;
  fire('touchstart', [mkTouch(2, cx, cy, joy)], joy);
  fire('touchmove', [mkTouch(2, cx, cy - 60, joy)], joy);
  out.joyForward = g.input.isDown('KeyW');
  fire('touchend', [mkTouch(2, cx, cy - 60, joy)], joy);
  out.joyReleased = !g.input.isDown('KeyW');

  // --- кнопка E: нажата→есть pressed, отпущена→нет ---
  const btnE = g.touch.root.querySelector('.t-btn[data-code="KeyE"]');
  fire('touchstart', [mkTouch(3, 10, 10, btnE)], btnE);
  out.eDown = g.input.isDown('KeyE') && g.input.wasPressed('KeyE');
  fire('touchend', [mkTouch(3, 10, 10, btnE)], btnE);
  out.eUp = !g.input.isDown('KeyE');

  // --- кнопка УДАР (мышь 0) ---
  const btnHit = g.touch.root.querySelector('.t-btn[data-mouse]');
  fire('touchstart', [mkTouch(4, 10, 10, btnHit)], btnHit);
  out.hitDown = g.input.mouseWasPressed(0);
  fire('touchend', [mkTouch(4, 10, 10, btnHit)], btnHit);
  out.hitUp = !g.input.mouseDown(0);

  // --- тумблер БЕГ ---
  const btnRun = g.touch.root.querySelector('.t-run');
  fire('touchstart', [mkTouch(5, 10, 10, btnRun)], btnRun);
  out.runOn = g.input.isDown('ShiftLeft');
  fire('touchend', [mkTouch(5, 10, 10, btnRun)], btnRun);
  out.runStillOn = g.input.isDown('ShiftLeft'); // тумблер
  fire('touchstart', [mkTouch(6, 10, 10, btnRun)], btnRun);
  out.runOff = !g.input.isDown('ShiftLeft');

  // --- пауза кнопкой ---
  const pauseBtn = g.touch.root.querySelector('.t-pause');
  fire('touchstart', [mkTouch(7, 10, 10, pauseBtn)], pauseBtn);
  out.paused = g.state === 'paused';
  g.touch.update();
  out.hiddenOnPause = !g.touch.root.classList.contains('enabled');
  out.keysCleared = !g.input.isDown('ShiftLeft');
  g.resume();
  g.touch.update();
  out.backToGame = g.state === 'playing' && g.touch.root.classList.contains('enabled');

  // --- pointer lock не запрашивается в тач-режиме ---
  g.input.requestLock();
  out.noLock = document.pointerLockElement == null;

  // --- выключение ---
  g.settings.set('touchControls', 'off');
  g.touch.update();
  out.deactivated = g.touch.active === false && g.input.touchMode === false;

  return out;
});

console.log('TOUCH:', JSON.stringify(r, null, 1));
// включаем обратно для скриншота
await page.evaluate(() => {
  const g = window.__game;
  g.settings.set('touchControls', 'on');
  g.touch.update();
  for (let i = 0; i < 3; i++) g.updatePlaying(1 / 60);
});
await page.screenshot({ path: 'test/touch-on.png' });

const ok = r.active && r.touchMode && r.bodyClass && r.shown &&
  r.lookDX > 30 && r.lookDY > 20 &&
  r.joyForward && r.joyReleased &&
  r.eDown && r.eUp && r.hitDown && r.hitUp &&
  r.runOn && r.runStillOn && r.runOff &&
  r.paused && r.hiddenOnPause && r.keysCleared && r.backToGame &&
  r.noLock && r.deactivated && !errors.length;
console.log(ok ? 'TOUCH-TEST: ALL OK' : 'TOUCH-TEST: FAIL', '| ERRORS:', errors.length, errors.slice(0, 4));
await browser.close();
process.exit(ok ? 0 : 1);
