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

  const LEFT_CODES = ["KeyA", "ArrowLeft"];
  const RIGHT_CODES = ["KeyD", "ArrowRight"];
  const JUMP_CODES = ["Space", "KeyW", "ArrowUp"];
  const DOWN_CODES = ["KeyS", "ArrowDown"];
  const ATTACK_CODES = ["KeyJ", "KeyF", "Enter"];
  const GUARD_CODES = ["KeyK", "ShiftLeft", "ShiftRight"];

  /**
   * Tracks keyboard state with edge detection (pressed/released),
   * last-direction-wins horizontal axis (SOCD), and tab-blur safety.
   */
  class InputManager {
    constructor(targetEl) {
      this.target = targetEl || window;
      this.keysDown = new Set();
      this.keysPressed = new Set();
      this.keysReleased = new Set();
      this.pointer = { x: 0, y: 0, down: false };

      // Last directional input wins so tapping the opposite key while holding
      // the first smoothly reverses instead of freezing.
      this.horizontalOrder = [];

      this._onKeyDown = (event) => {
        const code = event.code;
        if (PREVENT_DEFAULT_KEYS.has(code)) {
          event.preventDefault();
        }
        if (!event.repeat && !this.keysDown.has(code)) {
          this.keysPressed.add(code);
        }
        this.keysDown.add(code);

        if (LEFT_CODES.includes(code)) {
          this._pushDirection(-1);
        } else if (RIGHT_CODES.includes(code)) {
          this._pushDirection(1);
        }
      };

      this._onKeyUp = (event) => {
        const code = event.code;
        if (this.keysDown.has(code)) {
          this.keysReleased.add(code);
        }
        this.keysDown.delete(code);

        if (LEFT_CODES.includes(code) && !this.isAnyDown(LEFT_CODES)) {
          this._removeDirection(-1);
        }
        if (RIGHT_CODES.includes(code) && !this.isAnyDown(RIGHT_CODES)) {
          this._removeDirection(1);
        }
      };

      this._clearAll = () => {
        this.keysDown.clear();
        this.keysPressed.clear();
        this.keysReleased.clear();
        this.horizontalOrder.length = 0;
        this.pointer.down = false;
      };

      this._onVisibilityChange = () => {
        if (document.hidden) {
          this._clearAll();
        }
      };

      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      window.addEventListener("blur", this._clearAll);
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }

    _pushDirection(dir) {
      this._removeDirection(dir);
      this.horizontalOrder.push(dir);
    }

    _removeDirection(dir) {
      const idx = this.horizontalOrder.indexOf(dir);
      if (idx !== -1) {
        this.horizontalOrder.splice(idx, 1);
      }
    }

    isDown(code) {
      return this.keysDown.has(code);
    }

    wasPressed(code) {
      return this.keysPressed.has(code);
    }

    wasReleased(code) {
      return this.keysReleased.has(code);
    }

    isAnyDown(codes) {
      for (let i = 0; i < codes.length; i++) {
        if (this.keysDown.has(codes[i])) return true;
      }
      return false;
    }

    wasAnyPressed(codes) {
      for (let i = 0; i < codes.length; i++) {
        if (this.keysPressed.has(codes[i])) return true;
      }
      return false;
    }

    wasAnyReleased(codes) {
      for (let i = 0; i < codes.length; i++) {
        if (this.keysReleased.has(codes[i])) return true;
      }
      return false;
    }

    getHorizontalAxis() {
      const left = this.isAnyDown(LEFT_CODES);
      const right = this.isAnyDown(RIGHT_CODES);
      if (left && right) {
        return this.horizontalOrder.length > 0
          ? this.horizontalOrder[this.horizontalOrder.length - 1]
          : 0;
      }
      if (right) return 1;
      if (left) return -1;
      return 0;
    }

    isLeftDown() {
      return this.isAnyDown(LEFT_CODES);
    }

    isRightDown() {
      return this.isAnyDown(RIGHT_CODES);
    }

    isJumpDown() {
      return this.isAnyDown(JUMP_CODES);
    }

    isJumpPressed() {
      return this.wasAnyPressed(JUMP_CODES);
    }

    isJumpReleased() {
      return this.wasAnyReleased(JUMP_CODES);
    }

    isFastFallDown() {
      return this.isAnyDown(DOWN_CODES);
    }

    isAttackPressed() {
      return this.wasAnyPressed(ATTACK_CODES);
    }

    isAttackDown() {
      return this.isAnyDown(ATTACK_CODES);
    }

    isAttackReleased() {
      return this.wasAnyReleased(ATTACK_CODES);
    }

    isGuardDown() {
      return this.isAnyDown(GUARD_CODES);
    }

    /**
     * Programmatic virtual key press/release for mobile touch controls.
     */
    setVirtualKey(code, pressed) {
      if (pressed) {
        if (!this.keysDown.has(code)) {
          this.keysPressed.add(code);
        }
        this.keysDown.add(code);
        if (LEFT_CODES.includes(code)) this._pushDirection(-1);
        else if (RIGHT_CODES.includes(code)) this._pushDirection(1);
      } else {
        if (this.keysDown.has(code)) {
          this.keysReleased.add(code);
        }
        this.keysDown.delete(code);
        if (LEFT_CODES.includes(code) && !this.isAnyDown(LEFT_CODES)) {
          this._removeDirection(-1);
        }
        if (RIGHT_CODES.includes(code) && !this.isAnyDown(RIGHT_CODES)) {
          this._removeDirection(1);
        }
      }
    }

    clearAll() {
      this._clearAll();
    }

    endFrame() {
      this.keysPressed.clear();
      this.keysReleased.clear();
    }

    destroy() {
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
      window.removeEventListener("blur", this._clearAll);
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
  }

  KK.InputManager = InputManager;
})(window);
