(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Simple deterministic PRNG so stone details, stars, and silhouettes
   * stay rock-solid across frames without random flickering.
   */
  function createRng(seed) {
    let s = seed >>> 0;
    return function next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /**
   * Draws a rounded rectangle path compatible across all modern browsers.
   */
  function traceRoundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  /**
   * Procedural medieval fantasy rampart arena renderer.
   * Renders sky, harvest moon, distant mountains/citadel, mist, fortified
   * boundary walls, swaying banners, flickering braziers, stone deck,
   * inlaid combat ring, and optional canvas title emblem.
   */
  class ArenaScene {
    constructor(config) {
      this.config = config;
      this.rng = createRng(20261229);

      this.stars = this._createStars(58);
      this.clouds = this._createClouds(5);
      this.citadelWindows = this._createCitadelWindows();
      this.floorBlocks = this._createFloorBlocks();
      this.wallBlocksLeft = this._createWallBlocks(0, config.arena.wallWidth);
      this.wallBlocksRight = this._createWallBlocks(
        config.arena.right,
        config.arena.wallWidth
      );
      this.embers = this._createEmbers(26);
      this.theme = "twilight";
    }

    setTheme(theme) {
      this.theme = theme || "twilight";
    }

    _createStars(count) {
      const { width, arena } = this.config;
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: 40 + this.rng() * (width - 80),
          y: 18 + this.rng() * (arena.groundY * 0.45),
          r: 0.7 + this.rng() * 1.35,
          phase: this.rng() * Math.PI * 2,
          speed: 1.0 + this.rng() * 2.2,
          warm: this.rng() > 0.72,
        });
      }
      return list;
    }

    _createClouds(count) {
      const { width } = this.config;
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: (width / count) * i + this.rng() * 90,
          y: 112 + this.rng() * 95,
          w: 160 + this.rng() * 150,
          h: 22 + this.rng() * 16,
          speed: 4 + this.rng() * 6,
          alpha: 0.08 + this.rng() * 0.07,
        });
      }
      return list;
    }

    _createCitadelWindows() {
      // Positioned near the midground castle silhouette towers.
      return [
        { x: 256, y: 266, w: 3, h: 6, phase: 0.3 },
        { x: 256, y: 284, w: 3, h: 6, phase: 1.8 },
        { x: 285, y: 244, w: 4, h: 7, phase: 2.5 },
        { x: 285, y: 262, w: 4, h: 7, phase: 0.9 },
        { x: 314, y: 274, w: 3, h: 6, phase: 3.1 },
        { x: 652, y: 272, w: 3, h: 6, phase: 1.2 },
        { x: 678, y: 252, w: 4, h: 7, phase: 2.2 },
        { x: 678, y: 270, w: 4, h: 7, phase: 4.1 },
        { x: 706, y: 268, w: 3, h: 6, phase: 0.7 },
        { x: 706, y: 286, w: 3, h: 6, phase: 2.9 },
      ];
    }

    _createFloorBlocks() {
      const { width, arena } = this.config;
      const blocks = [];
      const rowHeights = [24, 30, 40];
      let y = arena.groundY;

      for (let r = 0; r < rowHeights.length; r++) {
        const h = rowHeights[r];
        let x = r % 2 === 0 ? -10 : -38;
        while (x < width + 40) {
          const w = 52 + Math.floor(this.rng() * 34);
          const shade = (this.rng() - 0.5) * 14;
          const crack = this.rng() > 0.72;
          const moss = r === 0 && this.rng() > 0.68;
          blocks.push({ x, y, w, h, shade, crack, moss, row: r });
          x += w;
        }
        y += h;
      }

      return blocks;
    }

    _createWallBlocks(startX, wallW) {
      const { height } = this.config;
      const blocks = [];
      const rowH = 30;
      let row = 0;
      for (let y = 26; y < height; y += rowH) {
        const offset = row % 2 === 0 ? 0 : -20;
        let x = startX + offset;
        while (x < startX + wallW + 20) {
          const w = 44 + Math.floor(this.rng() * 14);
          const clippedX = Math.max(startX, x);
          const clippedRight = Math.min(startX + wallW, x + w);
          if (clippedRight > clippedX) {
            blocks.push({
              x: clippedX,
              y,
              w: clippedRight - clippedX,
              h: rowH,
              shade: (this.rng() - 0.5) * 12,
              moss: this.rng() > 0.84,
            });
          }
          x += w;
        }
        row++;
      }
      return blocks;
    }

    _createEmbers(count) {
      const { arena } = this.config;
      const list = [];
      const anchors = [arena.left + 26, arena.right - 26];
      for (let i = 0; i < count; i++) {
        const side = i % 2;
        list.push({
          anchorX: anchors[side],
          side,
          xOffset: (this.rng() - 0.5) * 18,
          y: arena.groundY - 122 - this.rng() * 170,
          speedY: 18 + this.rng() * 34,
          drift: (this.rng() - 0.5) * 16,
          size: 1.4 + this.rng() * 2.2,
          phase: this.rng() * Math.PI * 2,
          life: this.rng(),
        });
      }
      return list;
    }

    update(dt) {
      const { width, arena } = this.config;

      for (let i = 0; i < this.clouds.length; i++) {
        const c = this.clouds[i];
        c.x += c.speed * dt;
        if (c.x - c.w > width + 20) {
          c.x = -c.w;
        }
      }

      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        e.life += dt * (0.28 + e.speedY * 0.006);
        if (e.life >= 1) {
          e.life = 0;
        }
      }

      // Keep anchor synced if arena config is inspected
      this._brazierLeftX = arena.left + 26;
      this._brazierRightX = arena.right - 26;
    }

    render(ctx, time, options) {
      const showTitleCrest = options && options.showTitleCrest;
      const titleAlpha =
        options && typeof options.titleAlpha === "number" ? options.titleAlpha : 1;
      const fps = (options && options.fps) || 0;

      this._drawSky(ctx, time);
      this._drawMoon(ctx, time);
      this._drawClouds(ctx);
      this._drawMountainsAndCitadel(ctx, time);
      this._drawMistBand(ctx, time);
      this._drawRearParapet(ctx);
      this._drawPlatforms(ctx);
      this._drawObstacles(ctx, time);

      // Optional arena-sky title crest during title/ready phase
      if (showTitleCrest && titleAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = titleAlpha;
        this._drawCanvasTitle(ctx, time);
        ctx.restore();
      }

      this._drawFloor(ctx, time);
      this._drawSideWall(ctx, "left", time);
      this._drawSideWall(ctx, "right", time);
      this._drawTopBoundaryFrame(ctx);
      this._drawBraziers(ctx, time);
      this._drawEmbers(ctx, time);
      this._drawVignette(ctx);

      if (this.config.debug) {
        this._drawDebugHud(ctx, fps);
      }
    }

    _drawSky(ctx, time) {
      const { width, height, colors } = this.config;
      const isEclipse = this.theme === "eclipse";
      const grad = ctx.createLinearGradient(0, 0, 0, height - 70);
      grad.addColorStop(0, isEclipse ? "#0b0816" : colors.skyTop);
      grad.addColorStop(0.45, isEclipse ? "#231233" : colors.skyMid);
      grad.addColorStop(0.76, isEclipse ? "#4c1c36" : colors.skyLow);
      grad.addColorStop(1, isEclipse ? "#8f3234" : colors.skyHorizon);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Twinkling stars in upper sky
      for (let i = 0; i < this.stars.length; i++) {
        const st = this.stars[i];
        const twinkle = 0.45 + 0.55 * Math.sin(time * st.speed + st.phase);
        ctx.fillStyle = st.warm
          ? `rgba(255, 228, 178, ${(twinkle * 0.85).toFixed(3)})`
          : `rgba(218, 229, 255, ${(twinkle * 0.8).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawMoon(ctx, time) {
      const { colors } = this.config;
      const mx = 480;
      const my = 158;
      const r = 52;

      // Soft pulsing halo
      const isEclipse = this.theme === "eclipse";
      const haloScale = 1 + 0.025 * Math.sin(time * 0.9);
      const halo = ctx.createRadialGradient(mx, my, r * 0.6, mx, my, r * 3.1 * haloScale);
      halo.addColorStop(0, isEclipse ? "rgba(255, 96, 82, 0.36)" : "rgba(255, 223, 150, 0.34)");
      halo.addColorStop(0.35, isEclipse ? "rgba(186, 48, 72, 0.16)" : "rgba(235, 165, 96, 0.14)");
      halo.addColorStop(1, "rgba(235, 165, 96, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, r * 3.1 * haloScale, 0, Math.PI * 2);
      ctx.fill();

      // Moon disc
      const disc = ctx.createRadialGradient(mx - 12, my - 12, 8, mx, my, r);
      disc.addColorStop(0, isEclipse ? "#ffd2c2" : colors.moonCore);
      disc.addColorStop(0.75, isEclipse ? "#e87868" : "#f8dca0");
      disc.addColorStop(1, isEclipse ? "#9c303a" : colors.moonEdge);
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle moon craters
      ctx.fillStyle = "rgba(176, 128, 70, 0.14)";
      ctx.beginPath();
      ctx.arc(mx - 14, my - 6, 10, 0, Math.PI * 2);
      ctx.arc(mx + 16, my + 10, 12, 0, Math.PI * 2);
      ctx.arc(mx + 5, my - 18, 7, 0, Math.PI * 2);
      ctx.arc(mx - 6, my + 20, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawClouds(ctx) {
      for (let i = 0; i < this.clouds.length; i++) {
        const c = this.clouds[i];
        const grad = ctx.createLinearGradient(c.x, c.y, c.x, c.y + c.h);
        grad.addColorStop(0, `rgba(255, 224, 184, ${(c.alpha * 1.1).toFixed(3)})`);
        grad.addColorStop(1, "rgba(120, 88, 122, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, c.w * 0.5, c.h * 0.5, 0, 0, Math.PI * 2);
        ctx.ellipse(c.x - c.w * 0.25, c.y + 5, c.w * 0.3, c.h * 0.4, 0, 0, Math.PI * 2);
        ctx.ellipse(c.x + c.w * 0.26, c.y + 4, c.w * 0.32, c.h * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawMountainsAndCitadel(ctx, time) {
      const { width, arena, colors } = this.config;
      const base = arena.groundY;

      // Far mountain range
      ctx.fillStyle = colors.mountainFar;
      ctx.beginPath();
      ctx.moveTo(0, base);
      ctx.lineTo(0, 312);
      ctx.lineTo(130, 265);
      ctx.lineTo(225, 302);
      ctx.lineTo(350, 232);
      ctx.lineTo(445, 286);
      ctx.lineTo(540, 240);
      ctx.lineTo(645, 290);
      ctx.lineTo(758, 228);
      ctx.lineTo(860, 278);
      ctx.lineTo(width, 255);
      ctx.lineTo(width, base);
      ctx.closePath();
      ctx.fill();

      // Midground rolling ridge
      ctx.fillStyle = colors.mountainMid;
      ctx.beginPath();
      ctx.moveTo(0, base);
      ctx.lineTo(0, 342);
      ctx.lineTo(165, 318);
      ctx.lineTo(295, 336);
      ctx.lineTo(418, 298);
      ctx.lineTo(492, 314);
      ctx.lineTo(598, 294);
      ctx.lineTo(725, 326);
      ctx.lineTo(855, 304);
      ctx.lineTo(width, 334);
      ctx.lineTo(width, base);
      ctx.closePath();
      ctx.fill();

      // Distant left & right castle keep silhouettes
      ctx.fillStyle = colors.citadel;
      // Left keep
      ctx.fillRect(236, 286, 98, 120);
      ctx.fillRect(244, 252, 26, 48);
      ctx.fillRect(274, 226, 26, 74);
      ctx.fillRect(304, 260, 24, 40);
      // Pointed turret spires (left)
      this._drawSpire(ctx, 257, 252, 30, 36);
      this._drawSpire(ctx, 287, 226, 32, 46);
      this._drawSpire(ctx, 316, 260, 28, 30);

      // Right keep
      ctx.fillRect(634, 288, 96, 120);
      ctx.fillRect(640, 258, 24, 42);
      ctx.fillRect(666, 232, 28, 68);
      ctx.fillRect(696, 254, 24, 46);
      // Pointed turret spires (right)
      this._drawSpire(ctx, 652, 258, 28, 32);
      this._drawSpire(ctx, 680, 232, 34, 44);
      this._drawSpire(ctx, 708, 254, 28, 34);

      // Flickering warm castle window lights
      for (let i = 0; i < this.citadelWindows.length; i++) {
        const win = this.citadelWindows[i];
        const flicker = 0.65 + 0.35 * Math.sin(time * 2.1 + win.phase);
        ctx.fillStyle = `rgba(243, 184, 91, ${(flicker * 0.78).toFixed(3)})`;
        ctx.fillRect(win.x, win.y, win.w, win.h);
      }

      // Low arched distant bridge connecting flanks
      ctx.fillStyle = colors.citadel;
      ctx.fillRect(320, 336, 330, 12);
      for (let ax = 338; ax < 640; ax += 48) {
        ctx.fillRect(ax, 346, 12, 44);
      }
    }

    _drawSpire(ctx, centerX, baseY, width, height) {
      ctx.beginPath();
      ctx.moveTo(centerX - width * 0.5, baseY);
      ctx.lineTo(centerX, baseY - height);
      ctx.lineTo(centerX + width * 0.5, baseY);
      ctx.closePath();
      ctx.fill();
    }

    _drawMistBand(ctx, time) {
      const { width, arena } = this.config;
      const drift = Math.sin(time * 0.35) * 18;
      const mistY = arena.groundY - 96;
      const grad = ctx.createLinearGradient(0, mistY, 0, arena.groundY - 12);
      grad.addColorStop(0, "rgba(218, 178, 164, 0)");
      grad.addColorStop(0.55, "rgba(196, 152, 148, 0.14)");
      grad.addColorStop(1, "rgba(42, 40, 66, 0.24)");
      ctx.fillStyle = grad;
      ctx.fillRect(-20 + drift * 0.2, mistY, width + 40, 96);
    }

    _drawRearParapet(ctx) {
      const { arena } = this.config;
      const topY = arena.groundY - 46;

      // Low back stone balustrade spanning between the two side boundary towers
      ctx.fillStyle = "#202436";
      ctx.fillRect(arena.left, topY + 12, arena.width, 34);

      // Subtle stone top bevel along back wall
      ctx.fillStyle = "#353c56";
      ctx.fillRect(arena.left, topY + 10, arena.width, 4);

      // Crenellations / merlons along rear parapet
      const step = 49;
      for (let x = arena.left + 8; x < arena.right - 22; x += step) {
        ctx.fillStyle = "#252a3f";
        ctx.fillRect(x, topY, 28, 14);
        ctx.fillStyle = "#485170";
        ctx.fillRect(x, topY, 28, 2);
      }

      // Faint arched recesses on back wall
      ctx.fillStyle = "#161928";
      for (let x = arena.left + 36; x < arena.right - 36; x += 64) {
        ctx.beginPath();
        ctx.arc(x, arena.groundY - 16, 11, Math.PI, 0);
        ctx.lineTo(x + 11, arena.groundY);
        ctx.lineTo(x - 11, arena.groundY);
        ctx.closePath();
        ctx.fill();
      }
    }

    _drawPlatforms(ctx) {
      const platforms = this.config.platforms || [];
      const { colors } = this.config;

      for (let i = 0; i < platforms.length; i++) {
        const p = platforms[i];

        // Subtle wrought-iron suspension chains rising from platform brackets
        ctx.strokeStyle = "rgba(44, 50, 72, 0.72)";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(p.x + 16, p.y);
        ctx.lineTo(p.x + 16, 68);
        ctx.moveTo(p.x + p.width - 16, p.y);
        ctx.lineTo(p.x + p.width - 16, 68);
        ctx.stroke();
        ctx.setLineDash([]);

        // Soft drop shadow beneath stone terrace
        ctx.fillStyle = "rgba(8, 10, 18, 0.36)";
        ctx.fillRect(p.x + 4, p.y + p.height, p.width - 8, 6);

        // Carved stone slab body
        ctx.fillStyle = colors.stoneDark;
        ctx.fillRect(p.x, p.y, p.width, p.height);

        const segW = Math.floor(p.width / 4);
        for (let s = 0; s < 4; s++) {
          const sx = p.x + s * segW;
          const sw = s === 3 ? p.width - s * segW : segW;
          ctx.fillStyle = s % 2 === 0 ? "#323952" : "#2c3248";
          ctx.fillRect(sx + 1, p.y + 1, sw - 2, p.height - 2);
        }

        // Bottom carved corbel brackets
        ctx.fillStyle = "#202536";
        ctx.fillRect(p.x + 10, p.y + p.height - 1, 14, 6);
        ctx.fillRect(p.x + p.width - 24, p.y + p.height - 1, 14, 6);

        // Gold & moonlit top collision rail (exact one-way surface line)
        ctx.fillStyle = colors.stoneHighlight;
        ctx.fillRect(p.x, p.y, p.width, 3);
        ctx.fillStyle = "rgba(245, 209, 140, 0.45)";
        ctx.fillRect(p.x + 2, p.y, p.width - 4, 1.5);

        // End iron bolt caps
        ctx.fillStyle = colors.goldDeep;
        ctx.fillRect(p.x + 2, p.y + 6, 4, 6);
        ctx.fillRect(p.x + p.width - 6, p.y + 6, 4, 6);
      }
    }

    _drawObstacles(ctx, time) {
      const obstacles = this.config.obstacles || [];
      const { colors } = this.config;

      for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        const glow = 0.55 + 0.35 * Math.sin(time * 2.8 + i * 1.4);

        // Obsidian stone pillar shaft
        ctx.fillStyle = "#191c2b";
        ctx.fillRect(o.x, o.y, o.width, o.height);

        const bodyGrad = ctx.createLinearGradient(o.x, o.y, o.x + o.width, o.y);
        bodyGrad.addColorStop(0, "#2f354d");
        bodyGrad.addColorStop(0.5, "#424a68");
        bodyGrad.addColorStop(1, "#222638");
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(o.x + 2, o.y + 6, o.width - 4, o.height - 10);

        // Stone base & cap trim
        ctx.fillStyle = colors.stoneLight;
        ctx.fillRect(o.x - 3, o.y, o.width + 6, 7);
        ctx.fillRect(o.x - 3, o.y + o.height - 7, o.width + 6, 7);

        // Gold top bevel & glowing crypt rune
        ctx.fillStyle = colors.gold;
        ctx.fillRect(o.x - 2, o.y, o.width + 4, 2);

        const cx = o.x + o.width * 0.5;
        const cy = o.y + o.height * 0.5;
        ctx.strokeStyle = `rgba(217, 168, 255, ${glow.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 12);
        ctx.lineTo(cx + 6, cy);
        ctx.lineTo(cx, cy + 12);
        ctx.lineTo(cx - 6, cy);
        ctx.closePath();
        ctx.stroke();
      }
    }

    _drawCanvasTitle(ctx, time) {
      const { arena, colors, title, subtitle } = this.config;
      const cx = arena.left + arena.width * 0.5;
      const cy = 228;

      // Subtle atmospheric backing behind title for instant readability over moon/mountains
      const plateW = 470;
      const plateH = 88;
      const grad = ctx.createRadialGradient(cx, cy + 4, 24, cx, cy + 4, plateW * 0.56);
      grad.addColorStop(0, "rgba(15, 16, 30, 0.56)");
      grad.addColorStop(0.7, "rgba(15, 16, 30, 0.24)");
      grad.addColorStop(1, "rgba(15, 16, 30, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(cx - plateW * 0.6, cy - plateH * 0.65, plateW * 1.2, plateH * 1.3);

      // Decorative flanking sword-line rules
      const pulse = 0.72 + 0.28 * Math.sin(time * 2.0);
      ctx.strokeStyle = `rgba(224, 163, 68, ${(0.55 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 196, cy + 28);
      ctx.lineTo(cx - 122, cy + 28);
      ctx.moveTo(cx + 122, cy + 28);
      ctx.lineTo(cx + 196, cy + 28);
      ctx.stroke();

      // Main medieval display title inside the canvas
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 40px "Palatino Linotype", "Book Antiqua", Georgia, serif';

      // Heavy drop shadow
      ctx.fillStyle = "rgba(8, 7, 14, 0.75)";
      ctx.fillText(title, cx, cy - 2);

      // Burnished gold gradient fill
      const textGrad = ctx.createLinearGradient(cx, cy - 22, cx, cy + 16);
      textGrad.addColorStop(0, "#fff2cf");
      textGrad.addColorStop(0.55, colors.gold);
      textGrad.addColorStop(1, "#a86e20");
      ctx.fillStyle = textGrad;
      ctx.fillText(title, cx, cy - 5);

      // Subtitle
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = colors.textPrimary;
      ctx.globalAlpha = 0.88;
      ctx.fillText(subtitle.toUpperCase(), cx, cy + 28);
      ctx.globalAlpha = 1;
    }

    _drawFloor(ctx, time) {
      const { width, height, arena, colors } = this.config;
      const y = arena.groundY;

      // Base stone fill
      ctx.fillStyle = colors.stoneDark;
      ctx.fillRect(0, y, width, height - y);

      // Individual beveled flagstones
      for (let i = 0; i < this.floorBlocks.length; i++) {
        const b = this.floorBlocks[i];
        const baseLum = b.row === 0 ? 52 : b.row === 1 ? 41 : 32;
        const r = Math.max(16, Math.round(baseLum + b.shade - 2));
        const g = Math.max(18, Math.round(baseLum + b.shade + 2));
        const bl = Math.max(24, Math.round(baseLum + b.shade + 16));

        ctx.fillStyle = `rgb(${r}, ${g}, ${bl})`;
        ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);

        // Top moonlight bevel on blocks
        ctx.fillStyle =
          b.row === 0 ? "rgba(155, 168, 206, 0.24)" : "rgba(120, 132, 168, 0.12)";
        ctx.fillRect(b.x + 2, b.y + 1, b.w - 4, 2);

        if (b.crack) {
          ctx.strokeStyle = "rgba(12, 14, 22, 0.55)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(b.x + b.w * 0.35, b.y + 2);
          ctx.lineTo(b.x + b.w * 0.42, b.y + b.h * 0.5);
          ctx.lineTo(b.x + b.w * 0.32, b.y + b.h - 4);
          ctx.stroke();
        }

        if (b.moss) {
          ctx.fillStyle = colors.moss;
          ctx.fillRect(b.x + 4, b.y + 1, 14, 3);
        }
      }

      // Warm brazier bounce light pools on left & right floor corners
      const flickerL = 0.2 + 0.04 * Math.sin(time * 9.5);
      const flickerR = 0.2 + 0.04 * Math.sin(time * 8.7 + 1.4);

      const poolL = ctx.createRadialGradient(
        arena.left + 26,
        y + 4,
        8,
        arena.left + 26,
        y + 4,
        175
      );
      poolL.addColorStop(0, `rgba(245, 158, 45, ${flickerL.toFixed(3)})`);
      poolL.addColorStop(1, "rgba(245, 158, 45, 0)");
      ctx.fillStyle = poolL;
      ctx.fillRect(arena.left - 10, y, 210, 48);

      const poolR = ctx.createRadialGradient(
        arena.right - 26,
        y + 4,
        8,
        arena.right - 26,
        y + 4,
        175
      );
      poolR.addColorStop(0, `rgba(245, 158, 45, ${flickerR.toFixed(3)})`);
      poolR.addColorStop(1, "rgba(245, 158, 45, 0)");
      ctx.fillStyle = poolR;
      ctx.fillRect(arena.right - 200, y, 210, 48);

      // Center inlaid brass dueling mark along the top floor edge
      const cx = arena.left + arena.width * 0.5;
      ctx.fillStyle = "rgba(224, 163, 68, 0.35)";
      ctx.fillRect(cx - 120, y + 1, 240, 3);
      ctx.fillStyle = colors.goldBright;
      ctx.beginPath();
      ctx.moveTo(cx, y - 1);
      ctx.lineTo(cx + 8, y + 5);
      ctx.lineTo(cx, y + 11);
      ctx.lineTo(cx - 8, y + 5);
      ctx.closePath();
      ctx.fill();

      // Clear playable floor top boundary rail (broken cleanly at open chasm pits)
      const pits = (this.config.hazards && this.config.hazards.pits) || [];
      ctx.fillStyle = colors.stoneHighlight;
      ctx.fillRect(arena.left, y - 1, arena.width, 3);
      ctx.fillStyle = "rgba(245, 209, 140, 0.25)";
      ctx.fillRect(arena.left, y - 1, arena.width, 1);

      // Subtle under-deck trim line
      ctx.fillStyle = "rgba(8, 9, 14, 0.55)";
      ctx.fillRect(0, y + 24, width, 2);
      ctx.fillRect(0, y + 54, width, 2);

      // Cut open recesses where chasm pits sit so HazardSystem fills them cleanly
      for (let i = 0; i < pits.length; i++) {
        ctx.fillStyle = "#0b0912";
        ctx.fillRect(pits[i].x, y - 1, pits[i].width, height - y + 2);
      }
    }

    _drawSideWall(ctx, side, time) {
      const { height, arena, colors } = this.config;
      const isLeft = side === "left";
      const wallW = arena.wallWidth;
      const x = isLeft ? 0 : arena.right;
      const blocks = isLeft ? this.wallBlocksLeft : this.wallBlocksRight;

      // Base masonry body
      ctx.fillStyle = colors.stoneDark;
      ctx.fillRect(x, 26, wallW, height - 26);

      // Individual stone wall blocks
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        const r = Math.max(20, Math.round(36 + b.shade));
        const g = Math.max(22, Math.round(41 + b.shade));
        const bl = Math.max(30, Math.round(57 + b.shade));
        ctx.fillStyle = `rgb(${r}, ${g}, ${bl})`;
        ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);

        // Top subtle highlight
        ctx.fillStyle = "rgba(130, 146, 186, 0.14)";
        ctx.fillRect(b.x + 2, b.y + 1, b.w - 4, 2);

        if (b.moss) {
          ctx.fillStyle = colors.moss;
          ctx.fillRect(b.x + 3, b.y + b.h - 4, 12, 3);
        }
      }

      // Battlement crenellations crowning each boundary turret
      const capY = 12;
      ctx.fillStyle = colors.stoneMid;
      ctx.fillRect(x, capY + 14, wallW, 12);
      ctx.fillStyle = colors.stoneLight;
      ctx.fillRect(x, capY + 14, wallW, 3);

      for (let mx = x + 6; mx < x + wallW - 14; mx += 28) {
        ctx.fillStyle = colors.stoneMid;
        ctx.fillRect(mx, capY, 18, 16);
        ctx.fillStyle = colors.stoneHighlight;
        ctx.fillRect(mx, capY, 18, 3);
      }

      // Swaying royal crimson banner hung on each boundary tower
      const bannerX = isLeft ? x + 22 : x + wallW - 56;
      const bannerY = 66;
      const bannerW = 34;
      const bannerH = 98;
      const sway = Math.sin(time * 2.1 + (isLeft ? 0 : 1.1)) * 3.5;

      // Iron banner rod
      ctx.fillStyle = colors.ironLight;
      ctx.fillRect(bannerX - 6, bannerY - 4, bannerW + 12, 5);
      ctx.fillStyle = colors.gold;
      ctx.beginPath();
      ctx.arc(bannerX - 6, bannerY - 1.5, 3.5, 0, Math.PI * 2);
      ctx.arc(bannerX + bannerW + 6, bannerY - 1.5, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Banner cloth with swallowtail bottom
      ctx.fillStyle = colors.bannerMain;
      ctx.beginPath();
      ctx.moveTo(bannerX, bannerY);
      ctx.lineTo(bannerX + bannerW, bannerY);
      ctx.quadraticCurveTo(
        bannerX + bannerW + sway * 0.5,
        bannerY + bannerH * 0.5,
        bannerX + bannerW + sway,
        bannerY + bannerH
      );
      ctx.lineTo(bannerX + bannerW * 0.5 + sway * 0.85, bannerY + bannerH - 18);
      ctx.lineTo(bannerX + sway, bannerY + bannerH);
      ctx.quadraticCurveTo(
        bannerX + sway * 0.5,
        bannerY + bannerH * 0.5,
        bannerX,
        bannerY
      );
      ctx.closePath();
      ctx.fill();

      // Gold trim border & emblem on banner
      ctx.strokeStyle = colors.gold;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = colors.goldBright;
      const emblemX = bannerX + bannerW * 0.5 + sway * 0.35;
      const emblemY = bannerY + 34;
      ctx.beginPath();
      ctx.moveTo(emblemX, emblemY - 12);
      ctx.lineTo(emblemX + 9, emblemY);
      ctx.lineTo(emblemX, emblemY + 12);
      ctx.lineTo(emblemX - 9, emblemY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = colors.bannerDark;
      ctx.beginPath();
      ctx.moveTo(emblemX, emblemY - 6);
      ctx.lineTo(emblemX + 4.5, emblemY);
      ctx.lineTo(emblemX, emblemY + 6);
      ctx.lineTo(emblemX - 4.5, emblemY);
      ctx.closePath();
      ctx.fill();

      // Reinforced iron knockback bumper plate at ground level along inner wall face
      const plateW = 14;
      const plateX = isLeft ? arena.left - plateW : arena.right;
      const plateY = arena.groundY - 118;
      const plateH = 118;

      ctx.fillStyle = colors.ironDark;
      ctx.fillRect(plateX, plateY, plateW, plateH);
      ctx.fillStyle = colors.ironLight;
      ctx.fillRect(isLeft ? plateX + plateW - 4 : plateX, plateY, 4, plateH);

      // Bronze rivets along impact plate
      for (let ry = plateY + 14; ry < plateY + plateH - 8; ry += 24) {
        ctx.fillStyle = colors.goldDeep;
        ctx.beginPath();
        ctx.arc(plateX + plateW * 0.5, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colors.goldBright;
        ctx.beginPath();
        ctx.arc(plateX + plateW * 0.5 - 0.5, ry - 0.5, 1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp inner boundary edge line (exact horizontal arena collision face)
      const edgeX = isLeft ? arena.left : arena.right;
      ctx.strokeStyle = "rgba(245, 209, 140, 0.34)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(edgeX, arena.top);
      ctx.lineTo(edgeX, arena.groundY);
      ctx.stroke();

      // Subtle inner drop shadow onto the playable floor edge
      const shadowGrad = ctx.createLinearGradient(
        edgeX,
        0,
        isLeft ? edgeX + 26 : edgeX - 26,
        0
      );
      shadowGrad.addColorStop(0, "rgba(8, 10, 18, 0.48)");
      shadowGrad.addColorStop(1, "rgba(8, 10, 18, 0)");
      ctx.fillStyle = shadowGrad;
      ctx.fillRect(isLeft ? edgeX : edgeX - 26, arena.top, 26, arena.height);
    }

    _drawTopBoundaryFrame(ctx) {
      const { arena, colors } = this.config;
      const y = arena.top;

      // Subtle stone corner corbels tying the left & right boundary walls to the top bound
      ctx.fillStyle = colors.stoneMid;
      ctx.beginPath();
      ctx.moveTo(arena.left, y - 16);
      ctx.lineTo(arena.left + 44, y - 16);
      ctx.lineTo(arena.left, y + 28);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(arena.right, y - 16);
      ctx.lineTo(arena.right - 44, y - 16);
      ctx.lineTo(arena.right, y + 28);
      ctx.closePath();
      ctx.fill();

      // Gold trim bevels on corbels
      ctx.strokeStyle = "rgba(224, 163, 68, 0.42)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(arena.left + 44, y - 16);
      ctx.lineTo(arena.left, y + 28);
      ctx.moveTo(arena.right - 44, y - 16);
      ctx.lineTo(arena.right, y + 28);
      ctx.stroke();

      // Very faint top ceiling boundary guide
      ctx.strokeStyle = "rgba(224, 163, 68, 0.14)";
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(arena.left + 32, y);
      ctx.lineTo(arena.right - 32, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    _drawBraziers(ctx, time) {
      const { arena } = this.config;
      const standBaseY = arena.groundY;
      const positions = [
        { x: arena.left + 26, phase: 0 },
        { x: arena.right - 26, phase: 1.9 },
      ];

      for (let i = 0; i < positions.length; i++) {
        const p = positions[i];
        const bowlY = standBaseY - 110;

        // Ambient flickering light halo
        const flicker = 0.88 + 0.12 * Math.sin(time * 11.2 + p.phase);
        const radius = 128 * flicker;
        const glow = ctx.createRadialGradient(p.x, bowlY - 16, 6, p.x, bowlY - 16, radius);
        glow.addColorStop(0, "rgba(255, 198, 92, 0.34)");
        glow.addColorStop(0.45, "rgba(232, 98, 30, 0.13)");
        glow.addColorStop(1, "rgba(232, 98, 30, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, bowlY - 16, radius, 0, Math.PI * 2);
        ctx.fill();

        // Iron pillar stand
        ctx.fillStyle = "#181a25";
        ctx.fillRect(p.x - 10, standBaseY - 10, 20, 10);
        ctx.fillRect(p.x - 3.5, bowlY + 8, 7, standBaseY - bowlY - 16);

        // Brazier bowl
        ctx.fillStyle = "#2b2f40";
        ctx.beginPath();
        ctx.moveTo(p.x - 18, bowlY);
        ctx.lineTo(p.x + 18, bowlY);
        ctx.lineTo(p.x + 11, bowlY + 12);
        ctx.lineTo(p.x - 11, bowlY + 12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#525972";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Layered flickering flame
        const sway1 = Math.sin(time * 9.5 + p.phase) * 3.2;
        const sway2 = Math.cos(time * 13.0 + p.phase) * 2.2;
        const h1 = 36 + Math.sin(time * 14.5 + p.phase) * 5;
        const h2 = 24 + Math.cos(time * 12.2 + p.phase) * 4;

        ctx.fillStyle = this.config.colors.fireOuter;
        ctx.beginPath();
        ctx.moveTo(p.x - 13, bowlY);
        ctx.quadraticCurveTo(p.x - 10, bowlY - h1 * 0.55, p.x + sway1, bowlY - h1);
        ctx.quadraticCurveTo(p.x + 10, bowlY - h1 * 0.55, p.x + 13, bowlY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = this.config.colors.fireMid;
        ctx.beginPath();
        ctx.moveTo(p.x - 9, bowlY);
        ctx.quadraticCurveTo(p.x - 6, bowlY - h2 * 0.6, p.x + sway2, bowlY - h2);
        ctx.quadraticCurveTo(p.x + 6, bowlY - h2 * 0.6, p.x + 9, bowlY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = this.config.colors.fireCore;
        ctx.beginPath();
        ctx.arc(p.x + sway2 * 0.3, bowlY - 6, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawEmbers(ctx, time) {
      const { arena } = this.config;
      const baseY = arena.groundY - 124;

      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        const progress = e.life;
        const ex =
          e.anchorX +
          e.xOffset +
          Math.sin(time * 2.4 + e.phase) * 10 +
          e.drift * progress;
        const ey = baseY - progress * 185;
        const alpha = (1 - progress) * (0.45 + 0.45 * Math.sin(time * 8 + e.phase));

        ctx.fillStyle = `rgba(255, 198, 92, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, e.size * (1 - progress * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawVignette(ctx) {
      const { width, height } = this.config;
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        width * 0.34,
        width * 0.5,
        height * 0.5,
        width * 0.62
      );
      grad.addColorStop(0, "rgba(0, 0, 0, 0)");
      grad.addColorStop(1, "rgba(8, 9, 16, 0.45)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    _drawDebugHud(ctx, fps) {
      const { arena, colors } = this.config;
      traceRoundRect(ctx, arena.left + 12, arena.groundY + 12, 86, 22, 4);
      ctx.fillStyle = "rgba(12, 14, 22, 0.72)";
      ctx.fill();
      ctx.fillStyle = colors.textMuted;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText(`FPS: ${fps || 60}`, arena.left + 22, arena.groundY + 23);
    }
  }

  KK.ArenaScene = ArenaScene;
})(window);
