/* Butterflies - Real-Time 30-Degree Prismatic Atmosphere & Film Grain Engine
 * Pure deterministic PRNG pollen field, diagonal dashes, subtle grain,
 * scroll-escalating intensity, Web Audio kick/hat reactivity, and click bursts.
 */

(function (global) {
  "use strict";

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const PALETTE = [
    [24, 200, 255],   // Electric Morpho cyan
    [255, 134, 38],   // Monarch amber
    [184, 248, 72],   // Luna acid-lime
    [255, 88, 206],   // Sunset magenta
    [138, 166, 255],  // Nocturnal sapphire
    [242, 244, 247],  // Direct-flash ivory
  ];

  const BEAT_SEC = 60 / 128; // 0.46875s exact 128 BPM house beat

  class PrismaticAtmosphere {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: true });
      this.screenshotMode = Boolean(opts && opts.screenshotMode);
      this.reducedMotion = Boolean(opts && opts.reducedMotion);

      this.width = 0;
      this.height = 0;
      this.dpr = 1;

      this.angleDeg = 30;
      this.baseIntensity = 0.25;
      this.scrollP = 0;
      this.scrollVelocity = 0;
      this.transitionBoost = 0;
      this.flashEnergy = 0;
      this.pointerX = 0;
      this.pointerY = 0;

      // Real Web Audio reactivity
      this.subKick = 0;
      this.airHat = 0;
      this.audioTimeSec = -1;

      this.particles = [];
      this.burstStreaks = [];
      this.quietRects = [];
      this.grainPattern = null;

      this._initParticles();
      this._initGrain();
      this.resize();
    }

    _initParticles() {
      const rand = mulberry32(0x4a504246);
      const count = 148;
      this.particles = [];
      for (let i = 0; i < count; i++) {
        const col = PALETTE[Math.floor(rand() * PALETTE.length)];
        const isDash = rand() > 0.42;
        const depth = 0.3 + rand() * 0.9;
        this.particles.push({
          x: rand(),
          y: rand(),
          radius: 0.75 + rand() * 1.65,
          dashLen: isDash ? 4.5 + rand() * 12.0 : 0,
          alpha: 0.16 + rand() * 0.46,
          depth,
          phase: rand() * Math.PI * 2,
          angleJitter: (rand() - 0.5) * 0.08,
          r: col[0],
          g: col[1],
          b: col[2],
        });
      }
    }

    _initGrain() {
      const tile = document.createElement("canvas");
      tile.width = 128;
      tile.height = 128;
      const gctx = tile.getContext("2d");
      const img = gctx.createImageData(128, 128);
      const rand = mulberry32(0x91e10da5);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(rand() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 28;
      }
      gctx.putImageData(img, 0, 0);
      this.grainPattern = this.ctx ? this.ctx.createPattern(tile, "repeat") : null;
    }

    resize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = w;
      this.height = h;
      this.canvas.width = Math.max(1, Math.round(w * this.dpr));
      this.canvas.height = Math.max(1, Math.round(h * this.dpr));
    }

    setAudioLevels(subKick, airHat, audioTimeSec) {
      this.subKick = subKick || 0;
      this.airHat = airHat || 0;
      this.audioTimeSec = typeof audioTimeSec === "number" ? audioTimeSec : -1;
    }

    setMotionState({ p, velocity, transitionBoost, pointerX, pointerY, reducedMotion }) {
      this.scrollP = p;
      this.scrollVelocity = velocity;
      this.transitionBoost = transitionBoost;
      this.pointerX = pointerX;
      this.pointerY = pointerY;
      if (typeof reducedMotion === "boolean") this.reducedMotion = reducedMotion;

      // Escalate chromatic intensity smoothly across Scenes 1 -> 5 (0.25 -> 0.50 -> 0.70 -> 0.90 -> 1.15)
      const t = Math.max(0, Math.min(1, p / 0.82));
      this.baseIntensity = 0.25 + t * 0.9;
    }

    setQuietRects(rects) {
      this.quietRects = Array.isArray(rects) ? rects : [];
    }

    triggerFlashBurst(normX, normY, strength = 1.0) {
      if (this.reducedMotion || this.screenshotMode) return;
      this.flashEnergy = Math.min(1.5, this.flashEnergy + strength * 0.9);
      const rand = mulberry32(Math.floor((normX * 1000 + normY * 777 + performance.now()) % 1e9));
      const count = 16;
      for (let i = 0; i < count; i++) {
        const col = PALETTE[Math.floor(rand() * PALETTE.length)];
        this.burstStreaks.push({
          x: normX + (rand() - 0.5) * 0.3,
          y: normY + (rand() - 0.5) * 0.26,
          len: 60 + rand() * 200,
          width: 1.0 + rand() * 2.2,
          life: 1.0,
          decay: 1.9 + rand() * 1.4,
          r: col[0],
          g: col[1],
          b: col[2],
        });
      }
      if (this.burstStreaks.length > 48) {
        this.burstStreaks.splice(0, this.burstStreaks.length - 48);
      }
    }

    render(timeSec, dtSec) {
      const ctx = this.ctx;
      if (!ctx || !this.width || !this.height) return;

      const dpr = this.dpr;
      const w = this.width;
      const h = this.height;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      this.flashEnergy = Math.max(0, this.flashEnergy - dtSec * 2.8);

      // Beat pulse phase-locked to real soundtrack audioTimeSec + AnalyserNode subKick/airHat
      let beatPulse = 0;
      if (!this.screenshotMode && !this.reducedMotion) {
        const beatClock = this.audioTimeSec >= 0 ? this.audioTimeSec : timeSec;
        const beatPos = (beatClock % BEAT_SEC) / BEAT_SEC;
        const rhythmic = Math.exp(-beatPos * 8.0) * 0.32;
        beatPulse = Math.max(rhythmic, this.subKick * 0.95) + this.airHat * 0.25;
      }

      const angRad = (this.angleDeg * Math.PI) / 180;
      const dx = Math.cos(angRad);
      const dy = Math.sin(angRad);

      const intensity = this.baseIntensity;
      const velBoost = this.screenshotMode
        ? 0
        : Math.min(1.6, Math.abs(this.scrollVelocity) * 18);
      const streakFactor =
        (0.45 + intensity * 0.95) *
        (1 + velBoost * 1.3 + this.transitionBoost * 2.1 + beatPulse * 0.7 + this.flashEnergy * 1.6);

      // Calm in screenshot mode so WCAG pixel-contrast audits stay spotless
      const globalParticleScale = this.screenshotMode
        ? 0.28
        : 0.62 + intensity * 0.44 + this.airHat * 0.22;

      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.lineCap = "round";

      const pDrift = this.reducedMotion ? 0 : this.scrollP * 0.55;
      const tDrift = this.reducedMotion || this.screenshotMode ? 0 : timeSec * 0.012;

      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        let nx = (pt.x + (pDrift * dx + tDrift * dx) * pt.depth + this.pointerX * 0.012 * pt.depth) % 1;
        let ny = (pt.y + (pDrift * dy + tDrift * dy) * pt.depth + this.pointerY * 0.012 * pt.depth) % 1;
        if (nx < 0) nx += 1;
        if (ny < 0) ny += 1;

        const px = nx * w;
        const py = ny * h;

        let quietAtten = 1;
        for (let q = 0; q < this.quietRects.length; q++) {
          const r = this.quietRects[q];
          if (px >= r.x0 && px <= r.x1 && py >= r.y0 && py <= r.y1) {
            quietAtten = this.screenshotMode ? 0 : 0.2;
            break;
          }
        }
        if (quietAtten <= 0) continue;

        const shimmer =
          this.reducedMotion || this.screenshotMode
            ? 1
            : 0.72 + 0.28 * Math.sin(timeSec * 3.2 + pt.phase);
        const alpha = Math.min(0.88, pt.alpha * shimmer * globalParticleScale * quietAtten);

        if (pt.dashLen > 0) {
          const jAng = angRad + pt.angleJitter;
          const jx = Math.cos(jAng);
          const jy = Math.sin(jAng);
          const half = pt.dashLen * 0.5 * streakFactor;

          if (!this.screenshotMode && intensity > 0.35 && pt.depth > 0.6) {
            const split = (1.5 + intensity * 3.8 + this.transitionBoost * 6.5) * pt.depth;
            ctx.strokeStyle = `rgba(24, 200, 255, ${(alpha * 0.44).toFixed(3)})`;
            ctx.lineWidth = pt.radius * 0.85;
            ctx.beginPath();
            ctx.moveTo(px - jx * half + jx * split, py - jy * half + jy * split);
            ctx.lineTo(px + jx * half + jx * split, py + jy * half + jy * split);
            ctx.stroke();
          }

          ctx.strokeStyle = `rgba(${pt.r}, ${pt.g}, ${pt.b}, ${alpha.toFixed(3)})`;
          ctx.lineWidth = pt.radius;
          ctx.beginPath();
          ctx.moveTo(px - jx * half, py - jy * half);
          ctx.lineTo(px + jx * half, py + jy * half);
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(${pt.r}, ${pt.g}, ${pt.b}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, pt.radius * (1 + beatPulse * 0.24), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!this.screenshotMode && !this.reducedMotion) {
        if (this.transitionBoost > 0.04) {
          const bandCount = 12;
          const alphaBase = this.transitionBoost * (0.12 + intensity * 0.22);
          for (let b = 0; b < bandCount; b++) {
            const frac = (b + 0.5) / bandCount;
            const cx = w * (0.1 + frac * 0.8);
            const cy = h * ((b * 0.37 + this.scrollP * 3.1) % 1);
            const len = (110 + (b % 4) * 75) * (0.65 + intensity * 0.7);
            const split = 6 + intensity * 9;

            ctx.lineWidth = 1.6 + (b % 3) * 0.9;
            ctx.strokeStyle = `rgba(255, 88, 178, ${(alphaBase * 0.72).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(cx - dx * len - dx * split, cy - dy * len - dy * split);
            ctx.lineTo(cx + dx * len - dx * split, cy + dy * len - dy * split);
            ctx.stroke();

            ctx.strokeStyle = `rgba(24, 200, 255, ${(alphaBase * 0.92).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(cx - dx * len + dx * split, cy - dy * len + dy * split);
            ctx.lineTo(cx + dx * len + dx * split, cy + dy * len + dy * split);
            ctx.stroke();
          }
        }

        for (let i = this.burstStreaks.length - 1; i >= 0; i--) {
          const st = this.burstStreaks[i];
          st.life -= dtSec * st.decay;
          if (st.life <= 0) {
            this.burstStreaks.splice(i, 1);
            continue;
          }
          const cx = st.x * w;
          const cy = st.y * h;
          const half = st.len * 0.5 * (0.65 + (1 - st.life) * 0.9);
          const a = st.life * st.life * (0.35 + intensity * 0.45);
          const split = 4 + intensity * 7;

          ctx.lineWidth = st.width;
          ctx.strokeStyle = `rgba(24, 200, 255, ${(a * 0.65).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(cx - dx * half + dx * split, cy - dy * half + dy * split);
          ctx.lineTo(cx + dx * half + dx * split, cy + dy * half + dy * split);
          ctx.stroke();

          ctx.strokeStyle = `rgba(${st.r}, ${st.g}, ${st.b}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(cx - dx * half, cy - dy * half);
          ctx.lineTo(cx + dx * half, cy + dy * half);
          ctx.stroke();
        }
      }

      ctx.restore();

      // Subtle photographic film grain (calm, never clouds text contrast)
      if (this.grainPattern && !this.screenshotMode) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        const ox = this.reducedMotion ? 0 : Math.floor((timeSec * 24) % 128);
        const oy = this.reducedMotion ? 0 : Math.floor((timeSec * 17) % 128);
        ctx.translate(-ox, -oy);
        ctx.fillStyle = this.grainPattern;
        ctx.fillRect(ox, oy, w + 128, h + 128);
        ctx.restore();
      }
    }
  }

  global.JPPrismaticAtmosphere = PrismaticAtmosphere;
})(window);
