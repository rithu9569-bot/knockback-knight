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

    // Main Menu, Modals & Pause Overlay controls
    const mainMenuEl = document.getElementById("main-menu");
    const menuBestScoreEl = document.getElementById("menu-best-score");
    const modalInstructionsEl = document.getElementById("modal-instructions");
    const modalAboutEl = document.getElementById("modal-about");
    const btnPlay = document.getElementById("btn-play");
    const btnInstructions = document.getElementById("btn-instructions");
    const btnAbout = document.getElementById("btn-about");
    const btnInstructionsBack = document.getElementById("btn-instructions-back");
    const btnAboutBack = document.getElementById("btn-about-back");
    const modalPauseEl = document.getElementById("modal-pause");
    const btnResume = document.getElementById("btn-resume");
    const btnPauseRestartLevel = document.getElementById("btn-pause-restart-level");
    const btnPauseRestart = document.getElementById("btn-pause-restart");
    const btnPauseMenu = document.getElementById("btn-pause-menu");
    const btnHudPause = document.getElementById("btn-hud-pause");
    const btnHudRestart = document.getElementById("btn-hud-restart");
    const btnHudMenu = document.getElementById("btn-hud-menu");
    const endActionsEl = document.getElementById("end-actions");
    const btnEndNext = document.getElementById("btn-end-next");
    const btnEndRestart = document.getElementById("btn-end-restart");
    const btnEndMenu = document.getElementById("btn-end-menu");
    const touchControlsEl = document.getElementById("touch-controls");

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
      pause: document.getElementById("key-pause"),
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
    const fsm = new KK.GameStateMachine("menu");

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
    let levelStartScore = 0;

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
      levelStartScore = score.score;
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
      fsm.transition("playing");
      timer.resume();
    }

    function openMainMenu() {
      applyArenaLayout(1);
      fsm.transition("menu");
      fsm.activeModal = "none";
      timer.pause();
      tutorial.stop();
      knight.reset(spawnX, CONFIG.arena.groundY);
      effects.reset();
      score.reset();
      spawnInitialEnemies(1);
      syncMenuVisibility();
    }

    function pauseGame() {
      if (!fsm.is("playing")) return;
      timer.pause();
      input.clearAll();
      knight.pointerAttackHeld = false;
      fsm.transition("paused");
      syncMenuVisibility();
    }

    function resumeGame() {
      if (!fsm.is("paused")) return;
      fsm.transition("playing");
      timer.resume();
      syncMenuVisibility();
    }

    function startNewGame() {
      if (KK.audio) {
        KK.audio.unlock();
        KK.audio.playLevelClear();
      }
      fsm.activeModal = "none";
      knight.reset(spawnX, CONFIG.arena.groundY);
      effects.reset();
      score.reset();
      startLevel(1);
      syncMenuVisibility();
    }

    function syncMenuVisibility() {
      const inMenu = fsm.is("menu");
      const inPaused = fsm.is("paused");
      const modal = fsm.activeModal;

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
      if (modalPauseEl) {
        modalPauseEl.classList.toggle("is-hidden", !inPaused);
        modalPauseEl.hidden = !inPaused;
      }
      if (btnHudPause) {
        btnHudPause.classList.toggle("is-paused", inPaused);
        const label = btnHudPause.querySelector(".hud-btn-label");
        if (label) label.textContent = inPaused ? "Resume" : "Pause";
      }
      const isEndOverlay =
        fsm.is("level_completed") || fsm.is("victory") || fsm.is("game_over");
      if (endActionsEl) {
        endActionsEl.classList.toggle("is-hidden", !isEndOverlay);
        endActionsEl.hidden = !isEndOverlay;
      }
      if (btnEndNext) {
        const showNext = fsm.is("level_completed") || fsm.is("victory");
        btnEndNext.hidden = !showNext;
        btnEndNext.classList.toggle("is-hidden", !showNext);
        btnEndNext.textContent = fsm.is("victory")
          ? `Endless Level ${timer.level + 1}`
          : `Level ${timer.level + 1}`;
      }
      if (touchControlsEl) {
        touchControlsEl.classList.toggle("is-visible", fsm.is("playing"));
      }
      if (menuBestScoreEl) {
        menuBestScoreEl.textContent = `${score.bestScore}`;
      }
    }

    fsm.onTransition(() => {
      syncMenuVisibility();
    });

    function restartCurrentLevel() {
      knight.reset(spawnX, CONFIG.arena.groundY);
      effects.reset();
      score.score = levelStartScore;
      startLevel(timer.level);
      syncMenuVisibility();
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
        fsm.activeModal = "instructions";
        syncMenuVisibility();
      });
    }
    if (btnAbout) {
      btnAbout.addEventListener("click", () => {
        if (KK.audio) KK.audio.unlock();
        fsm.activeModal = "about";
        syncMenuVisibility();
      });
    }
    if (btnInstructionsBack) {
      btnInstructionsBack.addEventListener("click", () => {
        fsm.activeModal = "none";
        syncMenuVisibility();
      });
    }
    if (btnAboutBack) {
      btnAboutBack.addEventListener("click", () => {
        fsm.activeModal = "none";
        syncMenuVisibility();
      });
    }
    if (btnResume) btnResume.addEventListener("click", resumeGame);
    if (btnPauseRestartLevel) btnPauseRestartLevel.addEventListener("click", restartCurrentLevel);
    if (btnPauseRestart) btnPauseRestart.addEventListener("click", resetArena);
    if (btnPauseMenu) btnPauseMenu.addEventListener("click", openMainMenu);
    if (btnHudPause) {
      btnHudPause.addEventListener("click", () => {
        if (fsm.is("playing")) pauseGame();
        else if (fsm.is("paused")) resumeGame();
      });
    }
    if (btnHudRestart) btnHudRestart.addEventListener("click", resetArena);
    if (btnHudMenu) btnHudMenu.addEventListener("click", openMainMenu);
    if (btnEndNext) {
      btnEndNext.addEventListener("click", () => {
        if (!fsm.is("level_completed") && !fsm.is("victory")) return;
        startLevel(timer.level + 1);
        syncMenuVisibility();
      });
    }
    if (btnEndRestart) btnEndRestart.addEventListener("click", resetArena);
    if (btnEndMenu) btnEndMenu.addEventListener("click", openMainMenu);

    // Bind responsive mobile touch buttons
    if (touchControlsEl) {
      const touchBtns = touchControlsEl.querySelectorAll(".touch-btn[data-key]");
      touchBtns.forEach((btn) => {
        const code = btn.getAttribute("data-key");
        const press = (e) => {
          e.preventDefault();
          if (KK.audio) KK.audio.unlock();
          btn.classList.add("is-pressed");
          input.setVirtualKey(code, true);
        };
        const release = (e) => {
          e.preventDefault();
          btn.classList.remove("is-pressed");
          input.setVirtualKey(code, false);
        };
        btn.addEventListener("pointerdown", press);
        btn.addEventListener("pointerup", release);
        btn.addEventListener("pointercancel", release);
        btn.addEventListener("pointerleave", release);
      });
    }

    // Unlock Web Audio cleanly on the first keyboard or pointer gesture
    const unlockAudio = () => {
      if (KK.audio) KK.audio.unlock();
    };
    window.addEventListener("keydown", unlockAudio, { once: true });
    canvasEl.addEventListener("pointerdown", unlockAudio, { once: true });

    // Pointer support: advance on level_completed / victory, restart on game_over, or charge slash
    canvasEl.addEventListener("pointerdown", (event) => {
      if (event.button === 0) {
        if ((fsm.is("level_completed") || fsm.is("victory")) && fsm.timeInState > 0.35) {
          startLevel(timer.level + 1);
          return;
        }
        if (fsm.is("game_over") && fsm.timeInState > 0.35) {
          resetArena();
          return;
        }
        if (!fsm.is("playing")) return;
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
      if (keyEls.pause) keyEls.pause.classList.toggle("is-active", fsm.is("paused"));
      if (keyEls.menu) keyEls.menu.classList.toggle("is-active", fsm.is("menu"));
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
      fsm,
      get stats() {
        return score.stats;
      },
      debugColliders: false,
      get enemies() {
        return enemies;
      },
      state: {
        get phase() {
          return fsm.current;
        },
        set phase(val) {
          if (val !== fsm.current) {
            fsm.transition(val);
          }
        },
        get activeModal() {
          return fsm.activeModal;
        },
        set activeModal(val) {
          fsm.activeModal = val;
        },
        time: 0,
        titleAlpha: 0,
      },
      update(dt, elapsed) {
        this.state.time = elapsed;
        fsm.update(dt);

        if (this.input.wasPressed("Escape")) {
          if (fsm.is("menu") && fsm.activeModal !== "none") {
            fsm.activeModal = "none";
            syncMenuVisibility();
          } else if (fsm.is("playing")) {
            pauseGame();
          } else if (fsm.is("paused")) {
            resumeGame();
          } else if (!fsm.is("menu")) {
            openMainMenu();
          }
        }
        if (this.input.wasPressed("KeyP")) {
          if (fsm.is("playing")) pauseGame();
          else if (fsm.is("paused")) resumeGame();
        }
        if (this.input.wasPressed("KeyH")) {
          this.debugColliders = !this.debugColliders;
        }
        if (this.input.wasPressed("KeyM") && KK.audio) {
          KK.audio.unlock();
          KK.audio.toggleMute();
        }

        // Freeze background/world when paused
        if (fsm.is("paused")) {
          this._syncHud();
          syncKeyIndicators(this.input, this.knight);
          this.input.endFrame();
          return;
        }

        this.scene.update(dt, elapsed);
        this.hazards.update(dt);
        this.effects.update(dt);
        this.score.update(dt);

        if (fsm.is("menu")) {
          this._syncHud();
          syncKeyIndicators(this.input, this.knight);
          this.input.endFrame();
          return;
        }

        if (this.input.wasPressed("KeyR")) {
          resetArena();
        }

        // Handle Level Completed / Grand Victory progression
        if (fsm.is("level_completed") || fsm.is("victory")) {
          if (
            fsm.timeInState > 0.35 &&
            (this.input.wasPressed("Space") || this.input.wasPressed("Enter"))
          ) {
            startLevel(timer.level + 1);
          }
          this._syncHud();
          syncKeyIndicators(this.input, this.knight);
          this.input.endFrame();
          return;
        }

        // Handle Game Over replay
        if (fsm.is("game_over")) {
          if (this.knight.dead) {
            this.knight.deathTimer += dt;
            this.knight.displayHp += (0 - this.knight.displayHp) * Math.min(1, dt * 8);
          }
          if (
            fsm.timeInState > 0.35 &&
            (this.input.wasPressed("Space") || this.input.wasPressed("Enter"))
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

        // Advance level countdown timer during active play
        if (fsm.is("playing") && !this.knight.dead) {
          timer.update(dt, {
            onSecondTick: (wholeSecs, urgency) => {
              if (urgency === "critical" && KK.audio) {
                KK.audio.playTimerTick(wholeSecs <= 5);
              }
            },
            onExpire: () => {
              fsm.transition("game_over", { reason: "time_up" });
              this.effects.addScreenFlash("#ff6b4a", 0.3);
              if (KK.audio) KK.audio.playTimeUp();
            },
          });
        }

        // Freeze entity simulation briefly during hitstop for punchy impact feel
        if (!this.effects.isFrozen() && fsm.is("playing")) {
          if (!this.knight.dead) {
            this.knight.update(dt, this.input, this.hazards);
            this.tutorial.update(dt, this.knight, this.effects);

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
            timer.pause();
            fsm.transition("game_over", { reason: "defeat" });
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

          const aiTarget = this.tutorial.isPassiveWarmup() ? null : this.knight;
          for (let i = 0; i < enemies.length; i++) {
            enemies[i].update(dt, aiTarget, this.effects, {
              hazards: this.hazards,
              onWallSlam: (enemy) => {
                this.score.recordWallSlam(enemy, this.effects);
              },
            });
          }

          KK.Physics.resolveEnemyCollisions(enemies, CONFIG, this.effects, {
            onChain: (_attacker, victim) => {
              this.score.recordChain(victim, this.effects);
            },
          });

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

          KK.Physics.resolveEnemyAttacks(enemies, this.knight, CONFIG, this.effects, {
            onGuardBlock: (enemy) => {
              this.score.recordGuardBlock(enemy, this.effects);
            },
          });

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

          // Check if knight fell during hazard/enemy collision this frame before awarding level clear
          if (this.knight.dead && fsm.is("playing")) {
            timer.pause();
            fsm.transition("game_over", { reason: "defeat" });
            if (!defeatHandled) {
              defeatHandled = true;
              this.effects.addShake(13);
              this.effects.addScreenFlash("#ff4238", 0.36);
              if (KK.audio) KK.audio.playDefeat();
            }
          }

          // Check Level Completed (Level 1) or Grand Victory (Level 2+)!
          if (
            !this.knight.dead &&
            this.knight.hp > 0 &&
            !timer.expired &&
            levelKills >= levelTarget &&
            fsm.is("playing")
          ) {
            timer.pause();
            const nextState = timer.level >= 2 ? "victory" : "level_completed";
            fsm.transition(nextState);
            const secsLeft = Math.ceil(timer.remaining);
            lastTimeBonus = this.score.addPoints(
              secsLeft * (CONFIG.scoring.timeBonusPerSecond || 15),
              this.effects,
              CONFIG.arena.left + CONFIG.arena.width * 0.5,
              CONFIG.arena.top + 90,
              "#80f59b"
            );
            lastClearBonus = this.score.addPoints(
              timer.level === 1 ? 250 : 200 + timer.level * 100,
              this.effects,
              CONFIG.arena.left + CONFIG.arena.width * 0.5,
              CONFIG.arena.top + 122,
              "#f7d58b"
            );
            this.effects.addScreenFlash("#f7d58b", 0.28);
            if (KK.audio) KK.audio.playLevelClear();
          }

          const desiredCount = Math.min(5, 2 + Math.floor((timer.level + 1) / 2));
          const spawnInterval = Math.max(0.75, 1.35 - (timer.level - 1) * 0.1);
          if (
            !this.knight.dead &&
            fsm.is("playing") &&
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
          if (fsm.is("paused")) {
            stateEl.textContent = "Paused";
          } else if (this.knight.dead) {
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

        if (this.effects.renderScreenFeedback) {
          this.effects.renderScreenFeedback(ctx, CONFIG);
        }

        if (fsm.is("playing")) {
          const spec = getArenaSpec(timer.level);
          if (spec && spec.name) {
            ctx.save();
            ctx.textAlign = "left";
            ctx.textBaseline = "bottom";
            ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
            ctx.fillStyle = "rgba(245, 209, 140, 0.55)";
            ctx.fillText(spec.name.toUpperCase(), CONFIG.arena.left + 10, CONFIG.height - 10);
            ctx.restore();
          }
          this.tutorial.render(ctx, this.hazards);
        }

        if (fsm.is("level_completed") || fsm.is("victory")) {
          this._renderVictoryOverlay(ctx, fsm.is("victory"));
        } else if (fsm.is("game_over")) {
          this._renderGameOverOverlay(ctx, fsm.gameOverReason === "time_up");
        }
      },
      _renderVictoryOverlay(ctx, isGrandVictory) {
        const cx = CONFIG.arena.left + CONFIG.arena.width * 0.5;
        const cy = CONFIG.arena.top + CONFIG.arena.height * 0.44;
        const s = this.score.stats;

        ctx.save();
        ctx.fillStyle = "rgba(10, 12, 20, 0.88)";
        ctx.fillRect(cx - 224, cy - 94, 448, 192);
        ctx.strokeStyle = isGrandVictory ? "rgba(255, 224, 130, 0.95)" : "rgba(245, 209, 140, 0.88)";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 224, cy - 94, 448, 192);

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#80f59b";
        ctx.fillText(
          isGrandVictory ? "CHAMPION OF THE RAMPART" : `LEVEL ${timer.level} COMPLETED`,
          cx,
          cy - 70
        );

        ctx.font = '700 30px "Palatino Linotype", Georgia, serif';
        ctx.fillStyle = "#f7d58b";
        ctx.fillText(isGrandVictory ? "GRAND VICTORY!" : "LEVEL COMPLETE!", cx, cy - 42);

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
          isGrandVictory
            ? `SPACE / CLICK: ENDLESS LEVEL ${timer.level + 1}   ·   ESC: MENU`
            : `SPACE / CLICK: LEVEL ${timer.level + 1}   ·   ESC: MENU`,
          cx,
          cy + 68
        );
        ctx.restore();
      },
      _renderGameOverOverlay(ctx, isTimeUp) {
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
        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#ffb8a6";
        ctx.fillText("GAME OVER", cx, cy - 72);

        ctx.font = '700 28px "Palatino Linotype", Georgia, serif';
        ctx.fillStyle = isTimeUp ? "#ffb366" : "#ff9a85";
        ctx.fillText(isTimeUp ? "TIME'S UP!" : "KNIGHT FALLEN", cx, cy - 48);

        ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = "#ffe38f";
        ctx.fillText(`FINAL SCORE: ${this.score.score}`, cx, cy - 16);

        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = this.score.newBest ? "#80f59b" : "#b8bfd4";
        const bestLabel = this.score.newBest
          ? `NEW BEST! (${this.score.bestScore})`
          : `BEST: ${this.score.bestScore}`;
        ctx.fillText(bestLabel, cx, cy + 4);

        ctx.fillStyle = "#efe5ce";
        ctx.fillText(
          `LVL ${timer.level}  ·  KOs: ${s.defeated}  ·  HAZARD KOs: ${s.hazardKills}`,
          cx,
          cy + 28
        );

        ctx.fillStyle = "#e0a344";
        ctx.fillText("PRESS R / CLICK: PLAY AGAIN   ·   ESC: MENU", cx, cy + 58);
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
      statusEl.textContent = "Complete Edition";
    }

    loop.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
