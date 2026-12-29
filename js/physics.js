(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  function rectsOverlap(a, b) {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  function moveToward(current, target, maxDelta) {
    if (current < target) return Math.min(current + maxDelta, target);
    if (current > target) return Math.max(current - maxDelta, target);
    return target;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function clampToArenaX(entity, arena) {
    const halfW = entity.width * 0.5;
    const minX = arena.left + halfW;
    const maxX = arena.right - halfW;
    if (!Number.isFinite(entity.x)) {
      entity.x = (minX + maxX) * 0.5;
    }
    if (entity.x < minX) {
      entity.x = minX;
      return -1;
    }
    if (entity.x > maxX) {
      entity.x = maxX;
      return 1;
    }
    return 0;
  }

  /**
   * Central knockback & arena physics resolver.
   * Handles mass-scaled knockback impulses, anti-tunneling speed caps,
   * wall-slam bounces with cooldowns, multi-pass wall-safe separation,
   * realistic momentum transfer chains, and shield blocks.
   */
  const Physics = {
    rectsOverlap,
    clampToArenaX,

    /**
     * Applies a directional knockback impulse scaled by entity mass.
     */
    applyKnockback(entity, dirX, force, lift, options) {
      const opts = options || {};
      const mass = Math.max(0.4, entity.mass || 1);
      const scale = 1 / mass;
      const maxSpeed = 1120;
      const dir = dirX === 0 ? 1 : Math.sign(dirX);

      entity.vx = clamp(dir * force * scale, -maxSpeed, maxSpeed);
      entity.vy = -clamp(lift * Math.pow(scale, 0.68), 0, 760);
      entity.grounded = false;
      entity.floorBounces = 0;
      entity.stuckTimer = 0;
      entity.knockbackTimer = Math.min(
        0.95,
        Math.max(
          entity.knockbackTimer || 0,
          opts.hitstun !== undefined
            ? opts.hitstun
            : 0.28 + Math.min(0.42, (force * scale) / 1450)
        )
      );
      entity.hitFlashTimer = opts.flash !== undefined ? opts.flash : 0.13;
      entity.scaleX = 0.78;
      entity.scaleY = 1.24;
      entity.tumbleSpin = dir * (6 + Math.min(10, (force * scale) / 90));
      entity.facing = -dir;
    },

    /**
     * Integrates a physical enemy body against gravity, friction, and exact
     * arena wall/floor boundaries (including high-velocity iron wall slams).
     */
    stepBody(body, dt, config, effects, callbacks) {
      const phys = config.physics;
      const arena = config.arena;
      const halfW = body.width * 0.5;
      const inKnockback = body.knockbackTimer > 0;

      // Finite-number safety guard so entities can never vanish or freeze on NaN
      if (!Number.isFinite(body.vx)) body.vx = 0;
      if (!Number.isFinite(body.vy)) body.vy = 0;
      if (!Number.isFinite(body.x)) body.x = arena.left + arena.width * 0.5;
      if (!Number.isFinite(body.y)) body.y = arena.groundY;

      if (body.wallSlamCooldown > 0) {
        body.wallSlamCooldown = Math.max(0, body.wallSlamCooldown - dt);
      }

      // Clamp max speed to prevent single-frame wall tunneling
      const maxVx = phys.maxKnockbackSpeed || 1120;
      body.vx = clamp(body.vx, -maxVx, maxVx);

      // Horizontal damping (lower friction during hitstun so enemies skid;
      // voluntary patrol/chase/attack movement preserves AI velocity cleanly).
      if (body.grounded) {
        const aiDriving =
          !inKnockback &&
          (body.state === "patrol" ||
            body.state === "chase" ||
            body.state === "evade" ||
            body.state === "attack");
        if (!aiDriving) {
          const friction = inKnockback ? phys.hitstunFriction : phys.normalFriction;
          body.vx = moveToward(body.vx, 0, friction * dt);
        }
      } else {
        body.vx = moveToward(body.vx, 0, phys.airDrag * dt);
      }

      // Snap tiny residual jitter to exact zero
      if (Math.abs(body.vx) < (phys.velocityStopEpsilon || 6) && inKnockback) {
        body.vx = 0;
      }

      // Gravity
      body.vy = Math.min(phys.maxFallSpeed, body.vy + phys.gravity * dt);

      // Integrate position (remember prevY for swept one-way platform collision)
      const prevY = body.y;
      body.x += body.vx * dt;
      body.y += body.vy * dt;

      // Left / Right arena wall collision & iron bumper bounce
      const hitLeft = body.x - halfW < arena.left;
      const hitRight = body.x + halfW > arena.right;
      if (hitLeft || hitRight) {
        const impactSpeed = Math.abs(body.vx);
        const wallX = hitLeft ? arena.left : arena.right;
        const bounceDir = hitLeft ? 1 : -1;

        body.x = hitLeft ? arena.left + halfW : arena.right - halfW;

        const canSlam =
          inKnockback &&
          impactSpeed >= phys.wallBounceThreshold &&
          !(body.wallSlamCooldown > 0);

        if (canSlam) {
          body.wallSlamCooldown = phys.wallSlamCooldown || 0.24;
          body.vx = bounceDir * Math.max(120, impactSpeed * phys.wallRestitution);
          body.vy = Math.min(body.vy, -phys.wallBounceLift);
          body.grounded = false;
          body.floorBounces = 0;
          body.scaleX = 0.66;
          body.scaleY = 1.32;
          body.hitFlashTimer = 0.16;
          body.knockbackTimer = Math.max(body.knockbackTimer, 0.3);
          body.tumbleSpin = bounceDir * 8.5;

          const slamDmg = Math.round(
            phys.wallSlamDamage * Math.min(1.6, impactSpeed / 360)
          );
          if (effects) {
            effects.addHitstop(phys.hitstopWall);
            effects.addShake(Math.min(11, 5 + impactSpeed * 0.01));
            if (effects.addScreenFlash) effects.addScreenFlash("#f5b856", 0.16);
            if (effects.spawnImpactLines) {
              effects.spawnImpactLines(wallX, body.y - body.height * 0.5, 9, "#ffe596", 34);
            }
            if (effects.registerCombo) effects.registerCombo(1);
            effects.spawnRing(wallX, body.y - body.height * 0.5, {
              startR: 6,
              endR: 52,
              color: "#f5c267",
              lineWidth: 5,
              squashX: 0.45,
              squashY: 1.15,
              maxLife: 0.28,
            });
            effects.spawnBurst(wallX + bounceDir * 4, body.y - body.height * 0.5, 14, {
              color: "#ffe099",
              dirX: bounceDir,
              spread: 1.7,
              speedMin: 120,
              speedMax: 340,
              upBias: 60,
            });
            effects.spawnPopup(wallX + bounceDir * 48, body.y - body.height - 14, "WALL SLAM!", {
              color: "#ffb65c",
              size: 13,
            });
          }
          if (KK.audio) KK.audio.playWallSlam(impactSpeed);
          if (callbacks && callbacks.onWallSlam) {
            callbacks.onWallSlam(body, slamDmg, impactSpeed);
          }
        } else if (Math.sign(body.vx) !== bounceDir) {
          body.vx = 0;
        }
      }

      // Solid stone pillar obstacles (side slams + landing on pillar caps)
      const obstacles = config.obstacles || [];
      let obsRes = { hitSide: 0, impactSpeed: 0, obstacle: null, landedTop: false };
      if (KK.Collision && obstacles.length > 0) {
        obsRes = KK.Collision.resolveSolidObstacles(body, prevY, obstacles);
        if (obsRes.hitSide !== 0) {
          const bounceDir = obsRes.hitSide;
          if (
            inKnockback &&
            obsRes.impactSpeed >= phys.wallBounceThreshold &&
            !(body.wallSlamCooldown > 0)
          ) {
            body.wallSlamCooldown = phys.wallSlamCooldown || 0.24;
            body.vx = bounceDir * Math.max(120, obsRes.impactSpeed * phys.wallRestitution);
            body.vy = Math.min(body.vy, -phys.wallBounceLift * 0.85);
            body.grounded = false;
            body.hitFlashTimer = 0.16;
            body.tumbleSpin = bounceDir * 8.5;
            const slamDmg = Math.round(
              phys.wallSlamDamage * Math.min(1.5, obsRes.impactSpeed / 380)
            );
            if (effects) {
              effects.addHitstop(phys.hitstopWall);
              effects.addShake(Math.min(10, 4.5 + obsRes.impactSpeed * 0.01));
              effects.spawnRing(body.x - bounceDir * halfW, body.y - body.height * 0.5, {
                startR: 6,
                endR: 46,
                color: "#d49cff",
                lineWidth: 4.5,
                maxLife: 0.24,
              });
              effects.spawnPopup(body.x, body.y - body.height - 14, "PILLAR SLAM!", {
                color: "#d9a8ff",
                size: 13,
              });
            }
            if (KK.audio) KK.audio.playWallSlam(obsRes.impactSpeed);
            if (callbacks && callbacks.onWallSlam) {
              callbacks.onWallSlam(body, slamDmg, obsRes.impactSpeed);
            }
          } else {
            body.vx = 0;
          }
        }
      }

      // Ceiling bound
      if (body.y - body.height < arena.top) {
        body.y = arena.top + body.height;
        if (body.vy < 0) body.vy = 0;
      }

      // Elevated one-way stone platform landing check (swept, zero tunneling)
      const wasGrounded = body.grounded;
      const platforms = config.platforms || [];
      let landedPlatform = obsRes.landedTop ? obsRes.obstacle : null;
      if (!landedPlatform && KK.Collision && platforms.length > 0 && body.vy >= 0 && !body.ignorePlatforms) {
        landedPlatform = KK.Collision.resolveOneWayPlatforms(body, prevY, platforms, {
          footMargin: 6,
        });
      }

      // Floor collision & realistic capped tumble bounce (skip solid floor inside open chasm pits!)
      const hazards = callbacks && callbacks.hazards;
      const overPit = hazards && typeof hazards.isOverPit === "function"
        ? hazards.isOverPit(body.x)
        : false;

      if (landedPlatform) {
        body.currentPlatform = landedPlatform;
        const maxBounces = phys.maxFloorBounces || 2;
        const bounceCount = body.floorBounces || 0;
        if (!wasGrounded && body.vy > 260 && inKnockback && bounceCount < maxBounces) {
          body.vy = -body.vy * (phys.floorBounceRestitution || 0.3);
          body.vx *= phys.floorBounceFriction || 0.82;
          body.floorBounces = bounceCount + 1;
          body.grounded = false;
          body.scaleX = 1.22;
          body.scaleY = 0.8;
        } else {
          if (!wasGrounded && body.vy > 160) {
            body.scaleX = 1.16;
            body.scaleY = 0.85;
          }
          body.vy = 0;
          body.grounded = true;
          body.floorBounces = 0;
        }
      } else if (overPit && body.y >= arena.groundY) {
        body.grounded = false;
        body.currentPlatform = null;
      } else if (body.y >= arena.groundY && !overPit) {
        body.currentPlatform = null;
        body.y = arena.groundY;
        const maxBounces = phys.maxFloorBounces || 2;
        const bounceCount = body.floorBounces || 0;
        if (!wasGrounded && body.vy > 240 && inKnockback && bounceCount < maxBounces) {
          body.vy = -body.vy * (phys.floorBounceRestitution || 0.3);
          body.vx *= phys.floorBounceFriction || 0.82;
          body.floorBounces = bounceCount + 1;
          body.scaleX = 1.24;
          body.scaleY = 0.78;
          if (effects) {
            effects.spawnBurst(body.x, arena.groundY - 2, 6, {
              kind: "dust",
              color: "#bdb4a4",
              speedMin: 40,
              speedMax: 110,
              sizeMin: 3,
              sizeMax: 6,
              gravity: -40,
              maxLife: 0.34,
            });
          }
        } else {
          if (!wasGrounded && body.vy > 160) {
            body.scaleX = 1.18;
            body.scaleY = 0.84;
          }
          body.vy = 0;
          body.grounded = true;
          body.floorBounces = 0;
        }
      } else {
        body.grounded = false;
      }
    },

    /**
     * Checks the knight's active sword hitbox against all living enemies,
     * ensuring each enemy is struck at most once per swing ID.
     */
    resolveKnightAttack(knight, enemies, config, effects, callbacks) {
      const hitbox = knight.getAttackHitbox();
      if (!hitbox) return;

      const phys = config.physics;

      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];
        if (enemy.dead || enemy.dying || enemy.lastHitAttackId === hitbox.attackId) continue;

        if (rectsOverlap(hitbox, enemy.getBodyHitbox())) {
          enemy.lastHitAttackId = hitbox.attackId;

          const dirX = hitbox.facing;
          const dist = Math.abs(enemy.x - knight.x);
          const isSweetSpot =
            hitbox.mode !== "bash" && dist <= knight.spec.sweetSpotRange;
          const forceMult = isSweetSpot ? knight.spec.sweetSpotBonus : 1;
          const totalForce = hitbox.knockbackForce * forceMult;

          this.applyKnockback(enemy, dirX, totalForce, hitbox.liftForce);

          const isCharged = hitbox.isCharged;
          const isBash = hitbox.mode === "bash";
          enemy.takeDamage(hitbox.damage, isBash ? "bash" : "sword");

          const contactX = enemy.x - dirX * (enemy.width * 0.35);
          const contactY = enemy.y - enemy.height * 0.55;

          if (effects) {
            effects.addHitstop(
              isCharged || isSweetSpot ? phys.hitstopHeavy : phys.hitstopLight
            );
            effects.addShake(isCharged ? 10.5 : isBash ? 7.5 : isSweetSpot ? 8 : 5.5);
            if (effects.registerCombo) effects.registerCombo(1);

            const ringColor = isBash
              ? "#b8e6ff"
              : hitbox.mode === "launch"
                ? "#a3e4ff"
                : hitbox.mode === "low"
                  ? "#ffb05c"
                  : isCharged
                    ? "#fff0b3"
                    : "#f5c267";

            if (isCharged || isSweetSpot || isBash) {
              if (effects.addScreenFlash) effects.addScreenFlash(ringColor, isCharged ? 0.2 : 0.12);
              if (effects.spawnImpactLines) {
                effects.spawnImpactLines(contactX, contactY, isCharged ? 10 : 7, ringColor, isCharged ? 44 : 30);
              }
            }
            if (effects.spawnAfterimage && (isCharged || isBash)) {
              effects.spawnAfterimage(knight.x - dirX * 14, knight.y, dirX, ringColor);
            }

            effects.spawnRing(contactX, contactY, {
              startR: 6,
              endR: isCharged || isSweetSpot ? 68 : 44,
              color: ringColor,
              lineWidth: isCharged || isBash ? 6 : 4,
              maxLife: isCharged ? 0.28 : 0.2,
            });
            effects.spawnBurst(contactX, contactY, isCharged ? 18 : 11, {
              color: ringColor,
              dirX,
              spread: 1.5,
              speedMin: isCharged ? 150 : 100,
              speedMax: isCharged ? 390 : 280,
              upBias: hitbox.mode === "launch" ? 130 : 50,
            });

            let label = "PUSH!";
            if (isBash) {
              label = "SHIELD BASH!";
            } else if (hitbox.mode === "launch") {
              label = isCharged ? "MEGA LAUNCH!" : "LAUNCH!";
            } else if (hitbox.mode === "low") {
              label = isCharged ? "BATTERING DRIVE!" : "LOW DRIVE!";
            } else if (isCharged) {
              label = `HEAVY PUSH! x${(1 + hitbox.chargeRatio * 0.85).toFixed(1)}`;
            } else if (isSweetSpot) {
              label = "SWEET SPOT!";
            }

            effects.spawnPopup(enemy.x, enemy.y - enemy.height - 14, label, {
              color: ringColor,
              size: isCharged || isBash || isSweetSpot ? 14 : 12,
            });
          }
          if (KK.audio) KK.audio.playHit(isCharged || isBash, isSweetSpot);

          if (callbacks && callbacks.onHit) {
            callbacks.onHit(enemy, hitbox, isSweetSpot);
          }
        }
      }
    },

    /**
     * Resolves enemy-to-enemy mass-weighted momentum transfer (chain knockback)
     * plus multi-pass wall-safe horizontal separation so enemies never stack or
     * get pinned inside the arena boundary walls.
     */
    resolveEnemyCollisions(enemies, config, effects, callbacks) {
      const phys = config.physics;
      const arena = config.arena;
      const passes = phys.separationPasses || 3;

      for (let pass = 0; pass < passes; pass++) {
        for (let i = 0; i < enemies.length; i++) {
          const a = enemies[i];
          if (a.dead || a.dying) continue;

          for (let j = i + 1; j < enemies.length; j++) {
            const b = enemies[j];
            if (b.dead || b.dying) continue;

            const boxA = a.getBodyHitbox();
            const boxB = b.getBodyHitbox();
            if (!rectsOverlap(boxA, boxB)) continue;

            const dx = b.x - a.x;
            const dir = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
            const overlapX = (a.width + b.width) * 0.5 - Math.abs(dx);

            // Wall-aware separation: if one enemy is pinned against a boundary
            // wall, transfer 100% of the push to the other so nobody clips!
            if (overlapX > 0) {
              const aPinnedLeft = a.x - a.width * 0.5 <= arena.left + 0.5 && dir > 0;
              const aPinnedRight = a.x + a.width * 0.5 >= arena.right - 0.5 && dir < 0;
              const bPinnedLeft = b.x - b.width * 0.5 <= arena.left + 0.5 && dir < 0;
              const bPinnedRight = b.x + b.width * 0.5 >= arena.right - 0.5 && dir > 0;
              const aPinned = aPinnedLeft || aPinnedRight;
              const bPinned = bPinnedLeft || bPinnedRight;

              if (aPinned && !bPinned) {
                b.x += dir * overlapX;
              } else if (bPinned && !aPinned) {
                a.x -= dir * overlapX;
              } else {
                const push = overlapX * 0.5;
                a.x -= dir * push;
                b.x += dir * push;
              }

              clampToArenaX(a, arena);
              clampToArenaX(b, arena);
            }

            // Perform chain momentum transfer only on the first relaxation pass
            if (pass !== 0) continue;

            const aFlying =
              a.knockbackTimer > 0 && Math.abs(a.vx) >= phys.chainImpactThreshold;
            const bFlying =
              b.knockbackTimer > 0 && Math.abs(b.vx) >= phys.chainImpactThreshold;

            if (aFlying && !bFlying && Math.sign(a.vx) === dir) {
              const massRatio = a.mass / Math.max(0.4, b.mass);
              const transfer = Math.abs(a.vx) * phys.enemyBounceTransfer * a.mass;
              this.applyKnockback(b, dir, transfer, 185, { hitstun: 0.34 });
              // Light slamming heavy bounces back; heavy slamming light plows through!
              a.vx =
                massRatio < 0.85
                  ? -dir * Math.abs(a.vx) * 0.28
                  : a.vx * clamp(0.32 + massRatio * 0.25, 0.35, 0.72);
              b.takeDamage(phys.chainDamage, "chain");
              this._triggerChainFx((a.x + b.x) * 0.5, b.y - b.height * 0.55, dir, effects);
              if (callbacks && callbacks.onChain) callbacks.onChain(a, b);
            } else if (bFlying && !aFlying && Math.sign(b.vx) === -dir) {
              const massRatio = b.mass / Math.max(0.4, a.mass);
              const transfer = Math.abs(b.vx) * phys.enemyBounceTransfer * b.mass;
              this.applyKnockback(a, -dir, transfer, 185, { hitstun: 0.34 });
              b.vx =
                massRatio < 0.85
                  ? dir * Math.abs(b.vx) * 0.28
                  : b.vx * clamp(0.32 + massRatio * 0.25, 0.35, 0.72);
              a.takeDamage(phys.chainDamage, "chain");
              this._triggerChainFx((a.x + b.x) * 0.5, a.y - a.height * 0.55, -dir, effects);
              if (callbacks && callbacks.onChain) callbacks.onChain(b, a);
            }
          }
        }
      }

      // Final containment guarantee for every active enemy body
      for (let i = 0; i < enemies.length; i++) {
        if (!enemies[i].dead) {
          clampToArenaX(enemies[i], arena);
        }
      }
    },

    _triggerChainFx(x, y, dirX, effects) {
      if (!effects) return;
      effects.addShake(5);
      if (effects.registerCombo) effects.registerCombo(1);
      if (KK.audio) KK.audio.playChain();
      effects.spawnRing(x, y, {
        startR: 4,
        endR: 38,
        color: "#ffd98a",
        lineWidth: 3.5,
        maxLife: 0.2,
      });
      effects.spawnBurst(x, y, 8, {
        color: "#ffe49e",
        dirX,
        spread: 2.2,
        speedMin: 80,
        speedMax: 220,
      });
      effects.spawnPopup(x, y - 34, "CHAIN!", { color: "#ffe49e", size: 12 });
    },

    /**
     * Resolves active enemy melee attacks against the knight, honoring Shield Guard
     * blocks (counter-pushing attackers) and knight invulnerability frames.
     */
    resolveEnemyAttacks(enemies, knight, config, effects, callbacks) {
      if (knight.dead) return;
      const phys = config.physics;
      const knightBox = knight.getBodyHitbox();

      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];
        if (enemy.dead || enemy.dying || enemy.attackHitApplied) continue;
        const atkBox = enemy.getAttackHitbox();
        if (!atkBox) continue;

        if (!rectsOverlap(atkBox, knightBox)) continue;
        enemy.attackHitApplied = true;

        const dirFromKnight = enemy.x >= knight.x ? 1 : -1;

        if (knight.guarding) {
          this.applyKnockback(enemy, dirFromKnight, phys.guardCounterKnockback * 1.15, 190, {
            hitstun: 0.36,
          });
          knight.vx = -dirFromKnight * 90;
          if (effects) {
            effects.addHitstop(0.04);
            effects.addShake(4.8);
            const sx = knight.x + knight.facing * 20;
            const sy = knight.y - 34;
            effects.spawnRing(sx, sy, {
              startR: 6,
              endR: 42,
              color: "#c8e6ff",
              lineWidth: 4.5,
              maxLife: 0.2,
            });
            effects.spawnBurst(sx, sy, 11, {
              color: "#ffe4a0",
              dirX: dirFromKnight,
              spread: 1.6,
              speedMin: 100,
              speedMax: 240,
            });
            effects.spawnPopup(sx, sy - 28, "BLOCKED!", { color: "#c8e6ff", size: 12 });
          }
          if (KK.audio) KK.audio.playGuardBlock();
          if (callbacks && callbacks.onGuardBlock) {
            callbacks.onGuardBlock(enemy);
          }
        } else if (knight.takeDamage(atkBox.damage, atkBox.facing)) {
          if (effects) {
            effects.addHitstop(0.045);
            effects.addShake(7);
            if (effects.addScreenFlash) effects.addScreenFlash("#ff4f3f", 0.24);
            effects.spawnRing(knight.x, knight.y - 34, {
              startR: 6,
              endR: 44,
              color: "#ff7e6b",
              lineWidth: 4,
              maxLife: 0.2,
            });
            effects.spawnBurst(knight.x, knight.y - 34, 10, {
              color: "#ff9a85",
              dirX: atkBox.facing,
              spread: 1.7,
              speedMin: 90,
              speedMax: 230,
            });
            effects.spawnPopup(knight.x, knight.y - knight.height - 14, `-${atkBox.damage}`, {
              color: "#ff8c7a",
              size: 14,
            });
          }
          if (KK.audio) KK.audio.playHurt();
          if (callbacks && callbacks.onKnightHit) {
            callbacks.onKnightHit(enemy, atkBox.damage);
          }
        }
      }
    },

    /**
     * Resolves enemy contact against the knight (deflecting & pushing enemies
     * back when the knight holds Shield Guard with K/Shift).
     */
    resolveEnemyVsKnight(knight, enemies, config, effects, callbacks) {
      if (knight.dead) return;
      const phys = config.physics;
      const knightBox = knight.getBodyHitbox();

      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];
        if (enemy.dead || enemy.dying || enemy.knockbackTimer > 0) continue;

        if (!rectsOverlap(knightBox, enemy.getBodyHitbox())) continue;

        const dirFromKnight = enemy.x >= knight.x ? 1 : -1;

        if (knight.guarding) {
          this.applyKnockback(enemy, dirFromKnight, phys.guardCounterKnockback, 160, {
            hitstun: 0.32,
          });
          knight.vx = -dirFromKnight * 95;
          if (effects) {
            effects.addHitstop(0.036);
            effects.addShake(4.2);
            const sx = knight.x + knight.facing * 20;
            const sy = knight.y - 34;
            effects.spawnRing(sx, sy, {
              startR: 6,
              endR: 36,
              color: "#fff0b3",
              lineWidth: 4,
              maxLife: 0.18,
            });
            effects.spawnBurst(sx, sy, 9, {
              color: "#ffe296",
              dirX: dirFromKnight,
              spread: 1.6,
              speedMin: 90,
              speedMax: 220,
            });
            effects.spawnPopup(sx, sy - 28, "BLOCKED!", { color: "#c8e0ff", size: 12 });
          }
          if (callbacks && callbacks.onGuardBlock) {
            callbacks.onGuardBlock(enemy);
          }
        } else {
          // Wall-safe separation so neither knight nor enemy gets pushed into a wall
          const arena = config.arena;
          const overlapX = (knight.width + enemy.width) * 0.5 - Math.abs(enemy.x - knight.x);
          if (overlapX > 0) {
            const ePinned =
              (enemy.x - enemy.width * 0.5 <= arena.left + 0.5 && dirFromKnight < 0) ||
              (enemy.x + enemy.width * 0.5 >= arena.right - 0.5 && dirFromKnight > 0);
            if (ePinned) {
              knight.x -= dirFromKnight * overlapX;
            } else {
              enemy.x += dirFromKnight * overlapX * 0.65;
              knight.x -= dirFromKnight * overlapX * 0.35;
            }
            clampToArenaX(enemy, arena);
            clampToArenaX(knight, arena);
          }
        }
      }
    },
  };

  KK.Physics = Physics;
})(window);
