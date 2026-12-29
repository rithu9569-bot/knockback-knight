(function (global) {
  "use strict";

  const KK = (global.KnockbackKnight = global.KnockbackKnight || {});

  /**
   * Zero-dependency procedural Web Audio synthesizer for medieval combat foley.
   * Unlocks cleanly on first user interaction and works offline via file:// and HTTP.
   */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.volume = 0.42;
      this._unlocked = false;
    }

    unlock() {
      if (this._unlocked && this.ctx && this.ctx.state === "running") {
        return;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this._buildNoiseBuffer();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this._unlocked = true;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      return this.muted;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    _ready() {
      if (this.muted || !this.ctx || this.ctx.state !== "running") {
        return false;
      }
      return true;
    }

    _buildNoiseBuffer() {
      const length = this.ctx.sampleRate * 0.6;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    _noiseBurst(duration, freqStart, freqEnd, gainAmount, filterType, q) {
      if (!this._ready() || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType || "bandpass";
      filter.Q.setValueAtTime(q || 1.2, now);
      filter.frequency.setValueAtTime(freqStart, now);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEnd),
        now + duration
      );

      const gain = this.ctx.createGain();
      const peak = gainAmount * this.volume;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.02);
    }

    _tone(type, freqStart, freqEnd, duration, gainAmount) {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(30, freqEnd),
          now + duration
        );
      }

      const gain = this.ctx.createGain();
      const peak = gainAmount * this.volume;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playJump() {
      this._tone("triangle", 160, 320, 0.12, 0.2);
      this._noiseBurst(0.09, 600, 1400, 0.12, "highpass", 0.8);
    }

    playLand(hard) {
      this._tone("sine", hard ? 110 : 90, 42, hard ? 0.12 : 0.07, hard ? 0.28 : 0.14);
      this._noiseBurst(hard ? 0.11 : 0.06, 480, 120, hard ? 0.22 : 0.1, "lowpass", 0.9);
    }

    playSwing(isCharged, mode) {
      if (mode === "bash") {
        this._tone("sawtooth", 145, 72, 0.14, 0.28);
        this._noiseBurst(0.14, 900, 260, 0.34, "bandpass", 1.1);
        return;
      }
      if (mode === "launch") {
        this._noiseBurst(0.18, 420, 2100, isCharged ? 0.42 : 0.28, "bandpass", 1.4);
        this._tone("triangle", 220, 520, 0.13, isCharged ? 0.22 : 0.12);
        return;
      }
      if (mode === "low") {
        this._noiseBurst(0.19, 1300, 240, isCharged ? 0.48 : 0.32, "bandpass", 1.0);
        this._tone("triangle", 170, 82, 0.16, isCharged ? 0.28 : 0.16);
        return;
      }
      this._noiseBurst(
        isCharged ? 0.2 : 0.13,
        isCharged ? 1600 : 1200,
        280,
        isCharged ? 0.44 : 0.28,
        "bandpass",
        1.2
      );
    }

    playHit(isHeavy, isSweetSpot) {
      // Heavy meaty body thump
      this._tone("triangle", isHeavy ? 185 : 220, 54, isHeavy ? 0.17 : 0.11, isHeavy ? 0.52 : 0.34);
      // Metallic steel bite
      this._tone("square", isSweetSpot ? 680 : 510, isSweetSpot ? 320 : 210, 0.08, isSweetSpot ? 0.18 : 0.1);
      // Crunch burst
      this._noiseBurst(isHeavy ? 0.14 : 0.09, 2200, 400, isHeavy ? 0.44 : 0.28, "bandpass", 1.0);
      if (isSweetSpot) {
        this._tone("sine", 920, 1280, 0.14, 0.22);
      }
    }

    playFullCharge() {
      this._tone("triangle", 520, 780, 0.1, 0.22);
      this._tone("sine", 780, 1040, 0.18, 0.2);
    }

    playGuardBlock() {
      // Crisp forged-iron parry ring
      this._tone("square", 740, 620, 0.12, 0.18);
      this._tone("triangle", 1180, 960, 0.2, 0.22);
      this._noiseBurst(0.08, 2800, 900, 0.28, "highpass", 1.5);
    }

    playWallSlam(intensity) {
      const amt = Math.min(1, 0.55 + (intensity || 300) / 1100);
      // Deep stone-and-iron slam
      this._tone("sine", 130, 38, 0.24, 0.58 * amt);
      this._tone("triangle", 340, 118, 0.18, 0.32 * amt);
      this._noiseBurst(0.22, 1100, 140, 0.48 * amt, "lowpass", 0.9);
    }

    playChain() {
      this._tone("triangle", 310, 140, 0.11, 0.28);
      this._noiseBurst(0.09, 1600, 420, 0.24, "bandpass", 1.3);
    }

    playSpikeKill() {
      this._tone("sawtooth", 440, 110, 0.16, 0.28);
      this._tone("square", 980, 340, 0.12, 0.18);
      this._noiseBurst(0.16, 3200, 500, 0.38, "bandpass", 1.4);
    }

    playPitKill() {
      this._tone("sawtooth", 240, 52, 0.34, 0.34);
      this._noiseBurst(0.36, 950, 120, 0.48, "lowpass", 0.7);
    }

    playHurt() {
      this._tone("sawtooth", 190, 68, 0.18, 0.34);
      this._noiseBurst(0.14, 700, 180, 0.28, "lowpass", 0.9);
    }

    playEnemyKO() {
      this._tone("triangle", 260, 88, 0.22, 0.26);
      this._noiseBurst(0.2, 1400, 260, 0.24, "bandpass", 1.0);
    }

    playDefeat() {
      this._tone("sawtooth", 210, 58, 0.48, 0.34);
      this._tone("triangle", 145, 42, 0.6, 0.3);
      this._noiseBurst(0.45, 650, 90, 0.32, "lowpass", 0.8);
    }

    playTimerTick(isCritical) {
      this._tone("sine", isCritical ? 980 : 720, isCritical ? 860 : 660, 0.045, isCritical ? 0.16 : 0.09);
    }

    playTimeUp() {
      this._tone("sawtooth", 240, 120, 0.25, 0.28);
      this._tone("triangle", 180, 68, 0.42, 0.3);
    }

    playLevelClear() {
      this._tone("triangle", 440, 554, 0.12, 0.24);
      this._tone("triangle", 554, 659, 0.16, 0.24);
      this._tone("sine", 659, 880, 0.28, 0.26);
    }
  }

  KK.audio = new SoundEngine();
})(window);
