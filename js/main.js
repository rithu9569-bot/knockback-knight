(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});
  const CONFIG = KK.CONFIG;

  function bootstrap() {
    const canvasEl = document.getElementById("game-canvas");
    const statusEl = document.getElementById("meta-status");
    const stateEl = document.getElementById("hud-state");
    const hpPlaqueEl = document.getElementById("hud-hp-plaque");
    const hpFillEl = document.getElementById("hud-hp-fill");
    const hpDrainEl = document.getElementById("hud-hp-drain");
    const hpTextEl = document.getElementById("hud-hp-text");
    const scorePlaqueEl = document.getElementById("hud-score-plaque");
    const scoreEl = document.getElementById("hud-score");
    const bestEl = document.getElementById("hud-best");
    const timerPlaqueEl = document.getElementById("hud-timer-plaque");
    const levelEl = document.getElementById("hud-level");
    const timerEl = document.getElementById("hud-timer");
    const remainingEl = document.getElementById("hud-remaining");
    const hudTopEl = document.getElementById("hud-top");

    // Main Menu & modal controls
    const mainMenuEl = document.getElementById("main-menu");
    const menuBestScoreEl = document.getElementById("menu-best-score");
    const modalInstructionsEl = document.getElementById("modal-instructions");
    const modalAboutEl = document.getElementById("modal-about");
    const btnPlay = document.getElementById("btn-play");
    const btnInstructions = document.getElementById("btn-instructions");
    const btnAbout = document.getElementById("btn-about");
    const btnInstructionsBack = document.getElementById("btn-instructions-back");
    const btnAboutBack = document.getElementById("btn-about-back");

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
      menu: document.getElementById("key-menu"),
      reset: document.getElementById("key-reset"),
    };

    const gameCanvas = new KK.GameCanvas(canvasEl, CONFIG);
    const input = new KK.InputManager(canvasEl);
    const effects = new KK.EffectsManager();
    const scene = new KK.ArenaScene(CONFIG);
    const hazards = new KK.HazardSystem(CONFIG);
    const score = new KK.ScoreManager(CONFIG);
    const timer = new KK.LevelTimer(CONFIG);
    const tutorial = new KK.TutorialManager(CONFIG);

    // Spawn the Knight safely on the wide central moonlit deck.
    const spawnX = 450;
    const knight = new KK.Knight(CONFIG, spawnX, CONFIG.arena.groundY);

    let enemies = [];
    let respawnTimer = 0;
    let defeatHandled = false;
    let levelKills = 0;
    let levelTarget = timer.getTargetKillsForLevel(1);
    let lastTimeBonus = 0;
    let lastClearBonus = 0;
    let level1BossSpawned = false;

    function spawnEnemyOfType(type, xPos, announceText) {
      if (enemies.length >= 6) return null;
      const x = xPos !== undefined ? xPos : hazards.getSafeSpawnX();
      const enemy = new KK.Enemy(type, CONFIG, x, CONFIG.arena.groundY);
      effects.spawnRing(x, CONFIG.arena.groundY - 28, {
        startR: 6,
        endR: 52,
        color: type === "brute" ? "#ff8559" : "#e0a344",
        lineWidth: 4,
        maxLife: 0.32,
      });
      if (announceText) {
        effects.spawnPopup(x, CONFIG.arena.groundY - enemy.height - 24, announceText, {
          color: type === "brute" ? "#ff9e75" : "#f7d58b",
          size: 13,
          maxLife: 1.0,
        });
      }
      enemies.push(enemy);
      return enemy;
    }

    function getArenaSpec(levelNum) {
      const arenas = CONFIG.arenas || {};
      if (arenas[levelNum]) return arenas[levelNum];
      // Level 3+ alternates between Level 2 Obsidian Crypt & Level 1 High Battlement
      return levelNum % 2 === 0 ? arenas[2] : arenas[1];
    }

    function applyArenaLayout(levelNum) {
      const spec = getArenaSpec(levelNum);
      if (!spec) return null;

      // Mutate active mutable arrays/refs on CONFIG for Physics, Collision & Scene
      CONFIG.platforms = spec.platforms;
      CONFIG.obstacles = spec.obstacles || [];
      CONFIG.hazards = Object.assign({}, CONFIG.hazards, {
        pits: spec.pits,
        spikes: spec.spikes,
        pendulums: spec.pendulums || [],
      });

      scene.setTheme(spec.theme);
      hazards.configure(CONFIG.hazards, spec.safeSpawns);
      return spec;
    }

    function spawnInitialEnemies(levelNum) {
      const spec = getArenaSpec(levelNum);
      if (spec && spec.initialEnemies) {
        enemies = spec.initialEnemies.map(
          (item) => new KK.Enemy(item.type, CONFIG, item.x, item.y)
        );
      } else {
        enemies = [
          new KK.Enemy("brute", CONFIG, 365, CONFIG.arena.groundY),
          new KK.Enemy("goblin", CONFIG, 535, CONFIG.arena.groundY),
          new KK.Enemy("skeleton", CONFIG, 590, CONFIG.arena.groundY),
        ];
      }
      respawnTimer = 0;
    }

    function pickProgressiveEnemyType(levelNum) {
      if (levelNum === 1) {
        // Level 1 progressively introduces Goblin -> Skeleton -> Iron Brute
        if (tutorial.stepIndex <= 1) return "goblin";
        if (tutorial.stepIndex === 2) return Math.random() < 0.6 ? "skeleton" : "goblin";
        return Math.random() < 0.45 ? "brute" : Math.random() < 0.65 ? "skeleton" : "goblin";
      }
      const r = Math.random();
      const bruteChance = Math.min(0.45, 0.22 + (levelNum - 2) * 0.06);
      if (r < bruteChance) return "brute";
      if (r < bruteChance + 0.4) return "skeleton";
      return "goblin";
    }

    function spawnRandomEnemy(preferSide) {
      const maxActive = Math.min(6, 3 + Math.floor((timer.level - 1) / 2));
      if (enemies.length >= maxActive) return;
      const type = pickProgressiveEnemyType(timer.level);
      const side =
        preferSide || (knight.x > CONFIG.arena.left + CONFIG.arena.width * 0.5 ? "left" : "right");
      const x = hazards.getSafeSpawnX(side);
      spawnEnemyOfType(type, x);
    }

    function startLevel(levelNum) {
      const spec = applyArenaLayout(levelNum);
      timer.startLevel(levelNum);
      levelKills = 0;
      levelTarget = timer.getTargetKillsForLevel(levelNum);
      lastTimeBonus = 0;
      lastClearBonus = 0;
      level1BossSpawned = false;
      defeatHandled = false;

      const sp = (spec && spec.knightSpawn) || { x: spawnX, y: CONFIG.arena.groundY };
      knight.x = sp.x;
      knight.y = sp.y;
      knight.vx = 0;
      knight.vy = 0;
      knight.currentPlatform = null;
      knight.grounded = sp.y >= CONFIG.arena.groundY;
      knight.invulnTimer = 0.75;
      if (levelNum > 1) {
        knight.heal(CONFIG.level.interLevelHeal || 20);
        tutorial.stop();
        effects.spawnPopup(
          CONFIG.arena.left + CONFIG.arena.width * 0.5,
          CONFIG.arena.top + 80,
          `${(spec && spec.name ? spec.name : "ARENA").toUpperCase()}!`,
          { color: "#ff9e75", size: 16, maxLife: 1.1 }
        );
      } else {
        tutorial.start();
      }
      spawnInitialEnemies(levelNum);
      game.state.phase = "playing";
      timer.resume();
    }

    function openMainMenu() {
      applyArenaLayout(1);
      game.state.phase = "menu";
      game.state.activeModal = "none";
      timer.pause();
      tutorial.stop();
      knight.reset(spawnX, CONFIG.arena.groundY);
      effects.reset();
      score.reset();
      spawnInitialEnemies(1);
      syncMenuVisibility();
    }

    function startNewGame() {
      if (KK.audio) {
        KK.audio.unlock();
        KK.audio.playLevelClear();
      }
      game.state.activeModal = "none";
      knight.reset(spawnX, CONFIG.arena.groundY);
      effects.reset();
      score.reset();
      startLevel(1);
      syncMenuVisibility();
    }

    function syncMenuVisibility() {
      const inMenu = game.state.phase === "menu";
      const modal = game.state.activeModal;

      if (hudTopEl) {
        hudTopEl.classList.toggle("is-hidden", inMenu);
        hudTopEl.setAttribute("aria-hidden", inMenu ? "true" : "false");
      }
      if (mainMenuEl) {
        const showMain = inMenu && modal === "none";
        mainMenuEl.classList.toggle("is-hidden", !showMain);
        mainMenuEl.hidden = !showMain;
      }
      if (modalInstructionsEl) {
        const showInst = inMenu && modal === "instructions";
        modalInstructionsEl.classList.toggle("is-hidden", !showInst);
        modalInstructionsEl.hidden = !showInst;
      }
      if (modalAboutEl) {
        const showAbout = inMenu && modal === "about";
        modalAboutEl.classList.toggle("is-hidden", !showAbout);
        modalAboutEl.hidden = !showAbout;
      }
      if (menuBestScoreEl) {
        menuBestScoreEl.textContent = `${score.bestScore}`;
      }
    }

    function resetArena() {
      knight.reset(spawnX, CONFIG.arena.groundY);
      effects.reset();
      score.reset();
      startLevel(1);
      syncMenuVisibility();
    }

    if (btnPlay) btnPlay.addEventListener("click", startNewGame);
    if (btnInstructions) {
      btnInstructions.addEventListener("click", () => {
        if (KK.audio) KK.audio.unlock();
        game.state.activeModal = "instructions";
        syncMenuVisibility();
      });
    }
    if (btnAbout) {
      btnAbout.addEventListener("click", () => {
        if (KK.audio) KK.audio.unlock();
        game.state.activeModal = "about";
        syncMenuVisibility();
      });
    }
    if (btnInstructionsBack) {
      btnInstructionsBack.addEventListener("click", () => {
        game.state.activeModal = "none";
        syncMenuVisibility();
      });
    }
    if (btnAboutBack) {
      btnAboutBack.addEventListener("click", () => {
        game.state.activeModal = "none";
        syncMenuVisibility();
      });
    }

    // Unlock Web Audio cleanly on the first keyboard or pointer gesture
    const unlockAudio = () => {
      if (KK.audio) KK.audio.unlock();
    };
    window.addEventListener("keydown", unlockAudio, { once: true });
    canvasEl.addEventListener("pointerdown", unlockAudio, { once: true });

    // Pointer support: advance on level clear, restart on game over, or charge slash
    canvasEl.addEventListener("pointerdown", (event) => {
      if (event.button === 0) {
        if (game.state.phase === "level_clear") {
          startLevel(timer.level + 1);
          return;
        }
        if (game.state.phase === "time_up" || (knight.dead && knight.deathTimer > 0.45)) {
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
      if (keyEls.menu) keyEls.menu.classList.toggle("is-active", game.state.phase === "menu");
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
      timer,
      tutorial,
      get stats() {
        return score.stats;
      },
      debugColliders: false,
      get enemies() {
        return enemies;
      },
      state: {
        phase: "menu", // "menu" | "playing" | "level_clear" | "time_up" | "defeat"
        activeModal: "none", // "none" | "instructions" | "about"
        time: 0,
        titleAlpha: 0,
      },
      update(dt, elapsed) {
        this.state.time = elapsed;
        this.scene.update(dt, elapsed);
        this.hazards.update(dt);
        this.effects.update(dt);
        this.score.update(dt);

        if (this.input.wasPressed("Escape")) {
          if (this.state.phase === "menu" && this.state.activeModal !== "none") {
            this.state.activeModal = "none";
            syncMenuVisibility();
          } else if (this.state.phase !== "menu") {
            openMainMenu();
          }
        }
        if (this.input.wasPressed("KeyH")) {
          this.debugColliders = !this.debugColliders;
        }
        if (this.input.wasPressed("KeyM") && KK.audio) {
          KK.audio.unlock();
          KK.audio.toggleMute();
        }

        // Main menu backdrop stays alive while gameplay is paused
        if (this.state.phase === "menu") {
          this._syncHud();
          syncKeyIndicators(this.input, this.knight);
          this.input.endFrame();
          return;
        }

        if (this.input.wasPressed("KeyR")) {
          resetArena();
        }

        // Handle Level Clear / Time's Up keyboard progression
        if (this.state.phase === "level_clear") {
          if (
            this.input.wasPressed("Space") ||
            this.input.wasPressed("Enter")
          ) {
            startLevel(timer.level + 1);
          }
          this._syncHud();
          syncKeyIndicators(this.input, this.knight);
          this.input.endFrame();
          return;
        }

        if (this.state.phase === "time_up") {
          if (
            this.input.wasPressed("Space") ||
            this.input.wasPressed("Enter")
          ) {
            resetArena();
          }
          this._syncHud();
          syncKeyIndicators(this.input, this.knight);
          this.input.endFrame();
          return;
        }

        if (this.input.wasPressed("KeyE") && !this.knight.dead) {
          spawnRandomEnemy();
        }
        if (this.input.wasPressed("Tab") && this.tutorial.active) {
          this.tutorial.skipToFinal();
        }

        // Start level countdown timer once player acts on title screen
        if (this.knight.hasInteracted && this.state.phase === "title") {
          this.state.phase = "playing";
          timer.resume();
        }

        // Advance level countdown timer during active play
        if (this.state.phase === "playing" && !this.knight.dead) {
          timer.update(dt, {
            onSecondTick: (wholeSecs, urgency) => {
              if (urgency === "critical" && KK.audio) {
                KK.audio.playTimerTick(wholeSecs <= 5);
              }
            },
            onExpire: () => {
              this.state.phase = "time_up";
              this.effects.addScreenFlash("#ff6b4a", 0.3);
              if (KK.audio) KK.audio.playTimeUp();
            },
          });
        }

        // Freeze entity simulation briefly during hitstop for punchy impact feel
        if (!this.effects.isFrozen() && this.state.phase !== "time_up") {
          if (!this.knight.dead) {
            this.knight.update(dt, this.input, this.hazards);
            this.tutorial.update(dt, this.knight, this.effects);

            // Resolve controlled knockback sword attack against nearby enemies
            KK.Physics.resolveKnightAttack(
              this.knight,
              enemies,
              CONFIG,
              this.effects,
              {
                onHit: (enemy, _hitbox, isSweetSpot) => {
                  this.score.recordHit(enemy, isSweetSpot, this.effects);
                  this.tutorial.recordKnockbackHit();
                },
              }
            );
          } else {
            this.state.phase = "defeat";
            timer.pause();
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

          // Update enemies & wall-slam physics (stay passive during Tutorial Step 1)
          const aiTarget = this.tutorial.isPassiveWarmup() ? null : this.knight;
          for (let i = 0; i < enemies.length; i++) {
            enemies[i].update(dt, aiTarget, this.effects, {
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
                this.tutorial.recordHazardKill();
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

          // Clean up defeated enemies & check level KO target completion
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (e.dead) {
              levelKills += 1;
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

          // Progressive Level 1 wave escalation: spawn Iron Brute mini-boss on Final Trial!
          if (
            timer.level === 1 &&
            tutorial.active &&
            tutorial.stepIndex === 3 &&
            !level1BossSpawned
          ) {
            level1BossSpawned = true;
            const spawnSide = knight.x < 480 ? "right" : "left";
            spawnEnemyOfType(
              "brute",
              hazards.getSafeSpawnX(spawnSide),
              "IRON BRUTE APPROACHES!"
            );
          }

          // Check Level Clear & Victory!
          if (!this.knight.dead && levelKills >= levelTarget && this.state.phase === "playing") {
            timer.pause();
            this.state.phase = "level_clear";
            const secsLeft = Math.ceil(timer.remaining);
            lastTimeBonus = this.score.addPoints(
              secsLeft * (CONFIG.scoring.timeBonusPerSecond || 15),
              this.effects,
              CONFIG.arena.left + CONFIG.arena.width * 0.5,
              CONFIG.arena.top + 90,
              "#80f59b"
            );
            lastClearBonus = this.score.addPoints(
              timer.level === 1 ? 250 : 150 + timer.level * 50,
              this.effects,
              CONFIG.arena.left + CONFIG.arena.width * 0.5,
              CONFIG.arena.top + 122,
              "#f7d58b"
            );
            this.effects.addScreenFlash("#f7d58b", 0.28);
            if (KK.audio) KK.audio.playLevelClear();
          }

          // Keep the arena lively while playing (progressive spawn interval)
          const desiredCount = Math.min(5, 2 + Math.floor((timer.level + 1) / 2));
          const spawnInterval = Math.max(0.75, 1.35 - (timer.level - 1) * 0.1);
          if (
            !this.knight.dead &&
            this.state.phase === "playing" &&
            enemies.length < desiredCount
          ) {
            respawnTimer += dt;
            if (respawnTimer >= spawnInterval) {
              respawnTimer = 0;
              spawnRandomEnemy();
            }
          } else {
            respawnTimer = 0;
          }
        }

        const targetAlpha = this.state.phase === "title" ? 1 : 0;
        this.state.titleAlpha += (targetAlpha - this.state.titleAlpha) * Math.min(1, dt * 4.5);

        this._syncHud();
        syncKeyIndicators(this.input, this.knight);

        this.input.endFrame();
      },
      _syncHud() {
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

        if (scoreEl) scoreEl.textContent = `${this.score.score}`;
        if (bestEl) bestEl.textContent = `${this.score.bestScore}`;
        if (scorePlaqueEl) {
          scorePlaqueEl.classList.toggle("is-pop", this.score.popPulse > 0.25);
        }

        const remainingEnemies = Math.max(0, levelTarget - levelKills);

        if (levelEl) levelEl.textContent = `LVL ${timer.level}`;
        if (timerEl) timerEl.textContent = timer.formatTime();
        if (remainingEl) remainingEl.textContent = `${remainingEnemies}`;
        if (timerPlaqueEl) {
          const urgency = timer.getUrgency();
          timerPlaqueEl.classList.toggle("is-warning", urgency === "warning");
          timerPlaqueEl.classList.toggle("is-critical", urgency === "critical");
        }

        if (stateEl) {
          if (this.knight.dead) {
            stateEl.textContent = "Fallen";
          } else if (this.knight.attackPhase === "charge" && this.knight.chargeTime > 0.08) {
            const prof = this.knight.getKnockbackProfile();
            stateEl.textContent = `${prof.label} ${Math.round(this.knight.chargeRatio * 100)}%`;
          } else {
            stateEl.textContent = this.knight.getStateLabel();
          }
        }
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

        if (this.state.phase === "playing") {
          this.tutorial.render(ctx, this.hazards);
        }

        if (this.state.phase === "level_clear") {
          this._renderLevelClearOverlay(ctx);
        } else if (this.state.phase === "time_up" || this.knight.dead) {
          this._renderEndOverlay(ctx, this.state.phase === "time_up");
        }
      },
      _renderLevelClearOverlay(ctx) {
        const cx = CONFIG.arena.left + CONFIG.arena.width * 0.5;
        const cy = CONFIG.arena.top + CONFIG.arena.height * 0.44;
        const isFirst = timer.level === 1;
        const s = this.score.stats;

        ctx.save();
        ctx.fillStyle = "rgba(10, 12, 20, 0.88)";
        ctx.fillRect(cx - 220, cy - 94, 440, 190);
        ctx.strokeStyle = "rgba(245, 209, 140, 0.88)";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 220, cy - 94, 440, 190);

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#80f59b";
        ctx.fillText(
          isFirst ? "TRIAL OF THE RAMPART COMPLETE" : `STAGE ${timer.level} CLEARED`,
          cx,
          cy - 70
        );

        ctx.font = '700 30px "Palatino Linotype", Georgia, serif';
        ctx.fillStyle = "#f7d58b";
        ctx.fillText(isFirst ? "VICTORY!" : `LEVEL ${timer.level} VICTORY!`, cx, cy - 42);

        ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#ffe38f";
        ctx.fillText(`SCORE: ${this.score.score}`, cx, cy - 8);

        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#80f59b";
        ctx.fillText(
          `CLEAR BONUS: +${lastClearBonus}  ·  TIME BONUS: +${lastTimeBonus} (${timer.formatTime()})`,
          cx,
          cy + 16
        );

        ctx.fillStyle = "#efe5ce";
        ctx.fillText(
          `KOs: ${s.defeated}  ·  HAZARD KOs: ${s.hazardKills}  ·  WALL SLAMS: ${s.wallSlams}`,
          cx,
          cy + 38
        );

        ctx.fillStyle = "#e0a344";
        ctx.fillText(
          `SPACE / CLICK: LEVEL ${timer.level + 1}   ·   ESC: MAIN MENU`,
          cx,
          cy + 68
        );
        ctx.restore();
      },
      _renderEndOverlay(ctx, isTimeUp) {
        const cx = CONFIG.arena.left + CONFIG.arena.width * 0.5;
        const cy = CONFIG.arena.top + CONFIG.arena.height * 0.44;
        const s = this.score.stats;

        ctx.save();
        ctx.fillStyle = "rgba(10, 9, 16, 0.86)";
        ctx.fillRect(cx - 205, cy - 84, 410, 170);
        ctx.strokeStyle = "rgba(224, 163, 68, 0.8)";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 205, cy - 84, 410, 170);

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '700 30px "Palatino Linotype", Georgia, serif';
        ctx.fillStyle = isTimeUp ? "#ffb366" : "#ff9a85";
        ctx.fillText(isTimeUp ? "TIME'S UP!" : "KNIGHT FALLEN", cx, cy - 54);

        ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#ffe38f";
        ctx.fillText(`FINAL SCORE: ${this.score.score}`, cx, cy - 20);

        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = this.score.newBest ? "#80f59b" : "#b8bfd4";
        const bestLabel = this.score.newBest
          ? `NEW BEST! (${this.score.bestScore})`
          : `BEST: ${this.score.bestScore}`;
        ctx.fillText(bestLabel, cx, cy + 2);

        ctx.fillStyle = "#efe5ce";
        ctx.fillText(
          `LVL ${timer.level}  ·  KOs: ${s.defeated}  ·  HAZARD KOs: ${s.hazardKills}`,
          cx,
          cy + 28
        );

        ctx.fillStyle = "#e0a344";
        ctx.fillText("PRESS R OR CLICK TO PLAY AGAIN", cx, cy + 58);
        ctx.restore();
      },
    };

    // Initialize on the Main Menu with live animated rampart backdrop
    openMainMenu();

    const loop = new KK.GameLoop({
      fixedStep: CONFIG.fixedStep,
      maxFrameDelta: CONFIG.maxFrameDelta,
      onUpdate: (dt, elapsed) => game.update(dt, elapsed),
      onRender: (alpha, elapsed, fps) => game.render(alpha, elapsed, fps),
    });

    game.loop = loop;
    KK.instance = game;

    if (statusEl) {
      statusEl.textContent = "Phase 20 · Competing Hazards";
    }

    loop.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
