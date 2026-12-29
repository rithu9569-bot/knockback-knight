(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});
  const CONFIG = KK.CONFIG;

  function bootstrap() {
    const canvasEl = document.getElementById("game-canvas");
    const statusEl = document.getElementById("meta-status");
    const boundsEl = document.getElementById("hud-bounds");

    const gameCanvas = new KK.GameCanvas(canvasEl, CONFIG);
    const input = new KK.InputManager(canvasEl);
    const scene = new KK.ArenaScene(CONFIG);

    const game = {
      config: CONFIG,
      arena: CONFIG.arena,
      canvas: gameCanvas,
      input,
      scene,
      state: {
        phase: "title",
        time: 0,
      },
      update(dt, elapsed) {
        this.state.time = elapsed;
        this.scene.update(dt, elapsed);
        // Phase 3+ player knight, enemies, physics, and knockback logic will run here.
        this.input.endFrame();
      },
      render(_alpha, elapsed, fps) {
        this.canvas.clear(CONFIG.colors.skyTop);
        this.scene.render(this.canvas.ctx, elapsed, {
          showTitleCrest: this.state.phase === "title",
          fps,
        });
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

    if (boundsEl) {
      boundsEl.textContent = `${CONFIG.arena.width} × ${CONFIG.arena.height}`;
    }
    if (statusEl) {
      statusEl.textContent = "Phase 2 · Arena Ready";
    }

    loop.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
