(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});
  const CONFIG = KK.CONFIG;

  function bootstrap() {
    const canvasEl = document.getElementById("game-canvas");
    const statusEl = document.getElementById("meta-status");
    const phaseEl = document.getElementById("hud-phase");
    const stateEl = document.getElementById("hud-state");
    const hpFillEl = document.getElementById("hud-hp-fill");
    const hpTextEl = document.getElementById("hud-hp-text");

    const keyEls = {
      left: document.getElementById("key-left"),
      right: document.getElementById("key-right"),
      jump: document.getElementById("key-jump"),
      down: document.getElementById("key-down"),
      attack: document.getElementById("key-attack"),
      guard: document.getElementById("key-guard"),
      spawn: document.getElementById("key-spawn"),
      reset: document.getElementById("key-reset"),
      hitbox: document.getElementById("key-hitbox"),
      mute: document.getElementById("key-mute"),
    };

    const gameCanvas = new KK.GameCanvas(canvasEl, CONFIG);
    const input = new KK.InputManager(canvasEl);
    const effects = new KK.EffectsManager();
    const scene = new KK.ArenaScene(CONFIG);
    const hazards = new KK.HazardSystem(CONFIG);

    // Spawn the Knight safely on the wide central moonlit deck.
    const spawnX = 450;
    const knight = new KK.Knight(CONFIG, spawnX, CONFIG.arena.groundY);

    let enemies = [];
    let respawnTimer = 0;
    const stats = {
      hits: 0,
      wallSlams: 0,
      hazardKills: 0,
      defeated: 0,
    };

    function spawnInitialEnemies() {
      // Positioned cleanly on solid stone deck, right beside spike beds & pits
      enemies = [
        new KK.Enemy("brute", CONFIG, 365, CONFIG.arena.groundY),
        new KK.Enemy("goblin", CONFIG, 535, CONFIG.arena.groundY),
        new KK.Enemy("skeleton", CONFIG, 590, CONFIG.arena.groundY),
      ];
      respawnTimer = 0;
    }

    function spawnRandomEnemy(preferSide) {
      if (enemies.length >= 6) return;
      const types = KK.ENEMY_TYPES;
      const type = types[Math.floor(Math.random() * types.length)];
      const side =
        preferSide || (knight.x > CONFIG.arena.left + CONFIG.arena.width * 0.5 ? "left" : "right");
      const x = hazards.getSafeSpawnX(side);
      const enemy = new KK.Enemy(type, CONFIG, x, CONFIG.arena.groundY);
      effects.spawnRing(x, CONFIG.arena.groundY - 26, {
        startR: 6,
        endR: 46,
        color: "#e0a344",
        lineWidth: 3.5,
        maxLife: 0.28,
      });
      enemies.push(enemy);
    }

    function resetArena() {
      knight.reset(spawnX, CONFIG.arena.groundY);
      effects.reset();
      stats.hits = 0;
      stats.wallSlams = 0;
      stats.hazardKills = 0;
      stats.defeated = 0;
      spawnInitialEnemies();
    }

    spawnInitialEnemies();

    // Unlock Web Audio cleanly on the first keyboard or pointer gesture
    const unlockAudio = () => {
      if (KK.audio) KK.audio.unlock();
    };
    window.addEventListener("keydown", unlockAudio, { once: true });
    canvasEl.addEventListener("pointerdown", unlockAudio, { once: true });

    // Pointer support: hold to charge knockback, release to slash!
    canvasEl.addEventListener("pointerdown", (event) => {
      if (event.button === 0) {
        const pt = gameCanvas.toLogicalPoint(event.clientX, event.clientY);
        if (Math.abs(pt.x - knight.x) > 8) {
          knight.facing = pt.x >= knight.x ? 1 : -1;
        }
        knight.pointerAttackHeld = true;
        knight.triggerAttack();
      }
    });
    window.addEventListener("pointerup", () => {
      knight.pointerAttackHeld = false;
    });
    window.addEventListener("pointercancel", () => {
      knight.pointerAttackHeld = false;
    });

    function syncKeyIndicators(activeInput, activeKnight) {
      if (keyEls.left) keyEls.left.classList.toggle("is-active", activeInput.isLeftDown());
      if (keyEls.right) keyEls.right.classList.toggle("is-active", activeInput.isRightDown());
      if (keyEls.jump) keyEls.jump.classList.toggle("is-active", activeInput.isJumpDown());
      if (keyEls.down) keyEls.down.classList.toggle("is-active", activeInput.isFastFallDown());
      if (keyEls.attack) {
        keyEls.attack.classList.toggle("is-active", activeKnight.attackPhase !== "none");
      }
      if (keyEls.guard) keyEls.guard.classList.toggle("is-active", activeInput.isGuardDown());
      if (keyEls.spawn) keyEls.spawn.classList.toggle("is-active", activeInput.isDown("KeyE"));
      if (keyEls.reset) keyEls.reset.classList.toggle("is-active", activeInput.isDown("KeyR"));
      if (keyEls.hitbox) keyEls.hitbox.classList.toggle("is-active", game.debugColliders);
      if (keyEls.mute && KK.audio) keyEls.mute.classList.toggle("is-active", KK.audio.muted);
    }

    const game = {
      config: CONFIG,
      arena: CONFIG.arena,
      canvas: gameCanvas,
      input,
      scene,
      hazards,
      knight,
      effects,
      stats,
      debugColliders: false,
      get enemies() {
        return enemies;
      },
      state: {
        phase: "title",
        time: 0,
        titleAlpha: 1,
      },
      update(dt, elapsed) {
        this.state.time = elapsed;
        this.scene.update(dt, elapsed);
        this.hazards.update(dt);
        this.effects.update(dt);

        if (this.input.wasPressed("KeyR")) {
          resetArena();
        }
        if (this.input.wasPressed("KeyE")) {
          spawnRandomEnemy();
        }
        if (this.input.wasPressed("KeyH")) {
          this.debugColliders = !this.debugColliders;
        }
        if (this.input.wasPressed("KeyM") && KK.audio) {
          KK.audio.unlock();
          KK.audio.toggleMute();
        }

        // Freeze entity simulation briefly during hitstop for punchy impact feel
        if (!this.effects.isFrozen()) {
          if (!this.knight.dead) {
            this.knight.update(dt, this.input, this.hazards);

            // Resolve controlled knockback sword attack against nearby enemies
            KK.Physics.resolveKnightAttack(
              this.knight,
              enemies,
              CONFIG,
              this.effects,
              {
                onHit: () => {
                  stats.hits += 1;
                },
              }
            );
          }

          // Update enemies & wall-slam physics (with hazard pit & avoidance awareness)
          for (let i = 0; i < enemies.length; i++) {
            enemies[i].update(dt, this.knight, this.effects, {
              hazards: this.hazards,
              onWallSlam: () => {
                stats.wallSlams += 1;
              },
            });
          }

          // Enemy-to-enemy knockback chain bowling
          KK.Physics.resolveEnemyCollisions(enemies, CONFIG, this.effects);

          // Check environmental hazards (spikes & ember pits)
          this.hazards.resolveEnemyHazards(enemies, this.effects, {
            onHazardKill: () => {
              stats.hazardKills += 1;
            },
          });
          this.hazards.resolveKnightHazards(this.knight, this.effects);

          // Enemy melee weapon attacks vs knight (blockable with K/Shift!)
          KK.Physics.resolveEnemyAttacks(enemies, this.knight, CONFIG, this.effects);

          // Enemy contact & knight shield block counter-push
          KK.Physics.resolveEnemyVsKnight(
            this.knight,
            enemies,
            CONFIG,
            this.effects
          );

          // Clean up defeated enemies with shatter debris
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (e.dead) {
              stats.defeated += 1;
              if (KK.audio) KK.audio.playEnemyKO();
              this.effects.spawnBurst(e.x, Math.min(e.y, CONFIG.arena.groundY) - e.height * 0.5, 16, {
                kind: "debris",
                color: e.spec.debrisColor,
                spread: Math.PI * 2,
                speedMin: 110,
                speedMax: 310,
                sizeMin: 4,
                sizeMax: 8,
                upBias: 110,
                maxLife: 0.55,
              });
              enemies.splice(i, 1);
            }
          }

          // Keep the arena lively by replenishing enemies on safe stone deck
          if (enemies.length < 3) {
            respawnTimer += dt;
            if (respawnTimer >= 1.45) {
              respawnTimer = 0;
              spawnRandomEnemy();
            }
          } else {
            respawnTimer = 0;
          }
        }

        // Smoothly fade the sky title crest once the player starts moving/fighting.
        if (this.knight.hasInteracted && this.state.phase === "title") {
          this.state.phase = "playing";
        }
        const targetAlpha = this.state.phase === "title" ? 1 : 0;
        this.state.titleAlpha += (targetAlpha - this.state.titleAlpha) * Math.min(1, dt * 4.5);

        if (hpFillEl) {
          const pct = Math.max(0, Math.min(100, (this.knight.hp / this.knight.maxHp) * 100));
          hpFillEl.style.width = `${pct.toFixed(1)}%`;
        }
        if (hpTextEl) {
          hpTextEl.textContent = `${this.knight.hp}`;
        }
        if (phaseEl) {
          if (this.knight.dead) {
            phaseEl.textContent = "Fallen! Press R";
          } else if (this.knight.attackPhase === "charge" && this.knight.chargeTime > 0.08) {
            const prof = this.knight.getKnockbackProfile();
            phaseEl.textContent = `Aim: ${prof.label} · ${Math.round(this.knight.chargeRatio * 100)}%`;
          } else if (stats.hits > 0 || stats.wallSlams > 0 || stats.hazardKills > 0) {
            phaseEl.textContent = `KO: ${stats.defeated} · Hazard: ${stats.hazardKills} · Slam: ${stats.wallSlams}`;
          } else {
            phaseEl.textContent = "Push Enemies into Spikes & Pits!";
          }
        }
        if (stateEl) {
          stateEl.textContent = this.knight.dead ? "Fallen" : this.knight.getStateLabel();
        }
        syncKeyIndicators(this.input, this.knight);

        this.input.endFrame();
      },
      render(_alpha, elapsed, fps) {
        const ctx = this.canvas.ctx;
        this.canvas.clear(CONFIG.colors.skyTop);

        ctx.save();
        if (this.effects.shakeMagnitude > 0.2) {
          ctx.translate(this.effects.shakeX, this.effects.shakeY);
        }

        this.scene.render(ctx, elapsed, {
          titleAlpha: this.state.titleAlpha,
          showTitleCrest: this.state.titleAlpha > 0.02,
          fps,
        });

        // Draw recessed ember pits & forged-iron spike beds over the cut deck
        this.hazards.render(ctx, elapsed);

        for (let i = 0; i < enemies.length; i++) {
          enemies[i].render(ctx);
        }

        this.knight.render(ctx, enemies);
        this.effects.render(ctx);

        if (this.debugColliders && KK.Collision) {
          KK.Collision.renderDebugOverlay(ctx, this);
        }

        ctx.restore();

        // Screen-space impact edge flashes & combo counter badge
        if (this.effects.renderScreenFeedback) {
          this.effects.renderScreenFeedback(ctx, CONFIG);
        }

        if (this.knight.dead) {
          const cx = CONFIG.arena.left + CONFIG.arena.width * 0.5;
          const cy = CONFIG.arena.top + CONFIG.arena.height * 0.44;
          ctx.save();
          ctx.fillStyle = "rgba(12, 10, 18, 0.72)";
          ctx.fillRect(cx - 170, cy - 38, 340, 76);
          ctx.strokeStyle = "rgba(224, 163, 68, 0.72)";
          ctx.lineWidth = 2;
          ctx.strokeRect(cx - 170, cy - 38, 340, 76);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.font = '700 28px "Palatino Linotype", Georgia, serif';
          ctx.fillStyle = "#ff9a85";
          ctx.fillText("KNIGHT FALLEN", cx, cy - 8);
          ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
          ctx.fillStyle = "#f7ebd0";
          ctx.fillText("PRESS R TO RESET ARENA", cx, cy + 20);
          ctx.restore();
        }
      },
    };

    const loop = new KK.GameLoop({
      fixedStep: CONFIG.fixedStep,
      maxFrameDelta: CONFIG.maxFrameDelta,
      onUpdate: (dt, elapsed) => game.update(dt, elapsed),
      onRender: (alpha, elapsed, fps) => game.render(alpha, elapsed, fps),
    });

    game.loop = loop;
    KK.instance = game;

    if (statusEl) {
      statusEl.textContent = "Phase 11 · Combat Feedback";
    }

    loop.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
