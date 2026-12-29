(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});
  const CONFIG = KK.CONFIG;

  /**
   * Draws the Phase 1 setup canvas: background, calibration grid,
   * floor baseline, safe-area brackets, and title banner.
   */
  function renderReadyScreen(ctx, time, fps) {
    const { width, height, tileSize, colors, debug, title } = CONFIG;

    // Radial arena backdrop
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      40,
      width * 0.5,
      height * 0.5,
      width * 0.65
    );
    bgGrad.addColorStop(0, colors.backgroundInner);
    bgGrad.addColorStop(1, colors.background);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle calibration grid aligned to tileSize
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.grid;
    ctx.beginPath();
    for (let x = tileSize; x < width; x += tileSize) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = tileSize; y < height; y += tileSize) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();

    // Floor horizon placeholder (bottom 2 tiles)
    const floorY = height - tileSize * 2;
    ctx.fillStyle = colors.ground;
    ctx.fillRect(0, floorY, width, tileSize * 2);

    ctx.fillStyle = colors.groundEdge;
    ctx.fillRect(0, floorY, width, 3);

    // Corner brackets marking the active safe area
    const pad = 28;
    const arm = 22;
    ctx.strokeStyle = colors.safeBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(pad, pad + arm);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + arm, pad);
    // Top-right
    ctx.moveTo(width - pad - arm, pad);
    ctx.lineTo(width - pad, pad);
    ctx.lineTo(width - pad, pad + arm);
    // Bottom-left
    ctx.moveTo(pad, height - pad - arm);
    ctx.lineTo(pad, height - pad);
    ctx.lineTo(pad + arm, height - pad);
    // Bottom-right
    ctx.moveTo(width - pad - arm, height - pad);
    ctx.lineTo(width - pad, height - pad);
    ctx.lineTo(width - pad, height - pad - arm);
    ctx.stroke();

    // Center title card
    const centerX = width * 0.5;
    const centerY = height * 0.43;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = '700 44px "Segoe UI", system-ui, -apple-system, sans-serif';
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillText(title, centerX, centerY + 3);
    ctx.fillStyle = colors.textPrimary;
    ctx.fillText(title, centerX, centerY);

    // Animated divider accent
    const pulse = 0.65 + 0.35 * Math.sin(time * 2.5);
    ctx.strokeStyle = `rgba(232, 168, 76, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerX - 110, centerY + 36);
    ctx.lineTo(centerX + 110, centerY + 36);
    ctx.stroke();

    ctx.font = '500 15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = colors.accent;
    ctx.fillText("PHASE 1  ·  MAIN CANVAS READY", centerX, centerY + 62);

    ctx.font = '400 13px "Segoe UI", system-ui, -apple-system, sans-serif';
    ctx.fillStyle = colors.textMuted;
    ctx.fillText(
      `Logical Resolution ${width} × ${height}  ·  Tile ${tileSize}px  ·  60 Hz Fixed Step`,
      centerX,
      floorY + tileSize
    );

    if (debug) {
      ctx.textAlign = "left";
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = colors.textMuted;
      ctx.fillText(`FPS: ${fps || 60}`, pad + 10, pad + 14);

      ctx.textAlign = "right";
      ctx.fillText(`LOOP: ACTIVE`, width - pad - 10, pad + 14);
    }
  }

  function bootstrap() {
    const canvasEl = document.getElementById("game-canvas");
    const statusEl = document.getElementById("meta-status");

    const gameCanvas = new KK.GameCanvas(canvasEl, CONFIG);
    const input = new KK.InputManager(canvasEl);

    const game = {
      config: CONFIG,
      canvas: gameCanvas,
      input,
      state: {
        phase: "ready",
        time: 0,
      },
      update(dt, elapsed) {
        this.state.time = elapsed;
        // Phase 2+ entity, physics, and knockback updates will run here.
        this.input.endFrame();
      },
      render(_alpha, elapsed, fps) {
        this.canvas.clear(CONFIG.colors.background);
        renderReadyScreen(this.canvas.ctx, elapsed, fps);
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
      statusEl.textContent = `Canvas Ready (${CONFIG.width} × ${CONFIG.height})`;
    }

    loop.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
