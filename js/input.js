(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  const PREVENT_DEFAULT_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
  ]);

  /**
   * Tracks keyboard and pointer state in a single place for gameplay systems.
   */
  class InputManager {
    constructor(targetEl) {
      this.target = targetEl || window;
      this.keysDown = new Set();
      this.keysPressed = new Set();
      this.pointer = { x: 0, y: 0, down: false };

      this._onKeyDown = (event) => {
        if (PREVENT_DEFAULT_KEYS.has(event.code)) {
          event.preventDefault();
        }
        if (!this.keysDown.has(event.code)) {
          this.keysPressed.add(event.code);
        }
        this.keysDown.add(event.code);
      };

      this._onKeyUp = (event) => {
        this.keysDown.delete(event.code);
      };

      this._onBlur = () => {
        this.keysDown.clear();
        this.keysPressed.clear();
        this.pointer.down = false;
      };

      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      window.addEventListener("blur", this._onBlur);
    }

    isDown(code) {
      return this.keysDown.has(code);
    }

    wasPressed(code) {
      return this.keysPressed.has(code);
    }

    endFrame() {
      this.keysPressed.clear();
    }

    destroy() {
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
      window.removeEventListener("blur", this._onBlur);
    }
  }

  KK.InputManager = InputManager;
})(window);
