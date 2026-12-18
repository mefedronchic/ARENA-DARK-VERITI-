// Система заданий и таймера этажа
import { CONFIG } from '../config.js';

export const TaskState = {
  NONE: 'none',
  ACTIVE: 'active',       // выполняй задание
  RETURN: 'return',       // вернись в лифт
  HUNT: 'hunt',           // фаза охоты — вызови лифт
  DONE: 'done',           // игрок в лифте, награда выдана
};

export class TaskSystem {
  constructor(game) {
    this.game = game;
    this.state = TaskState.NONE;
    this.spec = null;
    this.progress = 0;
    this.total = 1;
    this.timeLeft = 0;
    this.timeTotal = 0;
    this._announced = new Set();
  }

  get timeBonus() {
    return (this.game.elevatorAI.flags.extraTime || 0);
  }

  start(floor) {
    this.spec = floor.taskSpec;
    this.floor = floor;
    this.progress = 0;
    this.total = this.spec?.count || 1;
    this.timeTotal = CONFIG.TASK.TIME + this.timeBonus;
    this.timeLeft = this.timeTotal;
    this.state = TaskState.ACTIVE;
    this._announced.clear();
    this.game.onTaskChanged();
    // особые задания сразу могут быть частично готовы
    if (this.spec.kind === 'survive' || this.spec.kind === 'exit') {
      this.total = 1;
    }
  }

  get title() { return this.spec?.title || ''; }
  get desc() {
    if (!this.spec) return '';
    if (this.state === TaskState.RETURN) return 'Задание выполнено. Вернитесь в лифт.';
    if (this.state === TaskState.HUNT) return 'Двери закрыты. Найдите аварийную кнопку вызова лифта.';
    if (this.spec.kind === 'interact_n' || this.spec.kind === 'anomaly') {
      return `${this.spec.desc}  [${this.progress}/${this.total}]`;
    }
    return this.spec.desc;
  }

  // ---------- События ----------
  onTargetInteract(api) {
    if (this.state !== TaskState.ACTIVE || !this.spec) return;
    const kind = api?.targetKind;
    if (this.spec.kind === 'restore_power') {
      // завершение придёт из onPowerRestored
      return;
    }
    if ((this.spec.kind === 'interact_n' || this.spec.kind === 'anomaly') && kind === this.spec.target) {
      this.progress++;
      this.game.audio.uiClick();
      this.game.toast(`Прогресс: ${this.progress}/${this.total}`, 'good');
      if (this.progress >= this.total) this.complete();
    }
  }

  onItemPicked(id) {
    if (this.state !== TaskState.ACTIVE || !this.spec) return;
    if (this.spec.kind === 'find_item' && id === this.spec.itemId) {
      this.complete();
      this.game.toast('Задание выполнено! Возвращайтесь в лифт.', 'good');
    }
  }

  onPowerRestored() {
    if (this.state !== TaskState.ACTIVE) return;
    if (this.spec?.kind === 'restore_power') {
      this.complete();
      this.game.toast('Свет вернулся. Возвращайтесь в лифт.', 'good');
    }
  }

  onMonsterKilled() {
    if (this.state !== TaskState.ACTIVE || !this.spec) return;
    if (this.spec.kind === 'kill') {
      this.complete();
      this.game.toast('Двойник уничтожен. Возвращайтесь в лифт.', 'good');
    }
  }

  complete() {
    if (this.state !== TaskState.ACTIVE) return;
    this.state = TaskState.RETURN;
    this.progress = this.total;
    this.game.onTaskChanged();
    this.game.audio.powerOn();
  }

  // игрок вошёл в лифт при открытыых дверях
  onPlayerEnteredElevator() {
    if (this.state === TaskState.RETURN) {
      this.state = TaskState.DONE;
      this.game.finishFloor(false);
      return true;
    }
    return false;
  }

  // ---------- Таймер ----------
  update(dt) {
    if (this.state === TaskState.ACTIVE) {
      this.timeLeft -= dt;

      if (this.timeLeft < CONFIG.TASK.RETURN_WARNING && !this._announced.has('warn')) {
        this._announced.add('warn');
        this.game.audio.alarm();
        this.game.toast('Время почти вышло! Возвращайтесь в лифт.', 'warn');
      }
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.startHunt();
      }
    } else if (this.state === TaskState.HUNT) {
      this.timeLeft -= dt;
      if (this.timeLeft <= -120) {
        // слишком долго — телепорт в лифт с потерями
        this.game.huntTimeout();
      }
    }
  }

  startHunt() {
    if (this.state === TaskState.HUNT) return;
    this.state = TaskState.HUNT;
    this.timeLeft = 0;
    this._announced.clear();
    this.game.startHuntPhase();
  }

  onElevatorCalled() {
    if (this.state !== TaskState.HUNT) return;
    this.state = TaskState.RETURN;
    this.game.onTaskChanged();
    this.game.toast('Лифт прибыл. Бегите к нему.', 'good');
  }

  isTimed() { return this.state === TaskState.ACTIVE || this.state === TaskState.HUNT; }
}
