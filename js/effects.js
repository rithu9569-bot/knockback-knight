(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Manages juicy combat feedback: camera shake, hitstop freeze frames,
   * expanding shockwave rings, debris/sparks, and floating callout text.
   */
  class EffectsManager {
    constructor() {
      this.hitstopTimer = 0;
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.rings = [];
      this.particles = [];
      this.popups = [];
    }

    reset() {
      this.hitstopTimer = 0;
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.rings.length = 0;
      this.particles.length = 0;
      this.popups.length = 0;
    }

    addHitstop(duration) {
      this.hitstopTimer = Math.max(this.hitstopTimer, duration);
    }

    addShake(amount) {
      this.shakeMagnitude = Math.min(18, Math.max(this.shakeMagnitude, amount));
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

      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life += dt;
        if (r.life >= r.maxLife) {
          this.rings.splice(i, 1);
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
  }

  KK.EffectsManager = EffectsManager;
})(window);
