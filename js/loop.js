(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Fixed-timestep requestAnimationFrame game loop.
   * Calls update(fixedDt) deterministically and render(alpha) every frame.
   */
  class GameLoop {
    constructor({ fixedStep, maxFrameDelta, onUpdate, onRender }) {
      this.fixedStep = fixedStep;
      this.maxFrameDelta = maxFrameDelta;
      this.onUpdate = onUpdate;
      this.onRender = onRender;

      this.running = false;
      this.rafId = 0;
      this.lastTime = 0;
      this.accumulator = 0;
      this.elapsed = 0;
      this.fps = 0;
      this._frames = 0;
      this._fpsTimer = 0;

      this._tick = this._tick.bind(this);
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastTime = performance.now();
      this.rafId = window.requestAnimationFrame(this._tick);
    }

    stop() {
      this.running = false;
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }

    _tick(now) {
      if (!this.running) return;

      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), this.maxFrameDelta);

      this.accumulator += dt;
      while (this.accumulator >= this.fixedStep) {
        this.elapsed += this.fixedStep;
        this.onUpdate(this.fixedStep, this.elapsed);
        this.accumulator -= this.fixedStep;
      }

      this._frames += 1;
      this._fpsTimer += rawDt;
      if (this._fpsTimer >= 0.5) {
        this.fps = Math.round(this._frames / this._fpsTimer);
        this._frames = 0;
        this._fpsTimer = 0;
      }

      const alpha = this.accumulator / this.fixedStep;
      this.onRender(alpha, this.elapsed, this.fps);

      this.rafId = window.requestAnimationFrame(this._tick);
    }
  }

  KK.GameLoop = GameLoop;
})(window);
