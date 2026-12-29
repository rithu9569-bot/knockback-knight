(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  KK.CONFIG = Object.freeze({
    title: "KNOCKBACK KNIGHT",
    // Logical coordinate space used by all game logic and rendering.
    // The canvas scales responsively to any viewport while keeping 16:9.
    width: 960,
    height: 540,
    tileSize: 48,

    // Fixed simulation step for deterministic physics (60 Hz).
    fixedStep: 1 / 60,
    maxFrameDelta: 0.1,

    // Show calibration grid and frame metrics during early setup.
    debug: true,

    colors: Object.freeze({
      background: "#141824",
      backgroundInner: "#1d2335",
      grid: "rgba(138, 148, 173, 0.09)",
      gridAccent: "rgba(138, 148, 173, 0.18)",
      safeBorder: "rgba(232, 168, 76, 0.28)",
      ground: "#22293c",
      groundEdge: "#3b4561",
      accent: "#e8a84c",
      textPrimary: "#eef1f7",
      textMuted: "#8a94ad",
    }),
  });
})(window);
