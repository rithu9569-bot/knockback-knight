(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});
  const CONFIG = KK.CONFIG;

  function bootstrap() {
    const canvasEl = document.getElementById("game-canvas");
    const statusEl = document.getElementById("meta-status");
    const phaseEl = document.getElementById("hud-phase");
    const stateEl = document.getElementById("hud-state");

    const gameCanvas = new KK.GameCanvas(canvasEl, CONFIG);
    const input = new KK.InputManager(canvasEl);
    const scene = new KK.ArenaScene(CONFIG);

    // Spawn the Knight centered on the moonlit battlement floor.
    const spawnX = CONFIG.arena.left + CONFIG.arena.width * 0.5;
    const knight = new KK.Knight(CONFIG, spawnX, CONFIG.arena.groundY);

    // Allow clicking directly on the canvas to trigger a sword slash.
    canvasEl.addEventListener("pointerdown", (event) => {
      if (event.button === 0) {
        const pt = gameCanvas.toLogicalPoint(event.clientX, event.clientY);
        if (Math.abs(pt.x - knight.x) > 8) {
          knight.facing = pt.x >= knight.x ? 1 : -1;
        }
        knight.triggerAttack();
      }
    });

    const game = {
      config: CONFIG,
      arena: CONFIG.arena,
      canvas: gameCanvas,
      input,
      scene,
      knight,
      state: {
        phase: "title",
        time: 0,
        titleAlpha: 1,
      },
      update(dt, elapsed) {
        this.state.time = elapsed;
        this.scene.update(dt, elapsed);
        this.knight.update(dt, this.input);

        // Smoothly fade the sky title crest once the player starts moving/fighting.
        if (this.knight.hasInteracted && this.state.phase === "title") {
          this.state.phase = "playing";
        }
        const targetAlpha = this.state.phase === "title" ? 1 : 0;
        this.state.titleAlpha += (targetAlpha - this.state.titleAlpha) * Math.min(1, dt * 4.5);

        if (phaseEl) {
          phaseEl.textContent =
            this.state.phase === "title" ? "Knight Ready" : "Training Ground";
        }
        if (stateEl) {
          stateEl.textContent = this.knight.getStateLabel();
        }

        // Phase 4+ enemies, knockback physics, and hit collision checks will run here.
        this.input.endFrame();
      },
      render(_alpha, elapsed, fps) {
        this.canvas.clear(CONFIG.colors.skyTop);
        this.scene.render(this.canvas.ctx, elapsed, {
          titleAlpha: this.state.titleAlpha,
          showTitleCrest: this.state.titleAlpha > 0.02,
          fps,
        });
        this.knight.render(this.canvas.ctx);
      },
    };

    const loop = new KK.GameLoop({
      fixedStep: CONFIG.fixedStep,
      maxFrameDelta: CONFIG.maxFrameDelta,
      onUpdate: (dt, elapsed) => game.update(dt, elapsed),
      onRender: (alpha, elapsed, fps) => game.render(alpha, elapsed, fps),
    });

    game.loop = loop;
    KK.instance = game;

    if (statusEl) {
      statusEl.textContent = "Phase 3 · Knight Character";
    }

    loop.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
