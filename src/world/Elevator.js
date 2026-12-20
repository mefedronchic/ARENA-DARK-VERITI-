// Кабина грузового лифта — главное «безопасное» место игры
import * as THREE from 'three';
import * as TX from '../gfx/Textures.js';
import { getMaterials } from './Builder.js';

const W = 2.6;   // ширина (x: -1.3 .. 1.3)
const D = 3.6;   // глубина (z: -1.8 .. 1.8)
const H = 2.62;  // высота
const DOOR_W = 1.5; // проём дверей (x: -0.75 .. 0.75)

export class Elevator {
  constructor(scene, audio, bus) {
    this.scene = scene;
    this.audio = audio;
    this.bus = bus;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.mats = getMaterials();
    this.colliders = [];
    this.interactables = [];
    this.dyn = [];

    this.doorsOpen = false;
    this.doorT = 0;            // 0 закрыты .. 1 открыты
    this.traveling = false;
    this.stalled = false;      // застрял в шахте — кнопки заблокированы
    this.doorSpeedMult = 1;    // ускорение от «доброго» лифта
    this.shakeT = 0;
    this.shakeAmp = 0;
    this.reflectionVisible = true;
    this.powerOn = true;
    this.floorText = '1';
    this.floorWarn = false;

    this._build();
  }

  _build() {
    const m = this.mats;
    const g = this.group;

    // ---- пол / потолок ----
    const floorMat = new THREE.MeshStandardMaterial({ map: TX.metalTexture('#3f4239'), roughness: 0.85, metalness: 0.4 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), floorMat);
    floor.position.set(0, -0.05, 0);
    floor.receiveShadow = true;
    g.add(floor);

    const ceil = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), m.metalDark);
    ceil.position.set(0, H + 0.05, 0);
    g.add(ceil);

    // ---- стены (без фронта — там двери) ----
    const wallMat = new THREE.MeshStandardMaterial({ map: TX.metalTexture('#4a4d42'), roughness: 0.75, metalness: 0.6 });
    const mkWall = (w, h, d, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true; mesh.castShadow = false;
      g.add(mesh);
      return mesh;
    };
    mkWall(0.1, H, D, -W / 2 - 0.05, H / 2, 0);          // лево
    mkWall(0.1, H, D, W / 2 + 0.05, H / 2, 0);           // право
    mkWall(W, H, 0.1, 0, H / 2, -D / 2 - 0.05);          // задняя
    // фронт: две части вокруг проёма
    const sideW = (W - DOOR_W) / 2;
    mkWall(sideW, H, 0.12, -(DOOR_W / 2 + sideW / 2), H / 2, D / 2 + 0.02);
    mkWall(sideW, H, 0.12, (DOOR_W / 2 + sideW / 2), H / 2, D / 2 + 0.02);
    mkWall(DOOR_W, H - 2.3, 0.12, 0, 2.3 + (H - 2.3) / 2, D / 2 + 0.02); // над проёмом

    // коллизии стен кабины
    const addBB = (minx, miny, minz, maxx, maxy, maxz) => {
      const bb = new THREE.Box3(new THREE.Vector3(minx, miny, minz), new THREE.Vector3(maxx, maxy, maxz));
      this.colliders.push(bb);
      return bb;
    };
    addBB(-W / 2 - 0.12, 0, -D / 2 - 0.12, -W / 2, H, D / 2 + 0.12);
    addBB(W / 2, 0, -D / 2 - 0.12, W / 2 + 0.12, H, D / 2 + 0.12);
    addBB(-W / 2, 0, -D / 2 - 0.12, W / 2, H, -D / 2);
    addBB(-(W / 2), 0, D / 2, -DOOR_W / 2, H, D / 2 + 0.14);
    addBB(DOOR_W / 2, 0, D / 2, W / 2, H, D / 2 + 0.14);
    addBB(-DOOR_W / 2, 2.3, D / 2, DOOR_W / 2, H, D / 2 + 0.14);

    // ---- двери (раздвижные) ----
    this.doorL = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W / 2, 2.3, 0.08), this.mats.door);
    this.doorR = this.doorL.clone();
    this.doorL.position.set(-DOOR_W / 4, 1.15, D / 2);
    this.doorR.position.set(DOOR_W / 4, 1.15, D / 2);
    this.doorL.castShadow = this.doorR.castShadow = true;
    g.add(this.doorL, this.doorR);

    // коллизия дверного проёма (активна пока закрыты)
    this.doorBB = new THREE.Box3(
      new THREE.Vector3(-DOOR_W / 2, 0, D / 2 - 0.1),
      new THREE.Vector3(DOOR_W / 2, 2.3, D / 2 + 0.14),
    );
    this.colliders.push(this.doorBB);

    // ---- табло этажа ----
    this.displayTex = TX.displayTexture('1');
    const displayMat = new THREE.MeshBasicMaterial({ map: this.displayTex });
    this.display = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.36), displayMat);
    this.display.position.set(0, 2.42, D / 2 - 0.09);
    this.display.rotation.y = Math.PI; // смотрит внутрь кабины
    g.add(this.display);
    // рамка
    const dispFrame = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.44, 0.05), m.metalDark);
    dispFrame.position.set(0, 2.42, D / 2 - 0.06);
    g.add(dispFrame);

    // ---- панель управления (правая стена у дверей) ----
    this._buildPanel();

    // ---- зеркало (задняя стена) ----
    this._buildMirror();

    // ---- ящик для вещей (левая стена) ----
    this._buildBox();

    // ---- аварийный люк в потолке (виден всегда) ----
    this._buildHatch();

    // ---- громкоговоритель ----
    const spk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 14), m.metalDark);
    spk.rotation.x = Math.PI / 2;
    spk.position.set(-0.8, 2.3, -D / 2 + 0.08);
    g.add(spk);
    for (let i = 0; i < 5; i++) {
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.012, 8), new THREE.MeshBasicMaterial({ color: 0x0a0a08 }));
      hole.position.set(-0.8 + (i - 2) * 0.035, 2.3, -D / 2 + 0.065);
      g.add(hole);
    }

    // ---- лампа потолочная ----
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xd8d2a0 });
    this.lampMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.3), lampMat);
    this.lampMesh.position.set(0, H - 0.06, -0.2);
    g.add(this.lampMesh);
    this.lampLight = new THREE.PointLight(0xe8dfae, 4.2, 8, 1.7);
    this.lampLight.position.set(0, H - 0.3, -0.2);
    this.lampLight.castShadow = false;
    g.add(this.lampLight);
    this.lampBase = 4.2;

    // ---- трубы/детали ----
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, D - 0.3, 8), m.pipe);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(-W / 2 + 0.12, 2.1, 0);
    g.add(pipe);
    const pipe2 = pipe.clone();
    pipe2.position.x = W / 2 - 0.12;
    g.add(pipe2);

    // ржавые разводы на полу
    for (let i = 0; i < 4; i++) {
      const stain = new THREE.Mesh(
        new THREE.CircleGeometry(0.2 + Math.random() * 0.4, 10),
        new THREE.MeshBasicMaterial({ color: 0x2a2013, transparent: true, opacity: 0.5 }),
      );
      stain.rotation.x = -Math.PI / 2;
      stain.position.set((Math.random() - 0.5) * 2, 0.012, (Math.random() - 0.5) * 3);
      g.add(stain);
    }
  }

  // Аварийный люк в потолке кабины — виден всегда.
  // В застревании становится проходом наверх (интерактив включается через when).
  _buildHatch() {
    const g = this.group;
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x6a6f5e, roughness: 0.55, metalness: 0.65 });
    this.hatchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.9), plateMat);
    this.hatchPlate.position.set(0, 2.59, 0.6);
    g.add(this.hatchPlate);
    // жёлтая предупредительная рамка — люк читается даже в темноте
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xb8a13a, roughness: 0.85 });
    const strip = (w, d, x, z) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), frameMat);
      f.position.set(x, 2.6, z);
      g.add(f);
    };
    strip(1.0, 0.07, 0, 0.115);
    strip(1.0, 0.07, 0, 1.085);
    strip(0.07, 1.0, -0.485, 0.6);
    strip(0.07, 1.0, 0.485, 0.6);
    // ручка
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: 0x23251e, roughness: 0.6, metalness: 0.7 }),
    );
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 2.548, 0.6);
    g.add(handle);

    const api = {
      type: 'hatch-in',
      when: (game) => !!(game.travel && game.travel.stalled && !game._onRoof),
      getPrompt: () => '[E] Открыть люк и вылезти наверх',
      interact: (player, game) => game._climbToRoof(),
      update: () => {},
    };
    this.hatchPlate.userData.interact = api;
    this.interactables.push(this.hatchPlate);
  }

  _buildPanel() {
    const m = this.mats;
    const px = W / 2 - 0.06, pz = D / 2 - 0.55;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.42), m.metalDark);
    panel.position.set(px, 1.25, pz);
    this.group.add(panel);

    // кнопки
    this.buttons = [];
    const labels = ['Э1', 'Э2', 'Э3', 'Э4', 'Э5', 'Э6', 'Э7', 'Э8', 'Э9', 'Э10'];
    for (let i = 0; i < 10; i++) {
      const row = i % 5, col = Math.floor(i / 5);
      const tex = TX.displayTexture(labels[i]);
      tex.flipY = true;
      const btnMat = new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35,
        roughness: 0.5, metalness: 0.3,
      });
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), btnMat);
      btn.rotation.z = Math.PI / 2;
      btn.position.set(px - 0.05, 1.5 - row * 0.13, pz - 0.1 + col * 0.2);
      this.group.add(btn);
      this.buttons.push({ mesh: btn, mat: btnMat, label: labels[i] });
    }

    // большая кнопка «ВЫЗОВ»
    const callTex = TX.signTexture('ВЫЗОВ', 128, 64, '#2a2d24', '#d8c96a');
    const callMat = new THREE.MeshStandardMaterial({ map: callTex, emissiveMap: callTex, emissive: 0xffffff, emissiveIntensity: 0.4 });
    this.callButton = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.18), callMat);
    this.callButton.position.set(px - 0.05, 0.82, pz);
    this.group.add(this.callButton);

    const api = {
      type: 'panel',
      getPrompt: () => {
        if (this.stalled) return 'Лифт застрял — почини мотор через люк сверху';
        if (this.traveling) return 'Лифт в движении...';
        if (this.doorsOpen) return '[E] Закрыть двери и двигаться дальше';
        return '[E] Нажать кнопку и двигаться дальше';
      },
      interact: (player, game) => {
        if (this.traveling || this.stalled) return;
        game.startTravel();
      },
      update: () => {},
    };
    this.callButton.userData.interact = api;
    this.interactables.push(this.callButton);
  }

  _buildMirror() {
    const mirrorMat = new THREE.MeshStandardMaterial({
      color: 0x1a2020, roughness: 0.08, metalness: 0.95,
      envMapIntensity: 0.4,
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.4, 0.06), this.mats.wood);
    frame.position.set(0, 1.5, -D / 2 + 0.05);
    this.group.add(frame);
    this.mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.28), mirrorMat);
    this.mirror.position.set(0, 1.5, -D / 2 + 0.085);
    this.group.add(this.mirror);

    // «отражение» — силуэт игрока (упрощённое)
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x0c0f0c, transparent: true, opacity: 0.75 });
    this.ghost = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.7, 0.2), ghostMat);
    torso.position.y = 1.15;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), ghostMat);
    head.position.y = 1.66;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.75, 0.18), ghostMat);
    legs.position.y = 0.4;
    this.ghost.add(torso, head, legs);
    this.ghost.position.set(0, 0, -D / 2 + 0.14);
    this.ghost.visible = false;
    this.group.add(this.ghost);
    this.ghostMat = ghostMat;

    const api = {
      type: 'mirror',
      getPrompt: () => '[E] Посмотреть в зеркало',
      interact: (player, game) => {
        if (!this.reflectionVisible) {
          game.toast('В зеркале никого. Ты стоишь у дверей... но отражения нет.', 'warn');
          game.audio.glitch();
          game.postfx.pulseWarp(0.5);
        } else if (player.sanity < 40 && Math.random() < 0.5) {
          game.toast('Отражение улыбается. Ты — нет.', 'warn');
          game.audio.whisper(0, 0.2);
          player.sanity = Math.max(0, player.sanity - 4);
        } else {
          game.toast('Отражение повторяет тебя. Почти.', '');
        }
      },
      update: () => {},
    };
    this.mirror.userData.interact = api;
    this.interactables.push(this.mirror);
  }

  _buildBox() {
    const m = this.mats;
    const bx = -W / 2 + 0.3, bz = -D / 2 + 0.7;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.4, 0.7), m.wood);
    body.position.set(bx, 0.5, bz);
    body.castShadow = true;
    this.group.add(body);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.72), m.metalDark);
    lid.position.set(bx, 0.72, bz);
    this.group.add(lid);
    // ножки
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), m.metalDark);
      leg.position.set(bx + sx * 0.24, 0.15, bz + sz * 0.3);
      this.group.add(leg);
    }
    this.colliders.push(new THREE.Box3(
      new THREE.Vector3(bx - 0.3, 0, bz - 0.38),
      new THREE.Vector3(bx + 0.3, 0.75, bz + 0.38),
    ));

    const api = {
      type: 'storage',
      getPrompt: () => '[E] Ящик с вещами',
      interact: (player, game) => game.openStorage(),
      update: () => {},
    };
    body.userData.interact = api;
    this.interactables.push(body);
  }

  // ---------- Управление ----------
  setDoors(open, instant = false) {
    if (this.traveling && !instant) return;
    this.doorsOpen = open;
    if (instant) {
      this.doorT = open ? 1 : 0;
      this._applyDoors();
    } else if (open && this.doorT === 0) {
      this.audio.doorSqueak(true);
    } else if (!open && this.doorT === 1) {
      this.audio.doorSqueak(false);
    }
  }

  _applyDoors() {
    const t = this.doorT;
    const slide = (DOOR_W / 2) * 0.98 * t;
    this.doorL.position.x = -DOOR_W / 4 - slide;
    this.doorR.position.x = DOOR_W / 4 + slide;
    // коллизия проёма исчезает при открытии
    const idx = this.colliders.indexOf(this.doorBB);
    const blocked = t < 0.55;
    if (blocked && idx < 0) this.colliders.push(this.doorBB);
    if (!blocked && idx >= 0) this.colliders.splice(idx, 1);
  }

  setFloorDisplay(text, warn = false) {
    this.floorText = String(text);
    this.floorWarn = warn;
    const tex = TX.displayTexture(this.floorText, warn);
    this.display.material.map.dispose();
    this.display.material.map = tex;
    this.display.material.needsUpdate = true;
  }

  setPower(on) {
    this.powerOn = on;
    if (!on) {
      this.lampLight.intensity = 0;
      this.lampMesh.material.color.setHex(0x22221c);
      this.display.material.color.setHex(0x333333);
    } else {
      this.lampLight.intensity = this.lampBase;
      this.lampMesh.material.color.setHex(0xd8d2a0);
      this.display.material.color.setHex(0xffffff);
    }
  }

  shake(amp = 0.1, time = 1) {
    this.shakeAmp = amp;
    this.shakeT = time;
  }

  setReflection(v) { this.reflectionVisible = v; }

  // перестановка кнопок (живой лифт)
  scrambleButtons(symbols) {
    this.buttons.forEach((b, i) => {
      const label = symbols[i % symbols.length];
      const tex = TX.displayTexture(label);
      b.mat.map = tex;
      b.mat.emissiveMap = tex;
      b.mat.needsUpdate = true;
      b.label = label;
    });
  }

  resetButtons() {
    const labels = ['Э1', 'Э2', 'Э3', 'Э4', 'Э5', 'Э6', 'Э7', 'Э8', 'Э9', 'Э10'];
    this.scrambleButtons(labels);
  }

  getBounds() {
    return { minX: -W / 2, maxX: W / 2, minZ: -D / 2, maxZ: D / 2 };
  }

  contains(pos) {
    return pos.x > -W / 2 && pos.x < W / 2 && pos.z > -D / 2 && pos.z < D / 2;
  }

  update(dt, playerPos) {
    // анимация дверей
    const target = this.doorsOpen ? 1 : 0;
    if (Math.abs(this.doorT - target) > 0.002) {
      const speed = (dt / 1.15) * (this.doorSpeedMult || 1);
      this.doorT += Math.sign(target - this.doorT) * Math.min(speed, Math.abs(target - this.doorT));
      this._applyDoors();
    }

    // тряска
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shakeAmp * Math.min(1, this.shakeT * 3);
      this.group.position.set(
        (Math.random() - 0.5) * a,
        (Math.random() - 0.5) * a * 0.6,
        (Math.random() - 0.5) * a,
      );
      if (this.shakeT <= 0) this.group.position.set(0, 0, 0);
    }

    // мерцание лампы (связано с «настроением» лифта — вызывается извне)
    if (this.powerOn && this._flicker !== false) {
      const s = Math.sin(performance.now() * 0.011 + 3) * Math.sin(performance.now() * 0.057);
      let f = 0.95 + Math.sin(performance.now() * 0.09) * 0.05;
      if (s > 0.965) f = 0.3 + Math.random() * 0.4;
      if (this._forcedFlicker > 0) {
        this._forcedFlicker -= dt;
        f = Math.random() > 0.5 ? 0.15 : 1;
      }
      this.lampLight.intensity = this.lampBase * f;
      this.lampMesh.material.color.setHex(f < 0.5 ? 0x555544 : 0xd8d2a0);
    }

    // отражение в зеркале
    if (this.reflectionVisible && playerPos) {
      const b = this.getBounds();
      const inside = playerPos.x > b.minX && playerPos.x < b.maxX && playerPos.z > b.minZ && playerPos.z < b.maxZ;
      this.ghost.visible = inside;
      if (inside) {
        // отражение симметрично относительно зеркала (z = -D/2)
        this.ghost.position.x = playerPos.x;
        this.ghost.position.z = -D / 2 + 0.14 - (playerPos.z - (-D / 2)) * 0.0 + 0.0;
        // просто держим у зеркала, слегка смещаясь по X
        this.ghost.position.x = playerPos.x * 0.9;
      }
    } else {
      this.ghost.visible = false;
    }

    for (const d of this.dyn) d.update(dt);
  }

  flickerBurst(seconds = 2) { this._forcedFlicker = seconds; }

  dispose() {
    this.scene.remove(this.group);
  }
}
