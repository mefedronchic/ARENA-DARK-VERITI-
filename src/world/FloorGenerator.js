// Процедурная генерация этажей + уникальные этажи
import * as THREE from 'three';
import * as TX from '../gfx/Textures.js';
import { rng as mulberry } from '../config.js';
import { WorldBuilder, getMaterials } from './Builder.js';
import {
  CW, Z0, WALL_H, wallWithGaps, sideRoom, corridorLights, roomLight,
  furnishRoom, spawnWorldItem, wallSign,
} from './FloorGenCore.js';

const SPAWN = new THREE.Vector3(0, 0, 3.4);

// ============================================================
// Утилиты раскладки
// ============================================================
function placeDoor(b, { axis = 'z', fixed = 0, from = 0, to = 1 }) {
  if (axis === 'z') {
    return b.door({ x: fixed, z: from, rotY: -Math.PI / 2, width: to - from });
  }
  return b.door({ x: from, z: fixed, rotY: 0, width: to - from });
}

function shellFloor(b, x1, z1, x2, z2, { floorMat, ceiling = true } = {}) {
  b.floorPlate(x1, z1, x2, z2, { mat: floorMat });
  if (ceiling) b.ceilingPlate(x1, z1, x2, z2);
}

function styleFor(floor) {
  if (floor < 12) return 'residential';
  if (floor < 30) return 'office';
  if (floor < 50) return 'warehouse';
  if (floor < 72) return 'residential';
  if (floor < 90) return 'warehouse';
  return 'hospital';
}

function wallMatFor(style) {
  const m = getMaterials();
  if (style === 'office') return m.wallOffice;
  if (style === 'hospital') return m.wallPaint2;
  return m.wallPaint;
}

function maxZ(floor) {
  if (!floor.waypoints || !floor.waypoints.length) return 24;
  return Math.max(...floor.waypoints.map((w) => w.z));
}

// ============================================================
// Диспетчер
// ============================================================
export function generateFloor(floorNumber, seed, game) {
  const special = game?.specialKeyFor?.(floorNumber) || null;
  const rand = mulberry(seed);
  const b = new WorldBuilder();
  const floor = {
    number: floorNumber,
    special,
    builder: b,
    group: b.group,
    colliders: b.colliders,
    spawn: SPAWN.clone(),
    taskSpec: null,
    monsterSpecs: [],
    waypoints: [],
    flags: {},
    taskDone: false,
    powerOn: true,
    update: () => {},
    onPowerRestored: null,
    onValveClosed: null,
    cleanup: () => b.dispose(),
  };

  if (special) buildSpecial(special, floor, b, rand, game);
  else buildGeneric(floor, b, rand, game);
  return floor;
}

// ============================================================
// Обычный этаж
// ============================================================
function buildGeneric(floor, b, rand, game) {
  const n = floor.number;
  const style = styleFor(n);
  const wmat = wallMatFor(style);

  const roomCount = 3 + Math.floor(rand() * 3);
  const corridorLen = 16 + roomCount * 6 + rand() * 8;
  const zEnd = Z0 + corridorLen;

  shellFloor(b, -CW - 0.15, Z0 - 0.2, CW + 0.15, zEnd + 0.2);
  b.wall(-CW, zEnd, CW, zEnd, { h: WALL_H, mat: wmat });
  wallWithGaps(b, -CW - 0.2, Z0 - 0.2, CW + 0.2, Z0 - 0.2, [{ at: 0, w: 1.7 }], { mat: wmat });

  // ---- комнаты и проёмы ----
  const rooms = [];
  const gapsL = [], gapsR = [];
  for (let i = 0; i < roomCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const width = 5 + rand() * 2;
    const spacing = (corridorLen - 9) / Math.max(1, roomCount - 1);
    let rz = Z0 + 5.5 + i * spacing + (rand() - 0.5) * 1.5;
    rz = Math.max(Z0 + width / 2 + 1, Math.min(zEnd - width / 2 - 1.5, rz));
    const depth = 4.5 + rand() * 2;
    const r = { ...sideRoom(b, { side, z: rz, depth, width, wallMat: wmat }), side, z: rz, width };
    rooms.push(r);
    (side < 0 ? gapsL : gapsR).push({ at: rz, w: 1.4 });
    roomLight(b, r.cx, r.cz, { flicker: rand() > 0.3, intensity: 3.6 });
    furnishRoom(b, r, rand, style);
  }

  // стены коридора с проёмами (одним проходом на стену)
  wallWithGaps(b, -CW, Z0 - 0.2, -CW, zEnd + 0.2, gapsL, { mat: wmat });
  wallWithGaps(b, CW, Z0 - 0.2, CW, zEnd + 0.2, gapsR, { mat: wmat });
  for (const g of gapsL) placeDoor(b, { axis: 'z', fixed: -CW, from: g.at - g.w / 2, to: g.at + g.w / 2 });
  for (const g of gapsR) placeDoor(b, { axis: 'z', fixed: CW, from: g.at - g.w / 2, to: g.at + g.w / 2 });

  corridorLights(b, Z0, zEnd, 6.5, { flicker: rand() > 0.25, intensity: 4.2 });
  b.pipesAlongWall(0, -CW + 0.1, corridorLen, 0, 2);

  for (let i = 0; i < 3; i++) {
    b.rubble((rand() - 0.5) * 2, Z0 + 3 + rand() * (corridorLen - 5), 5, 1.0);
  }
  if (rand() > 0.4) b.poster(-CW + 0.12, 1.7, Z0 + 6 + rand() * 8, Math.PI / 2, 'ЭТАЖ ' + n, 'СЛЕДУЙТЕ ПО УКАЗАТЕЛЯМ');
  if (rand() > 0.5) b.poster(CW - 0.12, 1.7, Z0 + 10 + rand() * 8, -Math.PI / 2, 'НЕ ШУМИТЬ', 'ЭТО НЕ ПРОСЬБА');
  if (rand() > 0.45) b.wallPhone(-CW + 0.14, 1.5, zEnd - 2.5, Math.PI / 2, game);

  // ---- лут ----
  const lootTable = ['battery', 'battery', 'medkit', 'medkit', 'pills', 'candle', 'candle', 'radio', 'lockpick', 'keys', 'energy', 'crowbar', 'detector'];
  const itemCount = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < itemCount; i++) {
    const id = lootTable[Math.floor(rand() * lootTable.length)];
    const target = rooms.length && rand() > 0.3
      ? rooms[Math.floor(rand() * rooms.length)]
      : { cx: (rand() - 0.5) * 2, cz: Z0 + 4 + rand() * (corridorLen - 6) };
    spawnWorldItem(b, game, id, target.cx + (rand() - 0.5) * 1.5, target.cz + (rand() - 0.5) * 1.5, 0.3);
  }

  const noteMap = { 3: 'note1', 24: 'note2', 50: 'note3', 77: 'note4' };
  if (noteMap[n]) {
    const r = rooms[0] || { cx: 0, cz: zEnd - 3 };
    spawnWorldItem(b, game, noteMap[n], r.cx, r.cz, 0.3);
  }

  // ---- задание ----
  const roll = rand();
  if (n < 4 || roll < 0.4) {
    const id = rand() > 0.5 ? 'battery' : 'medkit';
    const r = rooms[rooms.length - 1] || { cx: 0, cz: zEnd - 3 };
    spawnWorldItem(b, game, id, r.cx + 0.4, r.cz + 0.4, 0.3);
    floor.taskSpec = {
      kind: 'find_item', itemId: id,
      title: 'ДОСТАВИТЬ ГРУЗ',
      desc: `Найдите предмет «${game.itemDefs[id].name}» на этаже и вернитесь в лифт.`,
    };
  } else if (roll < 0.75) {
    floor.taskSpec = {
      kind: 'interact_n', target: 'switch', count: 3,
      title: 'ПЕРЕКЛЮЧИТЕЛИ',
      desc: 'Найдите и переключите рубильники на этаже (3 шт.), затем вернитесь в лифт.',
    };
    for (let i = 0; i < 3; i++) {
      const z = Z0 + 6 + i * (corridorLen - 10) / 2;
      const side = i % 2 === 0 ? -1 : 1;
      addSwitch(b, side * CW - side * 0.14, 1.4, z, side > 0 ? -Math.PI / 2 : Math.PI / 2, b);
    }
  } else {
    floor.taskSpec = {
      kind: 'survive',
      title: 'ПРОДЕРЖАТЬСЯ',
      desc: 'Оставайтесь в живых до конца таймера. Избегайте существ. Вернитесь в лифт.',
    };
  }

  floor.monsterSpecs = pickMonsters(n, rand, rooms, zEnd);
  floor.waypoints = buildWaypoints(Z0, zEnd, rooms);
}

function addSwitch(b, x, y, z, rotY) {
  const m = getMaterials();
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  b.group.add(g);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.1), m.metalDark);
  box.position.y = y; g.add(box);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.06), new THREE.MeshStandardMaterial({ color: 0x6a2f26 }));
  lever.position.set(0, y, 0.08);
  lever.rotation.x = -0.5;
  g.add(lever);
  const state = { on: false };
  const api = {
    type: 'switch', targetKind: 'switch', state,
    getPrompt: () => (state.on ? '[E] Рубильник включён' : '[E] Переключить рубильник'),
    interact(player, game) {
      if (state.on) return;
      state.on = true;
      lever.rotation.x = 0.5;
      lever.material = new THREE.MeshStandardMaterial({ color: 0x4a6a34, emissive: 0x1a3a10, emissiveIntensity: 0.7 });
      game.audio.switchClack();
      game.onTargetInteract(api);
      const target = new THREE.Vector3(x, y, z);
      let best = null, bestD = Infinity;
      for (const L of b.lights) {
        const d = L.light.position.distanceTo(target);
        if (d < bestD) { bestD = d; best = L; }
      }
      if (best) { best.broken = false; best.base = best.origBase; best.enabled = true; }
    },
    update: () => {},
  };
  box.userData.interact = api;
  b.interactables.push(box);
  return api;
}

function pickMonsters(n, rand, rooms, zEnd) {
  const specs = [];
  if (n < 5) return specs;
  const pool = ['listener'];
  if (n >= 9) pool.push('crawler', 'observer');
  if (n >= 20) pool.push('crawler', 'listener', 'observer');
  if (n >= 40) pool.push('mask', 'crawler');
  const count = n < 15 ? 1 : n < 40 ? 1 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 2);
  for (let i = 0; i < count; i++) {
    const type = pool[Math.floor(rand() * pool.length)];
    const z = Z0 + 8 + rand() * Math.max(4, zEnd - Z0 - 12);
    const x = (rand() - 0.5) * 2.2;
    specs.push({ type, pos: new THREE.Vector3(x, 0, z) });
  }
  return specs;
}

function buildWaypoints(z0, zEnd, rooms) {
  const wps = [];
  for (let z = z0 + 3; z < zEnd; z += 5) wps.push(new THREE.Vector3(0, 0, z));
  for (const r of rooms) wps.push(new THREE.Vector3(r.cx, 0, r.cz));
  return wps;
}

// ============================================================
// Уникальные этажи
// ============================================================
function buildSpecial(key, floor, b, rand, game) {
  switch (key) {
    case 'tutorial': return buildTutorial(floor, b, rand, game);
    case 'silence': return buildSilence(floor, b, rand, game);
    case 'copies': return buildCopies(floor, b, rand, game);
    case 'mannequins': return buildMannequins(floor, b, rand, game);
    case 'infinity': return buildInfinity(floor, b, rand, game);
    case 'kindergarten': return buildKindergarten(floor, b, rand, game);
    case 'hospital': return buildHospital(floor, b, rand, game);
    case 'traitor': return buildTraitor(floor, b, rand, game);
    case 'darkness': return buildDarkness(floor, b, rand, game);
    case 'flood': return buildFlood(floor, b, rand, game);
    case 'home': return buildHome(floor, b, rand, game);
    case 'exit': return buildExit(floor, b, rand, game);
    default: return buildGeneric(floor, b, rand, game);
  }
}

// ---- Этаж 1: ЗНАКОМСТВО ----
function buildTutorial(floor, b, rand, game) {
  const zEnd = 18;
  shellFloor(b, -CW - 0.15, Z0 - 0.2, CW + 0.15, zEnd);
  b.wall(-CW, zEnd, CW, zEnd, { h: WALL_H });
  wallWithGaps(b, -CW - 0.2, Z0 - 0.2, CW + 0.2, Z0 - 0.2, [{ at: 0, w: 1.7 }]);

  const roomA = { ...sideRoom(b, { side: -1, z: 7, depth: 5, width: 6 }), side: -1 };
  const roomB = { ...sideRoom(b, { side: 1, z: 13, depth: 5, width: 6 }), side: 1 };

  wallWithGaps(b, -CW, Z0 - 0.2, -CW, zEnd, [{ at: 7, w: 1.4 }]);
  wallWithGaps(b, CW, Z0 - 0.2, CW, zEnd, [{ at: 13, w: 1.4 }]);
  placeDoor(b, { axis: 'z', fixed: -CW, from: 6.3, to: 7.7 });
  placeDoor(b, { axis: 'z', fixed: CW, from: 12.3, to: 13.7 });

  corridorLights(b, Z0, zEnd, 6, { broken: true, repairable: true, intensity: 4.5 });
  roomLight(b, roomA.cx, roomA.cz, { broken: true, repairable: true, intensity: 3.8 });
  roomLight(b, roomB.cx, roomB.cz, { broken: true, repairable: true, intensity: 3.8 });

  // щиток на внешней стене комнаты A (стена x = outerX, нормаль внутрь = +x)
  b.fuseBox(roomA.outerX + 0.14, 1.4, roomA.cz, Math.PI / 2, game);

  // предохранитель на столе в комнате B
  b.table(roomB.cx, roomB.cz, { w: 1.0, d: 0.7 });
  spawnWorldItem(b, game, 'fuse', roomB.cx, roomB.cz, 0.85);
  spawnWorldItem(b, game, 'flashlight', 0.6, Z0 + 3.5, 0.3);
  spawnWorldItem(b, game, 'battery', roomB.cx + 1, roomB.cz + 1, 0.3);

  b.poster(-CW + 0.12, 1.7, Z0 + 4, Math.PI / 2, 'ЭТАЖ 1', 'ЗНАКОМСТВО');
  wallSign(b, CW - 0.12, 1.9, Z0 + 9, -Math.PI / 2, 'ЩИТОК ←');

  floor.taskSpec = {
    kind: 'restore_power',
    title: 'ВОССТАНОВИТЬ ЭЛЕКТРИЧЕСТВО',
    desc: 'Найдите предохранитель на этаже и вставьте его в щиток. Затем вернитесь в лифт.',
  };
  floor.powerOn = false;
  floor.onPowerRestored = () => {
    b.restorePower();
    floor.powerOn = true;
    floor.taskDone = true;
  };
  floor.monsterSpecs = [];
  floor.waypoints = buildWaypoints(Z0, zEnd, [roomA, roomB]);
}

// ---- Этаж 7: ТИШИНА ----
function buildSilence(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  for (const L of b.lights) {
    if (rand() > 0.35) { L.broken = true; L.base = 0; L.enabled = false; L.light.intensity = 0; }
  }
  floor.taskSpec = {
    kind: 'interact_n', target: 'damper', count: 2,
    title: 'ГЛУШИТЕЛИ',
    desc: 'Существо реагирует на звук. Найдите и включите два глушителя. Бегать нельзя — вас услышат.',
  };
  for (let i = 0; i < 2; i++) {
    const z = Z0 + 8 + i * (zEnd - Z0 - 12);
    const side = i === 0 ? -1 : 1;
    addDamper(b, side * CW - side * 0.15, 1.4, z, side > 0 ? -Math.PI / 2 : Math.PI / 2, b);
  }
  floor.monsterSpecs = [{ type: 'listener', pos: new THREE.Vector3(0, 0, Z0 + 14) }];
  floor.flags.silence = true;
  b.poster(-CW + 0.12, 1.8, Z0 + 5, Math.PI / 2, 'НЕ ШУМИ', 'ОН СЛЫШИТ');
}

function addDamper(b, x, y, z, rotY) {
  const m = getMaterials();
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  b.group.add(g);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.14), m.metalDark);
  box.position.y = y; g.add(box);
  const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 10), new THREE.MeshStandardMaterial({ color: 0x2a2c24 }));
  fan.rotation.x = Math.PI / 2;
  fan.position.set(0, y, 0.09);
  g.add(fan);
  const state = { on: false };
  const api = {
    type: 'damper', targetKind: 'damper', state,
    getPrompt: () => (state.on ? '[E] Глушитель работает' : '[E] Включить глушитель'),
    interact(player, game) {
      if (state.on) return;
      state.on = true;
      game.audio.switchClack();
      game.audio.powerOn();
      game.onTargetInteract(api);
    },
    update: (dt) => { if (state.on) fan.rotation.y += dt * 6; },
  };
  box.userData.interact = api;
  b.interactables.push(box);
  b.dynamic.push({ update: api.update });
}

// ---- Этаж 13: КОПИИ ----
function buildCopies(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  floor.taskSpec = {
    kind: 'interact_n', target: 'mirror_spot', count: 3,
    title: 'ДВОЙНИКИ',
    desc: 'Копии повторяют ваши движения. Найдите и осмотрите три зеркальные метки, не попав в ловушку.',
  };
  for (let i = 0; i < 3; i++) {
    const z = Z0 + 6 + i * (zEnd - Z0 - 8) / 2;
    addMirrorSpot(b, (i % 2 === 0 ? -1 : 1) * (CW - 0.2), 1.3, z);
  }
  floor.monsterSpecs = [{ type: 'copier', pos: new THREE.Vector3(1, 0, Z0 + 12), opts: { mirror: true } }];
  floor.flags.copies = true;
  spawnWorldItem(b, game, 'crowbar', 0, Z0 + 4, 0.3);
}

function addMirrorSpot(b, x, y, z) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1a2424, metalness: 0.9, roughness: 0.1,
    emissive: 0x224444, emissiveIntensity: 0.35,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.0), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
  b.group.add(mesh);
  const state = { seen: false };
  const api = {
    type: 'mirror_spot', targetKind: 'mirror_spot', state,
    getPrompt: () => (state.seen ? '[E] Метка осмотрена' : '[E] Осмотреть зеркальную метку'),
    interact(player, game) {
      if (state.seen) return;
      state.seen = true;
      game.audio.glitch();
      game.postfx.pulseWarp(0.7);
      game.toast('В отражении мелькнула не твоя фигура.', 'warn');
      game.onTargetInteract(api);
    },
    update: () => {},
  };
  mesh.userData.interact = api;
  b.interactables.push(mesh);
}

// ---- Этаж 24: НЕ МОРГАЙ ----
function buildMannequins(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  floor.taskSpec = {
    kind: 'find_item', itemId: 'token',
    title: 'НЕ МОРГАЙ',
    desc: 'Манекены двигаются, только когда вы их не видите. Достигните дальней комнаты и заберите жетон.',
  };
  spawnWorldItem(b, game, 'token', (rand() - 0.5), zEnd - 3, 0.4);

  floor.monsterSpecs = [];
  const count = 4;
  for (let i = 0; i < count; i++) {
    const z = Z0 + 6 + i * (zEnd - Z0 - 9) / (count - 1);
    const x = (i % 2 === 0 ? -1 : 1) * (0.7 + rand() * 0.6);
    floor.monsterSpecs.push({ type: 'mannequin', pos: new THREE.Vector3(x, 0, z) });
  }
  floor.flags.mannequins = true;
  for (const L of b.lights) {
    if (rand() > 0.55) { L.broken = true; L.base = 0; L.enabled = false; L.light.intensity = 0; }
  }
}

// ---- Этаж 33: БЕСКОНЕЧНОСТЬ ----
function buildInfinity(floor, b, rand, game) {
  const OX = 12, OZ0 = 4, OZ1 = 26, IX = 8.6, IZ0 = 7.4, IZ1 = 22.6;

  // пол кольца + остров
  b.floorPlate(-OX - 0.1, OZ0 - 0.1, OX + 0.1, OZ1 + 0.1);
  const m = getMaterials();
  b.floorPlate(-IX, IZ0, IX, IZ1, { mat: m.floorDark });

  // тоннель от лифта
  shellFloor(b, -CW, Z0 - 0.2, CW, OZ0 + 0.05);
  wallWithGaps(b, -CW - 0.2, Z0 - 0.2, CW + 0.2, Z0 - 0.2, [{ at: 0, w: 1.7 }]);
  b.wall(-CW, Z0, -CW, OZ0, { h: WALL_H });
  b.wall(CW, Z0, CW, OZ0, { h: WALL_H });

  // внешний периметр с проёмом тоннеля
  wallWithGaps(b, -OX, OZ0, OX, OZ0, [{ at: 0, w: 2 * CW + 0.5 }]);
  b.wall(-OX, OZ1, OX, OZ1, { h: WALL_H });
  b.wall(-OX, OZ0, -OX, OZ1, { h: WALL_H });
  b.wall(OX, OZ0, OX, OZ1, { h: WALL_H });

  // внутренний периметр (остров)
  b.wall(-IX, IZ0, IX, IZ0, { h: WALL_H });
  b.wall(-IX, IZ1, IX, IZ1, { h: WALL_H });
  b.wall(-IX, IZ0, -IX, IZ1, { h: WALL_H });
  b.wall(IX, IZ0, IX, IZ1, { h: WALL_H });

  // потолки
  b.ceilingPlate(-CW, Z0, CW, OZ0);
  b.ceilingPlate(-OX, OZ0, OX, IZ0);
  b.ceilingPlate(-OX, IZ1, OX, OZ1);
  b.ceilingPlate(-OX, IZ0, -IX, IZ1);
  b.ceilingPlate(IX, IZ0, OX, IZ1);

  corridorLights(b, OZ0 + 1, OZ1 - 1, 5.5, { flicker: true, intensity: 4.0 });
  for (let z = IZ0 + 3; z < IZ1; z += 6) {
    b.fluorescent([IX - 1.3, WALL_H - 0.16, z], { flicker: true, intensity: 3.4 });
    b.fluorescent([-IX + 1.3, WALL_H - 0.16, z], { flicker: true, intensity: 3.4 });
  }

  // 4 фальшивые двери — одна аномальная («34»)
  const doorDefs = [
    { x: -IX + 2.0, z: IZ0 - 0.13, rotY: 0 },
    { x: IX - 3.2, z: IZ1 + 0.13, rotY: 0 },
    { x: -OX + 2.0, z: OZ1 - 0.13, rotY: 0 },
    { x: OX - 3.2, z: OZ0 + 0.13, rotY: 0 },
  ];
  const anomalyIdx = Math.floor(rand() * doorDefs.length);
  floor.flags.anomalyIdx = anomalyIdx;
  floor.taskSpec = {
    kind: 'anomaly', target: 'anomaly', count: 1,
    title: 'БЕСКОНЕЧНОСТЬ',
    desc: 'Коридор зациклен. Замечайте аномалию: одна из дверей «не такая». Найдите её.',
  };

  doorDefs.forEach((d, i) => {
    const isAnomaly = i === anomalyIdx;
    const label = isAnomaly ? '34' : '';
    const mat = isAnomaly
      ? new THREE.MeshStandardMaterial({ map: TX.rustyDoorTexture('34'), roughness: 0.7, metalness: 0.5, emissive: 0x331f0e, emissiveIntensity: 0.3 })
      : undefined;
    const door = b.door({ x: d.x, z: d.z, rotY: d.rotY, width: 1.3, mat, label });
    door.state.locked = true;
    door.getPrompt = () => (isAnomaly ? '[E] Осмотреть странную дверь' : '[E] Осмотреть дверь');
    door.interact = (player, g) => {
      if (isAnomaly) {
        if (door._found) { g.toast('Дверь «34» уже открыта для вас.', ''); return; }
        door._found = true;
        g.audio.glitch();
        g.postfx.pulseWarp(1.0);
        g.toast('Номер «34» не должен существовать. Аномалия найдена.', 'good');
        g.onTargetInteract({ targetKind: 'anomaly' });
      } else {
        g.audio.hitMetal();
        g.toast('За дверью — глухая стена. Не сегодня.', '');
      }
    };
  });

  floor.monsterSpecs = [{ type: 'observer', pos: new THREE.Vector3(0, 0, 15) }];
  floor.waypoints = [
    new THREE.Vector3(0, 0, OZ0 + 1.4), new THREE.Vector3(0, 0, OZ1 - 1.4),
    new THREE.Vector3(-IX - 1.3, 0, 15), new THREE.Vector3(IX + 1.3, 0, 15),
    new THREE.Vector3(-10, 0, 5.8), new THREE.Vector3(10, 0, 24.2),
    new THREE.Vector3(0, 0, 15),
  ];
}

// ---- Этаж 39: ДЕТСКИЙ САД ----
function buildKindergarten(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  floor.taskSpec = {
    kind: 'interact_n', target: 'toy_block', count: 3,
    title: 'БОЛЬШИЕ ИГРУШКИ',
    desc: 'Вы стали маленьким. Найдите и подберите три огромных кубика, пока игрушки не нашли вас.',
  };
  for (let i = 0; i < 3; i++) {
    const z = Z0 + 6 + i * (zEnd - Z0 - 10) / 2;
    addGiantToy(b, (i % 2 ? 1 : -1) * (0.6 + rand()), z, rand);
  }
  floor.monsterSpecs = [
    { type: 'toy', pos: new THREE.Vector3(1.2, 0, Z0 + 10) },
    { type: 'toy', pos: new THREE.Vector3(-1.2, 0, zEnd - 5) },
  ];
  floor.flags.shrunk = true;
  for (const L of b.lights) { L.color = 0xffe0b0; L.light.color.setHex(0xffe0b0); }
}

function addGiantToy(b, x, z, rand) {
  const colors = [0x9a4a3a, 0x4a6a9a, 0x9a8a3a];
  const mat = new THREE.MeshStandardMaterial({ color: colors[Math.floor(rand() * 3)], roughness: 0.8 });
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  b.group.add(g);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), mat);
  cube.position.y = 0.55;
  cube.rotation.y = rand() * 1.2;
  cube.castShadow = true;
  g.add(cube);
  const letter = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.6),
    new THREE.MeshBasicMaterial({ color: 0xf0e6c0, transparent: true, opacity: 0.85 }),
  );
  letter.position.set(0, 0.55, 0.56);
  g.add(letter);
  const collider = b.addCollider(x, 0.55, z, 1.2, 1.1, 1.2, 0);

  const state = { taken: false };
  const api = {
    type: 'toy_block', targetKind: 'toy_block', state,
    getPrompt: () => (state.taken ? '[E] Кубик взят' : '[E] Поднять огромный кубик'),
    interact(player, g2) {
      if (state.taken) return;
      state.taken = true;
      g2.audio.pickup();
      g2.audio.coin();
      g2.toast('Кубик исчез в руке. Игрушки заметили.', 'good');
      g2.onTargetInteract(api);
      cube.visible = false; letter.visible = false;
      b.removeCollider(collider);
    },
    update: () => {},
  };
  cube.userData.interact = api;
  b.interactables.push(cube);
}

// ---- Этаж 50: БОЛЬНИЦА ----
function buildHospital(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  floor.taskSpec = {
    kind: 'find_item', itemId: 'medkit',
    title: 'ИСТОРИЯ БОЛЕЗНИ',
    desc: 'Найдите аптечку в дальней палате. Существо в медицинской маске не любит свидетелей.',
  };
  spawnWorldItem(b, game, 'medkit', (rand() - 0.5) * 2, zEnd - 4, 0.5);
  floor.monsterSpecs = [{ type: 'mask', pos: new THREE.Vector3(0, 0, zEnd - 8) }];
  floor.flags.hospital = true;
  for (const L of b.lights) { L.base *= 0.75; L.light.distance *= 0.85; }
}

// ---- Этаж 66: ПРЕДАТЕЛЬ ----
function buildTraitor(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  floor.taskSpec = {
    kind: 'kill',
    title: 'ПРЕДАТЕЛЬ',
    desc: 'Враг маскируется под вас. Найдите двойника и уничтожьте его ломом (ЛКМ). Вернитесь в лифт.',
  };
  floor.monsterSpecs = [{ type: 'copier', pos: new THREE.Vector3(0.8, 0, zEnd - 6), opts: { aggressive: true, copyDelay: 0.4 } }];
  spawnWorldItem(b, game, 'crowbar', 0.5, Z0 + 5, 0.3);
  floor.flags.traitor = true;
  for (const L of b.lights) {
    if (rand() > 0.5) { L.broken = true; L.base = 0; L.enabled = false; L.light.intensity = 0; }
  }
}

// ---- Этаж 77: ТЕМНОТА ----
function buildDarkness(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  floor.taskSpec = {
    kind: 'interact_n', target: 'breaker', count: 2,
    title: 'АВАРИЙНОЕ ОСВЕЩЕНИЕ',
    desc: 'Электричества нет. Фонарик — единственный свет. Найдите два аварийных рубильника.',
  };
  for (const L of b.lights) {
    L.broken = true; L.base = 0; L.enabled = false; L.light.intensity = 0;
  }
  for (let i = 0; i < 2; i++) {
    const z = Z0 + 9 + i * (zEnd - Z0 - 14);
    const side = i === 0 ? -1 : 1;
    addBreaker(b, side * CW - side * 0.15, 1.5, z, side > 0 ? -Math.PI / 2 : Math.PI / 2, b);
  }
  spawnWorldItem(b, game, 'battery', 0.8, Z0 + 6, 0.3);
  spawnWorldItem(b, game, 'battery', -0.8, zEnd - 6, 0.3);
  floor.monsterSpecs = [{ type: 'crawler', pos: new THREE.Vector3(0, 0, zEnd - 10) }];
  floor.flags.pureDark = true;
}

function addBreaker(b, x, y, z, rotY, builder) {
  const m = getMaterials();
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  b.group.add(g);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.14), m.metalDark);
  box.position.y = y; g.add(box);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.08), new THREE.MeshStandardMaterial({ color: 0x5a5240 }));
  lever.position.set(0, y, 0.1);
  g.add(lever);
  const glow = new THREE.PointLight(0xff3020, 0.8, 3, 2);
  glow.position.set(0, y + 0.3, 0.3);
  g.add(glow);
  const state = { on: false };
  const api = {
    type: 'breaker', targetKind: 'breaker', state,
    getPrompt: () => (state.on ? '[E] Рубильник включён' : '[E] Включить аварийный рубильник'),
    interact(player, game) {
      if (state.on) return;
      state.on = true;
      lever.material = new THREE.MeshStandardMaterial({ color: 0x4a6a34, emissive: 0x1a3a10, emissiveIntensity: 0.8 });
      glow.color.setHex(0x40ff70); glow.intensity = 1.4;
      game.audio.powerOn();
      game.onTargetInteract(api);
      let lit = 0;
      for (const L of builder.lights) {
        if (L.broken && lit < 3) {
          L.broken = false; L.base = L.origBase * 0.7; L.enabled = true; lit++;
        }
      }
    },
    update: () => {},
  };
  box.userData.interact = api;
  b.interactables.push(box);
}

// ---- Этаж 88: ЗАТЛОПЛЕНИЕ ----
function buildFlood(floor, b, rand, game) {
  buildGeneric(floor, b, rand, game);
  const zEnd = maxZ(floor);
  floor.taskSpec = {
    kind: 'interact_n', target: 'valve', count: 3,
    title: 'ЗАТЛОПЛЕНИЕ',
    desc: 'Помещения заполняются водой. Перекройте три вентиля, пока вода не поднялась выше пояса.',
  };

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2a3d33, transparent: true, opacity: 0.7, roughness: 0.15, metalness: 0.4,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.4;
  b.group.add(water);
  floor.water = water;
  floor.waterLevel = -1.4;
  floor.flags.flood = true;
  floor.valvesClosed = 0;

  for (let i = 0; i < 3; i++) {
    const z = Z0 + 6 + i * (zEnd - Z0 - 9) / 2;
    const side = i === 1 ? 1 : -1;
    b.valve(side * CW - side * 0.16, 1.1, z, side > 0 ? -Math.PI / 2 : Math.PI / 2, i, game);
  }

  floor.monsterSpecs = [{ type: 'listener', pos: new THREE.Vector3(0, 0, zEnd - 6) }];

  floor.onValveClosed = () => {
    floor.valvesClosed++;
    if (floor.valvesClosed >= 3) {
      floor.taskDone = true;
      floor.floodStopped = true;
      game.toast('Вода уходит. Этаж спасён.', 'good');
    }
  };

  floor.update = (dt, ctx) => {
    if (!floor.floodStopped) {
      floor.waterLevel = Math.min(0.7, floor.waterLevel + dt * 0.014);
      water.position.y = floor.waterLevel;
      if (ctx?.player && floor.waterLevel > -0.4) ctx.player.floodSlow = true;
      else if (ctx?.player) ctx.player.floodSlow = false;
    } else {
      floor.waterLevel = Math.max(-1.4, floor.waterLevel - dt * 0.3);
      water.position.y = floor.waterLevel;
      if (floor.waterLevel <= -1.39) water.visible = false;
      if (ctx?.player) ctx.player.floodSlow = false;
    }
  };
}

// ---- Этаж 99: ДОМ ----
function buildHome(floor, b, rand, game) {
  const m = getMaterials();
  const wmat = m.wallOffice;
  const zEnd = 20;
  shellFloor(b, -CW - 0.15, Z0 - 0.2, CW + 0.15, zEnd, { floorMat: m.floor });
  b.wall(-CW, zEnd, CW, zEnd, { h: WALL_H, mat: wmat });
  wallWithGaps(b, -CW - 0.2, Z0 - 0.2, CW + 0.2, Z0 - 0.2, [{ at: 0, w: 1.7 }], { mat: wmat });

  const defs = [
    { side: -1, z: 5.5, depth: 4.5, width: 5 },
    { side: 1, z: 5.5, depth: 4.5, width: 5 },
    { side: -1, z: 13, depth: 5, width: 6 },
    { side: 1, z: 13, depth: 5, width: 6 },
  ];
  wallWithGaps(b, -CW, Z0 - 0.2, -CW, zEnd, [{ at: 5.5, w: 1.3 }, { at: 13, w: 1.3 }], { mat: wmat });
  wallWithGaps(b, CW, Z0 - 0.2, CW, zEnd, [{ at: 5.5, w: 1.3 }, { at: 13, w: 1.3 }], { mat: wmat });
  for (const d of defs) {
    placeDoor(b, { axis: 'z', fixed: d.side * CW, from: d.z - 0.65, to: d.z + 0.65 });
  }

  const rooms = defs.map((d) => {
    const r = { ...sideRoom(b, { ...d, wallMat: wmat }), side: d.side };
    roomLight(b, r.cx, r.cz, { color: 0xffc98a, intensity: 5.5, flicker: false });
    furnishRoom(b, r, rand, 'residential');
    return r;
  });

  for (let z = Z0 + 3; z < zEnd; z += 5) {
    b.fluorescent([0, WALL_H - 0.16, z], { color: 0xffd9a0, intensity: 4.6, flicker: false });
  }

  floor.taskSpec = {
    kind: 'interact_n', target: 'home_object', count: 4,
    title: 'ДОМ',
    desc: 'Всё выглядит безопасно. Проверьте четыре вещи: телевизор, портрет, телефон и люстру.',
  };

  // телевизор
  const tv = new THREE.Group();
  tv.position.set(rooms[0].cx, 0, rooms[0].cz);
  b.group.add(tv);
  const tvBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.5), m.wood);
  tvBody.position.y = 0.6; tv.add(tvBody);
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x7788aa });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.55), screenMat);
  screen.position.set(0, 0.62, 0.26);
  tv.add(screen);
  const tvLight = new THREE.PointLight(0x8899cc, 2.2, 5, 2);
  tvLight.position.set(0, 0.8, 0.7);
  tv.add(tvLight);
  addHomeTarget(b, tvBody, floor, 'Телевизор показывает ваш подъезд', () => {
    screenMat.color.setHex(0x111111);
    tvLight.intensity = 0;
  });

  // портрет
  const portrait = b.poster(rooms[1].cx, 1.6, rooms[1].z1 + 0.14, 0, 'ПОРТРЕТ', 'СЕМЬЯ');
  addHomeTarget(b, portrait, floor, 'На портрете появились лишние лица', () => {
    portrait.material = new THREE.MeshStandardMaterial({ color: 0x1a150e, roughness: 1 });
  });

  // телефон
  b.wallPhone(-CW + 0.14, 1.4, 9, Math.PI / 2, game);
  const phoneMesh = b.interactables[b.interactables.length - 1];
  const phoneApi = phoneMesh?.userData?.interact;
  if (phoneApi) {
    const orig = phoneApi.interact;
    phoneApi.targetKind = 'home_object';
    phoneApi.type = 'home_object';
    phoneApi.interact = (p, g) => {
      orig(p, g);
      g.onTargetInteract(phoneApi);
      g.toast('В трубке шум... и чьё-то дыхание.', 'warn');
    };
  }

  // люстра
  const lustre = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xf0e0b0, emissive: 0xffd9a0, emissiveIntensity: 1.2 }),
  );
  lustre.position.set(0, WALL_H - 0.3, 10);
  b.group.add(lustre);
  const lustreLight = new THREE.PointLight(0xffd9a0, 4, 8, 2);
  lustreLight.position.set(0, WALL_H - 0.5, 10);
  b.group.add(lustreLight);
  addHomeTarget(b, lustre, floor, 'Люстра гаснет одна за другой', () => {
    lustre.material.emissiveIntensity = 0;
    lustreLight.intensity = 0;
  });

  floor.flags.home = true;
  floor.flags.homeCount = 0;
  floor.monsterSpecs = [];

  spawnWorldItem(b, game, 'note5', rooms[3].cx, rooms[3].cz, 0.4);
  spawnWorldItem(b, game, 'pills', rooms[2].cx, rooms[2].cz, 0.4);

  floor.waypoints = buildWaypoints(Z0, zEnd, rooms);

  floor.update = (dt) => {
    if ((floor.flags.homeCount || 0) >= 2) {
      const t = performance.now() * 0.002;
      for (const L of b.lights) {
        if (L.base > 0) L.light.intensity = L.base * (0.55 + 0.45 * Math.sin(t + L.seed));
      }
    }
  };
}

function addHomeTarget(b, mesh, floor, toast, onDone) {
  const state = { done: false };
  const api = {
    type: 'home_object', targetKind: 'home_object', state,
    getPrompt: () => (state.done ? '[E] ...' : '[E] Осмотреть'),
    interact(player, g) {
      if (state.done) return;
      state.done = true;
      onDone?.();
      g.audio.glitch();
      g.toast(toast, 'warn');
      g.postfx.pulseWarp(0.5);
      g.onTargetInteract(api);
      floor.flags.homeCount = (floor.flags.homeCount || 0) + 1;
      if (floor.flags.homeCount >= 4) {
        g.toast('Дом улыбнулся. Пора уходить.', 'warn');
        floor.taskDone = true;
        // появляется манекен-страж
        g.spawnMonsterSpecs([{ type: 'mannequin', pos: new THREE.Vector3(0, 0, 16) }]);
      }
    },
    update: () => {},
  };
  mesh.userData.interact = api;
  b.interactables.push(mesh);
}

// ---- Этаж 100: ВЫХОД ----
function buildExit(floor, b, rand, game) {
  const m = getMaterials();
  const zEnd = 26;
  shellFloor(b, -4.5, Z0 - 0.2, 4.5, zEnd, { floorMat: m.concrete });
  b.wall(-4.5, zEnd, 4.5, zEnd, { h: WALL_H, mat: m.wallPaint });
  wallWithGaps(b, -4.7, Z0 - 0.2, 4.7, Z0 - 0.2, [{ at: 0, w: 1.7 }], { mat: m.wallPaint });
  b.wall(-4.5, Z0, -4.5, zEnd, { h: WALL_H, mat: m.wallPaint });
  b.wall(4.5, Z0, 4.5, zEnd, { h: WALL_H, mat: m.wallPaint });

  for (let z = Z0 + 3; z < zEnd; z += 5.5) {
    b.fluorescent([0, WALL_H - 0.16, z], { color: 0xcfd8ff, intensity: 5.2, flicker: false });
  }

  const doors = [
    { x: -2.6, label: 'ВЫЙТИ', key: 'good' },
    { x: 0, label: 'ОСТАТЬСЯ', key: 'bad' },
    { x: 2.6, label: 'ПОНЯТЬ', key: 'secret' },
  ];
  floor.exitDoors = [];
  for (const d of doors) {
    const tex = TX.signTexture(d.label, 256, 96, '#2a2e26', '#d8c96a');
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.6 });
    const door = b.door({ x: d.x - 0.65, z: zEnd - 0.14, rotY: 0, width: 1.3, mat, label: d.label });
    door.state.locked = true;
    door.getPrompt = () => `[E] Дверь «${d.label}»`;
    door.interact = (player, g) => g.triggerEnding(d.key);
    floor.exitDoors.push({ ...d, door });
  }

  floor.taskSpec = {
    kind: 'exit',
    title: 'ВЫХОД',
    desc: 'Сотый этаж. Три двери. Выберите, чем закончится ваша история.',
  };
  floor.monsterSpecs = [];
  floor.waypoints = [new THREE.Vector3(0, 0, 12), new THREE.Vector3(0, 0, 20)];

  spawnWorldItem(b, game, 'emergency', 3.5, 8, 0.3);
  b.poster(-4.4, 1.8, 12, Math.PI / 2, '100', 'ВЫХОД');
  b.poster(4.4, 1.8, 16, -Math.PI / 2, 'СПАСИБО', 'ЧТО ЕЗДИЛИ С НАМИ');
}
