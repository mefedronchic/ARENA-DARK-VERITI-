// Игрок: движение, коллизии, статистика, инвентарь, бой
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { ITEMS } from '../items/Items.js';

const P = CONFIG.PLAYER;

export class Player {
  constructor(camera, input, audio, bus) {
    this.camera = camera;
    this.input = input;
    this.audio = audio;
    this.bus = bus;

    this.position = new THREE.Vector3(0, 0, 0);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.radius = P.RADIUS;
    this.height = P.HEIGHT;
    this.eyeHeight = P.EYE;
    this.grounded = true;
    this.crouching = false;
    this.running = false;
    this.dead = false;
    this.scale = 1;              // масштаб тела (этаж «детский сад»)
    this.floodSlow = false;

    // статы
    this.health = CONFIG.START.HEALTH;
    this.stamina = CONFIG.START.STAMINA;
    this.sanity = CONFIG.START.SANITY;
    this.battery = CONFIG.START.BATTERY;

    // инвентарь
    this.slots = CONFIG.INVENTORY.BASE_SLOTS;
    this.inventory = new Array(8).fill(null); // {id, count}
    this.selected = 0;

    // прочее
    this.bobTime = 0;
    this.bobAmount = 0;
    this.stepPhase = 0;
    this.noiseBoost = 0;         // от энергетика
    this.meleeCooldown = 0;
    this.damageCooldown = 0;
    this.sprinting = false;
    this.inElevatorZone = false;
    this.lastSafePos = new THREE.Vector3();

    this.flashlight = null;      // назначается из Game
    this.game = null;
  }

  reset(x, z, yaw = 0) {
    this.position.set(x, 0, z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw; this.pitch = 0;
    this.health = CONFIG.START.HEALTH;
    this.stamina = CONFIG.START.STAMINA;
    this.sanity = CONFIG.START.SANITY;
    this.battery = CONFIG.START.BATTERY;
    this.dead = false;
    this.crouching = false;
    this.noiseBoost = 0;
    this.updateCamera(0);
  }

  clearInventory() {
    this.inventory = new Array(8).fill(null);
    this.selected = 0;
  }

  // ---------- Инвентарь ----------
  addItem(id, count = 1) {
    const def = ITEMS[id];
    if (!def) return false;
    // стак
    for (let i = 0; i < this.slots; i++) {
      const s = this.inventory[i];
      if (s && s.id === id && s.count < (def.stack || 1)) {
        const space = (def.stack || 1) - s.count;
        const add = Math.min(space, count);
        s.count += add; count -= add;
        if (count <= 0) { this.game?.onInventoryChanged(); return true; }
      }
    }
    // пустой слот
    for (let i = 0; i < this.slots; i++) {
      if (!this.inventory[i]) {
        this.inventory[i] = { id, count };
        this.game?.onInventoryChanged();
        return true;
      }
    }
    return false; // инвентарь полон
  }

  hasItem(id, count = 1) {
    let n = 0;
    for (const s of this.inventory) if (s && s.id === id) n += s.count;
    return n >= count;
  }

  countItem(id) {
    let n = 0;
    for (const s of this.inventory) if (s && s.id === id) n += s.count;
    return n;
  }

  consumeItem(id, count = 1) {
    for (let i = 0; i < this.slots; i++) {
      const s = this.inventory[i];
      if (s && s.id === id) {
        const take = Math.min(s.count, count);
        s.count -= take; count -= take;
        if (s.count <= 0) this.inventory[i] = null;
        if (count <= 0) { this.game?.onInventoryChanged(); return true; }
      }
    }
    this.game?.onInventoryChanged();
    return count <= 0;
  }

  removeSlot(i) {
    const s = this.inventory[i];
    this.inventory[i] = null;
    this.game?.onInventoryChanged();
    return s;
  }

  selectedItem() { return this.inventory[this.selected]; }

  useSelected() {
    const s = this.selectedItem();
    if (!s) return;
    const def = ITEMS[s.id];
    if (!def || !def.use) return;
    const consumed = def.use(this, this.game);
    if (consumed) this.consumeItem(s.id, 1);
    this.game?.onInventoryChanged();
  }

  selectSlot(i) {
    if (i >= 0 && i < this.slots) this.selected = i;
  }

  // ---------- Урон / лечение ----------
  damage(amount, source = '') {
    if (this.dead || this.damageCooldown > 0) return;
    this.health = Math.max(0, this.health - amount);
    this.damageCooldown = 0.6;
    this.audio.hurt();
    this.game?.postfx.flashDamage(Math.min(1, amount / 40));
    this.bus.emit('player-damage', { amount, source });
    if (this.health <= 0) this.die(source);
  }

  die(source) {
    if (this.dead) return;
    this.dead = true;
    this.bus.emit('player-death', { source });
  }

  heal(v) { this.health = Math.min(100, this.health + v); }

  // ---------- Шум: монстры его слышат ----------
  getNoise() {
    // возвращает радиус слышимости шагов в текущем кадре
    let r = 0;
    if (this.sprinting) r = 17;
    else if (this._walking && !this.crouching) r = 8.5;
    else if (this._walking && this.crouching) r = 2.4;
    if (this.noiseBoost > 0) r += this.noiseBoost * 1.5;
    return r;
  }

  getLookDir() {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    return d;
  }

  // ---------- Обновление ----------
  update(dt, colliders) {
    if (this.dead) return;
    const input = this.input;

    // --- мышь ---
    const { dx, dy } = input.consumeMouse();
    const sens = (this.game?.settings.get('sensitivity') ?? 1) * 0.0022;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens * (this.game?.settings.get('invertY') ? -1 : 1);
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));

    // --- состояние ---
    // присед ТОЛЬКО на C: Ctrl в игре не используется — сочетание Ctrl+W
    // (Ctrl + вперёд) браузер зарезервировал под «закрыть вкладку»
    const wantCrouch = input.isDown('KeyC');
    this.crouching = wantCrouch;
    const targetHeight = (this.crouching ? P.CROUCH_HEIGHT : P.HEIGHT) * this.scale;
    this.height += (targetHeight - this.height) * Math.min(1, dt * 10);
    const targetEye = (this.crouching ? P.EYE_CROUCH : P.EYE) * this.scale;
    this.eyeHeight += (targetEye - this.eyeHeight) * Math.min(1, dt * 10);
    this.radius = P.RADIUS * (this.scale < 1 ? 0.72 : 1);

    const wantRun = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && !this.crouching && this.stamina > 1;
    this.running = wantRun && (Math.abs(this.velocity.x) + Math.abs(this.velocity.z)) > 0.5;

    // --- горизонтальное движение ---
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    if (input.isDown('KeyW')) wish.add(forward);
    if (input.isDown('KeyS')) wish.sub(forward);
    if (input.isDown('KeyD')) wish.add(right);
    if (input.isDown('KeyA')) wish.sub(right);
    const moving = wish.lengthSq() > 0;
    if (moving) wish.normalize();

    let speed = this.crouching ? P.CROUCH_SPEED : this.running ? P.RUN_SPEED : P.WALK_SPEED;
    if (this.stamina <= 0) speed = Math.min(speed, P.WALK_SPEED);
    if (this.sanity < 20) speed *= 0.92; // при безумии тяжелее двигаться

    // ускорение/трение
    const accel = P.ACCEL;
    const targetVel = wish.multiplyScalar(speed);
    this.velocity.x += (targetVel.x - this.velocity.x) * Math.min(1, accel * dt);
    this.velocity.z += (targetVel.z - this.velocity.z) * Math.min(1, accel * dt);
    if (!moving) {
      const f = Math.max(0, 1 - P.FRICTION * dt);
      this.velocity.x *= f;
      this.velocity.z *= f;
    }

    // --- выносливость ---
    if (this.running && moving) {
      this.stamina = Math.max(0, this.stamina - P.STAMINA_RUN_DRAIN * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + P.STAMINA_REGEN * dt);
    }

    // --- прыжок ---
    if (input.wasPressed('Space') && this.grounded && this.stamina > P.STAMINA_JUMP_COST) {
      this.velocity.y = P.JUMP_POWER;
      this.grounded = false;
      this.stamina -= P.STAMINA_JUMP_COST;
      this.audio.jump();
      this.bus.emit('noise', { pos: this.position.clone(), radius: 5, kind: 'jump' });
    }

    // --- гравитация ---
    this.velocity.y -= P.GRAVITY * dt;
    if (this.velocity.y < -30) this.velocity.y = -30;

    // --- перемещение с коллизиями (по осям) ---
    const dxMove = this.velocity.x * dt;
    const dzMove = this.velocity.z * dt;
    this._moveAxis('x', dxMove, colliders);
    this._moveAxis('z', dzMove, colliders);

    const prevY = this.position.y;
    this.position.y += this.velocity.y * dt;

    // земля: пол (y=0) + платформы (крыша лифта в шахте)
    let groundY = 0;
    if (this.velocity.y <= 0 && this.game?.getStandableColliders) {
      const gr = this.radius;
      for (const bb of this.game.getStandableColliders()) {
        if (this.position.x + gr > bb.min.x && this.position.x - gr < bb.max.x &&
            this.position.z + gr > bb.min.z && this.position.z - gr < bb.max.z &&
            prevY >= bb.max.y - 0.02 && this.position.y < bb.max.y) {
          groundY = Math.max(groundY, bb.max.y);
        }
      }
    }
    if (this.position.y <= groundY) {
      if (!this.grounded && this.velocity.y < -4) {
        this.audio.land();
        this.bus.emit('noise', { pos: this.position.clone(), radius: 7, kind: 'land' });
      }
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
    }

    // потолок (на крыше лифта — открытая шахта, без искусственного потолка)
    const ceilY = this.game?.isOnRoof?.() ? 999 : 2.95 * Math.max(0.6, this.scale);
    if (this.position.y + this.height > ceilY) {
      this.position.y = ceilY - this.height;
      if (this.velocity.y > 0) this.velocity.y = 0;
    }

    // --- шаги и шум ---
    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this._walking = moving && hSpeed > 0.6;
    if (this._walking && this.grounded) {
      this.stepPhase += hSpeed * dt * (this.crouching ? 1.5 : 1.15);
      const stride = this.running ? 2.4 : 2.0;
      if (this.stepPhase >= stride) {
        this.stepPhase = 0;
        this.audio.step(this.running, this.crouching);
        this.bus.emit('noise', {
          pos: this.position.clone(),
          radius: this.getNoise(),
          kind: this.crouching ? 'step-soft' : this.running ? 'step-run' : 'step',
        });
      }
      this.bobTime += hSpeed * dt * 1.6;
      this.bobAmount = Math.min(1, this.bobAmount + dt * 4);
    } else {
      this.bobAmount = Math.max(0, this.bobAmount - dt * 5);
    }

    // --- рассудок ---
    const lit = this.flashlight?.on || this.game?.isAreaLit(this.position) || false;
    if (!lit) this.sanity -= P.SANITY_DRAIN_DARK * dt;
    else this.sanity += P.SANITY_REGEN_LIGHT * dt;
    // рядом с монстром
    const near = this.game?.nearestThreatDist ?? 999;
    if (near < 8) this.sanity -= (8 - near) * 0.55 * dt;
    this.sanity = Math.max(0, Math.min(100, this.sanity));

    // --- таймеры ---
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    this.noiseBoost = Math.max(0, this.noiseBoost - dt * 0.5);

    // --- батарея ---
    if (this.flashlight?.on) {
      this.battery = Math.max(0, this.battery - CONFIG.FLASHLIGHT.DRAIN_PER_SEC * dt);
      if (this.battery <= 0) this.flashlight.forceOff();
    }

    this.updateCamera(dt);
  }

  _moveAxis(axis, delta, colliders) {
    if (delta === 0) return;
    const r = this.radius;
    const prev = this.position[axis];
    this.position[axis] += delta;

    const minY = this.position.y;
    const maxY = this.position.y + this.height;
    for (const bb of colliders) {
      // грубая проверка пересечения: цилиндр как квадрат
      const px = this.position.x, pz = this.position.z;
      if (px + r > bb.min.x && px - r < bb.max.x &&
          pz + r > bb.min.z && pz - r < bb.max.z &&
          minY < bb.max.y && maxY > bb.min.y) {
        // пересечение — откат по оси к грани
        if (delta > 0) {
          const push = (axis === 'x' ? px + r - bb.min.x : pz + r - bb.min.z);
          this.position[axis] -= push;
        } else {
          const push = (axis === 'x' ? bb.max.x - (px - r) : bb.max.z - (pz - r));
          this.position[axis] += push;
        }
        this.velocity[axis] = 0;
        // перепроверка после коррекции
        const nx = this.position.x, nz = this.position.z;
        if (nx + r > bb.min.x && nx - r < bb.max.x &&
            nz + r > bb.min.z && nz - r < bb.max.z &&
            minY < bb.max.y && maxY > bb.min.y) {
          this.position[axis] = prev; // не вышло — полный откат
        }
      }
    }
  }

  updateCamera(dt) {
    const bobY = Math.sin(this.bobTime * 2) * P.BOB_AMOUNT * this.bobAmount;
    const bobX = Math.cos(this.bobTime) * P.BOB_AMOUNT * 0.6 * this.bobAmount;
    const cam = this.camera;
    cam.position.set(
      this.position.x + Math.cos(this.yaw) * bobX,
      this.position.y + this.eyeHeight + bobY,
      this.position.z - Math.sin(this.yaw) * bobX,
    );
    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw;
    cam.rotation.x = this.pitch;
    cam.rotation.z = Math.sin(this.bobTime) * 0.004 * this.bobAmount;
  }

  // Анимация удара ломом
  meleeAttack() {
    if (this.meleeCooldown > 0) return;
    this.meleeCooldown = 0.7;
    this.audio.swing();
    this.bus.emit('melee', { dir: this.getLookDir(), origin: this.position.clone().add(new THREE.Vector3(0, 1.4, 0)) });
  }
}
