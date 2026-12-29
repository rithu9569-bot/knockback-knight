(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Manages the main HTML5 canvas, HiDPI (devicePixelRatio) scaling,
   * and logical-to-display coordinate conversion.
   */
  class GameCanvas {
    constructor(canvasEl, config) {
      if (!canvasEl) {
        throw new Error("GameCanvas requires a valid <canvas> element.");
      }

      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext("2d");
      this.config = config;
      this.logicalWidth = config.width;
      this.logicalHeight = config.height;
      this.dpr = 1;
      this.displayWidth = config.width;
      this.displayHeight = config.height;

      this._onResize = this.resize.bind(this);
      window.addEventListener("resize", this._onResize);
      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.dpr = dpr;
      this.displayWidth = Math.max(1, Math.round(rect.width || this.logicalWidth));
      this.displayHeight = Math.max(1, Math.round(rect.height || this.logicalHeight));

      const targetW = Math.round(this.displayWidth * dpr);
      const targetH = Math.round(this.displayHeight * dpr);

      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }

      this.applyLogicalTransform();
    }

    applyLogicalTransform() {
      const scaleX = this.canvas.width / this.logicalWidth;
      const scaleY = this.canvas.height / this.logicalHeight;
      this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      this.ctx.imageSmoothingEnabled = false;
    }

    clear(color) {
      this.applyLogicalTransform();
      this.ctx.fillStyle = color || this.config.colors.background;
      this.ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
    }

    toLogicalPoint(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * this.logicalWidth;
      const y = ((clientY - rect.top) / rect.height) * this.logicalHeight;
      return { x, y };
    }

    destroy() {
      window.removeEventListener("resize", this._onResize);
    }
  }

  KK.GameCanvas = GameCanvas;
})(window);
