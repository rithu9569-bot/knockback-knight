(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});
  const CONFIG = KK.CONFIG;

  function bootstrap() {
    const canvasEl = document.getElementById("game-canvas");
    const statusEl = document.getElementById("meta-status");
    const phaseEl = document.getElementById("hud-phase");
    const stateEl = document.getElementById("hud-state");
    const hpPlaqueEl = document.getElementById("hud-hp-plaque");
    const hpFillEl = document.getElementById("hud-hp-fill");
    const hpDrainEl = document.getElementById("hud-hp-drain");
    const hpTextEl = document.getElementById("hud-hp-text");
    const scorePlaqueEl = document.getElementById("hud-score-plaque");
    const scoreEl = document.getElementById("hud-score");
    const bestEl = document.getElementById("hud-best");

    const keyEls = {
      left: document.getElementById("key-left"),
      right: document.getElementById("key-right"),
      jump: document.getElementById("key-jump"),
      down: document.getElementById("key-down"),
      attack: document.getElementById("key-attack"),
      guard: document.getElementById("key-guard"),
      spawn: document.getElementById("key-spawn"),
      hitbox: document.getElementById("key-hitbox"),
      mute: document.getElementById("key-mute"),
      reset: document.getElementById("key-reset"),
    };

    const gameCanvas = new KK.GameCanvas(canvasEl, CONFIG);
    const input = new KK.InputManager(canvasEl);
    const effects = new KK.EffectsManager();
    const scene = new KK.ArenaScene(CONFIG);
    const hazards = new KK.HazardSystem(CONFIG);
    const score = new KK.ScoreManager(CONFIG);

    // Spawn the Knight safely on the wide central moonlit deck.
    const spawnX = 450;
    const knight = new KK.Knight(CONFIG, spawnX, CONFIG.arena.groundY);

    let enemies = [];
    let respawnTimer = 0;
    let defeatHandled = false;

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
      score.reset();
      defeatHandled = false;
      spawnInitialEnemies();
    }

    spawnInitialEnemies();

    // Unlock Web Audio cleanly on the first keyboard or pointer gesture
    const unlockAudio = () => {
      if (KK.audio) KK.audio.unlock();
    };
    window.addEventListener("keydown", unlockAudio, { once: true });
    canvasEl.addEventListener("pointerdown", unlockAudio, { once: true });

    // Pointer support: click to restart when fallen, or hold-to-charge knockback
    canvasEl.addEventListener("pointerdown", (event) => {
      if (event.button === 0) {
        if (knight.dead && knight.deathTimer > 0.45) {
          resetArena();
          return;
        }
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
      if (keyEls.hitbox) keyEls.hitbox.classList.toggle("is-active", game.debugColliders);
      if (keyEls.mute && KK.audio) keyEls.mute.classList.toggle("is-active", KK.audio.muted);
      if (keyEls.reset) keyEls.reset.classList.toggle("is-active", activeInput.isDown("KeyR"));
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
      score,
      get stats() {
        return score.stats;
      },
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
        this.score.update(dt);

        if (this.input.wasPressed("KeyR")) {
          resetArena();
        }
        if (this.input.wasPressed("KeyE") && !this.knight.dead) {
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
                onHit: (enemy, _hitbox, isSweetSpot) => {
                  this.score.recordHit(enemy, isSweetSpot, this.effects);
                },
              }
            );
          } else {
            this.knight.deathTimer += dt;
            this.knight.displayHp += (0 - this.knight.displayHp) * Math.min(1, dt * 8);
            if (!defeatHandled) {
              defeatHandled = true;
              this.effects.addShake(13);
              this.effects.addScreenFlash("#ff4238", 0.36);
              this.effects.spawnBurst(this.knight.x, this.knight.y - 30, 22, {
                kind: "debris",
                color: "#c8d2e6",
                spread: Math.PI * 2,
                speedMin: 110,
                speedMax: 320,
                sizeMin: 3,
                sizeMax: 6.5,
                upBias: 130,
                maxLife: 0.65,
              });
              if (KK.audio) KK.audio.playDefeat();
            }
          }

          // Update enemies & wall-slam physics (with hazard pit & avoidance awareness)
          for (let i = 0; i < enemies.length; i++) {
            enemies[i].update(dt, this.knight, this.effects, {
              hazards: this.hazards,
              onWallSlam: (enemy) => {
                this.score.recordWallSlam(enemy, this.effects);
              },
            });
          }

          // Enemy-to-enemy knockback chain bowling
          KK.Physics.resolveEnemyCollisions(enemies, CONFIG, this.effects, {
            onChain: (_attacker, victim) => {
              this.score.recordChain(victim, this.effects);
            },
          });

          // Check environmental hazards (spikes & ember pits)
          this.hazards.resolveEnemyHazards(enemies, this.effects, {
            onHazardKill: (enemy, cause) => {
              if (!enemy.scored) {
                enemy.scored = true;
                this.score.recordEnemyDefeat(enemy, cause, this.effects, this.knight);
              }
            },
          });
          this.hazards.resolveKnightHazards(this.knight, this.effects);

          // Enemy melee weapon attacks vs knight (blockable with K/Shift!)
          KK.Physics.resolveEnemyAttacks(enemies, this.knight, CONFIG, this.effects, {
            onGuardBlock: (enemy) => {
              this.score.recordGuardBlock(enemy, this.effects);
            },
          });

          // Enemy contact & knight shield block counter-push
          KK.Physics.resolveEnemyVsKnight(
            this.knight,
            enemies,
            CONFIG,
            this.effects,
            {
              onGuardBlock: (enemy) => {
                this.score.recordGuardBlock(enemy, this.effects);
              },
            }
          );

          // Clean up defeated enemies with shatter debris & score non-hazard KOs
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (e.dead) {
              if (!e.scored) {
                e.scored = true;
                this.score.recordEnemyDefeat(
                  e,
                  e.defeatCause || "sword",
                  this.effects,
                  this.knight
                );
              }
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
          if (!this.knight.dead && enemies.length < 3) {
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

        // Sync Knight HP bar (with trailing damage drain & low-HP alert)
        const hpPct = Math.max(0, Math.min(100, (this.knight.hp / this.knight.maxHp) * 100));
        const drainPct = Math.max(
          hpPct,
          Math.min(100, (this.knight.displayHp / this.knight.maxHp) * 100)
        );
        if (hpFillEl) hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
        if (hpDrainEl) hpDrainEl.style.width = `${drainPct.toFixed(1)}%`;
        if (hpTextEl) hpTextEl.textContent = `${this.knight.hp}/${this.knight.maxHp}`;
        if (hpPlaqueEl) {
          hpPlaqueEl.classList.toggle("is-low-hp", !this.knight.dead && this.knight.hp <= 30);
        }

        // Sync Score & Best plaque
        if (scoreEl) scoreEl.textContent = `${this.score.score}`;
        if (bestEl) bestEl.textContent = `${this.score.bestScore}`;
        if (scorePlaqueEl) {
          scorePlaqueEl.classList.toggle("is-pop", this.score.popPulse > 0.25);
        }

        // Sync center/right status plaques
        if (phaseEl) {
          if (this.knight.dead) {
            phaseEl.textContent = "Fallen! Press R";
          } else if (this.knight.attackPhase === "charge" && this.knight.chargeTime > 0.08) {
            const prof = this.knight.getKnockbackProfile();
            phaseEl.textContent = `Aim: ${prof.label} · ${Math.round(this.knight.chargeRatio * 100)}%`;
          } else if (this.score.stats.hazardKills > 0) {
            phaseEl.textContent = `Hazard KOs: ${this.score.stats.hazardKills} · Total KO: ${this.score.stats.defeated}`;
          } else {
            phaseEl.textContent = "Push Enemies into Hazards!";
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
          this._renderDefeatOverlay(ctx);
        }
      },
      _renderDefeatOverlay(ctx) {
        const cx = CONFIG.arena.left + CONFIG.arena.width * 0.5;
        const cy = CONFIG.arena.top + CONFIG.arena.height * 0.44;
        const s = this.score.stats;

        ctx.save();
        ctx.fillStyle = "rgba(10, 9, 16, 0.84)";
        ctx.fillRect(cx - 200, cy - 82, 400, 166);
        ctx.strokeStyle = "rgba(224, 163, 68, 0.78)";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 200, cy - 82, 400, 166);

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '700 30px "Palatino Linotype", Georgia, serif';
        ctx.fillStyle = "#ff9a85";
        ctx.fillText("KNIGHT FALLEN", cx, cy - 52);

        ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#ffe38f";
        ctx.fillText(`SCORE: ${this.score.score}`, cx, cy - 18);

        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = this.score.newBest ? "#80f59b" : "#b8bfd4";
        const bestLabel = this.score.newBest
          ? `NEW BEST! (${this.score.bestScore})`
          : `BEST: ${this.score.bestScore}`;
        ctx.fillText(bestLabel, cx, cy + 4);

        ctx.fillStyle = "#efe5ce";
        ctx.fillText(
          `KOs: ${s.defeated}  ·  HAZARD KOs: ${s.hazardKills}  ·  SLAMS: ${s.wallSlams}`,
          cx,
          cy + 30
        );

        ctx.fillStyle = "#e0a344";
        ctx.fillText("PRESS R OR CLICK TO PLAY AGAIN", cx, cy + 58);
        ctx.restore();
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
      statusEl.textContent = "Phase 13 · Health & Score";
    }

    loop.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
