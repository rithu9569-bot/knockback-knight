(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  const WIDTH = 960;
  const HEIGHT = 540;
  const WALL_WIDTH = 88;
  const FLOOR_HEIGHT = 94;
  const TOP_BOUND = 68;

  KK.CONFIG = Object.freeze({
    title: "KNOCKBACK KNIGHT",
    subtitle: "Defend the High Battlement",

    // Logical coordinate space used by all game logic and rendering.
    // The canvas scales responsively to any viewport while keeping 16:9.
    width: WIDTH,
    height: HEIGHT,
    tileSize: 48,

    // Exact playable arena boundaries aligned with the rendered stone walls & floor.
    arena: Object.freeze({
      left: WALL_WIDTH,
      right: WIDTH - WALL_WIDTH,
      top: TOP_BOUND,
      bottom: HEIGHT - FLOOR_HEIGHT,
      groundY: HEIGHT - FLOOR_HEIGHT,
      width: WIDTH - WALL_WIDTH * 2,
      height: HEIGHT - FLOOR_HEIGHT - TOP_BOUND,
      wallWidth: WALL_WIDTH,
      floorHeight: FLOOR_HEIGHT,
    }),

    // Fixed simulation step for deterministic physics (60 Hz).
    fixedStep: 1 / 60,
    maxFrameDelta: 0.1,

    // Show subtle FPS counter in the bottom corner while developing.
    debug: false,

    colors: Object.freeze({
      skyTop: "#0e1226",
      skyMid: "#232347",
      skyLow: "#533457",
      skyHorizon: "#a85c47",

      moonCore: "#fff2cc",
      moonEdge: "#f2c16b",
      moonHalo: "rgba(242, 193, 107, 0.22)",

      mountainFar: "#20223b",
      mountainMid: "#191c31",
      citadel: "#141628",
      citadelWindow: "#f3b85b",

      stoneDark: "#1c2030",
      stoneMid: "#2e3449",
      stoneLight: "#454e6b",
      stoneHighlight: "#677294",
      moss: "#3e5e46",

      ironDark: "#171923",
      ironLight: "#4b526a",
      goldBright: "#f7d58b",
      gold: "#e0a344",
      goldDeep: "#9b6721",

      bannerMain: "#7c1f2d",
      bannerDark: "#4e111a",
      bannerBright: "#a32e3f",

      fireOuter: "#e85d1f",
      fireMid: "#f59e2d",
      fireCore: "#fff0b3",

      textPrimary: "#f7ebd0",
      textMuted: "#a4adc6",
    }),
  });
})(window);
