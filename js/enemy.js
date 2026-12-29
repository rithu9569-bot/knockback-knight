(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  const ARCHETYPES = Object.freeze({
    goblin: {
      name: "Goblin",
      width: 32,
      height: 44,
      mass: 0.78,
      maxHp: 56,
      moveSpeed: 102,
      patrolSpeed: 52,
      attackRange: 44,
      attackDamage: 8,
      attackWindup: 0.42,
      attackActive: 0.14,
      attackRecovery: 0.34,
      attackCooldown: 1.15,
      sightRange: 270,
      hopCooldown: 2.3,
      bodyColor: "#537544",
      bodyDark: "#314828",
      clothColor: "#6d3b2c",
      accentColor: "#b88a4a",
      eyeColor: "#ffd86b",
      debrisColor: "#607d4f",
      badgeColor: "#89c964",
    },
    skeleton: {
      name: "Skeleton",
      width: 36,
      height: 58,
      mass: 1.0,
      maxHp: 74,
      moveSpeed: 76,
      patrolSpeed: 40,
      attackRange: 54,
      attackDamage: 12,
      attackWindup: 0.5,
      attackActive: 0.15,
      attackRecovery: 0.4,
      attackCooldown: 1.35,
      sightRange: 300,
      hopCooldown: 0,
      bodyColor: "#d9d2bf",
      bodyDark: "#8c8472",
      clothColor: "#424a5e",
      accentColor: "#7c88a3",
      eyeColor: "#76e0d2",
      debrisColor: "#ded7c5",
      badgeColor: "#76e0d2",
    },
    brute: {
      name: "Iron Brute",
      width: 46,
      height: 70,
      mass: 1.42,
      maxHp: 112,
      moveSpeed: 54,
      patrolSpeed: 30,
      attackRange: 62,
      attackDamage: 18,
      attackWindup: 0.68,
      attackActive: 0.17,
      attackRecovery: 0.52,
      attackCooldown: 1.75,
      sightRange: 340,
      hopCooldown: 0,
      bodyColor: "#495368",
      bodyDark: "#242936",
      clothColor: "#5a222b",
      accentColor: "#b5853b",
      eyeColor: "#ff6b3d",
      debrisColor: "#5f6a82",
      badgeColor: "#ff7e4f",
    },
  });

  /**
   * Medieval fantasy enemy with patrol/chase/attack AI, animated weapon swings,
   * health with delayed damage bar, hurt/knockback recoil, death tumble fade,
   * and crisp collision hitboxes.
   */
  class Enemy {
    constructor(type, config, x, y) {
      const spec = ARCHETYPES[type] || ARCHETYPES.skeleton;
      this.type = type in ARCHETYPES ? type : "skeleton";
      this.spec = spec;
      this.config = config;
      this.arena = config.arena;

      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.width = spec.width;
      this.height = spec.height;
      this.mass = spec.mass;
      this.facing = -1;

      this.maxHp = spec.maxHp;
      this.hp = spec.maxHp;
      this.displayHp = spec.maxHp; // smoothed trailing drain bar
      this.dead = false;
      this.dying = false;
      this.defeatCause = null;
      this.scored = false;
      this.deathTimer = 0;
      this.deathDuration = 0.28;

      this.grounded = y >= this.arena.groundY;
      this.currentPlatform = null;
      this.knockbackTimer = 0;
      this.wallSlamCooldown = 0;
      this.floorBounces = 0;
      this.stuckTimer = 0;
      this.hitFlashTimer = 0;
      this.lastHitAttackId = -1;
      this.tumbleAngle = 0;
      this.tumbleSpin = 0;

      // Animation & AI state: "idle" | "patrol" | "chase" | "evade" | "windup" | "attack" | "recover" | "hurt" | "death"
      this.state = "patrol";
      this.detectedPlayer = false;
      this.alertTimer = 0;
      this.patrolPauseTimer = 0;
      this.evadeCooldown = 0;
      this.spawnTimer = 0.24;
      this.patrolDir = Math.random() > 0.5 ? 1 : -1;
      this.patrolTimer = 1.2 + Math.random() * 1.4;
      this.hopTimer = spec.hopCooldown ? 0.8 + Math.random() * spec.hopCooldown : 0;

      // Melee attack cycle
      this.attackTimer = 0;
      this.attackCooldown = 0.55 + Math.random() * 0.9;
      this.attackId = 0;
      this.attackHitApplied = false;

      this.scaleX = 0.6;
      this.scaleY = 1.3;
      this.animTime = Math.random() * 10;
      this.walkCycle = Math.random() * 6;
    }

    getBodyHitbox() {
      return {
        x: this.x - this.width * 0.5,
        y: this.y - this.height,
        width: this.width,
        height: this.height,
      };
    }

    /**
     * Returns active enemy melee weapon hitbox during attack frames, or null otherwise.
     */
    getAttackHitbox() {
      if (this.dead || this.dying || this.state !== "attack") {
        return null;
      }
      const range = this.spec.attackRange;
      const h = this.height * 0.72;
      const x = this.facing === 1 ? this.x + 6 : this.x - 6 - range;
      const y = this.y - this.height + 10;
      return {
        x,
        y,
        width: range,
        height: h,
        facing: this.facing,
        damage: this.spec.attackDamage,
        attackId: this.attackId,
      };
    }

    takeDamage(amount, cause) {
      if (this.dead || this.dying) return;
      this.hp = Math.max(0, this.hp - amount);
      this.hitFlashTimer = Math.max(this.hitFlashTimer, 0.14);

      // Interrupt windup/attack when struck solidly
      if (this.state === "windup" || this.state === "attack") {
        this.state = "hurt";
        this.attackTimer = 0;
      }

      if (this.hp <= 0) {
        this.dying = true;
        this.defeatCause = cause || this.defeatCause || "sword";
        this.deathTimer = 0;
        this.state = "death";
        this.tumbleSpin = this.vx !== 0 ? Math.sign(this.vx) * 11 : -this.facing * 9;
      }
    }

    update(dt, knight, effects, callbacks) {
      if (this.dead) return;

      this.animTime += dt;
      const hazards = callbacks && callbacks.hazards;

      // Smooth trailing ghost HP bar drain
      this.displayHp += (this.hp - this.displayHp) * Math.min(1, dt * 6);

      // Brief spawn-in pop
      if (this.spawnTimer > 0) {
        this.spawnTimer = Math.max(0, this.spawnTimer - dt);
      }

      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      }

      if (this.attackCooldown > 0) {
        this.attackCooldown = Math.max(0, this.attackCooldown - dt);
      }
      if (this.alertTimer > 0) {
        this.alertTimer = Math.max(0, this.alertTimer - dt);
      }
      if (this.evadeCooldown > 0) {
        this.evadeCooldown = Math.max(0, this.evadeCooldown - dt);
      }

      // Death tumble-fade sequence before shatter removal
      if (this.dying) {
        this.deathTimer += dt;
        this.tumbleAngle += this.tumbleSpin * dt;
        KK.Physics.stepBody(this, dt, this.config, null, { hazards });
        if (this.deathTimer >= this.deathDuration) {
          this.dead = true;
        }
        return;
      }

      if (this.knockbackTimer > 0) {
        this.state = "hurt";
        this.attackTimer = 0;
        this.knockbackTimer = Math.max(0, this.knockbackTimer - dt);
        this.tumbleAngle += this.tumbleSpin * dt;
        this.tumbleSpin *= Math.pow(0.22, dt);

        // Emit subtle skid dust while sliding fast along the stone deck
        if (this.grounded && Math.abs(this.vx) > 120 && Math.random() < 0.55 && effects) {
          effects.spawnBurst(this.x - Math.sign(this.vx) * 10, this.y - 2, 1, {
            kind: "dust",
            color: "#c2b8a6",
            speedMin: 20,
            speedMax: 60,
            sizeMin: 2.5,
            sizeMax: 5,
            gravity: -30,
            maxLife: 0.28,
          });
        }
      } else {
        // Recover upright posture
        this.tumbleAngle += (0 - this.tumbleAngle) * Math.min(1, dt * 12);
        this.tumbleSpin = 0;

        this._updateAI(dt, knight, effects, hazards);
      }

      // Apply gravity, friction, and iron wall bounce physics
      KK.Physics.stepBody(this, dt, this.config, effects, {
        hazards,
        onWallSlam: (body, slamDamage, impactSpeed) => {
          body.takeDamage(slamDamage, "wall");
          if (callbacks && callbacks.onWallSlam) {
            callbacks.onWallSlam(body, slamDamage, impactSpeed);
          }
        },
      });

      // Relax squash & stretch smoothly
      const relax = Math.min(1, dt * 11);
      this.scaleX += (1 - this.scaleX) * relax;
      this.scaleY += (1 - this.scaleY) * relax;
    }

    _updateAI(dt, knight, effects, hazards) {
      const s = this.spec;

      // Active attack sequence
      if (this.state === "windup" || this.state === "attack" || this.state === "recover") {
        this.attackTimer += dt;
        this.vx += (0 - this.vx) * Math.min(1, dt * 10);

        if (this.state === "windup") {
          if (this.attackTimer >= s.attackWindup) {
            this.state = "attack";
            this.attackTimer = 0;
            this.attackId += 1;
            this.attackHitApplied = false;
            // Small forward lunge on swing
            this.vx = this.facing * (this.type === "brute" ? 130 : 105);
            this.scaleX = 1.12;
            this.scaleY = 0.92;
            if (this.type === "brute" && effects) {
              effects.spawnBurst(this.x + this.facing * 28, this.arena.groundY - 2, 5, {
                kind: "dust",
                color: "#c8bca8",
                speedMin: 30,
                speedMax: 90,
                sizeMin: 3,
                sizeMax: 6,
                gravity: -40,
                maxLife: 0.28,
              });
            }
          }
        } else if (this.state === "attack") {
          if (this.attackTimer >= s.attackActive) {
            this.state = "recover";
            this.attackTimer = 0;
          }
        } else if (this.state === "recover") {
          if (this.attackTimer >= s.attackRecovery) {
            this.state = "chase";
            this.attackTimer = 0;
            this.attackCooldown = s.attackCooldown * (0.85 + Math.random() * 0.35);
          }
        }
        return;
      }

      // Player detection check (sight range + vertical reach)
      let canSeePlayer = false;
      if (knight && !knight.dead) {
        const dx = knight.x - this.x;
        const dy = Math.abs(knight.y - this.y);
        const dist = Math.abs(dx);
        const detectDist = this.detectedPlayer ? s.sightRange * 1.45 : s.sightRange;
        if (dist <= detectDist && dy <= 210) {
          canSeePlayer = true;
          if (!this.detectedPlayer) {
            this.detectedPlayer = true;
            this.alertTimer = 0.55;
            if (effects) {
              effects.spawnPopup(this.x, this.y - this.height - 24, "!", {
                color: "#ffe38f",
                size: 13,
                maxLife: 0.45,
              });
            }
          }
        } else {
          this.detectedPlayer = false;
        }
      } else {
        this.detectedPlayer = false;
      }

      // If player is detected, react to player's actions, chase, and strike
      if (canSeePlayer) {
        const dx = knight.x - this.x;
        const dy = knight.y - this.y;
        const dist = Math.abs(dx);
        const dirToPlayer = dx >= 0 ? 1 : -1;
        this.facing = dirToPlayer;

        // Response 1: React when the knight is charging a knockback swing nearby!
        const knightCharging =
          knight.attackPhase === "charge" &&
          knight.chargeTime > 0.14 &&
          dist < 135 &&
          knight.facing !== dirToPlayer;

        if (knightCharging && this.type === "goblin" && this.grounded && this.evadeCooldown <= 0) {
          // Nimble Goblin backsteps / hops away to bait charged swings
          this.state = "evade";
          const retreatDir = -dirToPlayer;
          const unsafeBack =
            hazards &&
            (hazards.isNearPitEdge(this.x, retreatDir, 28) ||
              this._isArmedSpikeAhead(hazards, retreatDir, 24));
          if (!unsafeBack) {
            this.vx = retreatDir * s.moveSpeed * 1.35;
            this.vy = -245;
            this.grounded = false;
            this.evadeCooldown = 1.4;
            this.walkCycle += dt * 10;
            return;
          }
        }

        if (knightCharging && this.type === "skeleton" && dist < 110 && dist > 64) {
          // Disciplined Skeleton holds spacing rather than walking blindly into a charged blade
          this.state = "idle";
          this.vx += (0 - this.vx) * Math.min(1, dt * 10);
          return;
        }

        // Response 2: Jump up toward elevated platforms when knight is above
        if (dy < -55 && dist < 140 && this.grounded && this.type !== "brute" && this.evadeCooldown <= 0) {
          this.vy = -490;
          this.grounded = false;
          this.evadeCooldown = 1.35;
          this.scaleX = 0.88;
          this.scaleY = 1.14;
        }

        const engageRange = s.attackRange + 14;
        if (dist <= engageRange && Math.abs(dy) < 54 && this.grounded && this.attackCooldown <= 0) {
          this.state = "windup";
          this.attackTimer = 0;
          this.vx *= 0.25;
          return;
        }

        if (dist > engageRange - 8) {
          this.state = "chase";
          // Avoid casually walking off an open chasm pit or onto armed spikes unless knocked in!
          const hazardAhead =
            this.grounded &&
            hazards &&
            (hazards.isNearPitEdge(this.x, this.facing, 26) ||
              this._isArmedSpikeAhead(hazards, this.facing, 22));
          if (hazardAhead) {
            this.vx += (0 - this.vx) * Math.min(1, dt * 10);
            this.state = "idle";
          } else {
            const targetVx = this.facing * s.moveSpeed;
            this.vx += (targetVx - this.vx) * Math.min(1, dt * 6);
            this.walkCycle += dt * (s.moveSpeed * 0.115);
          }

          // Playful goblin hop while chasing
          if (s.hopCooldown && this.grounded) {
            this.hopTimer -= dt;
            if (this.hopTimer <= 0 && dist > 90 && dist < 290) {
              this.vy = -310;
              this.grounded = false;
              this.hopTimer = s.hopCooldown * (0.75 + Math.random() * 0.5);
              this.scaleX = 0.88;
              this.scaleY = 1.16;
            }
          }
        } else {
          this.state = "idle";
          this.vx += (0 - this.vx) * Math.min(1, dt * 9);
          this.walkCycle += dt * 1.8;
        }
      } else {
        // Patrol back and forth inside safe arena bounds with brief idle pauses
        if (this.patrolPauseTimer > 0) {
          this.patrolPauseTimer -= dt;
          this.state = "idle";
          this.vx += (0 - this.vx) * Math.min(1, dt * 8);
          return;
        }

        this.state = "patrol";
        this.patrolTimer -= dt;
        const margin = 52;
        if (this.x < this.arena.left + margin) {
          this.patrolDir = 1;
          this.patrolPauseTimer = 0.45;
        } else if (this.x > this.arena.right - margin) {
          this.patrolDir = -1;
          this.patrolPauseTimer = 0.45;
        } else if (
          hazards &&
          (hazards.isNearPitEdge(this.x, this.patrolDir, 28) ||
            this._isArmedSpikeAhead(hazards, this.patrolDir, 24))
        ) {
          this.patrolDir *= -1;
          this.patrolTimer = 1.4;
          this.patrolPauseTimer = 0.4;
        } else if (this.patrolTimer <= 0) {
          this.patrolDir *= -1;
          this.patrolTimer = 1.6 + Math.random() * 1.8;
          this.patrolPauseTimer = 0.5;
        }
        this.facing = this.patrolDir;
        const targetVx = this.patrolDir * s.patrolSpeed;
        this.vx += (targetVx - this.vx) * Math.min(1, dt * 5);
        this.walkCycle += dt * (s.patrolSpeed * 0.12);
      }
    }

    _isArmedSpikeAhead(hazards, dir, lookAhead) {
      if (!hazards || !hazards.spikes) return false;
      const probeX = this.x + dir * lookAhead;
      for (let i = 0; i < hazards.spikes.length; i++) {
        const sp = hazards.spikes[i];
        const st = hazards.getSpikeState ? hazards.getSpikeState(sp) : { active: true };
        if (!st.active) continue;
        if (probeX > sp.x - 2 && probeX < sp.x + sp.width + 2) {
          return true;
        }
      }
      return false;
    }

    render(ctx) {
      if (this.dead) return;

      const fadeAlpha = this.dying
        ? Math.max(0, 1 - this.deathTimer / this.deathDuration)
        : 1;

      // Ground contact shadow (casts onto current platform or arena floor beneath)
      const shadowY = this.currentPlatform ? this.currentPlatform.y : this.arena.groundY;
      const heightAbove = Math.max(0, shadowY - this.y);
      const shadowScale = Math.max(0.32, Math.min(1, 1 - heightAbove / 240));
      ctx.fillStyle = `rgba(8, 10, 18, ${(0.42 * shadowScale * fadeAlpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        this.x,
        shadowY + 1,
        this.width * 0.56 * shadowScale,
        5 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Speed streak lines when knocked back hard
      if (!this.dying && this.knockbackTimer > 0 && Math.abs(this.vx) > 200) {
        const dir = Math.sign(this.vx);
        ctx.save();
        ctx.strokeStyle = "rgba(255, 224, 152, 0.55)";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        for (let i = 0; i < 3; i++) {
          const ly = this.y - this.height * (0.25 + i * 0.28);
          const len = 18 + (i === 1 ? 18 : 6);
          ctx.beginPath();
          ctx.moveTo(this.x - dir * 16, ly);
          ctx.lineTo(this.x - dir * (16 + len), ly);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = fadeAlpha;
      ctx.translate(this.x, this.y);
      ctx.scale(this.facing * this.scaleX, this.scaleY);

      const walkBob =
        this.state === "hurt" || this.dying
          ? 0
          : this.state === "idle"
            ? Math.sin(this.animTime * 3.4) * 1.3
            : Math.abs(Math.sin(this.walkCycle)) * 2.8;
      const lean =
        this.state === "windup"
          ? -0.18
          : this.state === "attack"
            ? 0.24
            : this.state === "chase"
              ? 0.08
              : 0;

      ctx.translate(0, -this.height * 0.5 - walkBob);
      ctx.rotate(
        this.state === "hurt" || this.dying
          ? this.tumbleAngle * this.facing * 0.14
          : lean
      );
      ctx.translate(0, this.height * 0.5);

      // Animated weapon angle driven by state machine
      const weaponAngle = this._getWeaponAngle();

      if (this.type === "goblin") {
        this._drawGoblin(ctx, weaponAngle);
      } else if (this.type === "brute") {
        this._drawBrute(ctx, weaponAngle);
      } else {
        this._drawSkeleton(ctx, weaponAngle);
      }

      // Brief enemy swing swoosh arc during active attack
      if (this.state === "attack") {
        this._drawAttackSwoosh(ctx);
      }

      // Crisp white impact flash overlay
      if (this.hitFlashTimer > 0) {
        ctx.globalAlpha = Math.min(0.8, this.hitFlashTimer * 6) * fadeAlpha;
        ctx.fillStyle = "#fff8df";
        ctx.beginPath();
        ctx.ellipse(0, -this.height * 0.5, this.width * 0.55, this.height * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = fadeAlpha;
      }

      ctx.restore();

      if (!this.dying) {
        // Attack telegraph warning spark (!) above head before strike
        if (this.state === "windup") {
          this._drawTelegraph(ctx);
        }
        // Compact diegetic HP bar above enemy
        this._drawHealthBar(ctx);
      }
    }

    _getWeaponAngle() {
      if (this.state === "windup") {
        const p = Math.min(1, this.attackTimer / this.spec.attackWindup);
        return -0.25 - 1.45 * p;
      }
      if (this.state === "attack") {
        const p = Math.min(1, this.attackTimer / this.spec.attackActive);
        return -1.7 + 2.25 * p;
      }
      if (this.state === "recover") {
        const p = Math.min(1, this.attackTimer / this.spec.attackRecovery);
        return 0.55 * (1 - p) - 0.15 * p;
      }
      if (this.state === "hurt") {
        return -1.1;
      }
      return -0.15 + Math.sin(this.walkCycle) * 0.14;
    }

    _drawAttackSwoosh(ctx) {
      const r = this.spec.attackRange * 0.72;
      const p = Math.min(1, this.attackTimer / this.spec.attackActive);
      const alpha = Math.max(0, 1 - p * 0.7);
      ctx.save();
      ctx.translate(10, -this.height * 0.52);
      ctx.strokeStyle = `rgba(255, 138, 92, ${(alpha * 0.78).toFixed(3)})`;
      ctx.lineWidth = this.type === "brute" ? 9 : 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, r, -1.05, 0.55);
      ctx.stroke();
      ctx.restore();
    }

    _drawTelegraph(ctx) {
      const p = Math.min(1, this.attackTimer / this.spec.attackWindup);
      const pulse = 0.8 + 0.25 * Math.sin(this.animTime * 28);
      const tx = this.x;
      const ty = this.y - this.height - 26;

      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = p > 0.65 ? "#ff5c47" : "#ffd26b";
      ctx.font = '800 16px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", 0, 0);
      ctx.restore();
    }

    _drawGoblin(ctx, weaponAngle) {
      const s = this.spec;
      const stride = this.state === "idle" ? 0 : Math.sin(this.walkCycle) * 5;

      // Legs
      ctx.fillStyle = s.bodyDark;
      ctx.fillRect(-8 + stride * 0.5, -13, 6, 13);
      ctx.fillRect(2 - stride * 0.5, -13, 6, 13);

      // Ragged tunic body
      ctx.fillStyle = s.clothColor;
      ctx.beginPath();
      ctx.moveTo(-11, -30);
      ctx.lineTo(10, -29);
      ctx.lineTo(12, -11);
      ctx.lineTo(-12, -11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#221614";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Pointed ears
      ctx.fillStyle = s.bodyColor;
      ctx.beginPath();
      ctx.moveTo(-8, -36);
      ctx.lineTo(-19, -40);
      ctx.lineTo(-9, -31);
      ctx.closePath();
      ctx.fill();

      // Head
      ctx.fillStyle = s.bodyColor;
      ctx.beginPath();
      ctx.arc(1, -34, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = s.bodyDark;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Iron pot-helm cap
      ctx.fillStyle = "#525b70";
      ctx.beginPath();
      ctx.arc(0, -37, 10.5, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-12, -38, 24, 3);

      // Fierce eye glint
      ctx.fillStyle = s.eyeColor;
      ctx.fillRect(3, -35, 4, 2.6);

      // Animated notched dagger
      ctx.save();
      ctx.translate(9, -22);
      ctx.rotate(weaponAngle);
      ctx.fillStyle = "#b8c2d6";
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(18, -5);
      ctx.lineTo(14, 2);
      ctx.lineTo(0, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawSkeleton(ctx, weaponAngle) {
      const s = this.spec;
      const stride = this.state === "idle" ? 0 : Math.sin(this.walkCycle) * 6;

      // Bony legs
      ctx.fillStyle = s.bodyDark;
      ctx.fillRect(-7 + stride * 0.5, -20, 4, 20);
      ctx.fillStyle = s.bodyColor;
      ctx.fillRect(3 - stride * 0.5, -20, 4, 20);

      // Tattered cape tabard
      ctx.fillStyle = s.clothColor;
      ctx.fillRect(-11, -40, 22, 22);

      // Ribcage bars
      ctx.fillStyle = s.bodyColor;
      for (let ry = -39; ry <= -27; ry += 5) {
        ctx.fillRect(-8, ry, 16, 3);
      }

      // Iron shoulder guards
      ctx.fillStyle = s.accentColor;
      ctx.beginPath();
      ctx.arc(-10, -40, 6, Math.PI, Math.PI * 2);
      ctx.arc(10, -40, 6, Math.PI, Math.PI * 2);
      ctx.fill();

      // Skull
      ctx.fillStyle = s.bodyColor;
      ctx.beginPath();
      ctx.arc(1, -50, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-5, -44, 12, 5);
      ctx.strokeStyle = "#2b2a26";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Glowing hollow eyes
      ctx.fillStyle = "#161a24";
      ctx.fillRect(1, -52, 3.8, 3.8);
      ctx.fillRect(6, -52, 3.5, 3.8);
      ctx.fillStyle = s.eyeColor;
      ctx.fillRect(2.2, -51, 2, 2);
      ctx.fillRect(7, -51, 1.8, 2);

      // Animated rusted short sword
      ctx.save();
      ctx.translate(11, -31);
      ctx.rotate(weaponAngle);
      ctx.fillStyle = "#6e5230";
      ctx.fillRect(-2, -5, 3.5, 11);
      ctx.fillStyle = "#a3aec4";
      ctx.beginPath();
      ctx.moveTo(1.5, -2.5);
      ctx.lineTo(24, -1.8);
      ctx.lineTo(28, 0);
      ctx.lineTo(24, 1.8);
      ctx.lineTo(1.5, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawBrute(ctx, weaponAngle) {
      const s = this.spec;
      const stride = this.state === "idle" ? 0 : Math.sin(this.walkCycle) * 5;

      // Heavy armored legs
      ctx.fillStyle = s.bodyDark;
      ctx.fillRect(-13 + stride * 0.4, -22, 11, 22);
      ctx.fillStyle = s.bodyColor;
      ctx.fillRect(2 - stride * 0.4, -22, 11, 22);

      // Massive armored torso
      ctx.fillStyle = s.bodyColor;
      ctx.beginPath();
      ctx.moveTo(-20, -54);
      ctx.lineTo(20, -54);
      ctx.lineTo(16, -20);
      ctx.lineTo(-16, -20);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#191c26";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Crimson chest belt & brass plate
      ctx.fillStyle = s.clothColor;
      ctx.fillRect(-16, -28, 32, 9);
      ctx.fillStyle = s.accentColor;
      ctx.fillRect(-6, -29, 12, 11);

      // Giant pauldrons
      ctx.fillStyle = "#5c6882";
      ctx.beginPath();
      ctx.arc(-18, -48, 10, Math.PI * 0.8, Math.PI * 2.1);
      ctx.arc(18, -48, 10, Math.PI * 0.9, Math.PI * 2.2);
      ctx.fill();
      ctx.strokeStyle = s.accentColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Horned iron helm
      ctx.fillStyle = s.bodyDark;
      ctx.beginPath();
      ctx.arc(0, -57, 11.5, Math.PI, Math.PI * 2);
      ctx.lineTo(11.5, -49);
      ctx.lineTo(-11.5, -49);
      ctx.closePath();
      ctx.fill();

      // Horns
      ctx.fillStyle = "#ded5c0";
      ctx.beginPath();
      ctx.moveTo(-10, -61);
      ctx.lineTo(-19, -71);
      ctx.lineTo(-5, -65);
      ctx.closePath();
      ctx.moveTo(10, -61);
      ctx.lineTo(19, -71);
      ctx.lineTo(5, -65);
      ctx.closePath();
      ctx.fill();

      // Glowing visor slit
      ctx.fillStyle = s.eyeColor;
      ctx.fillRect(0, -56, 9.5, 3);

      // Animated heavy iron war maul
      ctx.save();
      ctx.translate(15, -36);
      ctx.rotate(weaponAngle);
      ctx.fillStyle = "#5c422c";
      ctx.fillRect(-2, -3, 28, 5.5);
      ctx.fillStyle = "#6e788f";
      ctx.fillRect(20, -10, 12, 19);
      ctx.strokeStyle = s.accentColor;
      ctx.lineWidth = 1.3;
      ctx.strokeRect(20, -10, 12, 19);
      ctx.restore();
    }

    _drawHealthBar(ctx) {
      const barW = Math.max(32, this.width - 2);
      const barH = 5;
      const x = this.x - barW * 0.5;
      const y = this.y - this.height - 13;
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      const ghostRatio = Math.max(ratio, Math.min(1, this.displayHp / this.maxHp));

      ctx.fillStyle = "rgba(10, 11, 18, 0.82)";
      ctx.fillRect(x - 1, y - 1, barW + 2, barH + 2);

      // Delayed white/gold drain bar showing recent damage chunk
      if (ghostRatio > ratio) {
        ctx.fillStyle = "rgba(255, 224, 152, 0.78)";
        ctx.fillRect(x, y, barW * ghostRatio, barH);
      }

      const barColor =
        ratio > 0.55 ? "#c8464b" : ratio > 0.25 ? "#e68a39" : "#ffcf5c";
      ctx.fillStyle = barColor;
      ctx.fillRect(x, y, barW * ratio, barH);
    }
  }

  KK.Enemy = Enemy;
  KK.ENEMY_TYPES = Object.keys(ARCHETYPES);
})(window);
