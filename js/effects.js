(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Manages juicy combat feedback: camera shake, hitstop freeze frames,
   * screen-edge impact flashes, slash speed-lines, shockwave rings,
   * sparks/dust/debris, afterimages, floating callouts, and combo counter.
   */
  class EffectsManager {
    constructor() {
      this.hitstopTimer = 0;
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.flashColor = "#ffe8a3";
      this.flashAlpha = 0;

      this.rings = [];
      this.particles = [];
      this.popups = [];
      this.slashLines = [];
      this.afterimages = [];

      // Active combat combo tracker
      this.comboCount = 0;
      this.comboTimer = 0;
      this.comboMaxWindow = 3.2;
      this.comboPulse = 0;
    }

    reset() {
      this.hitstopTimer = 0;
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.flashAlpha = 0;
      this.rings.length = 0;
      this.particles.length = 0;
      this.popups.length = 0;
      this.slashLines.length = 0;
      this.afterimages.length = 0;
      this.comboCount = 0;
      this.comboTimer = 0;
      this.comboPulse = 0;
    }

    addHitstop(duration) {
      this.hitstopTimer = Math.max(this.hitstopTimer, duration);
    }

    addShake(amount) {
      this.shakeMagnitude = Math.min(18, Math.max(this.shakeMagnitude, amount));
    }

    addScreenFlash(color, alpha) {
      this.flashColor = color || "#ffe8a3";
      this.flashAlpha = Math.max(this.flashAlpha, alpha || 0.24);
    }

    registerCombo(points) {
      this.comboCount += points || 1;
      this.comboTimer = this.comboMaxWindow;
      this.comboPulse = 1;
    }

    spawnImpactLines(x, y, count, color, length) {
      const n = count || 8;
      const baseLen = length || 36;
      for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.35;
        this.slashLines.push({
          x,
          y,
          angle,
          innerR: 8 + Math.random() * 6,
          len: baseLen * (0.7 + Math.random() * 0.6),
          color: color || "#fff2c2",
          life: 0,
          maxLife: 0.14 + Math.random() * 0.08,
        });
      }
    }

    spawnAfterimage(x, y, facing, color) {
      this.afterimages.push({
        x,
        y,
        facing,
        color: color || "#f5c267",
        life: 0,
        maxLife: 0.18,
      });
    }

    isFrozen() {
      return this.hitstopTimer > 0;
    }

    spawnRing(x, y, options) {
      const opts = options || {};
      this.rings.push({
        x,
        y,
        startR: opts.startR || 8,
        endR: opts.endR || 54,
        color: opts.color || "#f7d58b",
        lineWidth: opts.lineWidth || 5,
        life: 0,
        maxLife: opts.maxLife || 0.24,
        squashX: opts.squashX || 1,
        squashY: opts.squashY || 1,
      });
    }

    spawnBurst(x, y, count, options) {
      const opts = options || {};
      const color = opts.color || "#ffd77d";
      const speedMin = opts.speedMin || 90;
      const speedMax = opts.speedMax || 280;
      const sizeMin = opts.sizeMin || 2;
      const sizeMax = opts.sizeMax || 4.8;
      const dirX = opts.dirX || 0;
      const spread = opts.spread !== undefined ? opts.spread : Math.PI * 2;
      const baseAngle = dirX !== 0 ? (dirX > 0 ? 0 : Math.PI) : -Math.PI * 0.5;
      const gravity = opts.gravity !== undefined ? opts.gravity : 520;
      const maxLife = opts.maxLife || 0.34;
      const kind = opts.kind || "spark";

      if (this.particles.length > 140) {
        this.particles.splice(0, this.particles.length - 140);
      }

      for (let i = 0; i < count; i++) {
        const angle = baseAngle + (Math.random() - 0.5) * spread;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        this.particles.push({
          kind,
          x: x + (Math.random() - 0.5) * 8,
          y: y + (Math.random() - 0.5) * 10,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (opts.upBias || 0),
          size: sizeMin + Math.random() * (sizeMax - sizeMin),
          color,
          gravity,
          life: 0,
          maxLife: maxLife * (0.7 + Math.random() * 0.55),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
        });
      }
    }

    spawnPopup(x, y, text, options) {
      const opts = options || {};
      this.popups.push({
        x,
        y,
        vy: opts.vy || -58,
        text,
        color: opts.color || "#f7d58b",
        size: opts.size || 13,
        life: 0,
        maxLife: opts.maxLife || 0.68,
      });
    }

    update(dt) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      }

      if (this.shakeMagnitude > 0.2) {
        this.shakeX = (Math.random() * 2 - 1) * this.shakeMagnitude;
        this.shakeY = (Math.random() * 2 - 1) * this.shakeMagnitude * 0.72;
        this.shakeMagnitude *= Math.pow(0.002, dt);
      } else {
        this.shakeMagnitude = 0;
        this.shakeX = 0;
        this.shakeY = 0;
      }

      if (this.flashAlpha > 0) {
        this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9);
      }

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this.comboCount = 0;
          this.comboTimer = 0;
        }
      }
      if (this.comboPulse > 0) {
        this.comboPulse = Math.max(0, this.comboPulse - dt * 4.5);
      }

      for (let i = this.rings.length - 1; i >= 0; i--) {
        this.rings[i].life += dt;
        if (this.rings[i].life >= this.rings[i].maxLife) this.rings.splice(i, 1);
      }

      for (let i = this.slashLines.length - 1; i >= 0; i--) {
        this.slashLines[i].life += dt;
        if (this.slashLines[i].life >= this.slashLines[i].maxLife) {
          this.slashLines.splice(i, 1);
        }
      }

      for (let i = this.afterimages.length - 1; i >= 0; i--) {
        this.afterimages[i].life += dt;
        if (this.afterimages[i].life >= this.afterimages[i].maxLife) {
          this.afterimages.splice(i, 1);
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        if (p.kind === "dust") {
          p.vx *= 0.92;
          p.vy *= 0.9;
        }
      }

      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.life += dt;
        if (pop.life >= pop.maxLife) {
          this.popups.splice(i, 1);
          continue;
        }
        pop.y += pop.vy * dt;
        pop.vy *= 0.93;
      }
    }

    render(ctx) {
      // Knight lunge afterimages
      for (let i = 0; i < this.afterimages.length; i++) {
        const a = this.afterimages[i];
        const t = a.life / a.maxLife;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.28;
        ctx.fillStyle = a.color;
        ctx.translate(a.x, a.y);
        ctx.scale(a.facing, 1);
        ctx.beginPath();
        ctx.ellipse(-2, -34, 15, 29, 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Shockwave rings
      for (let i = 0; i < this.rings.length; i++) {
        const r = this.rings[i];
        const t = r.life / r.maxLife;
        const radius = r.startR + (r.endR - r.startR) * (1 - Math.pow(1 - t, 3));
        const alpha = 1 - t;

        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.scale(r.squashX, r.squashY);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = Math.max(1, r.lineWidth * (1 - t * 0.72));
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Crisp radiating impact lines
      for (let i = 0; i < this.slashLines.length; i++) {
        const l = this.slashLines[i];
        const t = l.life / l.maxLife;
        const start = l.innerR + t * 22;
        const end = start + l.len * (1 - t * 0.45);
        ctx.save();
        ctx.translate(l.x, l.y);
        ctx.rotate(l.angle);
        ctx.strokeStyle = l.color;
        ctx.globalAlpha = (1 - t) * 0.92;
        ctx.lineWidth = Math.max(1, 2.8 * (1 - t * 0.6));
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(start, 0);
        ctx.lineTo(end, 0);
        ctx.stroke();
        ctx.restore();
      }

      // Sparks, dust, and debris chunks
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const t = p.life / p.maxLife;
        const alpha = 1 - t;

        ctx.save();
        ctx.globalAlpha = p.kind === "dust" ? alpha * 0.45 : alpha * 0.95;
        ctx.fillStyle = p.color;

        if (p.kind === "debris") {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.78);
        } else if (p.kind === "spark") {
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.fillRect(-p.size * 1.4, -p.size * 0.35, p.size * 2.8, p.size * 0.7);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.7 + t * 0.9), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Floating combat callouts
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < this.popups.length; i++) {
        const pop = this.popups[i];
        const t = pop.life / pop.maxLife;
        const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        const scale = t < 0.16 ? 0.7 + (t / 0.16) * 0.42 : 1.0;

        ctx.save();
        ctx.translate(pop.x, pop.y);
        ctx.scale(scale, scale);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = `700 ${pop.size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
        ctx.fillStyle = "rgba(10, 10, 18, 0.85)";
        ctx.fillText(pop.text, 0, 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0);
        ctx.restore();
      }
    }

    /**
     * Renders screen-space overlays (impact edge flash & live combo badge).
     */
    renderScreenFeedback(ctx, config) {
      const { width, height, arena } = config;

      if (this.flashAlpha > 0.01) {
        ctx.save();
        const grad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.5,
          width * 0.25,
          width * 0.5,
          height * 0.5,
          width * 0.62
        );
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(1, this.flashColor);
        ctx.globalAlpha = this.flashAlpha;
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // Dynamic combo badge when chaining 2+ hits, slams, or hazard KOs
      if (this.comboCount >= 2) {
        const bx = arena.right - 26;
        const by = arena.top + 38;
        const scale = 1 + this.comboPulse * 0.24;
        const ratio = Math.max(0, Math.min(1, this.comboTimer / this.comboMaxWindow));

        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(scale, scale);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.font = '800 26px "Palatino Linotype", Georgia, serif';
        ctx.fillStyle = "rgba(10, 10, 18, 0.72)";
        ctx.fillText(`${this.comboCount}×`, 0, 2);
        ctx.fillStyle = this.comboCount >= 5 ? "#fff0b3" : "#f5c267";
        ctx.fillText(`${this.comboCount}×`, 0, 0);

        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#efe5ce";
        ctx.fillText("COMBO", 0, 18);

        // Thin decay bar under combo label
        ctx.fillStyle = "rgba(12, 14, 22, 0.7)";
        ctx.fillRect(-58, 25, 58, 3);
        ctx.fillStyle = "#e0a344";
        ctx.fillRect(-58 * ratio, 25, 58 * ratio, 3);
        ctx.restore();
      }
    }
  }

  KK.EffectsManager = EffectsManager;
})(window);
