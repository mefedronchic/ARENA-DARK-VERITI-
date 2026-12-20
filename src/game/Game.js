// ============================================================
// ГЛАВНЫЙ ОРКЕСТРАТОР ИГРЫ «ПОСЛЕДНИЙ ЛИФТ»
// ============================================================
import * as THREE from 'three';
import { CONFIG, FLOOR_NAMES, randomSeed } from '../config.js';
import { Input } from '../core/Input.js';
import { Settings } from '../core/Settings.js';
import { TouchControls } from '../core/TouchControls.js';
import { SaveManager } from '../core/SaveManager.js';
import { bus } from '../core/EventBus.js';
import { AudioEngine } from '../audio/AudioEngine.js';
import { PostFX } from '../gfx/PostFX.js';
import { Player } from '../player/Player.js';
import { Flashlight } from '../player/Flashlight.js';
import { Elevator } from '../world/Elevator.js';
import { generateFloor } from '../world/FloorGenerator.js';
import { createMonster } from '../monsters/Monsters.js';
import { TaskSystem, TaskState } from '../tasks/TaskSystem.js';
import { ElevatorAI } from '../elevator/ElevatorAI.js';
import { UI } from '../ui/UI.js';
import { ITEMS } from '../items/Items.js';
import { spawnWorldItem, makeItemMesh } from '../world/FloorGenCore.js';

const STATE = {
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  UI: 'ui',
  DEAD: 'dead',
  ENDING: 'ending',
};

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.state = STATE.MENU;

    // базовые системы
    this.settings = new Settings();
    this.input = new Input();
    this.input.attach(canvas);
    this.bus = bus;
    this.audio = new AudioEngine(this.settings);
    this.itemDefs = ITEMS;

    // рендер
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = this.settings.get('shadows');
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // «классические» интенсивности света — атмосфера старых подъездов
    try { this.renderer.useLegacyLights = true; } catch { /* newer three */ }
    // ACES-тонмаппинг: яркий луч фонарика не превращается в белое пятно вблизи
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.camera = new THREE.PerspectiveCamera(this.settings.get('fov'), window.innerWidth / window.innerHeight, 0.08, 90);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x070a06, 0.042);
    // камера обязана быть в дереве сцены — иначе её дочерние объекты
    // (прожектор и заливка фонарика) не рендерятся
    this.scene.add(this.camera);

    this.menuScene = new THREE.Scene();
    this.menuScene.fog = new THREE.FogExp2(0x050705, 0.075);

    // лёгкая подсветка, чтобы мир не был чёрной дырой
    this.scene.add(new THREE.AmbientLight(0x2a3026, 0.55));
    this.menuScene.add(new THREE.AmbientLight(0x2c3326, 1.1));

    this.postfx = new PostFX(this.renderer, this.scene, this.camera, this.settings);

    // игровые объекты
    this.player = new Player(this.camera, this.input, this.audio, this.bus);
    this.player.game = this;
    this.flashlight = new Flashlight(this.camera, this.scene, this.audio);
    this.flashlight.game = this;
    this.player.flashlight = this.flashlight;

    this.elevator = new Elevator(this.scene, this.audio, this.bus);
    this.elevatorAI = new ElevatorAI();
    this.taskSystem = new TaskSystem(this);

    this.currentFloor = null;
    this.currentFloorNumber = 0;
    this.elevatorDisplayFloor = 0;
    this.floorSeed = randomSeed();
    this.monsters = [];
    this.tokens = CONFIG.START.TOKENS;
    this.storage = [];
    this.playerHistory = [];
    this.nearestThreatDist = 999;
    this.candles = [];
    this.decoys = [];
    this.hallucinations = [];
    this.lobbyCode = null;
    this.travel = null;
    // застревание в шахте — люк на крыше, ремонт руками
    this._stallChance = 0.07;
    this._onRoof = false;
    this._stallRepair = 0;
    this._stallRepaired = false;
    this._stallScene = null;
    this._stallColliders = [];
    this._stallRoofBB = null;
    this._stallInteractables = [];
    this._stallFloorHidden = false;
    this._stallMonstersHidden = [];
    this.huntActive = false;
    this._autosaveT = 0;
    this._eventT = 8 + Math.random() * 10;
    this._menuT = 0;
    this._menu = {};
    this._silhouetteTex = null;
    this._pausedByUnlock = false;
    this._uiName = null;

    // UI
    this.ui = new UI(this, uiRoot);
    this.touch = new TouchControls(this);

    // события шины
    this.bus.on('noise', (n) => this._onNoise(n));
    this.bus.on('player-death', ({ source }) => this.onPlayerDeath(source));
    this.bus.on('melee', (m) => this.onMelee(m));
    this.bus.on('player-damage', () => { if (this.state === STATE.PLAYING) this.postfx.flashDamage(0.6); });

    this.input.onLockChange = (locked) => {
      if (!locked) {
        // лёгкая задержка: переход в полный экран может временно сбросить
        // захват — не ставим паузу во время окна захвата (Esc и так поймает пауза)
        if (this.state === STATE.PLAYING && performance.now() > (this._lockGraceUntil || 0)) this.pause();
      }
    };

    // Esc закрывает открытые экраны интерфейса / снимает паузу; Tab закрывает инвентарь
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.state === STATE.UI) { e.preventDefault(); this.input.pressed.delete('Escape'); this.closeActiveUI(); }
        else if (this.state === STATE.PAUSED) { e.preventDefault(); this.input.pressed.delete('Escape'); this.resume(); }
      } else if (e.code === 'Tab' && this.state === STATE.UI && this._uiName === 'inventory') {
        e.preventDefault();
        this.input.pressed.delete('Tab');
        this.closeInventory();
      }
    });

    // клик по сцене возвращает захват мыши
    canvas.addEventListener('mousedown', () => {
      if (this.state === STATE.PLAYING && document.pointerLockElement !== canvas) {
        this.input.requestLock();
      }
    });

    // иконка и старт
    this._initAudioOnGesture();
    this.buildMenuScene();
    this.resize();

    window.addEventListener('resize', () => this.resize());
    this.ui.showMainMenu();

    // защита от случайного Ctrl+W (закрытие вкладки): подтверждение во время игры
    this._unloadHandler = null;
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        try { navigator.keyboard && navigator.keyboard.unlock && navigator.keyboard.unlock(); } catch { /* ignore */ }
      }
    });

    this.clock = new THREE.Clock();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // ============================================================
  // СЛУЖЕБНОЕ
  // ============================================================
  _initAudioOnGesture() {
    const handler = () => {
      this.audio.init();
      this.audio.resume();
      if (this.audio.ready) document.removeEventListener('click', handler);
    };
    document.addEventListener('click', handler);
    document.addEventListener('keydown', handler);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.menuCamera) {
      this.menuCamera.aspect = w / h;
      this.menuCamera.updateProjectionMatrix();
    }
    this.renderer.setSize(w, h);
    this.postfx.onResize(w, h);
    this.applyGraphicsSettings();
  }

  closeActiveUI() {
    switch (this._uiName) {
      case 'inventory': this.closeInventory(); break;
      case 'storage': this.closeStorage(); break;
      case 'shop': this.closeShop(); break;
      case 'note': this.ui.screens['note-screen'].style.display = 'none'; this._closeUI(); break;
      case 'settings': this.ui.backFromSettings(); break;
      default: this._closeUI(); break;
    }
  }

  applyGraphicsSettings() {
    const q = this.settings.get('quality');
    this.renderer.shadowMap.enabled = this.settings.get('shadows');
    const pr = q === 'low' ? 0.7 : q === 'medium' ? Math.min(window.devicePixelRatio, 1.1) : Math.min(window.devicePixelRatio, 1.75);
    this.renderer.setPixelRatio(pr);
    this.camera.fov = this.settings.get('fov');
    this.camera.updateProjectionMatrix();
    const dens = this.settings.get('fogDensity');
    if (this.scene.fog) this.scene.fog.density = 0.042 * dens;
    if (this.menuScene.fog) this.menuScene.fog.density = 0.075 * dens;
    this.flashlight.light.castShadow = this.settings.get('shadows') && q !== 'low';
    this.flashlight.light.shadow.mapSize.set(q === 'low' ? 512 : q === 'medium' ? 768 : 1024, q === 'low' ? 512 : q === 'medium' ? 768 : 1024);
    this.postfx.applySettings();
    this.audio.applyVolumes();
    this.audio.musicBus && (this.audio.musicBus.gain.value = this.settings.get('musicVolume'));
  }

  saveExists() { return SaveManager.exists(); }

  specialKeyFor(n) { return CONFIG.SPECIAL_FLOORS[n] || null; }

  getActiveColliders() {
    const list = [];
    if (this.travel && this.travel.stalled) {
      // этаж в шахте скрыт — вокруг кабины только стены шахты и крыша
      list.push(...this._stallColliders);
    } else if (this.currentFloor) {
      list.push(...this.currentFloor.colliders);
    }
    list.push(...this.elevator.colliders);
    return list;
  }

  // на чём можно стоять (помимо пола): крыша лифта во время застревания
  getStandableColliders() {
    return (this.travel && this.travel.stalled && this._onRoof && this._stallRoofBB)
      ? [this._stallRoofBB] : [];
  }

  isOnRoof() {
    return !!(this.travel && this.travel.stalled && this._onRoof);
  }

  // ============================================================
  // ГЛАВНОЕ МЕНЮ — 3D-фон: подъезд и лифт
  // ============================================================
  buildMenuScene() {
    const s = this.menuScene;
    const mk = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      s.add(m);
      return m;
    };
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2a2e24, roughness: 1 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x1c1e18, roughness: 1 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a3830, roughness: 0.7, metalness: 0.6 });

    mk(new THREE.PlaneGeometry(30, 30), floorMat, 0, 0, 0).rotation.x = -Math.PI / 2;
    mk(new THREE.PlaneGeometry(30, 10), wallMat, 0, 5, -7);
    mk(new THREE.PlaneGeometry(30, 10), wallMat, -6, 5, 0).rotation.y = Math.PI / 2;
    mk(new THREE.PlaneGeometry(30, 10), wallMat, 6, 5, 0).rotation.y = -Math.PI / 2;
    const ceil = mk(new THREE.PlaneGeometry(30, 30), wallMat, 0, 4.6, 0);
    ceil.rotation.x = Math.PI / 2;

    // рама лифта
    mk(new THREE.BoxGeometry(4.4, 0.5, 0.4), metal, 0, 3.0, -6.8);
    mk(new THREE.BoxGeometry(0.5, 3.2, 0.4), metal, -2.2, 1.6, -6.8);
    mk(new THREE.BoxGeometry(0.5, 3.2, 0.4), metal, 2.2, 1.6, -6.8);

    // двери лифта (приоткрываются)
    const doorL = mk(new THREE.BoxGeometry(1.9, 3.0, 0.16), new THREE.MeshStandardMaterial({ color: 0x5f5546, roughness: 0.7, metalness: 0.55 }), -0.96, 1.5, -6.8);
    const doorR = mk(new THREE.BoxGeometry(1.9, 3.0, 0.16), doorL.material, 0.96, 1.5, -6.8);
    this._menu.doorL = doorL; this._menu.doorR = doorR;

    // табло
    const disp = mk(new THREE.BoxGeometry(0.7, 0.35, 0.1), new THREE.MeshBasicMaterial({ color: 0x6a5f2a }), 0, 3.35, -6.75);
    this._menu.display = disp;

    // лампа над дверями
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xd8d2a0 });
    this._menu.lampMesh = mk(new THREE.BoxGeometry(1.4, 0.12, 0.3), lampMat, 0, 3.7, -5.6);
    const lamp = new THREE.PointLight(0xe8dfae, 30, 20, 1.3);
    lamp.position.set(0, 3.5, -5.0);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(512, 512);
    s.add(lamp);
    this._menu.lamp = lamp;
    this._menu.lampBase = 30;

    // контровой свет из темноты коридора
    const back = new THREE.PointLight(0x35465e, 4, 14, 1.6);
    back.position.set(0, 2.4, 5);
    s.add(back);
    // мягкий свет на двери лифта спереди
    const front = new THREE.SpotLight(0xcfd8b0, 6, 20, 0.7, 0.6, 1.2);
    front.position.set(0, 3.2, 1.5);
    front.target.position.set(0, 1.5, -7);
    s.add(front, front.target);

    // силуэт существа в темноте за дверями
    const sil = new THREE.Group();
    const sm = new THREE.MeshStandardMaterial({ color: 0x050605, roughness: 1 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 2.4, 8), sm);
    body.position.y = 1.2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 7), sm);
    head.position.y = 2.55;
    // светящиеся глаза
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xc9b45a });
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), eyeMat);
    eL.position.set(-0.09, 2.58, 0.2);
    const eR = eL.clone(); eR.position.x = 0.09;
    sil.add(body, head, eL, eR);
    sil.position.set(0, 0, -8.6);
    sil.visible = false;
    s.add(sil);
    this._menu.silhouette = sil;

    // пыль
    const dustGeo = new THREE.BufferGeometry();
    const N = 160;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 10;
      pos[i * 3 + 1] = Math.random() * 4;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 12 - 1;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x9aa08c, size: 0.03, transparent: true, opacity: 0.5 }));
    s.add(dust);
    this._menu.dust = dust;

    this.menuCamera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 60);
    this.menuCamera.position.set(0, 1.65, 3.2);
  }

  updateMenuScene(dt) {
    this._menuT += dt;
    const t = this._menuT;
    const M = this._menu;

    // мерцание лампы
    let f = 1;
    const s1 = Math.sin(t * 11.3) * Math.sin(t * 5.1 + 2);
    if (s1 > 0.965) f = 0.25 + Math.random() * 0.5;
    if (Math.sin(t * 0.43) > 0.995) f = 0.1; // долгое мигание
    M.lamp.intensity = M.lampBase * f;
    M.lampMesh.material.color.setHex(f < 0.4 ? 0x33332a : 0xd8d2a0);

    // двери иногда приоткрываются
    const cycle = t % 14;
    let open = 0;
    if (cycle > 9 && cycle < 11.5) open = Math.min(1, (cycle - 9) / 0.6) * Math.min(1, (11.5 - cycle) / 0.6);
    const slide = open * 0.55;
    M.doorL.position.x = -0.96 - slide;
    M.doorR.position.x = 0.96 + slide;

    // силуэт виден в щели
    const showSil = open > 0.4 && Math.sin(t * 0.9) > -0.2;
    M.silhouette.visible = showSil;
    if (showSil) {
      M.silhouette.position.x = Math.sin(t * 0.35) * 0.3;
      // медленно приближается, когда игрок «не смотрит» — здесь просто стоит
    }

    // камера — лёгкое дыхание; лифт виден справа от кнопок меню
    this.menuCamera.position.x = -2.7 + Math.sin(t * 0.25) * 0.3;
    this.menuCamera.position.y = 1.62 + Math.sin(t * 0.5) * 0.03;
    this.menuCamera.position.z = 2.6 + Math.sin(t * 0.17) * 0.25;
    this.menuCamera.lookAt(0.9 + Math.sin(t * 0.1) * 0.2, 1.75, -7);

    // пыль
    M.dust.rotation.y = t * 0.02;

    // редкий шёпот
    if (Math.random() < dt * 0.06) this.audio.whisper((Math.random() - 0.5) * 1.4, 0.06);
  }

  // ============================================================
  // НОВАЯ ИГРА / ПРОДОЛЖЕНИЕ
  // ============================================================
  newGame() {
    this.audio.init();
    this.audio.resume();
    this._resetRun();
    this.currentFloorNumber = CONFIG.START.FLOOR;
    this.floorSeed = randomSeed();
    this.tokens = CONFIG.START.TOKENS;
    this.elevatorAI = new ElevatorAI();
    this.storage = [];
    this.player.clearInventory();
    this.player.slots = CONFIG.INVENTORY.BASE_SLOTS;
    this.player.addItem('flashlight', 1);
    this.player.selected = 0;
    this.player.reset(0, 0, 0);
    this.lobbyCode = this.lobbyCode || null;
    this._enterGame();
    this.toast('Вы просыпаетесь в грузовом лифте. Двери закрыты.', '');
    this.toast('Нажмите E на панели, чтобы двинуться дальше.', '');
    this.ui.showHints(this.settings.get('showHints'));
    this.saveGame();
  }

  continueGame() {
    const data = SaveManager.read();
    if (!data) { this.ui.toast('Сохранение не найдено.', 'warn'); return; }
    this.audio.init(); this.audio.resume();
    this._resetRun();
    this.currentFloorNumber = data.floor || 1;
    this.floorSeed = data.seed || randomSeed();
    this.tokens = data.tokens ?? CONFIG.START.TOKENS;
    this.elevatorAI.fromJSON(data.elevatorAI);
    this.storage = data.storage || [];
    this.lobbyCode = data.lobbyCode || null;

    this.player.clearInventory();
    this.player.slots = data.player?.slots || CONFIG.INVENTORY.BASE_SLOTS;
    for (const it of data.player?.inventory || []) if (it) this.player.addItem(it.id, it.count);
    this.player.health = data.player?.health ?? 100;
    this.player.stamina = data.player?.stamina ?? 100;
    this.player.sanity = data.player?.sanity ?? 100;
    this.player.battery = data.player?.battery ?? 100;
    this.player.reset(0, 0, 0);

    this._enterGame({ skipFloorLoad: true });
    this.loadFloorInto(this.currentFloorNumber, this.floorSeed, { restore: data.task });
    this.elevator.setDoors(true, true);
    this.elevator.setFloorDisplay(this.currentFloorNumber);
    this.elevatorDisplayFloor = this.currentFloorNumber;
    this.player.position.set(0, 0, 0.4);
    this.toast(`Загружено: этаж ${this.currentFloorNumber}.`, 'good');
    this.ui.showHints(this.settings.get('showHints'));
  }

  _resetRun() {
    this._clearMonsters();
    if (this.currentFloor) { this.currentFloor.cleanup(); this.currentFloor = null; }
    this.travel = null;
    this._resetStallState();
    this.huntActive = false;
    this.candles.forEach((c) => this.scene.remove(c.mesh, c.light, c.flame));
    this.candles = [];
    this.decoys = [];
    this.playerHistory = [];
    this.taskSystem.state = TaskState.NONE;
    this.taskSystem.spec = null;
    this.elevator.setReflection(true);
    this.elevator.resetButtons();
    this.elevator.setPower(true);
    this.elevator.setDoors(true, true);
    this.postfx.setDarkness(0);
    this.audio.stopChase(0.4);
  }

  _enterGame(opts = {}) {
    this.state = STATE.PLAYING;
    this.ui.hideAll();
    this.ui.showHUD(true);
    this.elevatorDisplayFloor = this.currentFloorNumber;
    this.elevator.setFloorDisplay(this.currentFloorNumber);
    this.applyGraphicsSettings();
    this.postfx.renderPass.scene = this.scene;
    this.postfx.renderPass.camera = this.camera;
    this.audio.startDrone();
    // стартовый этаж строим сразу — игрок внутри лифта
    if (!opts.skipFloorLoad && !this.currentFloor) this.loadFloorInto(this.currentFloorNumber, this.floorSeed);
    // сначала полный экран + Keyboard Lock, затем pointer lock:
    // одновременный запрос ломал захват мыши и вызывал ложную паузу
    this._grabKeyboard();
    this._lockGraceUntil = performance.now() + 2500;
    this._requestPointerLock();
    this._setUnloadGuard(true);
    this.flashlight.on = false;
    this.flashlight._apply();
  }

  // pointer lock запрашивается после открытия полного экрана (или с таймаут-фолбэком)
  _requestPointerLock() {
    const tryLock = () => this.input.requestLock();
    if (document.fullscreenElement) { tryLock(); return; }
    const onFs = () => {
      document.removeEventListener('fullscreenchange', onFs);
      clearTimeout(fb);
      tryLock();
    };
    const fb = setTimeout(onFs, 500);
    document.addEventListener('fullscreenchange', onFs);
  }

  // Захват клавиатуры: в полном экране Keyboard Lock перехватывает Ctrl+W/T/N —
  // браузер не отдаёт эти сочетания странице, а Ctrl в игре больше ничего не делает
  _grabKeyboard() {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        const p = document.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(() => {});
      }
    } catch { /* ignore */ }
    try {
      const kb = navigator.keyboard;
      if (kb && kb.lock) {
        const p = kb.lock([
          'Escape', 'Tab', 'Space',
          'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyE', 'KeyF', 'KeyQ',
          'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
          'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8',
        ]);
        if (p && p.catch) p.catch(() => {});
      }
    } catch { /* ignore */ }
  }

  // Подтверждение при закрытии вкладки/страницы во время игры
  // (срабатывает и на Ctrl+W, который браузер не отдаёт странице)
  _setUnloadGuard(on) {
    if (on) {
      if (this._unloadHandler) return;
      this._unloadHandler = (e) => {
        if (this.state === STATE.MENU || this.state === STATE.ENDING) return;
        e.preventDefault();
        e.returnValue = '';
        return '';
      };
      window.addEventListener('beforeunload', this._unloadHandler);
    } else if (this._unloadHandler) {
      window.removeEventListener('beforeunload', this._unloadHandler);
      this._unloadHandler = null;
    }
  }

  // ============================================================
  // ЗАГРУЗКА ЭТАЖА
  // ============================================================
  _clearFloorPlaced() {
    // свечи (меш + два света) и приманки, поставленные на предыдущем этаже
    for (const c of this.candles) this.scene.remove(c.mesh, c.light, c.flame);
    this.candles = [];
    this.decoys = [];
  }

  loadFloorInto(number, seed, opts = {}) {
    // поставленные на прошлом этаже свечи и приманки не должны переехать дальше
    this._clearFloorPlaced();
    if (this.currentFloor) {
      this._clearMonsters();
      this.currentFloor.cleanup();
      this.currentFloor = null;
    }
    const floor = generateFloor(number, seed, this);
    this.scene.add(floor.group);
    this.currentFloor = floor;
    this.currentFloorNumber = number;
    this.elevatorDisplayFloor = number;

    // спавн монстров
    this.spawnMonsterSpecs(floor.monsterSpecs);

    // консьерж — редкий торговец
    if (number >= 10 && number < 100 && Math.random() < 0.12 && floor.waypoints.length) {
      const wp = floor.waypoints[floor.waypoints.length - 1];
      this.spawnMonsterSpecs([{ type: 'concierge', pos: wp.clone() }]);
      this.toast('Консьерж ждёт в дальней комнате. Он иногда обманывает.', '');
    }

    // питание этажа
    if (floor.powerOn !== false) this.elevator.setPower(true);

    // задание
    if (opts.restore) {
      this.taskSystem.spec = floor.taskSpec;
      this.taskSystem.floor = floor;
      this.taskSystem.state = opts.restore.state || TaskState.ACTIVE;
      this.taskSystem.progress = opts.restore.progress || 0;
      this.taskSystem.total = floor.taskSpec?.count || 1;
      this.taskSystem.timeTotal = CONFIG.TASK.TIME + this.taskSystem.timeBonus;
      this.taskSystem.timeLeft = opts.restore.timeLeft ?? this.taskSystem.timeTotal;
      this.taskSystem._announced.clear();
    } else {
      this.taskSystem.start(floor);
    }

    // особые правила этажа
    this.applyFloorRules(floor);

    // подсказки особого этажа
    const name = FLOOR_NAMES[number];
    if (name) {
      this.toast(`ЭТАЖ ${number} · «${name}»`, 'warn');
      this.audio.announce(`Этаж ${number}. ${name}.`);
    }

    // улучшения лифта на этаже
    if (this.elevatorAI.flags.medCabinet && !this.storage.find((s) => s.id === 'medkit')) {
      this.storage.push({ id: 'medkit', count: 1 });
    }
    if (this.elevatorAI.flags.charger) this.player.battery = Math.min(100, this.player.battery + 30);

    this.saveGame();
    this.ui.showHints(this.settings.get('showHints') && number === 1);
  }

  applyFloorRules(floor) {
    // уменьшение игрока (детский сад)
    this.player.scale = floor.flags.shrunk ? 0.55 : 1;
    // полный мрак
    if (floor.flags.pureDark) {
      floor.builder.setPower(false);
      this.toast('Здесь нет электричества. Фонарик — единственный свет.', 'warn');
      if (this.player.battery < 40) this.player.battery = Math.max(this.player.battery, 40);
    }
  }

  spawnMonsterSpecs(specs) {
    for (const spec of specs || []) {
      const m = createMonster(spec, this);
      if (m) this.monsters.push(m);
    }
  }

  _clearMonsters() {
    for (const m of this.monsters) m.dispose();
    this.monsters = [];
  }

  // ============================================================
  // ПОЕЗДКА (главной цикл этажа)
  // ============================================================
  startTravel() {
    if (this.travel) return;
    const from = this.currentFloorNumber;
    const to = from + 1;
    if (to > 100) return;

    this.audio.uiClick();
    this.elevator.setDoors(false);
    this.travel = {
      phase: 'closing',
      t: 0,
      from, to,
      display: from,
      displayT: 0,
      event: this.elevatorAI.decideTravelEvent(to),
      eventDone: false,
      duration: 3.6 + Math.random() * 2.2,
      built: false,
      voidT: 0,
      wrongShown: false,
    };
    // небольшой шанс застревания в шахте — ремонт через люк
    if (Math.random() < this._stallChance) {
      this.travel.stallAt = 1.0 + Math.random() * Math.max(0.4, this.travel.duration - 1.8);
    }
    this.state = STATE.PLAYING;
    if (document.pointerLockElement !== this.canvas) this.input.requestLock();
  }

  updateTravel(dt) {
    const tr = this.travel;
    if (!tr) return;
    tr.t += dt;

    if (tr.phase === 'closing') {
      if (tr.t > 1.3) {
        tr.phase = 'moving';
        tr.t = 0;
        this.audio.elevatorHumStart();
        this.audio.cableTension();
        this.elevator.shake(0.05, tr.duration);
        // генерация следующего этажа во время движения
        if (!tr.built) {
          tr.built = true;
          const seed = (this.floorSeed + tr.to * 7919) >>> 0;
          tr.seed = seed;
          this.loadFloorInto(tr.to, seed);
          // игрок остаётся в лифте — вернуть позицию
          this.player.position.set(0, 0, 0.2);
          this.player.velocity.set(0, 0, 0);
        }
        // применяем событие
        this.applyTravelEvent(tr.event, tr);
      }
      return;
    }

    if (tr.phase === 'moving') {
      // застревание в шахте: ремонт мотора руками через люк на крыше
      if (!tr.stallDone && tr.stallAt != null && tr.t >= tr.stallAt) {
        this._startStall(tr);
        return;
      }
      if (tr.stalled) {
        this._updateStall(dt, tr);
        return;
      }
      // табло бежит
      tr.displayT += dt;
      if (tr.displayT > 0.14) {
        tr.displayT = 0;
        tr.display = Math.min(tr.to, tr.display + 1 + (Math.random() > 0.7 ? 1 : 0));
        this.elevatorDisplayFloor = tr.display;
        this.elevator.setFloorDisplay(tr.display, this.huntActive);
        if (Math.random() < 0.3) this.audio.cableTension();
      }
      // тряска уже идёт
      if (tr.t > tr.duration) {
        tr.phase = 'arriving';
        tr.t = 0;
        this.audio.elevatorHumStop(0.8);
        this.audio.cableTension();
        this.elevator.shake(0.12, 0.5);
        this.elevatorDisplayFloor = tr.to;
        // «неправильный» номер этажа
        if (tr.wrongFloor) {
          this.elevator.setFloorDisplay(tr.wrongFloor, true);
        } else {
          this.elevator.setFloorDisplay(tr.to);
        }
      }
      return;
    }

    if (tr.phase === 'arriving') {
      if (!tr.doorsOpening && tr.t > 0.9) {
        tr.doorsOpening = true;
        if (tr.voidDoors) {
          // двери открываются в пустоту — этаж «загружается» с задержкой
          this.elevator.setDoors(true);
          this.audio.doorSqueak(true);
          this.toast('За дверями — пустота...', 'warn');
          this.postfx.pulseWarp(0.8);
          tr.voidT = 1.8;
        } else {
          this.elevator.setDoors(true);
        }
      }
      if (tr.voidDoors && tr.voidT > 0) {
        tr.voidT -= dt;
        if (tr.voidT <= 0) {
          // «этаж появился»
          if (this.currentFloor) this.currentFloor.group.visible = true;
          for (const m of this.monsters) m.mesh.visible = true;
          this.floorFlickerIn();
          this.elevator.setDoors(true);
        }
      }
      if (tr.t > (tr.voidDoors ? 3.4 : 2.6)) {
        this.travel = null;
        this.onArrival(tr);
      }
    }
  }

  // ============================================================
  // ЗАСТРЕВАНИЕ В ШАХТЕ — люк на крыше кабины, ремонт руками
  // ============================================================
  _startStall(tr) {
    tr.stallDone = true;
    tr.stalled = true;
    this._onRoof = false;
    this._stallRepair = 0;
    this._stallRepaired = false;
    this.audio.elevatorHumStop(0.4);
    this.audio.hitMetal();
    this.elevator.shake(0.16, 0.9);
    this.elevator.stalled = true;
    try { this.postfx.pulseWarp(0.6); } catch { /* ignore */ }
    // вокруг кабины — шахта: прячем ещё не загруженный этаж и существ
    this._stallFloorHidden = false;
    if (this.currentFloor && this.currentFloor.group.visible) {
      this.currentFloor.group.visible = false;
      this._stallFloorHidden = true;
    }
    this._stallMonstersHidden = [];
    for (const m of this.monsters) {
      if (m.mesh.visible) { m.mesh.visible = false; this._stallMonstersHidden.push(m); }
    }
    this._buildStallScene();
    this._stallScene.visible = true;
    this.toast('Лифт застрял в шахте! Мотор сдох — выбирайся через люк сверху и чини руками.', 'warn');
    this.audio.alarm();
  }

  _buildStallScene() {
    if (this._stallScene) return;
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x171912, roughness: 1 });
    const mk = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    // стены шахты (визуально совпадают с коллизиями-«трубами»)
    mk(0.25, 17, 4.4, -1.44, 6.5, 0);
    mk(0.25, 17, 4.4, 1.44, 6.5, 0);
    mk(3.1, 17, 0.25, 0, 6.5, -1.94);
    mk(3.1, 17, 0.25, 0, 6.5, 1.94);
    mk(3.4, 0.3, 4.6, 0, -1.6, 0);   // дно шахты
    mk(3.4, 0.3, 4.6, 0, 15, 0);     // верх шахты
    // холодный фонарь сверху — слабый свет на крыше
    const light = new THREE.PointLight(0x9fb4d8, 2.6, 16, 1.4);
    light.position.set(0, 7.5, 0.4);
    g.add(light);

    // ---- люк: дырки и крышка сверху (сама крышка люка — постоянная, в кабине) ----
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x565a4e, roughness: 0.6, metalness: 0.7 });
    const holeMat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
    this._stallHoleIn = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), holeMat);
    this._stallHoleIn.rotation.x = Math.PI / 2;
    this._stallHoleIn.position.set(0, 2.614, 0.6);
    this._stallHoleIn.visible = false;
    g.add(this._stallHoleIn);
    this._stallHoleOut = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), holeMat);
    this._stallHoleOut.rotation.x = -Math.PI / 2;
    this._stallHoleOut.position.set(0, 2.726, 0.6);
    this._stallHoleOut.visible = false;
    g.add(this._stallHoleOut);
    this._stallHatchOut = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.9), plateMat);
    this._stallHatchOut.position.set(0, 2.75, 0.6);
    g.add(this._stallHatchOut);

    // ---- мёртвый мотор на крыше ----
    const motorMat = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.5, metalness: 0.8 });
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.5), motorMat);
    motor.position.set(0, 2.92, -1.1);
    g.add(motor);
    const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 12), motorMat);
    pulley.rotation.z = Math.PI / 2;
    pulley.position.set(0, 3.18, -1.1);
    g.add(pulley);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 9, 6), motorMat);
    cable.position.set(0, 7.7, -1.1);
    g.add(cable);
    this._stallSpark = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffaa33 }),
    );
    this._stallSpark.position.set(0.2, 3.05, -0.9);
    g.add(this._stallSpark);

    this.scene.add(g);
    this._stallScene = g;

    // коллизии: крыша кабины + «труба» вокруг неё (не даёт упасть)
    const B = (a, b, c, d, e, f) => new THREE.Box3(new THREE.Vector3(a, b, c), new THREE.Vector3(d, e, f));
    this._stallRoofBB = B(-1.3, 2.7, -1.8, 1.3, 2.72, 1.8);
    this._stallColliders = [
      this._stallRoofBB,
      B(-1.6, 2.6, -2.0, -1.3, 8, 2.0),
      B(1.3, 2.6, -2.0, 1.6, 8, 2.0),
      B(-1.6, 2.6, -2.0, 1.6, 8, -1.8),
      B(-1.6, 2.6, 1.8, 1.6, 8, 2.0),
    ];

    // интерактивы (mesh.userData.interact — формат raycastInteract)
    const api = (mesh, a) => { mesh.userData.interact = a; return mesh; };
    const self = this;
    this._stallInteractables = [
      api(this._stallHoleOut, {
        type: 'hatch-out',
        when: (game) => !!(game.travel && game.travel.stalled && game._onRoof),
        getPrompt: () => (self._stallRepaired
          ? '[E] Спуститься в лифт'
          : '[E] Спуститься в лифт (мотор ещё не починен)'),
        interact: () => self._climbDown(),
      }),
      api(motor, {
        type: 'motor',
        when: (game) => !!(game.travel && game.travel.stalled && game._onRoof),
        getPrompt: () => (self._stallRepaired
          ? 'Мотор работает. Спускайся в лифт.'
          : `[E] Починить мотор руками (${self._stallRepair}/3)`),
        interact: () => self._repairMotor(),
      }),
    ];
  }

  _climbToRoof() {
    if (!this.travel || !this.travel.stalled || this._onRoof) return;
    this._onRoof = true;
    this.elevator.hatchPlate.visible = false;
    this._stallHoleIn.visible = true;
    this._stallHoleOut.visible = true;
    this.player.position.set(0, 2.74, 0.6);
    this.player.velocity.set(0, 0, 0);
    this.player.grounded = false;
    this.audio.switchClack();
    this.audio.doorSqueak(true);
    this.toast('Ты на крыше лифта. Мотор мёртв — почини его руками.', 'warn');
  }

  _climbDown() {
    if (!this.travel || !this.travel.stalled || !this._onRoof) return;
    this._onRoof = false;
    this.elevator.hatchPlate.visible = true;
    this._stallHoleIn.visible = false;
    this._stallHoleOut.visible = false;
    this.player.position.set(0, 0, 0.2);
    this.player.velocity.set(0, 0, 0);
    this.player.grounded = true;
    this.audio.switchClack();
    if (this._stallRepaired) {
      this._resumeFromStall();
    } else {
      this.toast('Лифт не поедет, пока мотор не починен. Вылезай обратно наверх.', 'warn');
    }
  }

  _repairMotor() {
    if (!this.travel || !this.travel.stalled || !this._onRoof || this._stallRepaired) return;
    this._stallRepair++;
    this.audio.switchClack();
    this.elevator.shake(0.05, 0.3);
    if (this._stallRepair >= 3) {
      this._stallRepaired = true;
      this._stallSpark.material.color.set(0x66ff88);
      this.audio.powerOn();
      this.toast('Мотор завёлся! Спускайся в лифт и продолжай путь.', 'good');
    } else {
      this.toast(`Ремонт руками: ${this._stallRepair}/3 — дёргаешь трос.`, '');
    }
  }

  _resumeFromStall() {
    const tr = this.travel;
    if (!tr || !tr.stalled) return;
    tr.stalled = false;
    this.elevator.stalled = false;
    this._stallScene.visible = false;
    if (this._stallFloorHidden && this.currentFloor) this.currentFloor.group.visible = true;
    for (const m of this._stallMonstersHidden) m.mesh.visible = true;
    this._stallMonstersHidden = [];
    this._stallFloorHidden = false;
    this.player.position.set(0, 0, 0.2);
    this.player.velocity.set(0, 0, 0);
    this.player.grounded = true;
    this.audio.elevatorHumStart();
    this.elevator.shake(0.05, 1.6);
    this.toast('Лифт продолжает путь.', 'good');
  }

  _updateStall(dt) {
    // крышка люка съезжает в сторону, когда игрок наверху
    if (this._stallHatchOut) {
      const target = this._onRoof ? 0.95 : 0;
      const p = this._stallHatchOut.position;
      p.x += (target - p.x) * Math.min(1, dt * 5);
    }
    // искры мёртвого мотора
    if (this._stallSpark) {
      this._stallSpark.visible = this._stallRepaired ? true : Math.random() < 0.4;
    }
    // страховка: не упасть с крыши мимо коллизий
    if (this._onRoof && this.player.position.y < 1.5) {
      this.player.position.set(0, 2.74, 0.6);
      this.player.velocity.set(0, 0, 0);
    }
  }

  _resetStallState() {
    this._onRoof = false;
    this._stallRepair = 0;
    this._stallRepaired = false;
    this._stallFloorHidden = false;
    this._stallMonstersHidden = [];
    if (this._stallScene) this._stallScene.visible = false;
    if (this.elevator) {
      this.elevator.stalled = false;
      if (this.elevator.hatchPlate) this.elevator.hatchPlate.visible = true;
    }
  }

  onArrival(tr) {
    // страховка: если прибыли «с крыши» (например, принудительное прибытие)
    if (this._onRoof || (this._stallScene && this._stallScene.visible)) {
      this._resetStallState();
      this.player.position.set(0, 0, 0.2);
      this.player.velocity.set(0, 0, 0);
      this.player.grounded = true;
    }
    // восстановление номера, если врало табло
    if (tr.wrongFloor) {
      this.elevator.setFloorDisplay(tr.to);
      this.elevatorDisplayFloor = tr.to;
      this.toast('...нет. Это этаж ' + tr.to + '.', 'warn');
      this.audio.glitch();
    }
    if (tr.symbols) this.elevator.resetButtons();
    if (tr.powerCut) this.elevator.setPower(this.currentFloor.powerOn !== false);
    if (tr.mirrorOff) {
      setTimeout(() => this.elevator.setReflection(true), 9000);
    }
    if (tr.passengerSpawned) { /* пассажир остаётся до следующей поездки */ }

    // связь лифта с игроком
    this.elevatorAI.checkThresholds(this);
    this.elevatorAI.record('floor_time', 0);

    // фаза охоты снимается по прибытию
    if (this.huntActive) this.endHuntOnArrival();

    this.audio.uiClick();
    this.toast(`Прибыли: этаж ${this.currentFloorNumber}.`, 'good');

    // особый этаж — объявление уже прозвучало в loadFloorInto
    if (this.currentFloorNumber === 100) {
      this.toast('Сотый этаж. Дальше — только выбор.', 'warn');
      this.audio.announce('Сотый этаж. Спасибо, что ездили с нами.');
    }

    // отложенная лавка: игрок уехал раньше, чем сработал таймер открытия
    if (this._shopPending) {
      this._shopPending = false;
      if (this.state === STATE.PLAYING) this.openShop();
    }
  }

  floorFlickerIn() {
    const fl = this.currentFloor;
    if (!fl) return;
    let step = 0;
    const iv = setInterval(() => {
      step++;
      const on = step % 2 === 1;
      fl.builder.setPower(on && fl.powerOn !== false);
      if (step >= 5) {
        clearInterval(iv);
        fl.builder.setPower(fl.powerOn !== false && !fl.flags.pureDark);
        this.audio.powerOn();
      }
    }, 160);
  }

  applyTravelEvent(key, tr) {
    switch (key) {
      case 'knock':
        this.audio.knock(2 + Math.floor(Math.random() * 3));
        this.toast('Стук снаружи закрытых дверей.', 'warn');
        break;
      case 'announce':
        this.audio.announce(this.elevatorAI.pickAnnouncement());
        break;
      case 'cable':
        this.audio.cableTension();
        this.elevator.shake(0.08, 2.5);
        break;
      case 'mirror':
        this.elevator.setReflection(false);
        tr.mirrorOff = true;
        break;
      case 'blood':
        this._spawnBloodTrails();
        break;
      case 'phone':
        this.audio.phoneRing();
        break;
      case 'passenger':
        this.spawnPassenger();
        break;
      case 'drop':
        this.elevator.shake(0.2, 1.6);
        this.audio.cableTension();
        this.toast('Лифт просел на несколько этажей...', 'warn');
        break;
      case 'stuck':
        tr.duration *= 1.9;
        this.toast('Лифт застрял... потом поехал.', 'warn');
        this.audio.hitMetal();
        break;
      case 'wrong_floor':
        tr.wrongFloor = tr.to + (Math.random() > 0.5 ? 3 : -2) || -3;
        break;
      case 'power_cut':
        tr.powerCut = true;
        this.elevator.setPower(false);
        this.audio.powerFail();
        break;
      case 'symbols':
        tr.symbols = true;
        this.elevator.scrambleButtons(['▮', 'Ω', '7?', 'Ж', '▓', 'Ω', '▮', '34', 'Ж', '?']);
        this.toast('Кнопки панели изменились.', 'warn');
        break;
      case 'void_doors':
        tr.voidDoors = true;
        if (this.currentFloor) {
          this.currentFloor.group.visible = false;
          for (const m of this.monsters) m.mesh.visible = false;
        }
        break;
      case 'negative_floor':
        tr.wrongFloor = -(1 + Math.floor(Math.random() * 40));
        break;
      case 'help_light':
        if (this.currentFloor && !this.currentFloor.flags.pureDark) {
          this.currentFloor.builder.setPower(true);
          this.currentFloor.powerOn = true;
          this.toast('Лифт включил свет за вас.', 'good');
          this.elevatorAI.record('helped');
        }
        break;
      case 'early_open':
        this.elevator.doorSpeedMult = 2;
        setTimeout(() => { this.elevator.doorSpeedMult = 1; }, 4000);
        this.toast('Двери открываются раньше, чем вы попросили.', '');
        break;
      case 'secret_hint':
        this.toast('Под ковриком кабины лежит что-то блестящее...', '');
        this.tokens += 3;
        this.audio.coin();
        break;
      default: break;
    }
  }

  _spawnBloodTrails() {
    const fl = this.currentFloor;
    if (!fl) return;
    const mat = new THREE.MeshBasicMaterial({ color: 0x4a0f0a, transparent: true, opacity: 0.85 });
    let z = 4;
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Mesh(new THREE.CircleGeometry(0.12 + Math.random() * 0.16, 8), mat);
      c.rotation.x = -Math.PI / 2;
      c.position.set((Math.random() - 0.5) * 1.6, 0.012, z + Math.random() * 2);
      fl.group.add(c);
      z += 1.2 + Math.random();
    }
    this.toast('Кровавые следы ведут вглубь этажа.', 'warn');
  }

  spawnPassenger() {
    // «пассажир» появляется в углу кабины
    if (this.monsters.some((m) => m.type === 'passenger' && !m.dead)) return;
    const m = createMonster({
      type: 'passenger',
      pos: new THREE.Vector3(-0.95, 0, -1.35),
    }, this);
    if (m) {
      m.facing = 0.6;
      this.monsters.push(m);
      this.toast('В кабине появился пассажир.', 'warn');
      this.audio.growl(0);
      this.elevatorAI.changeRelation(-2);
    }
  }

  // ============================================================
  // ЗАВЕРШЕНИЕ ЭТАЖА / НАГРАДЫ
  // ============================================================
  finishFloor(failed = false) {
    if (this.taskSystem.state === TaskState.DONE && this._finishing) return;
    this._finishing = true;
    setTimeout(() => { this._finishing = false; }, 500);

    let reward = CONFIG.PROGRESS.TOKENS_PER_FLOOR;
    if (!failed) {
      const perfect = this.taskSystem.timeLeft > this.taskSystem.timeTotal * 0.5;
      if (perfect) reward += CONFIG.PROGRESS.TOKENS_BONUS_PERFECT;
      this.elevatorAI.record('task_done');
      if (perfect) this.elevatorAI.record('fast_return');
    } else {
      reward = Math.ceil(reward * 0.4);
      this.elevatorAI.record('hunt_fail', 0); // уже записано при старте охоты
    }
    if (this.elevatorAI.flags.expanded) reward += 3;
    this.tokens += reward;
    this.audio.coin();
    this.toast(failed ? `Вы спаслись, но в спешке. Жетоны: +${reward}` : `Задание выполнено! Жетоны: +${reward}`, failed ? 'warn' : 'good');

    // сброс правил этажа
    this.player.scale = 1;
    this.huntActive = false;
    this.postfx.setDarkness(0);
    this.elevator.setPower(true);
    this.elevator.setReflection(true);
    this.elevator.resetButtons();
    this.audio.stopChase(1);

    // убрать пассажира — он «выходит»
    const pass = this.monsters.find((m) => m.type === 'passenger' && !m.dead);
    if (pass) { pass.dispose(); this.monsters = this.monsters.filter((m) => m !== pass); }

    this.taskSystem.state = TaskState.NONE;
    this.saveGame();

    // лавка лифта (не во время поездки — иначе UI заморозит движение лифта)
    setTimeout(() => {
      if (this.travel) { this._shopPending = true; return; }
      if (this.state === STATE.PLAYING) this.openShop();
    }, 600);
  }

  // ============================================================
  // ФАЗА ОХОТЫ
  // ============================================================
  startHuntPhase() {
    if (this.huntActive) return;
    const playerInside = this.elevator.contains(this.player.position);
    this.elevatorAI.record('hunt_fail');

    if (playerInside) {
      // игрок в лифте — кабина уезжает «не туда» и возвращается с потерями
      this.toast('Лифт закрыл двери раньше времени и увёз вас мимо этажа...', 'warn');
      this.audio.doorSlam();
      this.elevatorAI.changeRelation(-6);
      setTimeout(() => this.finishFloor(true), 1800);
      return;
    }

    this.huntActive = true;
    this.audio.alarm();
    this.audio.announce('Внимание. Начинается фаза охоты. Пожалуйста, не бегайте.');
    this.toast('ФАЗА ОХОТЫ. Двери закрыты. Ищите аварийную кнопку!', 'warn');
    this.elevator.setDoors(false);
    this.elevator.setPower(false);
    this.elevator.flickerBurst(4);
    this.currentFloor?.builder.setPower(false);
    this.postfx.setDarkness(0.45);
    this.audio.startChase();

    // аварийная кнопка в дальней точке этажа
    const wp = this.currentFloor?.waypoints?.length
      ? this.currentFloor.waypoints[this.currentFloor.waypoints.length - 1]
      : new THREE.Vector3(0, 0, 14);
    const side = wp.x >= 0 ? -1 : 1;
    this.currentFloor?.builder.emergencyCall(side * 1.45, 1.4, wp.z, side > 0 ? -Math.PI / 2 : Math.PI / 2, this);

    // все монстры — в погоню
    for (const m of this.monsters) {
      if (m.dead || m.type === 'concierge') continue;
      m.lastKnown = this.player.position.clone();
      m.setState('chase');
      m.aggro = true;
      m.noiseMemory = 8;
    }
  }

  callElevatorAfterHunt() {
    if (!this.huntActive) return;
    this.audio.alarm();
    this.elevator.shake(0.15, 2);
    this.toast('Лифт идёт к вам...', 'good');
    setTimeout(() => {
      if (!this.huntActive) return;
      this.elevator.setPower(true);
      this.elevator.setDoors(true);
      this.audio.doorSqueak(true);
      this.taskSystem.onElevatorCalled();
      this.elevatorAI.record('emergency');
      this.postfx.setDarkness(0);
      this.audio.stopChase(1.5);
    }, 2600);
  }

  callElevatorAnywhere() {
    // аварийный ключ — выйти из любой ситуации
    if (this.elevator.contains(this.player.position)) { this.toast('Вы уже в лифте.', ''); return; }
    this.audio.alarm();
    this.toast('Аварийный ключ вызвал кабину.', 'good');
    this.huntActive = false;
    this.postfx.setDarkness(0);
    this.audio.stopChase(1);
    this.elevator.setPower(true);
    this.elevator.setDoors(true);
    this.taskSystem.onElevatorCalled?.();
    if (this.taskSystem.state === TaskState.HUNT) this.taskSystem.state = TaskState.RETURN;
    this.elevatorAI.record('emergency');
  }

  endHuntOnArrival() {
    this.huntActive = false;
    this.postfx.setDarkness(0);
    this.audio.stopChase(1);
    this.elevator.setPower(true);
    this.currentFloor?.builder.setPower(this.currentFloor.powerOn !== false);
  }

  huntTimeout() {
    this.toast('Вас не дождались. Лифт ушёл.', 'warn');
    this.player.die('hunt');
  }

  // ============================================================
  // СМЕРТЬ / ВОЗРОЖДЕНИЕ
  // ============================================================
  onPlayerDeath(source) {
    if (this.state === STATE.DEAD) return;
    this.state = STATE.DEAD;
    this.input.exitLock();
    this.audio.stopChase(0.5);
    this.audio.powerFail();
    this.elevatorAI.record('death');
    this.ui.showHUD(false);
    this.ui.showHints(false);
    this.ui.showDeath(source);
    this.saveGame();
  }

  respawn() {
    this.ui.hideAll();
    this.state = STATE.PLAYING;
    this.ui.showHUD(true);
    // возврат в лифт
    this.player.reset(0, 0, 0);
    this.player.dead = false;
    this.player.health = 70;
    this.player.sanity = Math.max(30, this.player.sanity);
    this.player.stamina = 100;
    this.huntActive = false;
    this.postfx.setDarkness(0);
    this.elevator.setPower(true);
    this.elevator.setDoors(true, true);
    this.audio.stopChase(0.5);
    this.audio.startDrone();
    // монстры — на точки спавна
    for (const m of this.monsters) {
      if (m.dead) continue;
      m.position.copy(m.spawnPos);
      m.mesh.position.copy(m.spawnPos);
      m.setState('patrol');
      m.aggro = false;
    }
    // таймер охоты сбрасывается, задание продолжается
    if (this.taskSystem.state === TaskState.HUNT) {
      this.taskSystem.state = TaskState.ACTIVE;
      this.taskSystem.timeLeft = 45;
      this.elevator.setDoors(true);
      this.currentFloor?.builder.emergencyCallCleanup?.();
    }
    this.toast('Лифт подобрал вас. Осторожнее.', 'warn');
    this.input.requestLock();
    this.saveGame();
  }

  loadFromDeath() {
    this.ui.hideAll();
    const data = SaveManager.read();
    if (data) { this.state = STATE.MENU; this.continueGame(); }
    else { this.ui.toast('Сохранение не найдено.', 'warn'); this.respawn(); }
  }

  deathToMenu() {
    this.state = STATE.MENU;
    this._resetRun();
    this.ui.showMainMenu();
    this.postfx.renderPass.scene = this.menuScene;
    this.postfx.renderPass.camera = this.menuCamera;
  }

  // ============================================================
  // КОНЦОВКИ
  // ============================================================
  triggerEnding(doorKey) {
    let key = doorKey;
    const rel = this.elevatorAI.relation;
    const notes = this.player.countItem('note1') + this.player.countItem('note2') + this.player.countItem('note3') + this.player.countItem('note4') + this.player.countItem('note5')
      + this.elevatorAI.memory.notesRead;
    if (doorKey === 'good' && rel >= 50 && this.elevatorAI.memory.notesRead >= 4) key = 'true';
    if (doorKey === 'secret' && !(this.elevatorAI.memory.helpedByElevator >= 2 && rel > 0)) key = 'cyclic';

    this.state = STATE.ENDING;
    this.input.exitLock();
    this.audio.stopChase(0.3);
    this.audio.stopDrone(2);
    this.audio.announce('Поездка окончена. Спасибо, что ездили с нами.');
    SaveManager.clear();
    this.ui.showEnding(key);
  }

  endingToMenu() {
    this.state = STATE.MENU;
    this._resetRun();
    this.ui.showMainMenu();
    this.postfx.renderPass.scene = this.menuScene;
    this.postfx.renderPass.camera = this.menuCamera;
    this.audio.startDrone();
  }

  // ============================================================
  // СОХРАНЕНИЕ
  // ============================================================
  saveGame() {
    if (!this.currentFloor) return;
    SaveManager.write({
      floor: this.currentFloorNumber,
      seed: this.floorSeed,
      tokens: this.tokens,
      elevatorAI: this.elevatorAI.toJSON(),
      storage: this.storage,
      lobbyCode: this.lobbyCode,
      player: {
        health: this.player.health,
        stamina: this.player.stamina,
        sanity: this.player.sanity,
        battery: this.player.battery,
        slots: this.player.slots,
        inventory: this.player.inventory.map((s) => (s ? { ...s } : null)),
      },
      task: this.taskSystem.spec ? {
        state: this.taskSystem.state,
        progress: this.taskSystem.progress,
        timeLeft: Math.max(10, this.taskSystem.timeLeft),
      } : null,
    });
  }

  saveAndExit() {
    this.saveGame();
    this.state = STATE.MENU;
    this._resetRun();
    this.ui.showMainMenu();
    this.postfx.renderPass.scene = this.menuScene;
    this.postfx.renderPass.camera = this.menuCamera;
    this.input.exitLock();
    this.audio.elevatorHumStop(0.5);
    this.ui.toast('Сохранено.', 'good');
  }

  // ============================================================
  // ИНВЕНТАРЬ / ЯЩИК / ЛАВКА
  // ============================================================
  openInventory() {
    if (this.state !== STATE.PLAYING) return;
    this.state = STATE.UI;
    this._uiName = 'inventory';
    this.input.exitLock();
    this.ui.openInventory();
  }

  closeInventory() {
    this.ui.screens['inventory-screen'].style.display = 'none';
    this._closeUI();
  }

  useInventoryItem() {
    this.player.useSelected();
    this.ui.renderInventory();
  }

  dropSelectedItem() {
    if (this.state === STATE.PLAYING) {
      const item = this.player.selectedItem();
      if (!item) return;
      const dir = this.player.getLookDir();
      const pos = this.player.position.clone().add(dir.multiplyScalar(1.4));
      pos.y = 0.25;
      const mesh = makeItemMesh(item.id, ITEMS[item.id]);
      mesh.position.copy(pos);
      if (!this.currentFloor) return;
      this.currentFloor.group.add(mesh);
      const def = ITEMS[item.id];
      const api = {
        type: 'item', itemId: item.id,
        getPrompt: () => `[E] Взять: ${def.name}`,
        interact: (p, g) => {
          if (p.addItem(item.id, item.count)) {
            g.audio.pickup();
            mesh.visible = false;
            this.currentFloor.builder.removeInteract(mesh);
          } else g.toast('Инвентарь полон.', 'warn');
        },
        update: () => {},
      };
      mesh.userData.interact = api;
      this.currentFloor.builder.interactables.push(mesh);
      this.player.removeSlot(this.player.selected);
      this.audio.swing();
      // бросок создаёт шум
      this.bus.emit('noise', { pos, radius: 14, kind: 'drop' });
      this.toast(`Выброшено: ${def.name}`, '');
    } else if (this._uiName === 'inventory') {
      this.player.removeSlot(this.player.selected);
      this.ui.renderInventory();
      this.audio.swing();
    }
  }

  openStorage() {
    if (this.state !== STATE.PLAYING) return;
    this.state = STATE.UI;
    this._uiName = 'storage';
    this.input.exitLock();
    this.ui.openStorage();
  }

  closeStorage() {
    this.ui.screens['storage-screen'].style.display = 'none';
    this._closeUI();
  }

  storageCapacity() { return 6 + (this.elevatorAI.flags.expanded ? 4 : 0); }

  openShop() {
    if (this.state !== STATE.PLAYING) return;
    this.state = STATE.UI;
    this._uiName = 'shop';
    this.input.exitLock();
    this.ui.openShop();
  }

  closeShop() {
    this.ui.screens['shop-screen'].style.display = 'none';
    this._closeUI();
  }

  showNote(n) {
    this.elevatorAI.record('note');
    if (this.state === STATE.PLAYING) {
      this.state = STATE.UI;
      this._uiName = 'note';
      this.input.exitLock();
    }
    this.ui.showNote(n);
  }

  closeNote() {
    this._closeUI();
  }

  _closeUI() {
    this.ui.hideAll();
    this._uiName = null;
    if (this.state === STATE.UI) {
      this.state = STATE.PLAYING;
      if (!this.player.dead) this.input.requestLock();
    }
  }

  applyUpgrades() {
    this.player.slots = Math.min(CONFIG.INVENTORY.MAX_SLOTS, CONFIG.INVENTORY.BASE_SLOTS + this.elevatorAI.flags.extraSlots);
  }

  // ============================================================
  // ПАУЗА
  // ============================================================
  pause() {
    if (this.state !== STATE.PLAYING) return;
    this.state = STATE.PAUSED;
    this.ui.showPause();
    this.input.exitLock();
    this.touch?.releaseAll();
  }

  resume() {
    if (this.state !== STATE.PAUSED) return;
    this.ui.hideAll();
    this.state = STATE.PLAYING;
    this.input.requestLock();
  }

  // ============================================================
  // ВЗАИМОДЕЙСТВИЕ / БОЙ / СОБЫТИЯ
  // ============================================================
  onTargetInteract(api) {
    this.taskSystem.onTargetInteract(api);
  }

  // реакция мира на шум (монстры подписаны отдельно)
  _onNoise(n) {
    if (this.state !== STATE.PLAYING) return;
    if (n.kind === 'drop' && Math.random() < 0.35) this.audio.hitMetal();
    if (this.player.sanity < 45 && Math.random() < 0.12) {
      this.audio.whisper((Math.random() - 0.5) * 1.5, 0.12);
    }
    // шум в лифте пугает пассажира
    if (this.elevator.contains(n.pos)) {
      const pass = this.monsters.find((m) => m.type === 'passenger' && !m.dead);
      if (pass && !pass.aggro && Math.random() < 0.2) {
        this.audio.growl(0);
        this.toast('Пассажир вздрогнул.', 'warn');
      }
    }
  }

  onFloorPowerRestored() {
    this.currentFloor?.onPowerRestored?.();
    this.taskSystem.onPowerRestored();
    this.elevator.setPower(true);
  }

  onValveClosed() {
    this.currentFloor?.onValveClosed?.();
  }

  onPhoneUse() {
    // случайное событие со стационарного телефона
    const roll = Math.random();
    if (roll < 0.3) {
      this.audio.announce(this.elevatorAI.pickAnnouncement());
      this.toast('Громкоговоритель оживил...', 'warn');
    } else if (roll < 0.6) {
      this.audio.whisper(0, 0.3);
      this.player.sanity = Math.max(0, this.player.sanity - 5);
      this.toast('В трубке — шёпот. Он знает, где вы.', 'warn');
    } else {
      this.audio.phoneRing();
      this.toast('Линия мертва. Но звонок повторится.', '');
    }
  }

  onItemPicked(id) {
    this.taskSystem.onItemPicked(id);
  }

  onMonsterKilled(m) {
    this.elevatorAI.record('monster_kill');
    this.tokens += 5;
    this.audio.coin();
    this.toast('Существо уничтожено. Жетоны: +5', 'good');
    // добыча
    if (this.currentFloor && Math.random() < 0.5) {
      const drop = Math.random() > 0.5 ? 'battery' : 'medkit';
      spawnWorldItem(this.currentFloor.builder, this, drop, m.position.x, m.position.z, 0.3);
    }
    this.taskSystem.onMonsterKilled();
  }

  onMelee({ dir, origin }) {
    let hit = false;
    for (const m of this.monsters) {
      if (m.dead) continue;
      const to = new THREE.Vector3(m.position.x - origin.x, 0, m.position.z - origin.z);
      const dist = to.length();
      if (dist > 2.2) continue;
      to.normalize();
      const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
      if (to.dot(flat) < 0.55) continue;
      const dmg = this.player.selectedItem()?.id === 'crowbar' ? 35 : 12;
      m.takeDamage(dmg, flat);
      hit = true;
      break;
    }
    if (!hit && Math.random() < 0.5) this.audio.hitMetal();
  }

  spawnNoiseDecoy(pos, duration) {
    this.decoys.push({ pos: pos.clone(), t: duration, iv: 0 });
  }

  spawnCandle(pos) {
    const light = new THREE.PointLight(0xffb060, 3.2, 7, 2);
    light.position.set(pos.x, 0.5, pos.z);
    this.scene.add(light);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0xd8d2b8, emissive: 0xffa040, emissiveIntensity: 0.4 }),
    );
    mesh.position.set(pos.x, 0.08, pos.z);
    this.scene.add(mesh);
    const flame = new THREE.PointLight(0xffc070, 1.6, 3.5, 2);
    flame.position.set(pos.x, 0.28, pos.z);
    this.scene.add(flame);
    this.candles.push({ light, flame, mesh, t: 90, seed: Math.random() * 100 });
  }

  // ============================================================
  // ВИДИМОСТЬ / СВЕТ (для ИИ)
  // ============================================================
  playerVisibleTo(pos, range, halfAngle) {
    const cam = this.camera;
    const dx = pos.x - cam.position.x;
    const dz = pos.z - cam.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range) return false;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const to = new THREE.Vector3(dx, 0, dz).normalize();
    const flatFwd = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
    if (flatFwd.lengthSq() < 0.001) return false;
    const ang = Math.acos(THREE.MathUtils.clamp(flatFwd.dot(to), -1, 1));
    if (ang > halfAngle) return false;
    return this.hasLineOfSight(cam.position, new THREE.Vector3(pos.x, 1.4, pos.z));
  }

  hasLineOfSight(from, to) {
    const dir = to.clone().sub(from);
    const dist = dir.length();
    if (dist < 0.1) return true;
    dir.normalize();
    const ray = new THREE.Ray(from, dir);
    const hit = new THREE.Vector3();
    const colliders = this.getActiveColliders();
    for (const bb of colliders) {
      const p = ray.intersectBox(bb, hit);
      if (p && p.distanceTo(from) < dist - 0.2) return false;
    }
    return true;
  }

  isMonsterLit(m) {
    if (!this.flashlight.on) return false;
    const dist = this.camera.position.distanceTo(new THREE.Vector3(m.position.x, 1.2, m.position.z));
    if (dist > CONFIG.FLASHLIGHT.RANGE) return false;
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    const to = new THREE.Vector3(m.position.x - this.camera.position.x, 1.2 - this.camera.position.y, m.position.z - this.camera.position.z);
    const flat = new THREE.Vector3(to.x, 0, to.z);
    if (flat.length() < 0.001) return true;
    const ang = Math.acos(THREE.MathUtils.clamp(fwd.clone().setY(0).normalize().dot(flat.clone().normalize()), -1, 1));
    if (ang > CONFIG.FLASHLIGHT.ANGLE + 0.1) return false;
    return this.hasLineOfSight(this.camera.position, new THREE.Vector3(m.position.x, 1.2, m.position.z));
  }

  isAreaLit(pos) {
    if (this.elevator.contains(pos)) return this.elevator.powerOn;
    const fl = this.currentFloor;
    if (fl) {
      for (const L of fl.builder.lights) {
        if (!L.enabled || L.light.intensity <= 0.2) continue;
        if (L.light.position.distanceTo(pos) < L.light.distance * 0.75) return true;
      }
    }
    for (const c of this.candles) {
      if (c.t > 0 && Math.hypot(c.light.position.x - pos.x, c.light.position.z - pos.z) < 5) return true;
    }
    return false;
  }

  nearestThreat() {
    let best = 999;
    for (const m of this.monsters) {
      if (m.dead || m.type === 'concierge') continue;
      const d = Math.hypot(m.position.x - this.player.position.x, m.position.z - this.player.position.z);
      if (d < best) best = d;
    }
    return best;
  }

  // ============================================================
  // ГАЛЛЮЦИНАЦИИ (низкий рассудок)
  // ============================================================
  _silhouetteTexture() {
    if (this._silhouetteTex) return this._silhouetteTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(64, 40, 22, 30, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(64, 60);
    ctx.bezierCurveTo(30, 90, 26, 170, 34, 250);
    ctx.lineTo(94, 250);
    ctx.bezierCurveTo(102, 170, 98, 90, 64, 60);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    this._silhouetteTex = tex;
    return tex;
  }

  updateHallucinations(dt) {
    const sanity = this.player.sanity;
    // убрать старые
    for (let i = this.hallucinations.length - 1; i >= 0; i--) {
      const h = this.hallucinations[i];
      h.t -= dt;
      if (h.mesh.material) h.mesh.material.opacity = Math.min(0.85, h.t * 1.2);
      if (h.t <= 0) {
        this.scene.remove(h.mesh);
        this.hallucinations.splice(i, 1);
      }
    }
    if (this.state !== STATE.PLAYING || sanity > 45) return;

    const chance = sanity < 15 ? 0.5 : sanity < 28 ? 0.25 : 0.07;
    if (Math.random() < dt * chance && this.hallucinations.length < 3) {
      // силуэт впереди
      const dir = this.player.getLookDir();
      const dist = 7 + Math.random() * 8;
      const pos = this.player.position.clone().add(dir.setY(0).normalize().multiplyScalar(dist));
      const mat = new THREE.MeshBasicMaterial({
        map: this._silhouetteTexture(), transparent: true, opacity: 0.8, depthWrite: false, color: 0x05060a,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2), mat);
      mesh.position.set(pos.x, 1.1, pos.z);
      mesh.lookAt(this.camera.position.x, 1.1, this.camera.position.z);
      this.scene.add(mesh);
      this.hallucinations.push({ mesh, t: 1.2 + Math.random() });
      if (Math.random() > 0.5) this.audio.whisper((Math.random() - 0.5) * 1.6, 0.22);
      if (Math.random() > 0.6) this.postfx.pulseWarp(0.5);
    }

    // ложные звуки
    if (Math.random() < dt * 0.12) {
      const pan = (Math.random() - 0.5) * 1.6;
      if (Math.random() > 0.5) this.audio.knock(1);
      else this.audio.whisper(pan, 0.18);
    }
  }

  // ============================================================
  // РАСШИРЕННОЕ ВЗАИМОДЕЙСТВИЕ (рейкаст)
  // ============================================================
  raycastInteract() {
    if (this.state !== STATE.PLAYING) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    ray.far = 2.8;

    const lists = [];
    const stalled = !!(this.travel && this.travel.stalled);
    if (this.currentFloor && !stalled) lists.push(this.currentFloor.builder.interactables);
    lists.push(this.elevator.interactables);
    if (stalled && this._stallInteractables.length) lists.push(this._stallInteractables);

    // консьерж — торговец
    for (const m of this.monsters) {
      if (m.type === 'concierge' && !m.dead) {
        lists.push([m.mesh]);
      }
    }

    let best = null, bestDist = Infinity;
    for (const list of lists) {
      const hits = ray.intersectObjects(list, true);
      for (const hit of hits) {
        // поднимаемся до объекта с интерактивом
        let obj = hit.object;
        let api = obj.userData?.interact;
        while (!api && obj.parent) { obj = obj.parent; api = obj.userData?.interact; }
        if (api && api.when && !api.when(this)) api = null;
        if (api && hit.distance < bestDist) {
          bestDist = hit.distance;
          best = api;
        }
        if (api) break;
      }
    }

    // консьерж — по дистанции, если прицел мимо
    if (!best) {
      for (const m of this.monsters) {
        if (m.type !== 'concierge' || m.dead) continue;
        const d = Math.hypot(m.position.x - this.player.position.x, m.position.z - this.player.position.z);
        if (d < 2.6) {
          const dir = this.player.getLookDir();
          const to = new THREE.Vector3(m.position.x - this.player.position.x, 0, m.position.z - this.player.position.z).normalize();
          if (dir.setY(0).normalize().dot(to) > 0.7) {
            best = {
              type: 'concierge',
              getPrompt: () => '[E] Поговорить с консьержем',
              interact: (p, g) => {
                if (m.aggro) { g.toast('Консьерж в ярости. Торговли не будет.', 'warn'); return; }
                g.audio.uiClick();
                g.toast('Консьерж: «Жетоны вперёд. Всегда жетоны вперёд.»', '');
                g.openShop();
              },
            };
            break;
          }
        }
      }
    }
    // застревание: взгляд вверх — всегда подсказка про люк, даже если прицел мимо
    if (stalled && !this._onRoof && this.player.pitch > 0.55) {
      const hatch = this.elevator.interactables.find((m) => m.userData.interact?.type === 'hatch-in');
      if (hatch) return hatch.userData.interact;
    }
    return best;
  }

  // ============================================================
  // ТОСТЫ
  // ============================================================
  toast(msg, cls = '') { this.ui.toast(msg, cls); }

  onTaskChanged() { /* HUD подхватит сам */ }

  onInventoryChanged() {
    if (this._uiName === 'inventory') this.ui.renderInventory();
    if (this._uiName === 'storage') this.ui.renderStorage();
  }

  // ============================================================
  // ГЛАВНЫЙ ЦИКЛ
  // ============================================================
  _loop() {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    this.touch?.update();
    this.audio.update(dt);

    if (this.state === STATE.MENU) {
      this.updateMenuScene(dt);
      this.postfx.renderPass.scene = this.menuScene;
      this.postfx.renderPass.camera = this.menuCamera;
      this.postfx.update(dt, 0.9);
      this.postfx.render();
      this.input.endFrame();
      return;
    }

    if (this.state === STATE.PLAYING) {
      this.updatePlaying(dt);
      this.postfx.renderPass.scene = this.scene;
      this.postfx.renderPass.camera = this.camera;
      this.postfx.update(dt, this.player.sanity / 100);
      this.postfx.render();
      this.input.endFrame();
      return;
    }

    // пауза / меню UI / смерть / концовка — статичный кадр сцены
    if (this.state === STATE.PAUSED || this.state === STATE.UI || this.state === STATE.DEAD || this.state === STATE.ENDING) {
      if (this.state === STATE.PAUSED || this.state === STATE.UI) {
        // лёгкая пауза картинки — просто рендерим без обновления
        this.postfx.renderPass.scene = this.scene;
        this.postfx.renderPass.camera = this.camera;
        this.postfx.update(0, this.player.sanity / 100);
        this.postfx.render();
      }
      this.input.endFrame();
      return;
    }
    this.input.endFrame();
  }

  updatePlaying(dt) {
    const input = this.input;
    const player = this.player;
    const t = this.clock.elapsedTime; // время для анимации свечей, приманок и пр.

    // ---- глобальные хоткеи ----
    if (input.wasPressed('Escape')) {
      // pointer lock сам вызовет pause через onLockChange; если не в lock — пауза вручную
      if (document.pointerLockElement !== this.canvas) this.pause();
    }
    if (input.wasPressed('KeyF')) { this.flashlight.toggle(); }
    if (input.wasPressed('KeyQ')) { this.dropSelectedItem(); }
    for (let i = 1; i <= 8; i++) {
      if (input.wasPressed(`Digit${i}`)) player.selectSlot(i - 1);
    }
    if (input.mouseWasPressed(0)) {
      player.useSelected();
    }
    if (input.wasPressed('KeyE')) {
      const api = this.raycastInteract();
      if (api && api.interact) api.interact(player, this);
    }
    if (input.wasPressed('Tab')) { this.openInventory(); }

    // ---- движение и физика ----
    let colliders = this.getActiveColliders();
    player.update(dt, colliders);

    // замедление в воде
    if (player.floodSlow) {
      player.velocity.x *= 0.965;
      player.velocity.z *= 0.965;
    }

    // ---- поездка ----
    if (this.travel) this.updateTravel(dt);

    // ---- этаж ----
    this.currentFloor?.update(dt, { player });
    this.currentFloor?.builder.update(dt);

    // ---- лифт ----
    this.elevator.update(dt, player.position);
    if (this.elevator.doorSpeedMult) { /* ускорение дверей учтено в doorT через множитель */ }

    // ---- монстры ----
    this.nearestThreatDist = this.nearestThreat();
    for (const m of this.monsters) m.update(dt);
    this.monsters = this.monsters.filter((m) => !m._disposed);

    // камера-история для копий
    this.playerHistory.push({ x: player.position.x, z: player.position.z });
    if (this.playerHistory.length > 60 * 8) this.playerHistory.shift();

    // ---- задание ----
    this.taskSystem.update(dt);

    // вход в лифт при выполненном задании
    if (this.elevator.contains(player.position) && !this.travel) {
      if (this.taskSystem.state === TaskState.RETURN) {
        this.taskSystem.onPlayerEnteredElevator();
      } else if (this.taskSystem.state === TaskState.NONE && this.currentFloor && this._floorActive) {
        // уже выдано
      }
    }

    // ---- фонарик ----
    this.flashlight.update(dt, player);

    // ---- свечи ----
    for (let i = this.candles.length - 1; i >= 0; i--) {
      const c = this.candles[i];
      c.t -= dt;
      const fl = 0.85 + Math.sin(t * 13 + c.seed) * 0.15;
      c.flame.intensity = (c.t > 10 ? 1.6 : Math.max(0, c.t / 10) * 1.6) * fl;
      c.light.intensity = 3.2 * Math.min(1, c.t / 5) * fl;
      if (c.t <= 0) {
        this.scene.remove(c.light, c.flame, c.mesh);
        this.candles.splice(i, 1);
        this.toast('Свеча погасла.', '');
      }
    }

    // ---- приманки (рация) ----
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const d = this.decoys[i];
      d.t -= dt;
      d.iv -= dt;
      if (d.iv <= 0) {
        d.iv = 0.9;
        this.bus.emit('noise', { pos: d.pos, radius: 22, kind: 'decoy' });
        this.audio.glitch();
      }
      if (d.t <= 0) this.decoys.splice(i, 1);
    }

    // ---- рассудок / галлюцинации ----
    this.updateHallucinations(dt);

    // ---- звуковая обстановка ----
    this.updateAudioState(dt);

    // ---- рандомные события на этаже ----
    this._eventT -= dt;
    if (this._eventT <= 0 && !this.travel) {
      this._eventT = 14 + Math.random() * 22;
      this.floorAmbientEvent();
    }

    // ---- взаимодействие: подсказка ----
    const api = this.raycastInteract();
    if (api) {
      const text = api.getPrompt ? api.getPrompt(player) : api.prompt;
      this.ui.prompt(text || null);
      this._hoveredApi = api;
    } else {
      this.ui.prompt(null);
      this._hoveredApi = null;
    }

    // ---- детектор присутствия ----
    if (this.elevatorAI.flags.presenceDetector && this.nearestThreatDist < 14) {
      if (!this._pdCd || this._pdCd <= 0) {
        this._pdCd = 4;
        this.toast('Детектор: существо рядом!', 'warn');
        this.audio.alarm();
      }
    }
    this._pdCd = (this._pdCd || 0) - dt;

    // ---- HUD ----
    this.ui.updateHUD(this);

    // ---- автосохранение ----
    this._autosaveT -= dt;
    if (this._autosaveT <= 0) {
      this._autosaveT = 25;
      if (!this.travel) this.saveGame();
    }

    // ---- время на этаже для статистики лифта ----
    this.elevatorAI.record('floor_time', dt);

    // ---- ввод в конце кадра уже в _loop ----
  }

  updateAudioState(dt) {
    const threat = this.nearestThreatDist;
    const p = this.player;

    // сердцебиение
    let bpm = 0;
    if (p.health < 35) bpm = 110;
    if (threat < 10) bpm = Math.max(bpm, 95 + (10 - threat) * 6);
    if (p.sanity < 25) bpm = Math.max(bpm, 88);
    if (this.huntActive) bpm = Math.max(bpm, 120);
    this.audio.setHeartbeat(bpm);

    // музыка погони
    const chasing = this.monsters.some((m) => !m.dead && m.state === 'chase' && m.type !== 'concierge');
    if (chasing && !this.audio._chaseNodes) this.audio.startChase();
    if (!chasing && !this.huntActive && this.audio._chaseNodes) this.audio.stopChase(1.5);

    // гул лифта, когда игрок внутри и двери закрыты
    const inside = this.elevator.contains(p.position);
    if (inside && this.elevator.traveling && !this.audio.loops.hum) this.audio.elevatorHumStart();
  }

  floorAmbientEvent() {
    const roll = Math.random();
    if (roll < 0.3) {
      // мигание света
      const fl = this.currentFloor;
      if (fl && fl.builder.lights.length) {
        const L = fl.builder.lights[Math.floor(Math.random() * fl.builder.lights.length)];
        if (L.enabled && !L.broken) {
          L._burst = 1.5;
          this.audio.humBurst?.();
        }
      }
    } else if (roll < 0.55) {
      this.audio.whisper((Math.random() - 0.5) * 1.6, 0.14);
    } else if (roll < 0.7) {
      this.audio.knock(1);
      if (Math.random() > 0.6) this.toast('Стук где-то за стеной.', '');
    } else if (roll < 0.8 && this.player.sanity < 60) {
      this.audio.cableTension();
    }
  }

  // ============================================================
  // ВСПОМОГАТЕЛЬНОЕ ДЛЯ ЗАДАНИЙ
  // ============================================================
  onValveClosedId(id) { this.onValveClosed(id); }
}
