(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Manages per-level countdown timing, urgency states (normal, warning, critical),
   * formatted MM:SS display, and expiration/second-tick callbacks.
   */
  class LevelTimer {
    constructor(config) {
      this.config = config;
      this.spec = config.level;
      this.level = 1;
      this.duration = this.spec.baseDuration;
      this.remaining = this.duration;
      this.running = false;
      this.expired = false;
      this._lastWholeSecond = Math.ceil(this.remaining);
    }

    getDurationForLevel(levelNumber) {
      const lvl = Math.max(1, levelNumber || 1);
      if (lvl === 1 && this.spec.tutorialDuration) {
        return this.spec.tutorialDuration;
      }
      return Math.min(
        this.spec.maxDuration,
        this.spec.baseDuration + (lvl - 1) * this.spec.durationIncrement
      );
    }

    getTargetKillsForLevel(levelNumber) {
      const lvl = Math.max(1, levelNumber || 1);
      if (lvl === 1 && this.spec.tutorialTargetKills) {
        return this.spec.tutorialTargetKills;
      }
      return this.spec.baseTargetKills + (lvl - 1) * this.spec.targetIncrement;
    }

    startLevel(levelNumber, customDuration) {
      this.level = Math.max(1, levelNumber || 1);
      this.duration =
        customDuration !== undefined
          ? customDuration
          : this.getDurationForLevel(this.level);
      this.remaining = this.duration;
      this.running = false;
      this.expired = false;
      this._lastWholeSecond = Math.ceil(this.remaining);
    }

    resume() {
      if (!this.expired) {
        this.running = true;
      }
    }

    pause() {
      this.running = false;
    }

    update(dt, callbacks) {
      if (!this.running || this.expired) return;

      this.remaining = Math.max(0, this.remaining - dt);
      const whole = Math.max(0, Math.ceil(this.remaining - 1e-6));

      if (whole < this._lastWholeSecond) {
        this._lastWholeSecond = whole;
        if (callbacks && callbacks.onSecondTick && whole > 0) {
          callbacks.onSecondTick(whole, this.getUrgency());
        }
      }

      if (this.remaining <= 0) {
        this.remaining = 0;
        this.running = false;
        this.expired = true;
        if (callbacks && callbacks.onExpire) {
          callbacks.onExpire();
        }
      }
    }

    getUrgency() {
      if (this.remaining <= this.spec.criticalSeconds) return "critical";
      if (this.remaining <= this.spec.warningSeconds) return "warning";
      return "normal";
    }

    getProgress() {
      return this.duration > 0
        ? Math.max(0, Math.min(1, this.remaining / this.duration))
        : 0;
    }

    formatTime() {
      const total = Math.max(0, Math.ceil(this.remaining - 1e-6));
      const mins = Math.floor(total / 60);
      const secs = total % 60;
      const mm = mins < 10 ? `0${mins}` : `${mins}`;
      const ss = secs < 10 ? `0${secs}` : `${secs}`;
      return `${mm}:${ss}`;
    }
  }

  KK.LevelTimer = LevelTimer;
})(window);
