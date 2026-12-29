(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function moveToward(current, target, maxDelta) {
    if (current < target) {
      return Math.min(current + maxDelta, target);
    }
    if (current > target) {
      return Math.max(current - maxDelta, target);
    }
    return target;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  /**
   * Main playable Knight character with procedural layered sprite art,
   * articulated animations (idle, run, jump, fall, land, guard, slash),
   * flowing cape & helmet plume, heraldic shield, broadsword, slash arc,
   * and arena-bounded movement physics.
   */
  class Knight {
    constructor(config, startX, startY) {
      this.config = config;
      this.spec = config.knight;
      this.arena = config.arena;
      this.colors = config.colors;

      // Position represents the center-bottom (feet contact point).
      this.x = startX;
      this.y = startY;
      this.vx = 0;
      this.vy = 0;
      this.width = this.spec.width;
      this.height = this.spec.height;
      this.facing = 1; // 1 = right, -1 = left

      this.grounded = true;
      this.coyoteTimer = this.spec.coyoteTime;
      this.jumpBufferTimer = 0;

      // Animation state machine
      this.state = "idle";
      this.animTime = 0;
      this.runCycle = 0;
      this.stepSign = 1;
      this.hasInteracted = false;

      // Squash & stretch for tactile jumps and landings
      this.scaleX = 1;
      this.scaleY = 1;
      this.landTimer = 0;

      // Sword attack state (optional hold-to-charge -> windup -> active -> recovery)
      this.attackTimer = 0;
      this.attackPhase = "none";
      this.attackCooldown = 0;
      this.attackBufferTimer = 0;
      this.attackId = 0;
      this.attackTriggeredBurst = false;
      this.chargeTime = 0;
      this.chargeRatio = 0;
      this.pointerAttackHeld = false;

      // Shield guard flag
      this.guarding = false;

      // Lightweight secondary particle list for footsteps, landings, and blade sparks
      this.particles = [];

      // Trailing cape tip smoothing for fluid motion
      this.capeLagX = 0;
      this.capeLagY = 0;

      // Movement feedback flags
      this.fastFalling = false;
      this.skidCooldown = 0;
    }

    reset(x, y) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.facing = 1;
      this.grounded = y >= this.arena.groundY;
      this.coyoteTimer = this.spec.coyoteTime;
      this.jumpBufferTimer = 0;
      this.state = "idle";
      this.scaleX = 1;
      this.scaleY = 1;
      this.landTimer = 0;
      this.attackTimer = 0;
      this.attackPhase = "none";
      this.attackCooldown = 0;
      this.attackBufferTimer = 0;
      this.chargeTime = 0;
      this.chargeRatio = 0;
      this.pointerAttackHeld = false;
      this.guarding = false;
      this.fastFalling = false;
      this.particles.length = 0;
      this.capeLagX = 0;
      this.capeLagY = 0;
      this._spawnDust(this.x, this.y, 8, 95);
    }

    getAttackTotalDuration() {
      return (
        this.spec.attackWindup +
        this.spec.attackActive +
        this.spec.attackRecovery
      );
    }

    /**
     * Returns the active knockback sword hitbox in arena coordinates,
     * scaled by controlled charge power when held before releasing.
     */
    getAttackHitbox() {
      if (this.attackPhase !== "active") {
        return null;
      }

      const isCharged = this.chargeRatio >= this.spec.attackChargeMinBonus;
      const mult = 1 + this.chargeRatio * (this.spec.knockbackMaxMultiplier - 1);
      const range = this.spec.attackRange + this.chargeRatio * 20;
      const h = this.spec.attackHeight + this.chargeRatio * 10;
      const x = this.facing === 1 ? this.x + 8 : this.x - 8 - range;
      const y = this.y - this.height + 4 - this.chargeRatio * 6;
      return {
        x,
        y,
        width: range,
        height: h,
        facing: this.facing,
        knockbackForce: this.spec.knockbackForce * mult,
        liftForce: this.spec.knockbackLift * (0.9 + this.chargeRatio * 0.45),
        damage: Math.round(this.spec.knockbackDamage * (1 + this.chargeRatio * 0.65)),
        chargeRatio: this.chargeRatio,
        isCharged,
        attackId: this.attackId,
      };
    }

    getBodyHitbox() {
      return {
        x: this.x - this.width * 0.5,
        y: this.y - this.height,
        width: this.width,
        height: this.height,
      };
    }

    getStateLabel() {
      if (this.state === "attack") {
        if (this.attackPhase === "charge") {
          const pct = Math.round(this.chargeRatio * 100);
          return pct > 10 ? `Charge ${pct}%` : "Charge";
        }
        return this.attackPhase === "windup"
          ? "Wind-Up"
          : this.attackPhase === "active"
            ? this.chargeRatio >= this.spec.attackChargeMinBonus
              ? "Heavy Push!"
              : "Push!"
            : "Recover";
      }
      if (this.state === "guard") return "Guard";
      if (this.state === "run") return "Run";
      if (this.state === "jump") return "Jump";
      if (this.state === "fall") return this.fastFalling ? "Fast-Fall" : "Fall";
      if (this.state === "land") return "Land";
      return "Idle";
    }

    triggerAttack() {
      this.attackBufferTimer = 0.14;
      this.hasInteracted = true;
    }

    update(dt, input) {
      this.animTime += dt;

      // Read keyboard movement controls (SOCD last-direction-wins horizontal axis)
      const moveDir =
        typeof input.getHorizontalAxis === "function"
          ? input.getHorizontalAxis()
          : ((input.isDown("KeyD") || input.isDown("ArrowRight")) ? 1 : 0) -
            ((input.isDown("KeyA") || input.isDown("ArrowLeft")) ? 1 : 0);

      // Jump buffer & variable height release
      const jumpPressed =
        typeof input.isJumpPressed === "function"
          ? input.isJumpPressed()
          : input.wasPressed("Space") ||
            input.wasPressed("KeyW") ||
            input.wasPressed("ArrowUp");
      const jumpHeld =
        typeof input.isJumpDown === "function"
          ? input.isJumpDown()
          : input.isDown("Space") ||
            input.isDown("KeyW") ||
            input.isDown("ArrowUp");
      const fastFallHeld =
        typeof input.isFastFallDown === "function"
          ? input.isFastFallDown()
          : input.isDown("KeyS") || input.isDown("ArrowDown");

      if (jumpPressed) {
        this.jumpBufferTimer = this.spec.jumpBufferTime;
        this.hasInteracted = true;
      } else {
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      }

      // Attack input buffer (supports instant tap or hold-to-charge push)
      const attackPressed =
        typeof input.isAttackPressed === "function"
          ? input.isAttackPressed()
          : input.wasPressed("KeyJ") ||
            input.wasPressed("KeyF") ||
            input.wasPressed("Enter");
      const attackHeld =
        this.pointerAttackHeld ||
        (typeof input.isAttackDown === "function"
          ? input.isAttackDown()
          : input.isDown("KeyJ") ||
            input.isDown("KeyF") ||
            input.isDown("Enter"));
      if (attackPressed) {
        this.triggerAttack();
      } else {
        this.attackBufferTimer = Math.max(0, this.attackBufferTimer - dt);
      }

      // Shield guard input
      const wantsGuard =
        typeof input.isGuardDown === "function"
          ? input.isGuardDown()
          : input.isDown("KeyK") ||
            input.isDown("ShiftLeft") ||
            input.isDown("ShiftRight");

      if (moveDir !== 0 || wantsGuard || fastFallHeld) {
        this.hasInteracted = true;
      }

      // Timers
      if (this.attackCooldown > 0) {
        this.attackCooldown = Math.max(0, this.attackCooldown - dt);
      }
      if (this.landTimer > 0) {
        this.landTimer = Math.max(0, this.landTimer - dt);
      }
      if (this.skidCooldown > 0) {
        this.skidCooldown = Math.max(0, this.skidCooldown - dt);
      }

      // Start controlled knockback attack (instant release on tap, charge while held)
      const isAttacking = this.attackPhase !== "none";
      if (!isAttacking && this.attackCooldown <= 0 && this.attackBufferTimer > 0) {
        this.attackBufferTimer = 0;
        this.attackTimer = 0;
        this.chargeTime = 0;
        this.chargeRatio = 0;
        this.attackPhase = attackHeld ? "charge" : "windup";
        this.attackId += 1;
        this.attackTriggeredBurst = false;
        this.guarding = false;
        if (moveDir !== 0) {
          this.facing = moveDir;
        }
      }

      // Advance active attack phases
      if (this.attackPhase === "charge") {
        if (moveDir !== 0) {
          this.facing = moveDir;
        }
        if (attackHeld) {
          this.chargeTime = Math.min(
            this.spec.attackChargeMaxTime,
            this.chargeTime + dt
          );
          // Brief grace window so quick taps stay at 0% (normal fast push)
          const effective = Math.max(0, this.chargeTime - 0.12);
          this.chargeRatio = clamp(
            effective / (this.spec.attackChargeMaxTime - 0.12),
            0,
            1
          );
          if (this.chargeTime > 0.15 && Math.random() < 0.4) {
            this._spawnChargeSpark();
          }
        } else {
          // Released -> unleash the knockback cleave immediately!
          this.attackPhase = "windup";
          this.attackTimer = 0;
        }
      } else if (this.attackPhase !== "none") {
        this.attackTimer += dt;
        const tWindup = this.spec.attackWindup;
        const tActiveEnd = tWindup + this.spec.attackActive;
        const tTotal = this.getAttackTotalDuration();

        if (this.attackTimer < tWindup) {
          this.attackPhase = "windup";
        } else if (this.attackTimer < tActiveEnd) {
          this.attackPhase = "active";
          if (!this.attackTriggeredBurst) {
            this.attackTriggeredBurst = true;
            // Subtle forward lunge scaled by charge ratio
            this.vx =
              this.facing *
              this.spec.attackLungeSpeed *
              (1 + this.chargeRatio * 0.55);
            this.scaleX = 1.12 + this.chargeRatio * 0.08;
            this.scaleY = 0.91 - this.chargeRatio * 0.06;
            this._spawnSlashSparks();
          }
        } else if (this.attackTimer < tTotal) {
          this.attackPhase = "recovery";
        } else {
          this.attackPhase = "none";
          this.chargeRatio = 0;
          this.attackCooldown = this.spec.attackCooldown;
        }
      }

      // Shield guard state (only when grounded and not mid-swing)
      this.guarding =
        this.grounded && this.attackPhase === "none" && wantsGuard;

      // Facing direction
      if (this.attackPhase === "none" && moveDir !== 0) {
        this.facing = moveDir;
      }

      // Horizontal velocity update
      const maxSpeed = this.guarding
        ? this.spec.guardMoveSpeed
        : this.attackPhase !== "none"
          ? this.spec.moveSpeed * 0.42
          : this.spec.moveSpeed;

      if (this.attackPhase === "active") {
        // Carry forward lunge briefly through active cleave
        this.vx = moveToward(this.vx, this.facing * maxSpeed * 0.5, 420 * dt);
      } else if (moveDir !== 0) {
        const reversing =
          this.grounded && Math.abs(this.vx) > 95 && Math.sign(this.vx) !== moveDir;
        let accel = this.grounded ? this.spec.groundAccel : this.spec.airAccel;
        if (reversing) {
          accel *= this.spec.turnaroundAccelBoost;
          if (this.skidCooldown <= 0) {
            this._spawnDust(this.x + Math.sign(this.vx) * 10, this.y, 4, 65);
            this.skidCooldown = 0.18;
          }
        }
        this.vx = moveToward(this.vx, moveDir * maxSpeed, accel * dt);
      } else {
        const decel = this.grounded ? this.spec.groundFriction : this.spec.airDrag;
        this.vx = moveToward(this.vx, 0, decel * dt);
      }

      // Coyote time tracking
      if (this.grounded) {
        this.coyoteTimer = this.spec.coyoteTime;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }

      // Execute jump if buffered and within coyote time
      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
        this.vy = this.spec.jumpVelocity;
        this.grounded = false;
        this.fastFalling = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.guarding = false;
        this.scaleX = 0.86;
        this.scaleY = 1.16;
        this._spawnDust(this.x, this.y, 6, 70);
      }

      // Dynamic gravity: apex hang boost, variable jump release, and fast-fall
      const nearApex =
        !this.grounded &&
        !fastFallHeld &&
        Math.abs(this.vy) < this.spec.apexVelocityThreshold;
      this.fastFalling = !this.grounded && fastFallHeld && this.vy >= -120;

      let gravity = this.spec.gravity;
      if (this.fastFalling) {
        gravity *= this.spec.fastFallGravityScale;
      } else if (nearApex) {
        gravity *= this.spec.apexGravityScale;
      }

      // Extra gravity when releasing jump early for crisp short hops
      if (!jumpHeld && this.vy < -180) {
        gravity += this.spec.gravity * 1.15;
      }

      const wasGrounded = this.grounded;
      const maxFall = this.fastFalling
        ? this.spec.maxFastFallSpeed
        : this.spec.maxFallSpeed;
      this.vy = Math.min(maxFall, this.vy + gravity * dt);

      // Integrate position
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Clamp to arena side boundary walls (exact iron bumper plates)
      const halfW = this.width * 0.5;
      if (this.x - halfW < this.arena.left) {
        this.x = this.arena.left + halfW;
        if (this.vx < 0) this.vx = 0;
      } else if (this.x + halfW > this.arena.right) {
        this.x = this.arena.right - halfW;
        if (this.vx > 0) this.vx = 0;
      }

      // Ceiling bound
      if (this.y - this.height < this.arena.top) {
        this.y = this.arena.top + this.height;
        if (this.vy < 0) this.vy = 0;
      }

      // Ground collision
      if (this.y >= this.arena.groundY) {
        this.y = this.arena.groundY;
        if (!wasGrounded && this.vy > 140) {
          this.landTimer = 0.12;
          const hardLand = this.fastFalling || this.vy > 580;
          this.scaleX = hardLand ? 1.24 : 1.18;
          this.scaleY = hardLand ? 0.79 : 0.84;
          this._spawnDust(this.x, this.y, hardLand ? 10 : 7, hardLand ? 125 : 95);
        }
        this.vy = 0;
        this.grounded = true;
        this.fastFalling = false;
      } else {
        this.grounded = false;
      }

      // Relax squash & stretch smoothly back to 1,1
      const relaxRate = 12 * dt;
      this.scaleX += (1 - this.scaleX) * Math.min(1, relaxRate);
      this.scaleY += (1 - this.scaleY) * Math.min(1, relaxRate);

      // Run cycle + footstep dust puffs
      if (this.grounded && Math.abs(this.vx) > 25 && !this.guarding) {
        const speedFactor = Math.abs(this.vx) / this.spec.moveSpeed;
        this.runCycle += dt * (7.5 + speedFactor * 6.5);
        const curSign = Math.sin(this.runCycle) >= 0 ? 1 : -1;
        if (curSign !== this.stepSign) {
          this.stepSign = curSign;
          this._spawnDust(this.x - this.facing * 8, this.y, 2, 34);
        }
      } else if (this.guarding && Math.abs(this.vx) > 15) {
        this.runCycle += dt * 5.5;
      }

      // Update animation state label
      if (this.attackPhase !== "none") {
        this.state = "attack";
      } else if (!this.grounded) {
        this.state = this.vy < 0 ? "jump" : "fall";
      } else if (this.landTimer > 0) {
        this.state = "land";
      } else if (this.guarding) {
        this.state = "guard";
      } else if (Math.abs(this.vx) > 22) {
        this.state = "run";
      } else {
        this.state = "idle";
      }

      // Smooth cape trailing physics
      const targetLagX = clamp(-this.vx * 0.055, -18, 18) * this.facing;
      const targetLagY = clamp(-this.vy * 0.028, -14, 14);
      this.capeLagX += (targetLagX - this.capeLagX) * Math.min(1, dt * 10);
      this.capeLagY += (targetLagY - this.capeLagY) * Math.min(1, dt * 9);

      // Update dust & spark particles
      this._updateParticles(dt);
    }

    _spawnDust(x, y, count, spread) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          kind: "dust",
          x: x + (Math.random() - 0.5) * 14,
          y: y - 2 - Math.random() * 4,
          vx: (Math.random() - 0.5) * spread * 1.4,
          vy: -18 - Math.random() * 42,
          size: 2.5 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.28 + Math.random() * 0.22,
        });
      }
    }

    _spawnChargeSpark() {
      const side = Math.random() > 0.5 ? 1 : -1;
      this.particles.push({
        kind: "spark",
        x: this.x - this.facing * 12 + side * (10 + Math.random() * 14),
        y: this.y - 26 - Math.random() * 34,
        vx: (Math.random() - 0.5) * 40,
        vy: -55 - Math.random() * 65,
        size: 1.6 + this.chargeRatio * 2.2,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.12,
      });
    }

    _spawnSlashSparks() {
      const originX = this.x + this.facing * 42;
      const originY = this.y - 38;
      for (let i = 0; i < 10; i++) {
        const angle = (Math.random() - 0.5) * 1.25;
        const speed = 130 + Math.random() * 210;
        this.particles.push({
          kind: "spark",
          x: originX + (Math.random() - 0.5) * 12,
          y: originY + (Math.random() - 0.5) * 26,
          vx: Math.cos(angle) * speed * this.facing,
          vy: Math.sin(angle) * speed - 40,
          size: 1.8 + Math.random() * 2.2,
          life: 0,
          maxLife: 0.2 + Math.random() * 0.16,
        });
      }
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === "dust") {
          p.vx *= 0.92;
          p.vy *= 0.9;
        } else {
          p.vy += 380 * dt;
        }
      }
    }

    render(ctx) {
      // Draw ground-space dust particles behind knight
      this._renderParticles(ctx, "dust");

      // Contact shadow anchored to the arena floor beneath the knight
      const heightAboveFloor = Math.max(0, this.arena.groundY - this.y);
      const shadowScale = clamp(1 - heightAboveFloor / 260, 0.35, 1);
      ctx.fillStyle = `rgba(8, 10, 18, ${(0.48 * shadowScale).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        this.x,
        this.arena.groundY + 1,
        24 * shadowScale,
        6 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Compute pose parameters from current animation state
      const pose = this._computePose();

      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.scale(this.facing * this.scaleX, this.scaleY);

      // Subtle lean around feet/hips
      ctx.translate(0, pose.bodyBob);
      ctx.rotate(pose.bodyLean);

      // 1. Flowing crimson cape (behind body)
      this._drawCape(ctx, pose);

      // 2. Back leg & greave
      this._drawLeg(ctx, pose.backLegX, pose.backLegLift, pose.backLegRot, true);

      // 3. Back arm & broadsword (drawn before body during charge/windup)
      const swordBehind =
        this.state === "attack" &&
        (this.attackPhase === "charge" || this.attackPhase === "windup");
      if (swordBehind) {
        this._drawSwordArm(ctx, pose);
      }

      // 4. Front leg & greave
      this._drawLeg(ctx, pose.frontLegX, pose.frontLegLift, pose.frontLegRot, false);

      // 5. Armored torso, waist tassets, tabard, belt
      this._drawTorso(ctx, pose);

      // 6. Detailed helmet & bouncing plume
      this._drawHelmet(ctx, pose);

      // 7. Sword arm & blade (front layer unless winding up behind)
      if (!swordBehind) {
        this._drawSwordArm(ctx, pose);
      }

      // 8. Front heraldic shield & off-hand arm
      this._drawShieldArm(ctx, pose);

      // 9. Sweeping crescent knockback slash arc during active swing
      if (this.state === "attack" && this.attackPhase === "active") {
        this._drawSlashArc(ctx);
      } else if (
        this.state === "attack" &&
        (this.attackPhase === "windup" || this.attackPhase === "charge")
      ) {
        this._drawWindupGlint(ctx);
      }

      ctx.restore();

      // Diegetic charge bar beneath the knight while charging controlled push
      if (this.attackPhase === "charge" && this.chargeTime > 0.12) {
        this._drawChargeBar(ctx);
      }

      // Draw crisp gold slash sparks above character
      this._renderParticles(ctx, "spark");
    }

    _computePose() {
      const t = this.animTime;
      const pose = {
        bodyBob: 0,
        bodyLean: 0,
        headBob: 0,
        plumeWave: Math.sin(t * 4.2) * 3,
        capeWave: Math.sin(t * 3.8) * 3,

        backLegX: -6,
        backLegLift: 0,
        backLegRot: -0.05,
        frontLegX: 7,
        frontLegLift: 0,
        frontLegRot: 0.05,

        swordX: 11,
        swordY: -36,
        swordAngle: -0.45, // radians (0 = pointing right, -PI/2 = up)

        shieldX: 10,
        shieldY: -33,
        shieldScale: 1,
        shieldRot: 0.04,
      };

      if (this.state === "idle") {
        const breathe = Math.sin(t * 3.1);
        pose.bodyBob = breathe * 1.4;
        pose.headBob = breathe * 0.8;
        pose.swordAngle = -0.52 + breathe * 0.06;
        pose.swordY = -36 + breathe * 1.1;
        pose.shieldY = -32 + breathe * 1.0;
      } else if (this.state === "run") {
        const s = Math.sin(this.runCycle);
        const c = Math.cos(this.runCycle);
        pose.bodyBob = -Math.abs(s) * 4.2;
        pose.bodyLean = 0.14;
        pose.headBob = Math.abs(c) * 1.1;
        pose.plumeWave = Math.sin(this.runCycle * 1.5) * 6 + 6;
        pose.capeWave = Math.sin(this.runCycle) * 5 + 8;

        pose.frontLegX = s * 11;
        pose.frontLegLift = Math.max(0, c) * 6;
        pose.frontLegRot = s * 0.45;

        pose.backLegX = -s * 11;
        pose.backLegLift = Math.max(0, -c) * 6;
        pose.backLegRot = -s * 0.45;

        pose.swordX = 8 - s * 4;
        pose.swordY = -35 + c * 1.8;
        pose.swordAngle = -0.82 + s * 0.18;

        pose.shieldX = 11 + s * 3;
        pose.shieldY = -33 - c * 1.5;
        pose.shieldRot = 0.08 + s * 0.06;
      } else if (this.state === "jump") {
        pose.bodyLean = 0.08;
        pose.frontLegX = 9;
        pose.frontLegLift = 9;
        pose.frontLegRot = 0.35;
        pose.backLegX = -8;
        pose.backLegLift = 3;
        pose.backLegRot = -0.22;
        pose.swordAngle = -0.95;
        pose.swordY = -39;
        pose.shieldY = -36;
        pose.plumeWave = 7;
        pose.capeWave = 8;
      } else if (this.state === "fall") {
        pose.bodyLean = -0.05;
        pose.frontLegX = 6;
        pose.frontLegLift = 2;
        pose.frontLegRot = -0.1;
        pose.backLegX = -7;
        pose.backLegLift = 7;
        pose.backLegRot = 0.25;
        pose.swordAngle = -0.35;
        pose.swordY = -40;
        pose.shieldY = -35;
        pose.plumeWave = -5;
        pose.capeWave = -6;
      } else if (this.state === "guard") {
        const brace = Math.sin(this.runCycle) * (Math.abs(this.vx) > 15 ? 1 : 0);
        pose.bodyBob = 4 + Math.abs(brace) * 1.5;
        pose.bodyLean = -0.06;
        pose.frontLegX = 10 + brace * 5;
        pose.backLegX = -10 - brace * 5;
        pose.frontLegRot = 0.15;
        pose.backLegRot = -0.2;
        pose.shieldX = 17;
        pose.shieldY = -34;
        pose.shieldScale = 1.09;
        pose.shieldRot = -0.03;
        pose.swordX = -4;
        pose.swordY = -35;
        pose.swordAngle = -2.05;
      } else if (this.state === "land") {
        pose.bodyBob = 5;
        pose.frontLegX = 10;
        pose.backLegX = -10;
        pose.swordAngle = -0.3;
        pose.shieldY = -30;
      } else if (this.state === "attack") {
        const w = this.spec.attackWindup;
        const a = this.spec.attackActive;
        const r = this.spec.attackRecovery;

        if (this.attackPhase === "charge") {
          const p = this.chargeRatio;
          const shake = p > 0.35 ? Math.sin(this.animTime * 48) * 1.4 * p : 0;
          pose.bodyLean = -0.18 - 0.14 * p;
          pose.bodyBob = 3 + 4 * p;
          pose.frontLegX = 11;
          pose.backLegX = -13;
          pose.swordX = -8 - 5 * p + shake;
          pose.swordY = -42 - 4 * p;
          pose.swordAngle = -2.15 - 0.35 * p;
          pose.shieldX = 5;
          pose.shieldY = -32;
          pose.plumeWave = -6 - 5 * p;
        } else if (this.attackPhase === "windup") {
          const p = easeOutCubic(clamp(this.attackTimer / w, 0, 1));
          pose.bodyLean = -0.24 * p;
          pose.bodyBob = 2 * p;
          pose.frontLegX = 9;
          pose.backLegX = -11;
          pose.swordX = -6 * p + 6 * (1 - p);
          pose.swordY = -44;
          pose.swordAngle = -0.52 - 1.95 * p; // pulled back high overhead
          pose.shieldX = 4;
          pose.shieldY = -34;
          pose.plumeWave = -6 * p;
        } else if (this.attackPhase === "active") {
          const p = easeOutCubic(clamp((this.attackTimer - w) / a, 0, 1));
          pose.bodyLean = 0.28;
          pose.bodyBob = 2;
          pose.frontLegX = 13;
          pose.frontLegRot = 0.28;
          pose.backLegX = -12;
          pose.backLegRot = -0.28;
          pose.swordX = 16;
          pose.swordY = -35 + p * 6;
          pose.swordAngle = -1.65 + 2.1 * p; // dramatic overhead-to-forward cleave
          pose.shieldX = 3;
          pose.shieldY = -33;
          pose.shieldRot = -0.15;
          pose.plumeWave = 10;
          pose.capeWave = 11;
        } else {
          const p = clamp((this.attackTimer - w - a) / r, 0, 1);
          pose.bodyLean = 0.22 * (1 - p);
          pose.bodyBob = 2 * (1 - p);
          pose.frontLegX = 12 * (1 - p) + 7 * p;
          pose.backLegX = -11 * (1 - p) - 6 * p;
          pose.swordX = 16 * (1 - p) + 11 * p;
          pose.swordY = -29 * (1 - p) - 36 * p;
          pose.swordAngle = 0.45 * (1 - p) - 0.52 * p;
          pose.shieldX = 4 * (1 - p) + 10 * p;
          pose.shieldY = -33;
        }
      }

      return pose;
    }

    _drawCape(ctx, pose) {
      const c = this.colors;
      const sway = pose.capeWave + this.capeLagX * 0.7;
      const lift = this.capeLagY * 0.55;

      // Inner dark shadow fold
      ctx.fillStyle = c.bannerDark;
      ctx.beginPath();
      ctx.moveTo(-7, -45);
      ctx.quadraticCurveTo(-24 - sway * 0.4, -28 + lift, -31 - sway, -7 + lift);
      ctx.lineTo(-14 - sway * 0.5, -11 + lift * 0.7);
      ctx.lineTo(-4, -22);
      ctx.closePath();
      ctx.fill();

      // Main royal crimson cloak
      const capeGrad = ctx.createLinearGradient(-8, -46, -28 - sway, -8);
      capeGrad.addColorStop(0, c.bannerBright);
      capeGrad.addColorStop(0.55, c.bannerMain);
      capeGrad.addColorStop(1, c.bannerDark);
      ctx.fillStyle = capeGrad;
      ctx.beginPath();
      ctx.moveTo(-6, -46);
      ctx.quadraticCurveTo(-22 - sway * 0.45, -31 + lift * 0.6, -28 - sway, -8 + lift);
      ctx.lineTo(-17 - sway * 0.72, -13 + lift * 0.8);
      ctx.lineTo(-9 - sway * 0.42, -5 + lift * 0.6);
      ctx.lineTo(-2, -24);
      ctx.closePath();
      ctx.fill();

      // Subtle gold hem accent
      ctx.strokeStyle = "rgba(245, 209, 140, 0.55)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-28 - sway, -8 + lift);
      ctx.lineTo(-17 - sway * 0.72, -13 + lift * 0.8);
      ctx.lineTo(-9 - sway * 0.42, -5 + lift * 0.6);
      ctx.stroke();
    }

    _drawLeg(ctx, offsetX, liftY, rot, isBack) {
      const c = this.colors;
      ctx.save();
      ctx.translate(offsetX, -18 - liftY * 0.4);
      ctx.rotate(rot);

      // Thigh plate
      ctx.fillStyle = isBack ? c.steelDark : c.steelMid;
      ctx.fillRect(-5, 0, 10, 9);

      // Knee cop
      ctx.fillStyle = isBack ? c.steelMid : c.steelLight;
      ctx.beginPath();
      ctx.arc(1, 8, 4.2, 0, Math.PI * 2);
      ctx.fill();

      // Greave / shin armor
      ctx.fillStyle = isBack ? c.steelDark : c.steelMid;
      ctx.fillRect(-4.5, 8, 9, 8);
      ctx.fillStyle = isBack ? "#616e8a" : c.steelLight;
      ctx.fillRect(1, 8, 3, 7);

      // Armored sabaton (boot)
      ctx.fillStyle = isBack ? "#2f3647" : c.steelDark;
      ctx.beginPath();
      ctx.moveTo(-5, 14);
      ctx.lineTo(6, 14);
      ctx.lineTo(9, 18);
      ctx.lineTo(-5, 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isBack ? "#5a6680" : c.steelLight;
      ctx.fillRect(-2, 14, 7, 1.8);

      ctx.restore();
    }

    _drawTorso(ctx) {
      const c = this.colors;

      // Crimson surcoat waist flap (tabard)
      ctx.fillStyle = c.bannerMain;
      ctx.beginPath();
      ctx.moveTo(-8, -24);
      ctx.lineTo(8, -24);
      ctx.lineTo(10, -11);
      ctx.lineTo(0, -14);
      ctx.lineTo(-10, -11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = c.gold;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Steel cuirass / breastplate
      const armorGrad = ctx.createLinearGradient(-12, -46, 14, -22);
      armorGrad.addColorStop(0, c.steelDark);
      armorGrad.addColorStop(0.55, c.steelMid);
      armorGrad.addColorStop(0.9, c.steelLight);
      armorGrad.addColorStop(1, c.steelShine);
      ctx.fillStyle = armorGrad;
      ctx.beginPath();
      ctx.moveTo(-12, -45);
      ctx.lineTo(12, -45);
      ctx.lineTo(10, -23);
      ctx.lineTo(-10, -23);
      ctx.closePath();
      ctx.fill();

      // Breastplate ridge & dark rim
      ctx.strokeStyle = "#222738";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Subtle vertical gold chest inlay
      ctx.strokeStyle = "rgba(240, 185, 88, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(2, -43);
      ctx.lineTo(2, -26);
      ctx.stroke();

      // Heavy leather belt + brass buckle
      ctx.fillStyle = c.leatherDark;
      ctx.fillRect(-11, -26, 22, 5);
      ctx.fillStyle = c.gold;
      ctx.fillRect(-2, -27, 7, 7);
      ctx.fillStyle = c.leatherDark;
      ctx.fillRect(0, -25, 3, 3);

      // Shoulder pauldron (rear edge)
      ctx.fillStyle = c.steelMid;
      ctx.beginPath();
      ctx.arc(-11, -43, 7, Math.PI * 0.75, Math.PI * 2.1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = c.gold;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Gold mantle clasp
      ctx.fillStyle = c.goldBright;
      ctx.beginPath();
      ctx.arc(-6, -44, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawHelmet(ctx, pose) {
      const c = this.colors;
      const hx = 1;
      const hy = -54 + pose.headBob;

      ctx.save();
      ctx.translate(hx, hy);

      // Flowing crimson helmet plume streaming behind crest
      const pw = pose.plumeWave + this.capeLagX * 0.45;
      const plumeGrad = ctx.createLinearGradient(-4, -18, -26 - pw, -2);
      plumeGrad.addColorStop(0, c.bannerBright);
      plumeGrad.addColorStop(0.6, c.bannerMain);
      plumeGrad.addColorStop(1, c.bannerDark);
      ctx.fillStyle = plumeGrad;
      ctx.beginPath();
      ctx.moveTo(-2, -13);
      ctx.quadraticCurveTo(-12 - pw * 0.35, -24, -24 - pw, -11 + Math.abs(pw) * 0.25);
      ctx.quadraticCurveTo(-15 - pw * 0.45, -13, -18 - pw * 0.6, -5);
      ctx.quadraticCurveTo(-9, -7, -2, -10);
      ctx.closePath();
      ctx.fill();

      // Plume holder crest
      ctx.fillStyle = c.gold;
      ctx.beginPath();
      ctx.arc(-1, -12, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Helmet steel dome (great-helm / knight sallet silhouette)
      const helmGrad = ctx.createLinearGradient(-11, -12, 12, 10);
      helmGrad.addColorStop(0, c.steelDark);
      helmGrad.addColorStop(0.45, c.steelMid);
      helmGrad.addColorStop(0.82, c.steelLight);
      helmGrad.addColorStop(1, c.steelShine);
      ctx.fillStyle = helmGrad;
      ctx.beginPath();
      ctx.moveTo(-10, 9);
      ctx.lineTo(-11, -2);
      ctx.quadraticCurveTo(-10, -13, 1, -13);
      ctx.quadraticCurveTo(12, -13, 12, -2);
      ctx.lineTo(10, 9);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#222738";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Burnished gold brow band
      ctx.fillStyle = c.gold;
      ctx.fillRect(-10.5, -5.5, 22, 2.8);
      ctx.fillStyle = c.goldBright;
      ctx.fillRect(0, -5.5, 10, 1.3);

      // T-shaped knight visor slit
      ctx.fillStyle = c.visorDark;
      ctx.fillRect(-1, -2, 12.2, 3.2); // horizontal eye slit
      ctx.fillRect(4.5, 1, 2.6, 7.5);   // vertical nasal slit

      // Subtle heroic eye gleam inside visor
      ctx.fillStyle = "rgba(255, 226, 150, 0.72)";
      ctx.fillRect(5.2, -1.2, 4.2, 1.6);

      // Breather perforations on cheek plate
      ctx.fillStyle = "#232838";
      ctx.beginPath();
      ctx.arc(0.5, 4.2, 1, 0, Math.PI * 2);
      ctx.arc(-2.5, 5.2, 1, 0, Math.PI * 2);
      ctx.arc(9, 4.2, 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Top steel specular highlight
      ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
      ctx.beginPath();
      ctx.ellipse(3, -9, 5, 2, 0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawSwordArm(ctx, pose) {
      const c = this.colors;
      ctx.save();
      ctx.translate(pose.swordX, pose.swordY);
      ctx.rotate(pose.swordAngle);

      // Gauntlet forearm
      ctx.fillStyle = c.steelMid;
      ctx.fillRect(-6, -3.5, 10, 7);
      ctx.strokeStyle = "#222738";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-6, -3.5, 10, 7);

      // Leather grip
      ctx.fillStyle = c.leatherMid;
      ctx.fillRect(2, -2.6, 11, 5.2);

      // Gold diamond pommel
      ctx.fillStyle = c.gold;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 4);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();

      // Ornate gold crossguard
      ctx.fillStyle = c.gold;
      ctx.beginPath();
      ctx.moveTo(12, -10);
      ctx.lineTo(16, -9);
      ctx.lineTo(16, 9);
      ctx.lineTo(12, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = c.goldDeep;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Broadsword tapered blade (top bright facet, bottom shaded facet)
      const bladeLen = 44;
      ctx.fillStyle = c.steelShine;
      ctx.beginPath();
      ctx.moveTo(16, -5);
      ctx.lineTo(16 + bladeLen - 8, -4.2);
      ctx.lineTo(16 + bladeLen, 0);
      ctx.lineTo(16, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = c.steelMid;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(16 + bladeLen, 0);
      ctx.lineTo(16 + bladeLen - 8, 4.2);
      ctx.lineTo(16, 5);
      ctx.closePath();
      ctx.fill();

      // Blade outline & center fuller line
      ctx.strokeStyle = "#2b3246";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(16, -5);
      ctx.lineTo(16 + bladeLen - 8, -4.2);
      ctx.lineTo(16 + bladeLen, 0);
      ctx.lineTo(16 + bladeLen - 8, 4.2);
      ctx.lineTo(16, 5);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(18, -1.8);
      ctx.lineTo(16 + bladeLen - 11, -1.4);
      ctx.stroke();

      ctx.restore();
    }

    _drawShieldArm(ctx, pose) {
      const c = this.colors;
      ctx.save();
      ctx.translate(pose.shieldX, pose.shieldY);
      ctx.rotate(pose.shieldRot);
      ctx.scale(pose.shieldScale, pose.shieldScale);

      // Front shoulder pauldron peeking behind shield top
      ctx.fillStyle = c.steelLight;
      ctx.beginPath();
      ctx.arc(-4, -9, 6.2, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();

      // Heraldic heater shield matching the header crest
      const sw = 12;
      const top = -13;
      const mid = 2;
      const bot = 16;

      ctx.beginPath();
      ctx.moveTo(-sw, top);
      ctx.lineTo(sw, top);
      ctx.lineTo(sw, mid);
      ctx.quadraticCurveTo(sw - 1, bot - 4, 0, bot);
      ctx.quadraticCurveTo(-sw + 1, bot - 4, -sw, mid);
      ctx.closePath();

      const shieldGrad = ctx.createLinearGradient(-sw, top, sw, bot);
      shieldGrad.addColorStop(0, c.bannerBright);
      shieldGrad.addColorStop(0.55, c.bannerMain);
      shieldGrad.addColorStop(1, c.bannerDark);
      ctx.fillStyle = shieldGrad;
      ctx.fill();

      // Forged gold shield border
      ctx.strokeStyle = c.gold;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Inner gold diamond emblem
      ctx.strokeStyle = c.goldBright;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(5.8, 1);
      ctx.lineTo(0, 8);
      ctx.lineTo(-5.8, 1);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = c.goldBright;
      ctx.beginPath();
      ctx.arc(0, 1, 2, 0, Math.PI * 2);
      ctx.fill();

      // Subtle shield specular sheen when guarding
      if (this.guarding) {
        ctx.strokeStyle = "rgba(255, 240, 195, 0.68)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-sw + 2, top + 2);
        ctx.lineTo(sw - 2, top + 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawChargeBar(ctx) {
      const barW = 48;
      const barH = 5;
      const x = this.x - barW * 0.5;
      const y = this.y + 8;
      ctx.save();
      ctx.fillStyle = "rgba(10, 12, 20, 0.8)";
      ctx.fillRect(x - 1, y - 1, barW + 2, barH + 2);
      const fillGrad = ctx.createLinearGradient(x, y, x + barW, y);
      fillGrad.addColorStop(0, "#e0a344");
      fillGrad.addColorStop(1, "#fff2bd");
      ctx.fillStyle = fillGrad;
      ctx.fillRect(x, y, barW * this.chargeRatio, barH);
      ctx.restore();
    }

    _drawWindupGlint(ctx) {
      const p =
        this.attackPhase === "charge"
          ? Math.max(0.25, this.chargeRatio)
          : clamp(this.attackTimer / this.spec.attackWindup, 0, 1);
      const gx = -12;
      const gy = -66;
      const r = 6 + p * 10;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.strokeStyle = `rgba(255, 232, 160, ${(0.85 * p).toFixed(3)})`;
      ctx.lineWidth = 2 + this.chargeRatio;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.stroke();
      ctx.restore();
    }

    _drawSlashArc(ctx) {
      const w = this.spec.attackWindup;
      const p = clamp((this.attackTimer - w) / this.spec.attackActive, 0, 1);
      const alpha = Math.max(0, 1 - p * 0.72);
      const boost = this.chargeRatio * 18;
      const startAngle = -1.65;
      const endAngle = -1.65 + 2.25 * Math.min(1, p * 1.15 + 0.15);

      ctx.save();
      ctx.translate(16, -34);

      // Outer golden shockwave crescent
      ctx.strokeStyle = `rgba(247, 192, 84, ${(alpha * (0.82 + this.chargeRatio * 0.15)).toFixed(3)})`;
      ctx.lineWidth = (18 + this.chargeRatio * 10) * (1 - p * 0.45);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, 56 + boost, startAngle, endAngle);
      ctx.stroke();

      // Inner razor steel-white arc core
      ctx.strokeStyle = `rgba(255, 248, 224, ${(alpha * 0.96).toFixed(3)})`;
      ctx.lineWidth = (7 + this.chargeRatio * 4) * (1 - p * 0.35);
      ctx.beginPath();
      ctx.arc(0, 0, 59 + boost, startAngle + 0.18, endAngle);
      ctx.stroke();

      ctx.restore();
    }

    _renderParticles(ctx, kind) {
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (p.kind !== kind) continue;
        const progress = p.life / p.maxLife;
        const alpha = 1 - progress;

        if (kind === "dust") {
          ctx.fillStyle = `rgba(186, 178, 166, ${(alpha * 0.46).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.7 + progress * 0.8), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(255, 222, 128, ${(alpha * 0.95).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - progress * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  KK.Knight = Knight;
})(window);
