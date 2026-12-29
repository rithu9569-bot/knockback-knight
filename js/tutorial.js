(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  const STEPS = Object.freeze([
    {
      id: "move",
      title: "STEP 1 / 4 · FOOTWORK & JUMP",
      prompt: "Move with A / D (or Arrows) and press SPACE to jump",
      checkText: "Move & Jump",
    },
    {
      id: "knockback",
      title: "STEP 2 / 4 · CONTROLLED KNOCKBACK",
      prompt: "Press J (or hold J to charge) to push an enemy back!",
      checkText: "Land 1 Knockback Hit",
    },
    {
      id: "hazard",
      title: "STEP 3 / 4 · ENVIRONMENTAL HAZARDS",
      prompt: "Knock an enemy onto FLOOR SPIKES or into an EMBER PIT!",
      checkText: "Score 1 Hazard KO",
    },
    {
      id: "clear",
      title: "STEP 4 / 4 · FINAL TRIAL",
      prompt: "Defeat the remaining foes before the timer expires!",
      checkText: "Clear Level 1",
    },
  ]);

  /**
   * Structured Level 1 Tutorial Challenge guiding the player through:
   * 1) Movement & Jump -> 2) Knockback Attack -> 3) Hazard KO -> 4) Level Clear.
   */
  class TutorialManager {
    constructor(config) {
      this.config = config;
      this.active = false;
      this.stepIndex = 0;
      this.completed = false;
      this.movedDistance = 0;
      this.jumped = false;
      this.knockbackHits = 0;
      this.hazardKills = 0;
      this.bannerPulse = 0;
      this.lastX = null;
      this.time = 0;
    }

    start() {
      this.active = true;
      this.stepIndex = 0;
      this.completed = false;
      this.movedDistance = 0;
      this.jumped = false;
      this.knockbackHits = 0;
      this.hazardKills = 0;
      this.bannerPulse = 1;
      this.lastX = null;
      this.time = 0;
    }

    stop() {
      this.active = false;
      this.completed = true;
    }

    skipToFinal() {
      if (!this.active) return;
      this.stepIndex = STEPS.length - 1;
      this.bannerPulse = 1;
    }

    getCurrentStep() {
      return STEPS[Math.min(this.stepIndex, STEPS.length - 1)];
    }

    isPassiveWarmup() {
      // Keep enemies calm during Step 1 so player can practice footwork & jump safely
      return this.active && this.stepIndex === 0;
    }

    recordKnockbackHit() {
      if (!this.active) return;
      this.knockbackHits += 1;
      if (this.stepIndex === 1) {
        this._advanceStep();
      }
    }

    recordHazardKill() {
      if (!this.active) return;
      this.hazardKills += 1;
      if (this.stepIndex <= 2) {
        this.stepIndex = 3;
        this.bannerPulse = 1;
      }
    }

    _advanceStep() {
      if (this.stepIndex < STEPS.length - 1) {
        this.stepIndex += 1;
        this.bannerPulse = 1;
      }
    }

    update(dt, knight, effects) {
      if (!this.active) return;
      this.time += dt;

      if (this.bannerPulse > 0) {
        this.bannerPulse = Math.max(0, this.bannerPulse - dt * 2.5);
      }

      if (knight && !knight.dead) {
        if (this.lastX !== null) {
          this.movedDistance += Math.abs(knight.x - this.lastX);
        }
        this.lastX = knight.x;

        if (!knight.grounded && knight.vy < -100) {
          this.jumped = true;
        }

        if (this.stepIndex === 0 && this.movedDistance >= 75 && this.jumped) {
          this._advanceStep();
          if (effects) {
            effects.spawnPopup(knight.x, knight.y - knight.height - 20, "FOOTWORK READY!", {
              color: "#80f59b",
              size: 13,
            });
          }
          if (KK.audio) KK.audio.playLevelClear();
        }
      }
    }

    render(ctx, hazards) {
      if (!this.active) return;

      const { arena } = this.config;
      const step = this.getCurrentStep();
      const cx = arena.left + arena.width * 0.5;
      const y = arena.top + 8;

      // World-space hazard beacon chevrons during Step 3 so player spots spikes & pits
      if (this.stepIndex === 2 && hazards) {
        this._renderHazardBeacons(ctx, hazards);
      }

      // Compact medieval tutorial banner below top HUD
      const boxW = 500;
      const boxH = 48;
      const pulseGlow = this.bannerPulse * 0.45;

      ctx.save();
      ctx.fillStyle = "rgba(12, 14, 24, 0.84)";
      ctx.fillRect(cx - boxW * 0.5, y, boxW, boxH);
      ctx.strokeStyle = `rgba(245, 209, 140, ${(0.52 + pulseGlow).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(cx - boxW * 0.5, y, boxW, boxH);

      // Step progress pips on left
      for (let i = 0; i < STEPS.length; i++) {
        const px = cx - boxW * 0.5 + 14 + i * 11;
        const py = y + 15;
        ctx.fillStyle =
          i < this.stepIndex
            ? "#80f59b"
            : i === this.stepIndex
              ? "#f5d18c"
              : "rgba(154, 160, 184, 0.35)";
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = "#f5d18c";
      ctx.fillText(step.title, cx + 10, y + 15);

      ctx.font = '600 12px "Segoe UI", system-ui, -apple-system, sans-serif';
      ctx.fillStyle = "#efe5ce";
      ctx.fillText(step.prompt, cx, y + 34);

      ctx.textAlign = "right";
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = "rgba(164, 173, 198, 0.78)";
      ctx.fillText("TAB: SKIP", cx + boxW * 0.5 - 10, y + 15);
      ctx.restore();
    }

    _renderHazardBeacons(ctx, hazards) {
      const groundY = this.config.arena.groundY;
      const bob = Math.sin(this.time * 6) * 5;

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

      for (let i = 0; i < hazards.spikes.length; i++) {
        const sp = hazards.spikes[i];
        const sx = sp.x + sp.width * 0.5;
        const sy = groundY - sp.height - 22 + bob;
        ctx.fillStyle = "#ff8f7a";
        ctx.fillText("SPIKES", sx, sy - 8);
        ctx.strokeStyle = "#ff8f7a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx - 6, sy);
        ctx.lineTo(sx, sy + 6);
        ctx.lineTo(sx + 6, sy);
        ctx.stroke();
      }

      for (let i = 0; i < hazards.pits.length; i++) {
        const pit = hazards.pits[i];
        const px = pit.x + pit.width * 0.5;
        const py = groundY - 26 + bob;
        ctx.fillStyle = "#ffaa54";
        ctx.fillText("PIT", px, py - 8);
        ctx.strokeStyle = "#ffaa54";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px - 6, py);
        ctx.lineTo(px, py + 6);
        ctx.lineTo(px + 6, py);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  KK.TutorialManager = TutorialManager;
})(window);
