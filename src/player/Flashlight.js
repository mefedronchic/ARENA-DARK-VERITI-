// Фонарик: прожектор от камеры, мерцание, управление зарядом
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const F = CONFIG.FLASHLIGHT;

export class Flashlight {
  constructor(camera, scene, audio) {
    this.camera = camera;
    this.scene = scene;
    this.audio = audio;
    this.on = false;
    this.flickerT = 0;

    this.light = new THREE.SpotLight(0xfff2cf, 0, F.RANGE, F.ANGLE, 0.45, 1.4);
    this.light.position.set(0.18, -0.12, 0);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.light.shadow.camera.near = 0.3;
    this.light.shadow.camera.far = F.RANGE + 2;
    this.light.shadow.bias = -0.0022;

    this.target = new THREE.Object3D();
    this.target.position.set(0, -0.05, -3);
    this.camera.add(this.light);
    this.camera.add(this.target);
    this.light.target = this.target;

    // лёгкая заливка, чтобы перед игроком не была чёрная дыра
    this.fill = new THREE.PointLight(0x8a9070, 0, 4.5, 2);
    this.fill.position.set(0, 0, 0);
    this.camera.add(this.fill);

    this._flickerNoise = 0;
  }

  toggle() {
    if (!this.on && this.game && this.game.player.battery <= 0) {
      this.audio.flashlightClick(); // щелчок пустого фонарика
      this.game.toast('Батарейки сели.', 'warn');
      return;
    }
    this.on = !this.on;
    this.audio.flashlightClick();
    this._apply();
  }

  forceOff() {
    if (!this.on) return;
    this.on = false;
    this.audio.powerFail();
    this._apply();
    this.game?.toast('Фонарик погас — батарейки сели.', 'warn');
  }

  _apply() {
    const base = this.on ? F.INTENSITY : 0;
    this.light.intensity = base;
    this.fill.intensity = this.on ? 0.8 : 0;
  }

  update(dt, player) {
    if (!this.on) return;
    const battery = player ? player.battery : 100;
    const up = this.game?.elevatorAI?.flags?.betterLight ? 1.35 : 1;

    // мерцание при низком заряде
    let mult = 1;
    if (battery < F.LOW_THRESHOLD) {
      this._flickerNoise += dt;
      if (this._flickerNoise > 0.08) {
        this._flickerNoise = 0;
        mult = Math.random() > (battery / F.LOW_THRESHOLD) * 0.55 ? 0.35 + Math.random() * 0.4 : 1;
      }
    }
    // редкие просадки всегда
    if (Math.random() < dt * 0.35) mult = Math.min(mult, 0.55);

    this.light.intensity = F.INTENSITY * mult * up;
    this.fill.intensity = 0.8 * mult;
    this.light.distance = F.RANGE * (0.85 + 0.15 * mult) * up;
    this.light.angle = F.ANGLE * (up > 1 ? 1.12 : 1);
  }
}
