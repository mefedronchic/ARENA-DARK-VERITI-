// Строитель мира: меши, коллизии, свет, мебель, интерактив
import * as THREE from 'three';
import * as TX from '../gfx/Textures.js';

const M = {}; // кэш материалов

export function getMaterials() {
  if (M.ready) return M;
  M.wallPaint = new THREE.MeshStandardMaterial({ map: TX.wallPaintTexture(90), roughness: 0.95 });
  M.wallPaint2 = new THREE.MeshStandardMaterial({ map: TX.wallPaintTexture(60), roughness: 0.95 });
  M.wallOffice = new THREE.MeshStandardMaterial({ map: TX.wallpaperTexture(), roughness: 0.92 });
  M.floor = new THREE.MeshStandardMaterial({ map: TX.floorTileTexture(), roughness: 0.9 });
  M.floorDark = new THREE.MeshStandardMaterial({ map: TX.floorTileTexture(true), roughness: 0.95 });
  M.concrete = new THREE.MeshStandardMaterial({ map: TX.concreteFloorTexture(), roughness: 0.97 });
  M.ceiling = new THREE.MeshStandardMaterial({ map: TX.ceilingTexture(), roughness: 1 });
  M.door = new THREE.MeshStandardMaterial({ map: TX.rustyDoorTexture(), roughness: 0.8, metalness: 0.55 });
  M.doorNum = (n) => new THREE.MeshStandardMaterial({ map: TX.rustyDoorTexture(String(n)), roughness: 0.8, metalness: 0.5 });
  M.wood = new THREE.MeshStandardMaterial({ map: TX.woodTexture(), roughness: 0.85 });
  M.metal = new THREE.MeshStandardMaterial({ map: TX.metalTexture(), roughness: 0.55, metalness: 0.75 });
  M.metalDark = new THREE.MeshStandardMaterial({ map: TX.metalTexture('#3a3e36'), roughness: 0.6, metalness: 0.7 });
  M.pipe = new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 0.6, metalness: 0.8 });
  M.plastic = new THREE.MeshStandardMaterial({ color: 0x5a5e50, roughness: 0.85 });
  M.cloth = new THREE.MeshStandardMaterial({ color: 0x514a3e, roughness: 1 });
  M.ready = true;
  return M;
}

export class WorldBuilder {
  constructor() {
    this.group = new THREE.Group();
    this.colliders = [];      // THREE.Box3
    this.lights = [];         // { light, mesh, base, seed, broken, enabled }
    this.interactables = [];  // объекты с userData.interact
    this.dynamic = [];        // { update(dt) }
    this.mats = getMaterials();
  }

  // ---------- Основа ----------
  box({ size = [1, 1, 1], pos = [0, 0, 0], mat = null, collide = false, rotY = 0, cast = true, recv = true, parent = null, name = '' }) {
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
    const mesh = new THREE.Mesh(geo, mat || this.mats.metal);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.y = rotY;
    mesh.castShadow = cast;
    mesh.receiveShadow = recv;
    mesh.name = name;
    (parent || this.group).add(mesh);
    if (collide) this.addCollider(pos[0], pos[1], pos[2], size[0], size[1], size[2], rotY);
    return mesh;
  }

  cylinder({ r = 0.5, h = 1, pos = [0, 0, 0], mat = null, collide = false, seg = 10, parent = null, rotZ = 0, rotX = 0 }) {
    const geo = new THREE.CylinderGeometry(r, r, h, seg);
    const mesh = new THREE.Mesh(geo, mat || this.mats.metal);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.z = rotZ; mesh.rotation.x = rotX;
    mesh.castShadow = true; mesh.receiveShadow = true;
    (parent || this.group).add(mesh);
    if (collide) this.addCollider(pos[0], pos[1], pos[2], r * 2, h, r * 2, 0);
    return mesh;
  }

  addCollider(x, y, z, w, h, d, rotY = 0) {
    if (Math.abs(rotY) > 0.01 && Math.abs(Math.abs(rotY) - Math.PI / 2) < 0.01) {
      const t = w; w = d; d = t; // поворот на 90°
    }
    const bb = new THREE.Box3(
      new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
      new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2),
    );
    this.colliders.push(bb);
    return bb;
  }

  removeCollider(bb) {
    const i = this.colliders.indexOf(bb);
    if (i >= 0) this.colliders.splice(i, 1);
  }

  // Стена между двумя точками (ось X или Z)
  wall(x1, z1, x2, z2, { h = 3, t = 0.22, mat = null, y = 0 } = {}) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    const alongX = Math.abs(dx) >= Math.abs(dz);
    const size = alongX ? [len, h, t] : [t, h, len];
    return this.box({
      size,
      pos: [cx, y + h / 2, cz],
      mat: mat || this.mats.wallPaint,
      collide: true,
      recv: true,
      cast: false,
    });
  }

  floorPlate(x1, z1, x2, z2, { mat = null, y = 0 } = {}) {
    const w = Math.abs(x2 - x1), d = Math.abs(z2 - z1);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), mat || this.mats.floor);
    mesh.position.set((x1 + x2) / 2, y - 0.05, (z1 + z2) / 2);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  ceilingPlate(x1, z1, x2, z2, { mat = null, y = 3 } = {}) {
    const w = Math.abs(x2 - x1), d = Math.abs(z2 - z1);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), mat || this.mats.ceiling);
    mesh.position.set((x1 + x2) / 2, y + 0.05, (z1 + z2) / 2);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    // потолок — коллизия сверху не нужна (игрок не прыгает выше 3м), но блокируем выход
    return mesh;
  }

  // ---------- Свет ----------
  fluorescent(pos, { flicker = true, broken = false, color = 0xd8d2a0, intensity = 4.5, distance = 9, rotY = 0 } = {}) {
    const m = this.mats;
    // корпус
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.09, 0.22), m.metalDark);
    housing.position.set(pos[0], pos[1], pos[2]);
    housing.rotation.y = rotY;
    this.group.add(housing);
    // лампа (экранный источник)
    const lampMat = new THREE.MeshBasicMaterial({ color: broken ? 0x2a2a22 : color });
    const tube = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.045, 0.14), lampMat);
    tube.position.set(pos[0], pos[1] - 0.05, pos[2]);
    tube.rotation.y = rotY;
    this.group.add(tube);

    const light = new THREE.PointLight(color, broken ? 0 : intensity, distance, 1.6);
    light.position.set(pos[0], pos[1] - 0.15, pos[2]);
    if (broken) light.intensity = 0;
    this.group.add(light);

    const entry = { light, mesh: tube, mat: lampMat, base: broken ? 0 : intensity, origBase: intensity, seed: Math.random() * 100, broken, enabled: !broken, color };
    this.lights.push(entry);
    return entry;
  }

  // Тёмная лампа, которую можно «починить» (этаж 1)
  repairableLamp(pos, opts = {}) {
    const entry = this.fluorescent(pos, { ...opts, broken: true });
    entry.repairable = true;
    entry.broken = true;
    entry.base = 0;
    entry.enabled = false;
    entry.light.intensity = 0;
    return entry;
  }

  // ---------- Двери ----------
  door({ x, z, rotY = 0, width = 1.0, height = 2.15, mat = null, label = '', locked = false, openable = true, promptOpen = '[E] Открыть', promptLocked = '[E] Заперто' }) {
    const m = this.mats;
    const builder = this;
    const pivot = new THREE.Group();
    pivot.position.set(x, 0, z);
    pivot.rotation.y = rotY;
    this.group.add(pivot);

    const doorMat = mat || (label ? m.metal : m.door);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.07), doorMat);
    mesh.position.set(width / 2, height / 2, 0);
    mesh.castShadow = true; mesh.receiveShadow = true;
    pivot.add(mesh);

    // ручка
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), m.metal);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(width - 0.14, height * 0.5, 0.07);
    pivot.add(handle);

    // коллизия двери (в закрытом виде) — локальный бокс, поворачиваемый
    const doorBB = new THREE.Box3();
    const state = { open: false, angle: 0, target: 0, locked, pivot, mesh, bb: doorBB, builder: this };

    const updateBB = () => {
      // мировой бокс двери (обновляем матрицы родителей — иначе бокс локальный)
      pivot.updateWorldMatrix(true, false);
      mesh.updateWorldMatrix(false, false);
      const box = new THREE.Box3().setFromObject(mesh, true);
      doorBB.min.copy(box.min); doorBB.max.copy(box.max);
    };
    updateBB();
    this.colliders.push(doorBB);

    const api = {
      type: 'door',
      state,
      get prompt() {
        if (state.locked) return promptLocked;
        return state.open ? '[E] Закрыть' : promptOpen;
      },
      interact(player, game) {
        if (state.locked) {
          // проверка ключей/отмычки
          if (player.hasItem('lockpick') && Math.random() < 0.75) {
            player.consumeItem('lockpick', 1);
            state.locked = false;
            game.toast('Отмычка сломалась... но дверь поддалась.', 'good');
            game.audio.uiClick();
            return;
          }
          if (player.hasItem('keys')) {
            state.locked = false;
            game.toast('Дверь открыта ключом.', 'good');
            game.audio.uiClick();
            return;
          }
          game.toast('Заперто. Нужен ключ или отмычка.', 'warn');
          game.audio.hitMetal();
          return;
        }
        state.open = !state.open;
        state.target = state.open ? -Math.PI * 0.55 : 0;
        game.audio.doorSqueak(state.open);
      },
      update(dt) {
        const speed = 3.2 * dt;
        if (Math.abs(state.angle - state.target) > 0.005) {
          const dir = Math.sign(state.target - state.angle);
          state.angle += dir * Math.min(speed, Math.abs(state.target - state.angle));
          pivot.rotation.y = rotY + state.angle;
          updateBB();
        }
        // когда закрыта — бокс входит в коллизии; когда открыта — исключаем
        const idx = builder.colliders.indexOf(doorBB);
        const shouldCollide = Math.abs(state.angle) < 0.06;
        if (shouldCollide && idx < 0) builder.colliders.push(doorBB);
        if (!shouldCollide && idx >= 0) builder.colliders.splice(idx, 1);
      },
    };

    this.interactables.push(mesh);
    mesh.userData.interact = api;
    this.dynamic.push({ update: (dt) => api.update(dt) });
    return api;
  }

  // ---------- Мебель / реквизит ----------
  cabinet(x, z, rotY = 0, { w = 0.9, h = 1.1, d = 0.5, mat = null } = {}) {
    const m = this.mats;
    const body = this.box({ size: [w, h, d], pos: [x, h / 2, z], mat: mat || m.wood, collide: true, rotY });
    // ножки-цоколь
    this.box({ size: [w * 0.96, 0.08, d * 0.96], pos: [x, 0.04, z], mat: m.metalDark, rotY });
    return body;
  }

  shelf(x, z, rotY = 0, { w = 1.4, h = 1.9, d = 0.4 } = {}) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    this.group.add(g);
    for (const sx of [-w / 2 + 0.03, w / 2 - 0.03]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.06), m.metalDark);
      post.position.set(sx, h / 2, -d / 2); g.add(post);
      const post2 = post.clone(); post2.position.z = d / 2; g.add(post2);
    }
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), m.wood);
      plank.position.set(0, 0.25 + i * (h - 0.35) / 3, 0);
      plank.castShadow = true; plank.receiveShadow = true;
      g.add(plank);
      // случайный хлам на полках
      if (Math.random() > 0.4) {
        const junk = new THREE.Mesh(new THREE.BoxGeometry(0.2 + Math.random() * 0.3, 0.12 + Math.random() * 0.2, 0.18), Math.random() > 0.5 ? m.wood : m.plastic);
        junk.position.set((Math.random() - 0.5) * w * 0.7, plank.position.y + 0.1, (Math.random() - 0.5) * d * 0.4);
        junk.rotation.y = Math.random();
        g.add(junk);
      }
    }
    this.addCollider(x, h / 2, z, rotY % Math.PI === 0 ? w : d, h, rotY % Math.PI === 0 ? d : w, 0);
    return g;
  }

  table(x, z, { w = 1.2, d = 0.7, h = 0.78, mat = null } = {}) {
    const m = this.mats;
    const top = this.box({ size: [w, 0.06, d], pos: [x, h, z], mat: mat || m.wood });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      this.box({ size: [0.07, h, 0.07], pos: [x + sx * (w / 2 - 0.06), h / 2, z + sz * (d / 2 - 0.06)], mat: m.wood });
    }
    this.addCollider(x, h / 2, z, w, h, d, 0);
    return top;
  }

  chair(x, z, rotY = 0) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    this.group.add(g);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.44), m.wood);
    seat.position.y = 0.46; seat.castShadow = true; g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.05), m.wood);
    back.position.set(0, 0.72, -0.2); back.castShadow = true; g.add(back);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.05), m.metalDark);
      leg.position.set(sx * 0.18, 0.23, sz * 0.18); g.add(leg);
    }
    this.addCollider(x, 0.5, z, 0.5, 1.0, 0.5, 0);
    return g;
  }

  pipesAlongWall(x, z, len, rotY = 0, count = 3) {
    const m = this.mats;
    for (let i = 0; i < count; i++) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05 + i * 0.012, 0.05 + i * 0.012, len, 8), m.pipe);
      pipe.rotation.z = Math.PI / 2;
      pipe.rotation.y = rotY;
      pipe.position.set(x, 2.2 - i * 0.16, z + (rotY === 0 ? i * 0.02 : 0));
      if (rotY !== 0) { pipe.rotation.z = Math.PI / 2; pipe.rotation.y = rotY; }
      pipe.castShadow = true;
      this.group.add(pipe);
    }
  }

  rubble(x, z, count = 6, radius = 1.2) {
    const m = this.mats;
    for (let i = 0; i < count; i++) {
      const s = 0.08 + Math.random() * 0.22;
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.7, s * 1.2), Math.random() > 0.5 ? m.concrete : m.wood);
      const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
      chunk.position.set(x + Math.cos(a) * r, s * 0.35, z + Math.sin(a) * r);
      chunk.rotation.set(Math.random(), Math.random(), Math.random());
      chunk.castShadow = true;
      this.group.add(chunk);
    }
  }

  barrel(x, z, color = 0x4a4238) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.6 });
    const b = this.cylinder({ r: 0.34, h: 0.9, pos: [x, 0.45, z], mat, collide: true });
    return b;
  }

  boxProp(x, z, s = 0.6, rotY = 0) {
    return this.box({ size: [s, s, s], pos: [x, s / 2, z], mat: this.mats.wood, collide: true, rotY });
  }

  // Настенный постер/объявление
  poster(x, y, z, rotY, text, sub = '') {
    const tex = TX.signTexture(text, 256, 192, '#3d4033', '#c9c29a');
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    // слегка оттопыренный угол
    this.group.add(mesh);
    if (sub) {
      const tex2 = TX.signTexture(sub, 256, 64, '#33362b', '#9aa08c');
      const m2 = new THREE.MeshStandardMaterial({ map: tex2, roughness: 1 });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), m2);
      s.position.set(x, y - 0.42, z);
      s.rotation.y = rotY;
      this.group.add(s);
    }
    return mesh;
  }

  // Щиток с предохранителем (задание этажа 1)
  fuseBox(x, y, z, rotY, game) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    this.group.add(g);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.18), m.metalDark);
    body.position.y = y; body.castShadow = true;
    g.add(body);

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.74, 0.04), m.metal);
    doorPanel.position.set(0, y, 0.11);
    g.add(doorPanel);

    // 4 гнезда предохранителей
    const slots = [];
    for (let i = 0; i < 4; i++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.05), new THREE.MeshStandardMaterial({ color: 0x14160f, roughness: 0.9 }));
      slot.position.set(-0.18 + i * 0.12, y + 0.08, 0.1);
      g.add(slot);
      slots.push(slot);
    }
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.08), new THREE.MeshStandardMaterial({ color: 0x6a2f26, roughness: 0.6 }));
    lever.position.set(0, y - 0.2, 0.12);
    g.add(lever);

    const state = { fixed: false };
    const api = {
      type: 'fusebox',
      state,
      getPrompt(player) {
        if (state.fixed) return '[E] Щиток работает';
        return player && player.hasItem('fuse') ? '[E] Вставить предохранитель' : '[E] Проверить щиток';
      },
      interact(player, g2) {
        if (state.fixed) { g2.toast('Электричество восстановлено.', ''); return; }
        if (player.hasItem('fuse')) {
          player.consumeItem('fuse', 1);
          state.fixed = true;
          lever.material = new THREE.MeshStandardMaterial({ color: 0x4a6a34, roughness: 0.6, emissive: 0x1a3a10, emissiveIntensity: 0.6 });
          g2.audio.fuseInsert();
          g2.audio.powerOn();
          g2.onFloorPowerRestored?.();
        } else {
          g2.audio.hitMetal();
          g2.toast('В гнёздах нет предохранителя. Он должен быть где-то на этаже.', 'warn');
        }
      },
      update() {},
    };
    this.interactables.push(body);
    body.userData.interact = api;
    return api;
  }

  // Аварийная кнопка вызова лифта (фаза охоты)
  emergencyCall(x, y, z, rotY, game) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    this.group.add(g);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.12), m.metalDark);
    body.position.y = y; g.add(body);
    const btnMat = new THREE.MeshStandardMaterial({ color: 0x8f2f24, emissive: 0x441008, emissiveIntensity: 0.8, roughness: 0.5 });
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 16), btnMat);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, y, 0.09);
    g.add(btn);
    const lamp = new THREE.PointLight(0xff4030, 1.4, 4, 2);
    lamp.position.set(0, y + 0.25, 0.3);
    g.add(lamp);
    this.dynamic.push({
      update: (dt) => { lamp.intensity = 1.0 + Math.sin(performance.now() * 0.012) * 0.7; },
    });

    const api = {
      type: 'emergency',
      get prompt() { return '[E] Вызвать лифт (аварийная кнопка)'; },
      interact(player, g2) {
        g2.audio.alarm();
        g2.callElevatorAfterHunt();
      },
      update() {},
    };
    this.interactables.push(btn);
    btn.userData.interact = api;
    return api;
  }

  // Вентиль (этаж 88)
  valve(x, y, z, rotY, id, game) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    this.group.add(g);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), m.pipe);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(0, y, 0.12);
    g.add(stem);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x7a3a2c, roughness: 0.6, metalness: 0.5 });
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 18), wheelMat);
    wheel.position.set(0, y, 0.27);
    g.add(wheel);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.03), wheelMat);
      spoke.position.set(0, y, 0.27);
      spoke.rotation.z = (i * Math.PI) / 3;
      g.add(spoke);
    }

    const state = { closed: false, spin: 0 };
    const api = {
      type: 'valve',
      id,
      state,
      get prompt() { return state.closed ? '[E] Вентиль перекрыт' : '[E] Перекрыть вентиль'; },
      interact(player, g2) {
        if (state.closed) return;
        state.closed = true;
        g2.audio.hitMetal();
        g2.audio.switchClack();
        g2.onValveClosed?.(id);
      },
      update(dt) {
        if (state.closed && state.spin < Math.PI * 4) {
          state.spin += dt * 6;
          wheel.rotation.z = -state.spin;
        }
      },
    };
    this.interactables.push(wheel);
    wheel.userData.interact = api;
    this.dynamic.push({ update: api.update });
    return api;
  }

  // Телефон на стене
  wallPhone(x, y, z, rotY, game) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    this.group.add(g);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.1), m.plastic);
    body.position.y = y; g.add(body);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.07), new THREE.MeshStandardMaterial({ color: 0x22241e, roughness: 0.7 }));
    receiver.position.set(-0.1, y, 0.06);
    g.add(receiver);
    const api = {
      type: 'phone',
      get prompt() { return '[E] Снять трубку'; },
      interact(player, g2) {
        g2.audio.phoneRing();
        g2.onPhoneUse?.();
      },
      update() {},
    };
    this.interactables.push(body);
    body.userData.interact = api;
    return api;
  }

  // Сменяемый общий метод
  addInteract(mesh, api) {
    this.interactables.push(mesh);
    mesh.userData.interact = api;
  }

  removeInteract(mesh) {
    const i = this.interactables.indexOf(mesh);
    if (i >= 0) this.interactables.splice(i, 1);
  }

  update(dt) {
    // мерцание ламп
    const t = performance.now() * 0.001;
    for (const L of this.lights) {
      if (!L.enabled || L.base <= 0) { L.light.intensity = 0; continue; }
      let f = 1;
      if (L.broken) f = 0;
      else {
        // периодические просадки
        const s = Math.sin(t * 13 + L.seed) * Math.sin(t * 7.3 + L.seed * 2.1);
        if (s > 0.93) f = 0.25 + Math.random() * 0.4;
        else f = 0.94 + Math.sin(t * 47 + L.seed) * 0.06;
      }
      L.light.intensity = L.base * f;
      L.mat.color.setHex(f < 0.5 ? 0x555544 : L.color);
    }
    for (const d of this.dynamic) d.update(dt);
  }

  setPower(on) {
    for (const L of this.lights) {
      L.enabled = on && !L.broken;
      if (!on) L.light.intensity = 0;
    }
  }

  // Восстановление электричества (этаж 1): чиним все «ремонтопригодные» лампы
  restorePower() {
    for (const L of this.lights) {
      if (L.repairable) {
        L.broken = false;
        L.base = L.origBase ?? 4.5;
        L.enabled = true;
      }
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        // материалы общие — не удаляем, только текстуры уникальных
      }
    });
    this.group.removeFromParent();
    this.colliders.length = 0;
    this.lights.length = 0;
    this.interactables.length = 0;
    this.dynamic.length = 0;
  }
}
