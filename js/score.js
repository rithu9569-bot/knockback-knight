(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  const STORAGE_KEY = "knockback_knight_best_score";

  /**
   * Tracks player score, high-score persistence, tactical bonuses,
   * and hazard KO rewards (spikes & ember chasm pits).
   */
  class ScoreManager {
    constructor(config) {
      this.config = config;
      this.rules = config.scoring;
      this.score = 0;
      this.bestScore = this._loadBest();
      this.newBest = false;
      this.lastGain = 0;
      this.popPulse = 0;

      this.stats = {
        hits: 0,
        wallSlams: 0,
        chains: 0,
        hazardKills: 0,
        spikeKills: 0,
        pitKills: 0,
        defeated: 0,
        blocks: 0,
      };
    }

    _loadBest() {
      try {
        if (global.localStorage) {
          const raw = global.localStorage.getItem(STORAGE_KEY);
          const parsed = Number.parseInt(raw, 10);
          return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
        }
      } catch (_err) {
        // Ignore storage restrictions on file:// or private browsing
      }
      return 0;
    }

    _saveBest() {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY, String(this.bestScore));
        }
      } catch (_err) {
        // Ignore storage restrictions
      }
    }

    reset() {
      this.score = 0;
      this.newBest = false;
      this.lastGain = 0;
      this.popPulse = 0;
      this.stats.hits = 0;
      this.stats.wallSlams = 0;
      this.stats.chains = 0;
      this.stats.hazardKills = 0;
      this.stats.spikeKills = 0;
      this.stats.pitKills = 0;
      this.stats.defeated = 0;
      this.stats.blocks = 0;
    }

    update(dt) {
      if (this.popPulse > 0) {
        this.popPulse = Math.max(0, this.popPulse - dt * 5);
      }
    }

    getComboMultiplier(effects) {
      const combo = effects ? Math.max(1, effects.comboCount) : 1;
      const mult = 1 + (combo - 1) * this.rules.comboStep;
      return Math.min(this.rules.maxComboMultiplier, mult);
    }

    addPoints(rawPoints, effects, popupX, popupY, color) {
      if (rawPoints <= 0) return 0;
      const mult = this.getComboMultiplier(effects);
      const pts = Math.round((rawPoints * mult) / 5) * 5;
      this.score += pts;
      this.lastGain = pts;
      this.popPulse = 1;

      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        this.newBest = true;
        this._saveBest();
      }

      if (effects && popupX !== undefined && popupY !== undefined) {
        const suffix = mult > 1.05 ? ` (×${mult.toFixed(2).replace(/\.?0+$/, "")})` : "";
        effects.spawnPopup(popupX, popupY, `+${pts}${suffix}`, {
          color: color || "#ffe38f",
          size: pts >= 300 ? 15 : 12,
          vy: -72,
          maxLife: 0.85,
        });
      }

      return pts;
    }

    recordHit(enemy, isSweetSpot, effects) {
      this.stats.hits += 1;
      if (isSweetSpot) {
        return this.addPoints(
          this.rules.sweetSpotHit,
          effects,
          enemy.x,
          enemy.y - enemy.height - 32,
          "#ffe69a"
        );
      }
      return 0;
    }

    recordGuardBlock(enemy, effects) {
      this.stats.blocks += 1;
      return this.addPoints(
        this.rules.guardBlock,
        effects,
        enemy.x,
        enemy.y - enemy.height - 26,
        "#c8e6ff"
      );
    }

    recordWallSlam(enemy, effects) {
      this.stats.wallSlams += 1;
      const isKO = enemy.hp <= 0 || enemy.dying || enemy.dead;
      const base = isKO ? this.rules.wallSlamKO : this.rules.wallSlamHit;
      return this.addPoints(
        base,
        effects,
        enemy.x,
        enemy.y - enemy.height - 32,
        "#ffb866"
      );
    }

    recordChain(enemy, effects) {
      this.stats.chains += 1;
      const isKO = enemy.hp <= 0 || enemy.dying || enemy.dead;
      const base = isKO ? this.rules.chainKO : this.rules.chainHit;
      return this.addPoints(
        base,
        effects,
        enemy.x,
        enemy.y - enemy.height - 32,
        "#ffd98a"
      );
    }

    /**
     * Awards points when an enemy is defeated, granting a major bonus
     * when pushed into environmental hazards (spikes or ember pits).
     */
    recordEnemyDefeat(enemy, cause, effects, knight) {
      const enemyType = enemy.type || "skeleton";
      const base = this.rules.enemyBase[enemyType] || 150;
      const hazardBonus = this.rules.hazardBonus[cause] || 0;
      const isHazard = hazardBonus > 0;

      this.stats.defeated += 1;
      if (isHazard) {
        this.stats.hazardKills += 1;
        if (cause === "spikes") this.stats.spikeKills += 1;
        if (cause === "pit") this.stats.pitKills += 1;

        // Rally heal every N hazard KOs to reward skillful knockback positioning
        const every = this.rules.rallyHealEveryHazardKills || 5;
        if (
          knight &&
          !knight.dead &&
          this.stats.hazardKills % every === 0 &&
          typeof knight.heal === "function"
        ) {
          const healed = knight.heal(this.rules.rallyHealAmount || 10);
          if (healed > 0 && effects) {
            effects.spawnPopup(
              knight.x,
              knight.y - knight.height - 20,
              `+${healed} HP RALLY!`,
              { color: "#80f59b", size: 13, maxLife: 0.9 }
            );
          }
        }
      }

      const totalRaw = base + hazardBonus;
      const popColor =
        cause === "pit"
          ? "#ffaa54"
          : cause === "spikes"
            ? "#ff8f7a"
            : "#f7d58b";
      const popY = Math.min(enemy.y, this.config.arena.groundY) - enemy.height - 26;

      return this.addPoints(totalRaw, effects, enemy.x, popY, popColor);
    }
  }

  KK.ScoreManager = ScoreManager;
})(window);
