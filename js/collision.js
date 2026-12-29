(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Unified collision detection utilities shared by knight, enemies,
   * elevated one-way platforms, arena walls, and environmental hazards.
   * Also provides an optional live hitbox debug overlay (toggle with H).
   */
  const Collision = {
    aabbOverlap(a, b) {
      return (
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y
      );
    },

    getOverlapDepth(a, b) {
      const axCenter = a.x + a.width * 0.5;
      const ayCenter = a.y + a.height * 0.5;
      const bxCenter = b.x + b.width * 0.5;
      const byCenter = b.y + b.height * 0.5;

      const dx = axCenter - bxCenter;
      const dy = ayCenter - byCenter;
      const ox = (a.width + b.width) * 0.5 - Math.abs(dx);
      const oy = (a.height + b.height) * 0.5 - Math.abs(dy);

      if (ox <= 0 || oy <= 0) return null;
      return { x: ox, y: oy, dx, dy };
    },

    getPlatformBox(platform) {
      return {
        x: platform.x,
        y: platform.y,
        width: platform.width,
        height: platform.height || 18,
      };
    },

    getSpikeBox(spike, groundY) {
      // Slightly inset horizontally so visually empty edges don't ghost-hit
      return {
        x: spike.x + 6,
        y: groundY - spike.height + 3,
        width: Math.max(4, spike.width - 12),
        height: Math.max(4, spike.height - 3),
      };
    },

    getPitBox(pit, groundY, depth) {
      return {
        x: pit.x + 8,
        y: groundY - 2,
        width: Math.max(4, pit.width - 16),
        height: depth || 96,
      };
    },

    /**
     * Swept one-way platform landing resolution.
     * Prevents fast-falling bodies from tunneling through thin stone ledges
     * while allowing upward jumps and intentional drop-throughs to pass freely.
     *
     * Returns the landed platform object, or null if airborne/no landing.
     */
    resolveOneWayPlatforms(body, prevY, platforms, options) {
      if (!platforms || platforms.length === 0) return null;
      const opts = options || {};
      if (opts.ignorePlatforms || body.vy < 0) return null;

      const footMargin = opts.footMargin !== undefined ? opts.footMargin : 6;
      const bodyLeft = body.x - body.width * 0.5 + footMargin;
      const bodyRight = body.x + body.width * 0.5 - footMargin;

      for (let i = 0; i < platforms.length; i++) {
        const p = platforms[i];
        const horizontallyOver = bodyRight > p.x && bodyLeft < p.x + p.width;
        if (!horizontallyOver) continue;

        // Swept crossing test: feet were at or above top surface last step,
        // and are now at or below it.
        const crossedTop = prevY <= p.y + 6 && body.y >= p.y;
        if (crossedTop) {
          body.y = p.y;
          return p;
        }
      }
      return null;
    },

    /**
     * Checks whether a grounded body has walked off its current elevated platform.
     */
    isSupportedByPlatform(body, platform, footMargin) {
      if (!platform) return false;
      const m = footMargin !== undefined ? footMargin : 6;
      const bodyLeft = body.x - body.width * 0.5 + m;
      const bodyRight = body.x + body.width * 0.5 - m;
      return (
        Math.abs(body.y - platform.y) <= 2 &&
        bodyRight > platform.x &&
        bodyLeft < platform.x + platform.width
      );
    },

    /**
     * Resolves solid rectangular stone pillar obstacles against a body.
     * Supports standing on top of pillars and side impact collisions.
     * Returns { hitSide: -1|0|1, impactSpeed: number, obstacle: obj|null }.
     */
    resolveSolidObstacles(body, prevY, obstacles) {
      const result = { hitSide: 0, impactSpeed: 0, obstacle: null, landedTop: false };
      if (!obstacles || obstacles.length === 0) return result;

      const halfW = body.width * 0.5;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const bodyLeft = body.x - halfW;
        const bodyRight = body.x + halfW;
        const bodyTop = body.y - body.height;

        const overlapX = bodyRight > obs.x && bodyLeft < obs.x + obs.width;
        const overlapY = body.y > obs.y && bodyTop < obs.y + obs.height;
        if (!overlapX || !overlapY) continue;

        // Check if body landed cleanly on top of the pillar
        if (body.vy >= 0 && prevY <= obs.y + 8) {
          body.y = obs.y;
          result.landedTop = true;
          result.obstacle = obs;
          continue;
        }

        // Otherwise push horizontally out of the pillar
        const bodyCenter = body.x;
        const obsCenter = obs.x + obs.width * 0.5;
        if (bodyCenter < obsCenter) {
          body.x = obs.x - halfW;
          result.hitSide = -1; // hit left face of pillar (moving right)
        } else {
          body.x = obs.x + obs.width + halfW;
          result.hitSide = 1; // hit right face of pillar (moving left)
        }
        result.impactSpeed = Math.abs(body.vx);
        result.obstacle = obs;
      }
      return result;
    },

    /**
     * Renders live color-coded collision boxes (toggle with H).
     */
    renderDebugOverlay(ctx, game) {
      const { arena, config, knight, enemies, hazards } = game;
      const platforms = config.platforms || [];
      const obstacles = config.obstacles || [];

      ctx.save();
      ctx.lineWidth = 1.6;

      // Arena walls & floor boundary lines (cyan)
      ctx.strokeStyle = "rgba(88, 224, 255, 0.72)";
      ctx.strokeRect(arena.left, arena.top, arena.width, arena.height);

      // Elevated one-way platforms (cyan filled top lip)
      for (let i = 0; i < platforms.length; i++) {
        const p = platforms[i];
        ctx.fillStyle = "rgba(88, 224, 255, 0.14)";
        ctx.fillRect(p.x, p.y, p.width, p.height);
        ctx.strokeStyle = "rgba(88, 224, 255, 0.9)";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.width, p.y);
        ctx.stroke();
      }

      // Solid stone pillar obstacles (purple)
      for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        ctx.fillStyle = "rgba(182, 130, 255, 0.2)";
        ctx.strokeStyle = "rgba(202, 158, 255, 0.95)";
        ctx.fillRect(o.x, o.y, o.width, o.height);
        ctx.strokeRect(o.x, o.y, o.width, o.height);
      }

      // Hazards: pits & spikes (orange/red)
      if (hazards) {
        ctx.strokeStyle = "rgba(255, 130, 62, 0.92)";
        ctx.fillStyle = "rgba(255, 130, 62, 0.16)";
        for (let i = 0; i < hazards.pits.length; i++) {
          const b = this.getPitBox(hazards.pits[i], arena.groundY, 92);
          ctx.fillRect(b.x, b.y, b.width, b.height);
          ctx.strokeRect(b.x, b.y, b.width, b.height);
        }
        ctx.strokeStyle = "rgba(255, 86, 86, 0.95)";
        ctx.fillStyle = "rgba(255, 86, 86, 0.2)";
        for (let i = 0; i < hazards.spikes.length; i++) {
          const sp = hazards.spikes[i];
          const st = hazards.getSpikeState ? hazards.getSpikeState(sp) : { active: true };
          if (!st.active) continue;
          const b = this.getSpikeBox(sp, arena.groundY);
          ctx.fillRect(b.x, b.y, b.width, b.height);
          ctx.strokeRect(b.x, b.y, b.width, b.height);
        }
        if (hazards.pendulums) {
          ctx.strokeStyle = "rgba(217, 168, 255, 0.95)";
          ctx.fillStyle = "rgba(217, 168, 255, 0.22)";
          for (let i = 0; i < hazards.pendulums.length; i++) {
            const pos = hazards.getPendulumPosition(hazards.pendulums[i]);
            const r = pos.radius - 2;
            ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);
            ctx.strokeRect(pos.x - r, pos.y - r, r * 2, r * 2);
          }
        }
      }

      // Knight body hitbox (green) & active attack hitbox (gold)
      if (knight) {
        const kb = knight.getBodyHitbox();
        ctx.strokeStyle = "#62f58e";
        ctx.fillStyle = "rgba(98, 245, 142, 0.12)";
        ctx.fillRect(kb.x, kb.y, kb.width, kb.height);
        ctx.strokeRect(kb.x, kb.y, kb.width, kb.height);

        const ab = knight.getAttackHitbox();
        if (ab) {
          ctx.strokeStyle = "#ffe066";
          ctx.fillStyle = "rgba(255, 224, 102, 0.2)";
          ctx.fillRect(ab.x, ab.y, ab.width, ab.height);
          ctx.strokeRect(ab.x, ab.y, ab.width, ab.height);
        }
      }

      // Enemy body hitboxes (coral) & active weapon hitboxes (bright red)
      if (enemies) {
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.dead) continue;
          const eb = e.getBodyHitbox();
          ctx.strokeStyle = e.knockbackTimer > 0 ? "#ffd166" : "#ff7b7b";
          ctx.fillStyle = "rgba(255, 123, 123, 0.12)";
          ctx.fillRect(eb.x, eb.y, eb.width, eb.height);
          ctx.strokeRect(eb.x, eb.y, eb.width, eb.height);

          const eAtk = e.getAttackHitbox();
          if (eAtk) {
            ctx.strokeStyle = "#ff3b3b";
            ctx.fillStyle = "rgba(255, 59, 59, 0.22)";
            ctx.fillRect(eAtk.x, eAtk.y, eAtk.width, eAtk.height);
            ctx.strokeRect(eAtk.x, eAtk.y, eAtk.width, eAtk.height);
          }
        }
      }

      // Compact legend badge
      ctx.fillStyle = "rgba(10, 12, 20, 0.82)";
      ctx.fillRect(arena.left + 10, arena.top + 8, 224, 20);
      ctx.fillStyle = "#c8e6ff";
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("HITBOXES ON (H): WALLS / PLAT / KO", arena.left + 18, arena.top + 18);

      ctx.restore();
    }
  };

  KK.Collision = Collision;
})(window);
