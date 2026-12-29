(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  const VALID_STATES = new Set([
    "menu",
    "playing",
    "paused",
    "level_completed",
    "victory",
    "game_over",
  ]);

  /**
   * Centralized Game State Machine managing all core game states:
   * menu | playing | paused | level_completed | victory | game_over
   */
  class GameStateMachine {
    constructor(initialState) {
      this.current = VALID_STATES.has(initialState) ? initialState : "menu";
      this.previous = null;
      this.activeModal = "none"; // "none" | "instructions" | "about"
      this.gameOverReason = "defeat"; // "defeat" | "time_up"
      this.timeInState = 0;
      this.listeners = [];
    }

    is(stateName) {
      return this.current === stateName;
    }

    onTransition(fn) {
      if (typeof fn === "function") {
        this.listeners.push(fn);
      }
    }

    transition(nextState, meta) {
      if (!VALID_STATES.has(nextState)) {
        throw new Error(`Invalid game state: ${nextState}`);
      }
      const prev = this.current;
      this.previous = prev;
      this.current = nextState;
      this.timeInState = 0;

      if (meta && meta.reason) {
        this.gameOverReason = meta.reason;
      }
      if (nextState !== "menu") {
        this.activeModal = "none";
      }

      for (let i = 0; i < this.listeners.length; i++) {
        this.listeners[i](nextState, prev, meta || {});
      }
    }

    update(dt) {
      this.timeInState += dt;
    }
  }

  KK.GAME_STATES = Object.freeze(Array.from(VALID_STATES));
  KK.GameStateMachine = GameStateMachine;
})(window);
