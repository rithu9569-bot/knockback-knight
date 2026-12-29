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
      moveSpeed: 96,
      preferDist: 78,
      bodyColor: "#537544",
      bodyDark: "#314828",
      clothColor: "#6d3b2c",
      accentColor: "#b88a4a",
      eyeColor: "#ffd86b",
      debrisColor: "#607d4f",
    },
    skeleton: {
      name: "Skeleton",
      width: 36,
      height: 58,
      mass: 1.0,
      maxHp: 74,
      moveSpeed: 74,
      preferDist: 86,
      bodyColor: "#d9d2bf",
      bodyDark: "#8c8472",
      clothColor: "#424a5e",
      accentColor: "#7c88a3",
      eyeColor: "#76e0d2",
      debrisColor: "#ded7c5",
    },
    brute: {
      name: "Iron Brute",
      width: 46,
      height: 70,
      mass: 1.42,
      maxHp: 112,
      moveSpeed: 54,
      preferDist: 92,
      bodyColor: "#495368",
      bodyDark: "#242936",
      clothColor: "#5a222b",
      accentColor: "#b5853b",
      eyeColor: "#ff6b3d",
      debrisColor: "#5f6a82",
    },
  });

  /**
   * Medieval fantasy arena enemy with mass-scaled knockback response,
   * hit flash, tumble recoil, diegetic HP bar, and crisp procedural sprite art.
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
      this.dead = false;

      this.grounded = y >= this.arena.groundY;
      this.knockbackTimer = 0;
      this.hitFlashTimer = 0;
      this.lastHitAttackId = -1;
      this.tumbleAngle = 0;
      this.tumbleSpin = 0;

      this.scaleX = 1;
      this.scaleY = 1;
      this.animTime = Math.random() * 10;
      this.walkCycle = Math.random() * 6;
      this.attackHintTimer = 0;
    }

    getBodyHitbox() {
      return {
        x: this.x - this.width * 0.5,
        y: this.y - this.height,
        width: this.width,
        height: this.height,
      };
    }

    takeDamage(amount) {
      if (this.dead) return;
      this.hp = Math.max(0, this.hp - amount);
      this.hitFlashTimer = Math.max(this.hitFlashTimer, 0.13);
      if (this.hp <= 0) {
        this.dead = true;
      }
    }

    update(dt, knight, effects, callbacks) {
      if (this.dead) return;

      this.animTime += dt;

      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      }

      if (this.knockbackTimer > 0) {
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
        // Recover upright posture and gently pursue the knight
        this.tumbleAngle += (0 - this.tumbleAngle) * Math.min(1, dt * 12);
        this.tumbleSpin = 0;

        if (knight && this.grounded) {
          const dx = knight.x - this.x;
          const dist = Math.abs(dx);
          this.facing = dx >= 0 ? 1 : -1;

          if (dist > 34) {
            const targetVx = this.facing * this.spec.moveSpeed;
            this.vx += (targetVx - this.vx) * Math.min(1, dt * 6);
            this.walkCycle += dt * (this.spec.moveSpeed * 0.11);
          } else {
            this.vx += (0 - this.vx) * Math.min(1, dt * 8);
          }
        }
      }

      // Apply gravity, friction, and iron wall bounce physics
      KK.Physics.stepBody(this, dt, this.config, effects, {
        onWallSlam: (body, slamDamage, impactSpeed) => {
          body.takeDamage(slamDamage);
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

    render(ctx) {
      if (this.dead) return;

      // Ground contact shadow
      const heightAbove = Math.max(0, this.arena.groundY - this.y);
      const shadowScale = Math.max(0.32, Math.min(1, 1 - heightAbove / 240));
      ctx.fillStyle = `rgba(8, 10, 18, ${(0.42 * shadowScale).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        this.x,
        this.arena.groundY + 1,
        this.width * 0.56 * shadowScale,
        5 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Speed streak lines when knocked back hard
      if (this.knockbackTimer > 0 && Math.abs(this.vx) > 200) {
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
      ctx.translate(this.x, this.y);
      ctx.scale(this.facing * this.scaleX, this.scaleY);

      const bob = this.knockbackTimer > 0 ? 0 : Math.abs(Math.sin(this.walkCycle)) * 2.5;
      ctx.translate(0, -this.height * 0.5 - bob);
      ctx.rotate(this.knockbackTimer > 0 ? this.tumbleAngle * this.facing * 0.14 : 0);
      ctx.translate(0, this.height * 0.5);

      if (this.type === "goblin") {
        this._drawGoblin(ctx);
      } else if (this.type === "brute") {
        this._drawBrute(ctx);
      } else {
        this._drawSkeleton(ctx);
      }

      // Crisp white impact flash overlay
      if (this.hitFlashTimer > 0) {
        ctx.globalAlpha = Math.min(0.8, this.hitFlashTimer * 6);
        ctx.fillStyle = "#fff8df";
        ctx.beginPath();
        ctx.ellipse(0, -this.height * 0.5, this.width * 0.55, this.height * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      // Compact diegetic HP bar above enemy
      this._drawHealthBar(ctx);
    }

    _drawGoblin(ctx) {
      const s = this.spec;
      const stride = Math.sin(this.walkCycle) * 5;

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

      // Notched dagger
      ctx.fillStyle = "#b8c2d6";
      ctx.beginPath();
      ctx.moveTo(10, -24);
      ctx.lineTo(24, -29);
      ctx.lineTo(21, -21);
      ctx.lineTo(10, -20);
      ctx.closePath();
      ctx.fill();
    }

    _drawSkeleton(ctx) {
      const s = this.spec;
      const stride = Math.sin(this.walkCycle) * 6;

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

      // Rusted short sword
      ctx.fillStyle = "#95a0b5";
      ctx.fillRect(12, -31, 22, 4);
      ctx.fillStyle = "#6e5230";
      ctx.fillRect(10, -35, 3, 12);
    }

    _drawBrute(ctx) {
      const s = this.spec;
      const stride = Math.sin(this.walkCycle) * 5;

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

      // Heavy iron war maul
      ctx.fillStyle = "#5c422c";
      ctx.fillRect(15, -45, 5, 30);
      ctx.fillStyle = "#6e788f";
      ctx.fillRect(10, -51, 16, 11);
      ctx.strokeStyle = s.accentColor;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(10, -51, 16, 11);
    }

    _drawHealthBar(ctx) {
      const barW = Math.max(30, this.width - 2);
      const barH = 5;
      const x = this.x - barW * 0.5;
      const y = this.y - this.height - 13;
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));

      ctx.fillStyle = "rgba(10, 11, 18, 0.78)";
      ctx.fillRect(x - 1, y - 1, barW + 2, barH + 2);

      const barColor =
        ratio > 0.55 ? "#c8464b" : ratio > 0.25 ? "#e68a39" : "#f5c25b";
      ctx.fillStyle = barColor;
      ctx.fillRect(x, y, barW * ratio, barH);
    }
  }

  KK.Enemy = Enemy;
  KK.ENEMY_TYPES = Object.keys(ARCHETYPES);
})(window);
