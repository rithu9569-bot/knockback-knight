(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  const WIDTH = 960;
  const HEIGHT = 540;
  const WALL_WIDTH = 88;
  const FLOOR_HEIGHT = 94;
  const TOP_BOUND = 68;

  KK.CONFIG = {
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

    // Active arena layout defaults (Level 1: High Battlement; updated dynamically per level).
    hazards: Object.freeze({
      pits: Object.freeze([
        Object.freeze({ id: "pit-left", x: 122, width: 76, label: "ABYSS" }),
        Object.freeze({ id: "pit-right", x: 762, width: 76, label: "ABYSS" }),
      ]),
      spikes: Object.freeze([
        Object.freeze({ id: "spikes-left", x: 264, width: 64, height: 18, count: 4 }),
        Object.freeze({ id: "spikes-right", x: 632, width: 64, height: 18, count: 4 }),
      ]),
      pitFallMargin: 10,
      pitKillDepth: 26,
      knightPitDamage: 18,
      knightSpikeDamage: 12,
    }),

    // Elevated one-way stone battlement platforms (easily reachable by jumping).
    platforms: Object.freeze([
      Object.freeze({ id: "plat-left", x: 188, y: 352, width: 136, height: 18 }),
      Object.freeze({ id: "plat-right", x: 636, y: 352, width: 136, height: 18 }),
      Object.freeze({ id: "plat-center", x: 408, y: 266, width: 144, height: 18 }),
    ]),

    // Solid arena obstacles (stone pillars/obelisks). Populated on Level 2+.
    obstacles: Object.freeze([]),

    // Per-level arena definitions (Phase 19: Level 2 Obsidian Crypt Arena).
    arenas: Object.freeze({
      1: Object.freeze({
        name: "High Battlement",
        theme: "twilight",
        knightSpawn: Object.freeze({ x: 450, y: HEIGHT - FLOOR_HEIGHT }),
        pits: Object.freeze([
          Object.freeze({ id: "pit-left", x: 122, width: 76, label: "ABYSS" }),
          Object.freeze({ id: "pit-right", x: 762, width: 76, label: "ABYSS" }),
        ]),
        spikes: Object.freeze([
          Object.freeze({ id: "spikes-left", x: 264, width: 64, height: 18, count: 4 }),
          Object.freeze({ id: "spikes-right", x: 632, width: 64, height: 18, count: 4 }),
        ]),
        platforms: Object.freeze([
          Object.freeze({ id: "plat-left", x: 188, y: 352, width: 136, height: 18 }),
          Object.freeze({ id: "plat-right", x: 636, y: 352, width: 136, height: 18 }),
          Object.freeze({ id: "plat-center", x: 408, y: 266, width: 144, height: 18 }),
        ]),
        obstacles: Object.freeze([]),
        safeSpawns: Object.freeze([365, 420, 540, 595]),
        initialEnemies: Object.freeze([
          Object.freeze({ type: "goblin", x: 360, y: HEIGHT - FLOOR_HEIGHT }),
          Object.freeze({ type: "goblin", x: 545, y: HEIGHT - FLOOR_HEIGHT }),
        ]),
      }),
      2: Object.freeze({
        name: "Obsidian Crypt",
        theme: "eclipse",
        knightSpawn: Object.freeze({ x: 480, y: 288 }),
        pits: Object.freeze([
          // Central Abyssal Chasm splits the lower crypt floor!
          Object.freeze({ id: "pit-center", x: 432, width: 96, label: "CHASM" }),
        ]),
        spikes: Object.freeze([
          Object.freeze({ id: "spikes-far-left", x: 112, width: 64, height: 18, count: 4 }),
          Object.freeze({
            id: "spikes-mid-left",
            x: 352,
            width: 56,
            height: 18,
            count: 4,
            cycle: 4.4,
            phase: 0,
            armedRatio: 0.52,
          }),
          Object.freeze({
            id: "spikes-mid-right",
            x: 552,
            width: 56,
            height: 18,
            count: 4,
            cycle: 4.4,
            phase: 0.5,
            armedRatio: 0.52,
          }),
          Object.freeze({ id: "spikes-far-right", x: 784, width: 64, height: 18, count: 4 }),
        ]),
        pendulums: Object.freeze([
          Object.freeze({
            id: "pendulum-center",
            pivotX: 480,
            pivotY: 68,
            length: 178,
            radius: 17,
            maxAngle: 0.78,
            speed: 1.85,
            damage: 14,
          }),
        ]),
        platforms: Object.freeze([
          // Center bridge spans above the central pit + flanking upper terraces
          Object.freeze({ id: "plat-bridge", x: 404, y: 288, width: 152, height: 18 }),
          Object.freeze({ id: "plat-low-left", x: 162, y: 364, width: 120, height: 18 }),
          Object.freeze({ id: "plat-low-right", x: 678, y: 364, width: 120, height: 18 }),
          Object.freeze({ id: "plat-high-left", x: 248, y: 218, width: 116, height: 18 }),
          Object.freeze({ id: "plat-high-right", x: 596, y: 218, width: 116, height: 18 }),
        ]),
        obstacles: Object.freeze([
          // Twin carved obsidian pillars act as cover & knockback slam bumpers!
          Object.freeze({ id: "pillar-left", x: 286, y: HEIGHT - FLOOR_HEIGHT - 74, width: 32, height: 74 }),
          Object.freeze({ id: "pillar-right", x: 642, y: HEIGHT - FLOOR_HEIGHT - 74, width: 32, height: 74 }),
        ]),
        safeSpawns: Object.freeze([220, 326, 632, 740]),
        initialEnemies: Object.freeze([
          Object.freeze({ type: "brute", x: 224, y: HEIGHT - FLOOR_HEIGHT }),
          Object.freeze({ type: "skeleton", x: 296, y: 218 }),
          Object.freeze({ type: "skeleton", x: 654, y: 218 }),
          Object.freeze({ type: "brute", x: 736, y: HEIGHT - FLOOR_HEIGHT }),
        ]),
      }),
    }),

    // Playable knight physics, hitbox, and animation timing constants.
    knight: Object.freeze({
      width: 38,
      height: 64,
      maxHp: 100,
      invulnDuration: 0.72,
      moveSpeed: 290,
      guardMoveSpeed: 120,
      groundAccel: 2200,
      groundFriction: 2000,
      turnaroundAccelBoost: 1.55,
      airAccel: 1450,
      airDrag: 320,
      gravity: 1620,
      apexGravityScale: 0.72,
      apexVelocityThreshold: 85,
      fastFallGravityScale: 1.75,
      maxFallSpeed: 760,
      maxFastFallSpeed: 880,
      jumpVelocity: -575,
      coyoteTime: 0.11,
      jumpBufferTime: 0.12,

      // 3-phase sword slash timings + controlled hold-to-charge knockback.
      attackWindup: 0.06,
      attackActive: 0.135,
      attackRecovery: 0.15,
      attackCooldown: 0.06,
      attackChargeMaxTime: 0.65,
      attackChargeMinBonus: 0.12,
      attackRange: 80,
      attackHeight: 60,
      attackLungeSpeed: 155,
      knockbackForce: 540,
      knockbackMaxMultiplier: 1.85,
      knockbackLift: 260,
      knockbackDamage: 18,

      // Phase 6 controlled knockback tuning (directional modes, sweet-spot, shield bash)
      sweetSpotRange: 54,
      sweetSpotBonus: 1.18,
      lowDriveHorizMult: 1.24,
      lowDriveLiftMult: 0.48,
      launchHorizMult: 0.62,
      launchLiftMult: 1.72,
      shieldBashRange: 64,
      shieldBashHeight: 58,
      shieldBashForce: 620,
      shieldBashLift: 170,
      shieldBashDamage: 8,
      shieldBashCooldown: 0.22,
    }),

    // Physics tuning for knockback transfer, friction, wall slams, and chain hits.
    physics: Object.freeze({
      gravity: 1620,
      maxFallSpeed: 820,
      maxKnockbackSpeed: 1120,
      velocityStopEpsilon: 6,
      hitstunFriction: 460,
      normalFriction: 1500,
      airDrag: 140,
      wallBounceThreshold: 195,
      wallRestitution: 0.56,
      wallBounceLift: 230,
      wallSlamCooldown: 0.24,
      wallSlamDamage: 14,
      floorBounceRestitution: 0.3,
      floorBounceFriction: 0.82,
      maxFloorBounces: 2,
      enemyBounceTransfer: 0.78,
      chainImpactThreshold: 140,
      chainDamage: 10,
      separationPasses: 3,
      hitstopLight: 0.042,
      hitstopHeavy: 0.068,
      hitstopWall: 0.055,
      guardCounterKnockback: 360,
    }),

    // Scoring rules (Phase 13): rewards knocking enemies into hazards & combos.
    scoring: Object.freeze({
      enemyBase: Object.freeze({
        goblin: 100,
        skeleton: 150,
        brute: 250,
      }),
      hazardBonus: Object.freeze({
        spikes: 250,
        pit: 300,
        pendulum: 275,
      }),
      wallSlamHit: 50,
      wallSlamKO: 120,
      chainHit: 75,
      chainKO: 150,
      guardBlock: 20,
      sweetSpotHit: 25,
      comboStep: 0.25,
      maxComboMultiplier: 3.0,
      rallyHealEveryHazardKills: 5,
      rallyHealAmount: 10,
      timeBonusPerSecond: 15,
    }),

    // Level & countdown timer settings (Phase 14 & Phase 17 tutorial).
    level: Object.freeze({
      tutorialDuration: 75,
      tutorialTargetKills: 5,
      baseDuration: 60,
      durationIncrement: 5,
      maxDuration: 90,
      baseTargetKills: 6,
      targetIncrement: 2,
      warningSeconds: 15,
      criticalSeconds: 10,
      interLevelHeal: 20,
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

      // Knight sprite palette (steel, burnished gold, and royal crimson)
      steelDark: "#4b566e",
      steelMid: "#8996b2",
      steelLight: "#c8d2e6",
      steelShine: "#f0f4ff",
      leatherDark: "#38251d",
      leatherMid: "#5c3b2c",
      visorDark: "#12151f",

      textPrimary: "#f7ebd0",
      textMuted: "#a4adc6",
    }),
  };
})(window);
