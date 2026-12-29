(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Manages medieval arena environmental hazards:
   * - Twin recessed Ember Chasm Pits (carved directly into the stone deck)
   * - Twin forged-iron Floor Spike Traps
   *
   * Enemies pushed or knocked into any hazard are defeated with dramatic VFX.
   * The knight takes fair damage and safely vaults/bounces clear.
   */
  class HazardSystem {
    constructor(config) {
      this.config = config;
      this.arena = config.arena;
      this.spec = config.hazards;
      this.pits = [];
      this.spikes = [];
      this.pendulums = [];
      this.safeSpawns = [];
      this.pitEmbers = [];
      this.time = 0;
      this.configure(config.hazards, null);
    }

    configure(hazardsSpec, safeSpawns) {
      this.spec = hazardsSpec || this.config.hazards;
      this.pits = this.spec.pits || [];
      this.spikes = this.spec.spikes || [];
      this.pendulums = this.spec.pendulums || [];
      this.safeSpawns = safeSpawns || [];
      this.pitEmbers = [];

      for (let i = 0; i < this.pits.length; i++) {
        const pit = this.pits[i];
        for (let k = 0; k < 12; k++) {
          this.pitEmbers.push({
            pit,
            xOffset: 6 + Math.random() * (pit.width - 12),
            life: Math.random(),
            speed: 0.35 + Math.random() * 0.45,
            size: 1.6 + Math.random() * 2.4,
            phase: Math.random() * Math.PI * 2,
          });
        }
      }
    }

    update(dt) {
      this.time += dt;
      for (let i = 0; i < this.pitEmbers.length; i++) {
        const e = this.pitEmbers[i];
        e.life += dt * e.speed;
        if (e.life >= 1) {
          e.life = 0;
          e.xOffset = 6 + Math.random() * (e.pit.width - 12);
        }
      }
    }

    /**
     * Returns the pit containing the given X center (with optional foot support
     * margin so entities standing on the solid stone lip don't fall unfairly).
     */
    getPitAt(x, margin) {
      const m = margin !== undefined ? margin : this.spec.pitFallMargin;
      for (let i = 0; i < this.pits.length; i++) {
        const pit = this.pits[i];
        if (x > pit.x + m && x < pit.x + pit.width - m) {
          return pit;
        }
      }
      return null;
    }

    isOverPit(x, margin) {
      return this.getPitAt(x, margin) !== null;
    }

    /**
     * Returns true if an X coordinate (with half-width) lies inside or within
     * caution range of a pit — used by voluntary enemy AI so enemies avoid
     * suiciding into pits unless knocked in by the knight.
     */
    isNearPitEdge(x, dir, lookAhead) {
      const probeX = x + dir * lookAhead;
      for (let i = 0; i < this.pits.length; i++) {
        const pit = this.pits[i];
        if (probeX > pit.x - 4 && probeX < pit.x + pit.width + 4) {
          return true;
        }
      }
      return false;
    }

    /**
     * Returns extension ratio [0..1] and state ("armed" | "warning" | "retracted")
     * for both static and timed retractable floor spikes.
     */
    getSpikeState(spike) {
      if (!spike.cycle) {
        return { active: true, warning: false, extension: 1 };
      }
      const phaseOffset = (spike.phase || 0) * spike.cycle;
      const t = ((this.time + phaseOffset) % spike.cycle) / spike.cycle;
      const armedEnd = spike.armedRatio || 0.52;
      const warnStart = 0.84;

      if (t < armedEnd) {
        return { active: true, warning: false, extension: 1 };
      }
      if (t < armedEnd + 0.08) {
        const p = 1 - (t - armedEnd) / 0.08;
        return { active: p >= 0.65, warning: false, extension: Math.max(0, p) };
      }
      if (t >= warnStart) {
        const pulse = 0.18 + 0.08 * Math.sin(this.time * 22);
        return { active: false, warning: true, extension: pulse };
      }
      return { active: false, warning: false, extension: 0 };
    }

    /**
     * Computes live world coordinates for a swinging crypt pendulum mace.
     */
    getPendulumPosition(pend) {
      const angle = Math.sin(this.time * pend.speed) * pend.maxAngle;
      const x = pend.pivotX + Math.sin(angle) * pend.length;
      const y = pend.pivotY + Math.cos(angle) * pend.length;
      return { x, y, angle, radius: pend.radius || 17 };
    }

    getPendulumOverlap(hitbox) {
      const overlapFn =
        (KK.Collision && KK.Collision.aabbOverlap) ||
        (KK.Physics && KK.Physics.rectsOverlap);
      for (let i = 0; i < this.pendulums.length; i++) {
        const pend = this.pendulums[i];
        const pos = this.getPendulumPosition(pend);
        const r = pos.radius - 2;
        const pBox = {
          x: pos.x - r,
          y: pos.y - r,
          width: r * 2,
          height: r * 2,
        };
        if (overlapFn && overlapFn(hitbox, pBox)) {
          return { pend, pos };
        }
      }
      return null;
    }

    /**
     * Returns true if an X point is inside any currently ARMED spike bed hitbox.
     */
    getSpikeOverlap(hitbox) {
      const groundY = this.arena.groundY;
      const overlapFn =
        (KK.Collision && KK.Collision.aabbOverlap) ||
        (KK.Physics && KK.Physics.rectsOverlap);
      for (let i = 0; i < this.spikes.length; i++) {
        const sp = this.spikes[i];
        const st = this.getSpikeState(sp);
        if (!st.active) continue;

        const spBox = KK.Collision
          ? KK.Collision.getSpikeBox(sp, groundY)
          : {
              x: sp.x + 5,
              y: groundY - sp.height + 2,
              width: sp.width - 10,
              height: sp.height,
            };
        if (overlapFn && overlapFn(hitbox, spBox)) {
          return sp;
        }
      }
      return null;
    }

    /**
     * Returns a guaranteed safe solid stone X coordinate on the main deck
     * (never inside a pit, on top of spikes, or inside a pillar).
     */
    getSafeSpawnX(side) {
      if (this.safeSpawns && this.safeSpawns.length > 0) {
        const mid = this.arena.left + this.arena.width * 0.5;
        const filtered =
          side === "left"
            ? this.safeSpawns.filter((x) => x < mid)
            : side === "right"
              ? this.safeSpawns.filter((x) => x >= mid)
              : this.safeSpawns;
        const pool = filtered.length > 0 ? filtered : this.safeSpawns;
        return pool[Math.floor(Math.random() * pool.length)];
      }
      if (side === "left") {
        return 350 + Math.random() * 60;
      }
      if (side === "right") {
        return 540 + Math.random() * 60;
      }
      return 360 + Math.random() * 240;
    }

    /**
     * Checks all living enemies against floor spikes and chasm pits.
     * Enemies pushed/knocked into spikes or falling into a pit are defeated!
     */
    resolveEnemyHazards(enemies, effects, callbacks) {
      const groundY = this.arena.groundY;

      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];
        if (enemy.dead || enemy.dying) continue;

        // 1. Chasm Pit Instant KO
        if (enemy.y >= groundY + this.spec.pitKillDepth) {
          const pit = this.getPitAt(enemy.x, 0) || this.pits[0];
          enemy.hp = 0;
          enemy.defeatCause = "pit";
          enemy.dying = true;
          enemy.deathTimer = enemy.deathDuration;
          enemy.dead = true;
          enemy.state = "death";

          if (effects) {
            effects.addHitstop(0.055);
            effects.addShake(9);
            if (effects.addScreenFlash) effects.addScreenFlash("#ff7e36", 0.22);
            if (effects.registerCombo) effects.registerCombo(1);
            const fxX = pit ? pit.x + pit.width * 0.5 : enemy.x;
            effects.spawnRing(fxX, groundY + 12, {
              startR: 10,
              endR: 62,
              color: "#ff7e36",
              lineWidth: 5,
              squashX: 1.25,
              squashY: 0.48,
              maxLife: 0.34,
            });
            effects.spawnBurst(fxX, groundY + 14, 18, {
              color: "#ff9b3d",
              spread: 1.25,
              speedMin: 140,
              speedMax: 360,
              upBias: 160,
              maxLife: 0.48,
            });
            effects.spawnPopup(fxX, groundY - 46, "PIT KO!", {
              color: "#ff9d47",
              size: 15,
              maxLife: 0.9,
            });
          }
          if (KK.audio) KK.audio.playPitKill();
          if (callbacks && callbacks.onHazardKill) {
            callbacks.onHazardKill(enemy, "pit");
          }
          continue;
        }

        // 2. Iron Floor Spike Traps — instant defeat when knocked/pushed into spikes!
        const sp = this.getSpikeOverlap(enemy.getBodyHitbox());
        if (sp && (enemy.knockbackTimer > 0 || Math.abs(enemy.vx) > 150)) {
          enemy.hp = 0;
          enemy.defeatCause = "spikes";
          enemy.hitFlashTimer = 0.2;
          enemy.dying = true;
          enemy.deathTimer = 0;
          enemy.state = "death";
          enemy.vy = -260;
          enemy.vx = -Math.sign(enemy.vx || enemy.facing || 1) * 90;
          enemy.tumbleSpin = (enemy.facing || 1) * 10;

          if (effects) {
            effects.addHitstop(0.06);
            effects.addShake(9.5);
            if (effects.addScreenFlash) effects.addScreenFlash("#ff5947", 0.22);
            if (effects.spawnImpactLines) {
              effects.spawnImpactLines(enemy.x, groundY - sp.height * 0.6, 10, "#ff927a", 34);
            }
            if (effects.registerCombo) effects.registerCombo(1);
            const cx = enemy.x;
            const cy = groundY - sp.height * 0.6;
            effects.spawnRing(cx, cy, {
              startR: 6,
              endR: 54,
              color: "#ff6b57",
              lineWidth: 5,
              maxLife: 0.28,
            });
            effects.spawnBurst(cx, cy, 16, {
              color: "#ff927a",
              spread: 2.1,
              speedMin: 120,
              speedMax: 330,
              upBias: 95,
              maxLife: 0.4,
            });
            effects.spawnPopup(cx, groundY - 62, "SPIKED!", {
              color: "#ff8570",
              size: 15,
              maxLife: 0.85,
            });
          }
          if (KK.audio) KK.audio.playSpikeKill();
          if (callbacks && callbacks.onHazardKill) {
            callbacks.onHazardKill(enemy, "spikes");
          }
          continue;
        }

        // 3. Swinging Crypt Pendulum Crusher — instant defeat when launched/knocked in!
        const pendHit = this.getPendulumOverlap(enemy.getBodyHitbox());
        if (pendHit && (enemy.knockbackTimer > 0 || Math.abs(enemy.vx) > 120 || Math.abs(enemy.vy) > 140)) {
          const { pos } = pendHit;
          const pushDir = Math.sign(Math.cos(this.time * pendHit.pend.speed)) || 1;
          enemy.hp = 0;
          enemy.defeatCause = "pendulum";
          enemy.hitFlashTimer = 0.22;
          enemy.dying = true;
          enemy.deathTimer = 0;
          enemy.state = "death";
          enemy.vx = pushDir * 240;
          enemy.vy = -240;
          enemy.tumbleSpin = pushDir * 12;

          if (effects) {
            effects.addHitstop(0.065);
            effects.addShake(10.5);
            if (effects.addScreenFlash) effects.addScreenFlash("#d49cff", 0.24);
            if (effects.spawnImpactLines) {
              effects.spawnImpactLines(pos.x, pos.y, 10, "#e2bdff", 38);
            }
            if (effects.registerCombo) effects.registerCombo(1);
            effects.spawnRing(pos.x, pos.y, {
              startR: 8,
              endR: 60,
              color: "#d49cff",
              lineWidth: 5,
              maxLife: 0.28,
            });
            effects.spawnBurst(pos.x, pos.y, 18, {
              color: "#ffe4a0",
              spread: Math.PI * 2,
              speedMin: 130,
              speedMax: 350,
              upBias: 80,
              maxLife: 0.44,
            });
            effects.spawnPopup(pos.x, pos.y - 30, "CRUSHED!", {
              color: "#e2bdff",
              size: 15,
              maxLife: 0.9,
            });
          }
          if (KK.audio) KK.audio.playWallSlam(750);
          if (callbacks && callbacks.onHazardKill) {
            callbacks.onHazardKill(enemy, "pendulum");
          }
        }
      }
    }

    /**
     * Checks the player knight against pits and floor spikes.
     * Fair response: burn/spike damage + upward rescue bounce back toward safety.
     */
    resolveKnightHazards(knight, effects) {
      if (knight.dead) return;
      const groundY = this.arena.groundY;

      // Pit fall rescue bounce
      if (knight.y >= groundY + 18) {
        const pit = this.getPitAt(knight.x, 0);
        const safeX = pit
          ? knight.x < pit.x + pit.width * 0.5
            ? pit.x - 18
            : pit.x + pit.width + 18
          : this.arena.left + this.arena.width * 0.5;
        const clampedSafeX = Math.max(
          this.arena.left + knight.width * 0.5 + 4,
          Math.min(this.arena.right - knight.width * 0.5 - 4, safeX)
        );
        const dirToSafe = Math.sign(clampedSafeX - knight.x) || 1;

        knight.takeDamage(this.spec.knightPitDamage, dirToSafe);
        knight.x = Math.abs(clampedSafeX - knight.x) > 42 ? clampedSafeX : knight.x;
        knight.y = groundY - 6;
        knight.vy = -440;
        knight.vx = dirToSafe * 165;
        knight.grounded = false;

        if (effects) {
          effects.addShake(8);
          effects.spawnBurst(knight.x, groundY + 6, 12, {
            color: "#ff9b42",
            spread: 1.4,
            speedMin: 90,
            speedMax: 240,
            upBias: 130,
          });
          effects.spawnPopup(knight.x, groundY - 68, `-${this.spec.knightPitDamage} BURN!`, {
            color: "#ff9657",
            size: 13,
          });
        }
        return;
      }

      // Spike bed damage + crisp hop clear
      if (knight.invulnTimer <= 0) {
        const sp = this.getSpikeOverlap(knight.getBodyHitbox());
        if (sp) {
          const centerSp = sp.x + sp.width * 0.5;
          const pushDir = knight.x >= centerSp ? 1 : -1;
          if (knight.takeDamage(this.spec.knightSpikeDamage, pushDir)) {
            knight.vy = -370;
            knight.vx = pushDir * 190;
            if (effects) {
              effects.addShake(6.5);
              effects.spawnBurst(knight.x, groundY - 12, 10, {
                color: "#ff8c7a",
                spread: 1.9,
                speedMin: 90,
                speedMax: 210,
                upBias: 80,
              });
              effects.spawnPopup(knight.x, groundY - 72, `-${this.spec.knightSpikeDamage} SPIKES!`, {
                color: "#ff8c7a",
                size: 13,
              });
            }
          }
        }

        // Swinging Crypt Pendulum contact (guarding deflects safely!)
        const pendHit = this.getPendulumOverlap(knight.getBodyHitbox());
        if (pendHit) {
          const { pend, pos } = pendHit;
          const pushDir = knight.x >= pos.x ? 1 : -1;
          if (knight.guarding) {
            knight.vx = pushDir * 160;
            knight.invulnTimer = 0.25;
            if (effects) {
              effects.addShake(4);
              effects.spawnPopup(knight.x, knight.y - 68, "PARRIED!", {
                color: "#c8e6ff",
                size: 12,
              });
            }
            if (KK.audio) KK.audio.playGuardBlock();
          } else if (knight.takeDamage(pend.damage || 14, pushDir)) {
            knight.vy = -260;
            knight.vx = pushDir * 240;
            if (effects) {
              effects.addShake(7.5);
              effects.spawnPopup(knight.x, knight.y - 72, `-${pend.damage || 14} CRUSH!`, {
                color: "#ff8c7a",
                size: 13,
              });
            }
            if (KK.audio) KK.audio.playHurt();
          }
        }
      }
    }

    /**
     * Renders glowing chasm pits (inside the cut floor shaft) and gleaming
     * forged-iron floor spike beds on top of the stone deck.
     */
    render(ctx, time) {
      this._renderPits(ctx, time);
      this._renderSpikes(ctx, time);
      this._renderPendulums(ctx);
    }

    _renderPendulums(ctx) {
      for (let i = 0; i < this.pendulums.length; i++) {
        const pend = this.pendulums[i];
        const pos = this.getPendulumPosition(pend);

        ctx.save();
        // Faint arc guide showing swing trajectory
        ctx.strokeStyle = "rgba(217, 168, 255, 0.16)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(
          pend.pivotX,
          pend.pivotY,
          pend.length,
          Math.PI * 0.5 - pend.maxAngle,
          Math.PI * 0.5 + pend.maxAngle
        );
        ctx.stroke();
        ctx.setLineDash([]);

        // Iron ceiling anchor bracket
        ctx.fillStyle = "#2b3042";
        ctx.fillRect(pend.pivotX - 10, pend.pivotY - 4, 20, 8);
        ctx.fillStyle = "#e0a344";
        ctx.beginPath();
        ctx.arc(pend.pivotX, pend.pivotY + 2, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Forged iron chain link shaft
        ctx.strokeStyle = "#5a637d";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pend.pivotX, pend.pivotY + 2);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();

        // Spiked obsidian-iron mace head
        const r = pos.radius;
        ctx.fillStyle = "#232736";
        ctx.beginPath();
        for (let s = 0; s < 8; s++) {
          const a = (Math.PI * 2 * s) / 8 + pos.angle;
          const tip = r + 5;
          const mid = r - 2;
          const aNext = a + Math.PI / 8;
          if (s === 0) ctx.moveTo(pos.x + Math.cos(a) * tip, pos.y + Math.sin(a) * tip);
          else ctx.lineTo(pos.x + Math.cos(a) * tip, pos.y + Math.sin(a) * tip);
          ctx.lineTo(pos.x + Math.cos(aNext) * mid, pos.y + Math.sin(aNext) * mid);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#d49cff";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Glowing core eye on mace
        ctx.fillStyle = "#d9a8ff";
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _renderPits(ctx, time) {
      const { groundY } = this.arena;
      const pitDepth = this.config.height - groundY;

      for (let i = 0; i < this.pits.length; i++) {
        const pit = this.pits[i];
        const pulse = 0.78 + 0.22 * Math.sin(time * 3.4 + i * 1.7);

        // Deep abyssal shaft carved through the stone floor
        const shaftGrad = ctx.createLinearGradient(0, groundY, 0, groundY + pitDepth);
        shaftGrad.addColorStop(0, "#0b0912");
        shaftGrad.addColorStop(0.45, "#231018");
        shaftGrad.addColorStop(0.82, "#732018");
        shaftGrad.addColorStop(1, "#e86320");
        ctx.fillStyle = shaftGrad;
        ctx.fillRect(pit.x, groundY - 1, pit.width, pitDepth + 2);

        // Rising warm lava glow wash cast upward along the pit walls
        const glowGrad = ctx.createRadialGradient(
          pit.x + pit.width * 0.5,
          groundY + pitDepth,
          8,
          pit.x + pit.width * 0.5,
          groundY + pitDepth * 0.65,
          pit.width * 1.15
        );
        glowGrad.addColorStop(0, `rgba(255, 166, 62, ${(0.55 * pulse).toFixed(3)})`);
        glowGrad.addColorStop(0.55, `rgba(232, 82, 26, ${(0.24 * pulse).toFixed(3)})`);
        glowGrad.addColorStop(1, "rgba(232, 82, 26, 0)");
        ctx.fillStyle = glowGrad;
        ctx.fillRect(pit.x - 16, groundY - 52, pit.width + 32, pitDepth + 52);

        // Jagged inner stone drop edges (left & right walls of the chasm)
        ctx.fillStyle = "#191c2b";
        ctx.fillRect(pit.x, groundY, 6, pitDepth);
        ctx.fillRect(pit.x + pit.width - 6, groundY, 6, pitDepth);

        // Hazard warning rim caps (burnt orange-iron rivets on the stone lip)
        ctx.fillStyle = "#d96b27";
        ctx.fillRect(pit.x - 5, groundY - 2, 7, 4);
        ctx.fillRect(pit.x + pit.width - 2, groundY - 2, 7, 4);

        // Subtle animated glowing lava line at the bottom of the pit
        const lavaY = groundY + pitDepth - 10;
        ctx.fillStyle = `rgba(255, 206, 98, ${(0.75 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(pit.x + 6, groundY + pitDepth);
        for (let lx = pit.x + 6; lx <= pit.x + pit.width - 6; lx += 8) {
          const wave = Math.sin(time * 4.5 + lx * 0.14) * 3;
          ctx.lineTo(lx, lavaY + wave);
        }
        ctx.lineTo(pit.x + pit.width - 6, groundY + pitDepth);
        ctx.closePath();
        ctx.fill();

        // Subtle downward danger chevrons inside top of shaft
        const cx = pit.x + pit.width * 0.5;
        ctx.strokeStyle = `rgba(255, 168, 88, ${(0.3 + 0.25 * pulse).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        const offset = (time * 18) % 14;
        for (let c = 0; c < 2; c++) {
          const cy = groundY + 12 + c * 14 + offset * 0.6;
          ctx.beginPath();
          ctx.moveTo(cx - 8, cy - 4);
          ctx.lineTo(cx, cy + 2);
          ctx.lineTo(cx + 8, cy - 4);
          ctx.stroke();
        }
      }

      // Rising glowing embers emerging from both pits
      for (let i = 0; i < this.pitEmbers.length; i++) {
        const e = this.pitEmbers[i];
        const ex = e.pit.x + e.xOffset + Math.sin(time * 3 + e.phase) * 5;
        const ey = groundY + 46 - e.life * 92;
        const alpha = Math.sin(e.life * Math.PI) * 0.85;
        ctx.fillStyle = `rgba(255, 198, 92, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, e.size * (1 - e.life * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _renderSpikes(ctx, time) {
      const { groundY } = this.arena;

      for (let i = 0; i < this.spikes.length; i++) {
        const sp = this.spikes[i];
        const st = this.getSpikeState(sp);
        const count = sp.count || 4;
        const slotW = sp.width / count;
        const currentH = sp.height * st.extension;

        // Pulsing warning glow along base plate (amber when about to snap up, red when armed)
        if (st.active || st.warning) {
          const glow = st.warning
            ? 0.35 + 0.25 * Math.sin(time * 22)
            : 0.22 + 0.14 * Math.sin(time * 3.8 + i * 2);
          const under = ctx.createRadialGradient(
            sp.x + sp.width * 0.5,
            groundY,
            4,
            sp.x + sp.width * 0.5,
            groundY,
            sp.width * 0.62
          );
          under.addColorStop(
            0,
            st.warning
              ? `rgba(255, 178, 66, ${glow.toFixed(3)})`
              : `rgba(232, 74, 56, ${glow.toFixed(3)})`
          );
          under.addColorStop(1, "rgba(232, 74, 56, 0)");
          ctx.fillStyle = under;
          ctx.fillRect(sp.x - 10, groundY - 28, sp.width + 20, 34);
        }

        // Drawn razor steel spikes rising from iron base slots (scales cleanly with extension)
        if (currentH > 1) {
          for (let k = 0; k < count; k++) {
            const sx = sp.x + k * slotW;
            const cx = sx + slotW * 0.5;
            const tipY = groundY - currentH;
            const halfBase = slotW * 0.36;

            // Shaded dark side of spike
            ctx.fillStyle = "#566078";
            ctx.beginPath();
            ctx.moveTo(cx, tipY);
            ctx.lineTo(cx + halfBase, groundY);
            ctx.lineTo(cx, groundY);
            ctx.closePath();
            ctx.fill();

            // Bright honed steel edge
            ctx.fillStyle = "#d0d9eb";
            ctx.beginPath();
            ctx.moveTo(cx, tipY);
            ctx.lineTo(cx, groundY);
            ctx.lineTo(cx - halfBase, groundY);
            ctx.closePath();
            ctx.fill();

            if (st.active) {
              // Crimson weathered tip accent
              ctx.fillStyle = "#b82e3b";
              ctx.beginPath();
              ctx.moveTo(cx, tipY);
              ctx.lineTo(cx + halfBase * 0.38, tipY + 6);
              ctx.lineTo(cx - halfBase * 0.38, tipY + 6);
              ctx.closePath();
              ctx.fill();
            }

            // Metallic outline
            ctx.strokeStyle = "#181b26";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(cx - halfBase, groundY);
            ctx.lineTo(cx, tipY);
            ctx.lineTo(cx + halfBase, groundY);
            ctx.stroke();

            // Periodic sharp glint on active spike tips
            if (st.active) {
              const glint = Math.sin(time * 3.2 + k * 1.1 + i * 2.3);
              if (glint > 0.84) {
                ctx.fillStyle = "rgba(255, 248, 224, 0.9)";
                ctx.beginPath();
                ctx.arc(cx - 1, tipY + 2, 2.1, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }

        // Forged iron floor trap grate collar
        ctx.fillStyle = st.warning ? "#4a271c" : "#1b1e2b";
        ctx.fillRect(sp.x - 2, groundY - 2, sp.width + 4, 7);
        ctx.fillStyle = st.warning ? "#ffaa4a" : st.active ? "#6c7691" : "#3a4054";
        ctx.fillRect(sp.x - 2, groundY - 2, sp.width + 4, 2);
        // Bronze rivets
        ctx.fillStyle = "#c98f3a";
        ctx.fillRect(sp.x + 2, groundY + 1, 3, 2);
        ctx.fillRect(sp.x + sp.width - 5, groundY + 1, 3, 2);
      }
    }
  }

  KK.HazardSystem = HazardSystem;
})(window);
