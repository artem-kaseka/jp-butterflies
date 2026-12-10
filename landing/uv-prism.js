/* Butterflies - WebGL2 Iridescent Pollen Wake, 35mm Xenon Atmospheric Flare &
 * Aspect-Corrected 30-Degree Optical Prism Glint Wavefront Overlay.
 * Single fullscreen fragment shader with auto-idle (0 GPU cost when transparent),
 * quiet-rect text protection, real-time Web Audio reactivity, and 2D fallback.
 */

(function (global) {
  "use strict";

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  const UV_VS = `#version 300 es
    precision highp float;
    in vec2 aPos;
    out vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const UV_FS = `#version 300 es
    precision highp float;

    in vec2 vUv;

    uniform vec2 uResolution;
    uniform float uTime;

    // Feature A: Orbiting Iridescent Pollen Wake + Whisper Soft Optical Air Glow
    uniform vec2 uPointer;      // normalized [0..1] (0,0 = top-left)
    uniform vec2 uPointerVel;   // CSS px/sec
    uniform float uLoupeAlpha;  // 0..1

    // Feature B: Up to 2 simultaneous 240ms 35mm Xenon Atmospheric Flare Pops
    // xy = norm [0..1], z = progress [0..1] (<0 inactive), w = strength
    uniform vec4 uStrobe0;
    uniform vec4 uStrobe1;

    // Feature C: Aspect-corrected 30-deg Optical Prism Glint Wavefront
    uniform float uWaveProg;    // 0..1
    uniform float uWaveDir;     // +1 (TL->BR) or -1 (BR->TL)
    uniform float uWaveInt;     // 0..1.5

    // Feature D: Web Audio reactivity
    uniform float uSubKick;     // 0..1
    uniform float uAirHat;      // 0..1

    // Quiet text/header protection rects in CSS pixels (x0, y0, x1, y1)
    uniform int uQuietCount;
    uniform vec4 uQuietRects[8];

    out vec4 fragColor;

    const vec2 DIAG30 = vec2(0.8660254, 0.5);
    const vec2 TANG30 = vec2(-0.5, 0.8660254);

    // 4-stop thin-film tetrachromat spectrum:
    // Ultraviolet (#7c3aff) -> Cobalt (#1877ff) -> Electric Cyan (#18e0ff) -> Emerald (#38f5a8)
    vec3 thinFilmSpectrum(float t) {
      float f = fract(t);
      vec3 cUV = vec3(0.486, 0.227, 1.000);
      vec3 cCob = vec3(0.094, 0.467, 1.000);
      vec3 cCyn = vec3(0.094, 0.878, 1.000);
      vec3 cEm = vec3(0.220, 0.961, 0.659);
      if (f < 0.25) return mix(cUV, cCob, f * 4.0);
      if (f < 0.50) return mix(cCob, cCyn, (f - 0.25) * 4.0);
      if (f < 0.75) return mix(cCyn, cEm, (f - 0.50) * 4.0);
      return mix(cEm, cUV, (f - 0.75) * 4.0);
    }

    // Soft feathered quiet-rect mask: 1.0 outside text boxes, 0.14 inside
    float computeQuietMask(vec2 px) {
      float mask = 1.0;
      for (int i = 0; i < 8; i++) {
        if (i >= uQuietCount) break;
        vec4 r = uQuietRects[i];
        vec2 dBox = max(max(r.xy - px, px - r.zw), vec2(0.0));
        float outsideDist = length(dBox);
        float m = mix(0.14, 1.0, smoothstep(0.0, 28.0, outsideDist));
        mask = min(mask, m);
      }
      return mask;
    }

    // Feature B: 240ms 35mm Xenon flash core + widened soft atmospheric 30-deg RGB flare ribbon
    // (Zero closed circular rings)
    vec3 evalStrobe(vec2 px, vec4 st) {
      if (st.z < 0.0 || st.z >= 1.0 || st.w <= 0.001) return vec3(0.0);

      float t = st.z;
      float strength = st.w;
      vec2 center = st.xy * uResolution;
      vec2 d = px - center;
      float dist = length(d);

      float easeOut = 1.0 - pow(1.0 - t, 3.0);
      float env = pow(1.0 - t, 1.45) * strength;

      // 1. Crisp 35mm Xenon flash core
      float hotCore = exp(-dist / mix(20.0, 72.0, t)) * exp(-t * 5.2) * strength;
      vec3 coreCol = vec3(0.96, 0.985, 1.0) * hotCore * 0.92;

      // 2. Widened soft atmospheric 30-degree RGB flare ribbon
      float along = dot(d, DIAG30);
      float perp = dot(d, TANG30);
      float span = mix(85.0, 580.0 * clamp(strength, 0.7, 1.4), easeOut);
      float ribbonW = mix(10.0, 34.0, t);
      float rgbOff = mix(4.0, 18.0, easeOut);

      float alongEnv = exp(-abs(along) / max(span, 1.0));
      float gBand = exp(-abs(perp) / max(ribbonW * 0.72, 1.0)) * alongEnv;
      float rBand = exp(-abs(perp - rgbOff) / max(ribbonW, 1.0)) * alongEnv;
      float bBand = exp(-abs(perp + rgbOff) / max(ribbonW, 1.0)) * alongEnv;

      float frontPulse = exp(-abs(abs(along) - span * 0.56) / 64.0) * 0.45 + 0.55;
      vec3 ribbonCol = vec3(
        rBand * 0.92 + gBand * 0.78,
        gBand * 0.94 + bBand * 0.40,
        bBand * 1.00 + gBand * 0.85
      ) * frontPulse * 0.42;

      float audioSpark = 1.0 + uSubKick * 0.20 + uAirHat * 0.16;
      return ribbonCol * env * audioSpark + coreCol;
    }

    // Feature C: Razor-thin aspect-corrected 30-degree optical prism glint wavefront
    vec3 evalWavefront(vec2 px) {
      if (uWaveInt <= 0.002 || uWaveProg <= 0.002 || uWaveProg >= 0.998) {
        return vec3(0.0);
      }

      float sMax = uResolution.x * DIAG30.x + uResolution.y * DIAG30.y;
      float sPx = dot(px, DIAG30);
      float distPx = uWaveDir >= 0.0
        ? (sPx - uWaveProg * sMax)
        : ((1.0 - uWaveProg) * sMax - sPx);

      // Tight optical early-out (no wide blurry lightsaber bloom)
      if (abs(distPx) > 48.0) return vec3(0.0);

      float tangCoord = dot(px, TANG30);
      float striation =
        0.86 +
        0.09 * sin(tangCoord * 0.025 + uTime * 4.2) +
        0.05 * sin(tangCoord * 0.072 - uTime * 6.8);

      float endFade = smoothstep(0.0, 0.07, uWaveProg) * smoothstep(1.0, 0.93, uWaveProg);
      float amp = uWaveInt * endFade * striation * (1.0 + uSubKick * 0.18 + uAirHat * 0.14);

      // Razor-thin optical prism glint: crisp core + tight subtle cyan/magenta edge split, zero bloom
      float coreWhite = exp(-abs(distPx) / 2.2);
      float bandCyan = exp(-abs(distPx - 5.5) / 5.5);
      float bandMagenta = exp(-abs(distPx + 5.5) / 5.5);

      vec3 col =
        vec3(0.96, 0.985, 1.0) * coreWhite * 0.55 +
        vec3(0.094, 0.878, 1.0) * bandCyan * 0.34 +
        vec3(0.92, 0.24, 0.78) * bandMagenta * 0.28;

      return col * amp;
    }

    // Feature A: Refined orbiting iridescent pollen vortex wake + whisper-subtle air glow
    // (Zero closed circular rings, zero wireframe hex grid)
    vec3 evalUVLoupe(vec2 px) {
      if (uLoupeAlpha <= 0.002) return vec3(0.0);

      vec2 ptrPx = uPointer * uResolution;
      vec2 delta = px - ptrPx;

      float speed = length(uPointerVel);
      vec2 velDir = speed > 1.0 ? (uPointerVel / speed) : vec2(1.0, 0.0);

      float baseR = 178.0 + uSubKick * 9.0;
      float rPx = length(delta);
      float rNorm = rPx / baseR;

      // Fast early-out outside orbiting pollen wake
      if (rNorm > 1.42) return vec3(0.0);

      float quietMask = computeQuietMask(px);

      // Smooth view-angle iridescence phase (no polar atan wrap seam)
      vec2 viewVec = uPointer - 0.5;
      float viewShift =
        length(viewVec) * 0.85 +
        (viewVec.x * 0.35 - viewVec.y * 0.25) +
        uTime * 0.06 +
        uSubKick * 0.06;

      vec3 airTint = thinFilmSpectrum(viewShift);

      // 1. Whisper-subtle soft Gaussian optical air glow (<= 0.05 alpha, zero outline)
      float airGlow = exp(-rNorm * rNorm * 2.8) * (0.042 + uSubKick * 0.008);
      vec3 airCol = mix(vec3(0.24, 0.36, 0.92), airTint, 0.55) * airGlow;

      // 2. Orbiting iridescent pollen vortex specks around cursor wake (14 delicate specks)
      vec3 vortexCol = vec3(0.0);
      vec2 wakeBias = -velDir * clamp(speed * 0.024, 0.0, 28.0);
      for (int i = 0; i < 14; i++) {
        float fi = float(i);
        float seedA = fi * 2.3999632;
        float orbitFrac = 0.28 + 0.78 * fract(fi * 0.6180339);
        float orbitR = baseR * orbitFrac;
        float angSpeed = (0.72 + 0.62 * fract(fi * 0.371)) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
        float ang = seedA + uTime * angSpeed;
        float wobble = 1.0 + 0.09 * sin(uTime * 2.2 + fi * 1.7);

        vec2 speckPos =
          ptrPx +
          wakeBias * (0.35 + 0.65 * orbitFrac) +
          vec2(cos(ang), sin(ang)) * (orbitR * wobble);
        float dSpeck = length(px - speckPos);
        float speckSize = 1.35 + fract(fi * 0.293) * 1.45;
        float dotGlow = exp(-(dSpeck * dSpeck) / (speckSize * speckSize * 2.1));
        float twinkle = 0.58 + 0.42 * sin(uTime * 4.0 + fi * 3.1) + uAirHat * 0.32;

        vortexCol += thinFilmSpectrum(viewShift + fi * 0.19) * dotGlow * twinkle * 0.48;
      }

      return (airCol + vortexCol) * uLoupeAlpha * quietMask;
    }

    void main() {
      vec2 px = vec2(vUv.x * uResolution.x, (1.0 - vUv.y) * uResolution.y);

      vec3 light = vec3(0.0);
      light += evalUVLoupe(px);
      light += evalStrobe(px, uStrobe0);
      light += evalStrobe(px, uStrobe1);
      light += evalWavefront(px);

      // Soft HDR highlight compression preserving chromatic saturation
      float peak = max(light.r, max(light.g, light.b));
      if (peak > 1.0) {
        float mapped = 1.0 - exp(-peak);
        light *= mapped / peak;
      }

      light = clamp(light, 0.0, 1.0);
      // Optimal premultiplied-alpha optical glow: 0 <= rgb <= alpha <= 1 across all compositors
      float alpha = clamp(max(light.r, max(light.g, light.b)), 0.0, 1.0);
      fragColor = vec4(light, alpha);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  class UVPrismOverlay {
    constructor(canvas, options) {
      const opts = options || {};
      const params =
        typeof window !== "undefined" && window.location
          ? new URLSearchParams(window.location.search)
          : null;

      this.canvas = canvas;
      this.screenshotMode = Boolean(opts.screenshotMode);
      this.uvPreview =
        typeof opts.uvPreview === "boolean"
          ? opts.uvPreview
          : Boolean(params && params.get("uvPreview") === "1");
      this.reducedMotion = Boolean(opts.reducedMotion);
      this.coarsePointer =
        typeof opts.coarsePointer === "boolean"
          ? opts.coarsePointer
          : Boolean(
              typeof window !== "undefined" &&
                window.matchMedia &&
                window.matchMedia("(pointer: coarse)").matches
            );
      this.enabled = true;

      this.width = 1;
      this.height = 1;
      this.dpr = 1;

      // Smooth pointer state (normalized 0..1)
      this.targetNx = 0.62;
      this.targetNy = 0.44;
      this.nx = 0.62;
      this.ny = 0.44;
      this.vxPx = 0;
      this.vyPx = 0;
      this.pointerInside = false;
      this.idleSec = 99;
      this.lastPtrTs = 0;
      this.loupeAlpha = 0;

      // 2 simultaneous 240ms Xenon atmospheric flare slots
      this.strobes = [
        { active: false, nx: 0.5, ny: 0.5, elapsed: 0, duration: 0.24, strength: 1.0 },
        { active: false, nx: 0.5, ny: 0.5, elapsed: 0, duration: 0.24, strength: 1.0 },
      ];
      this.nextStrobeSlot = 0;

      // 30-degree optical prism glint wavefront
      this.waveProg = 0;
      this.waveDir = -1;
      this.waveInt = 0;

      // Web Audio reactivity (smoothed)
      this.targetSubKick = 0;
      this.targetAirHat = 0;
      this.subKick = 0;
      this.airHat = 0;

      // Quiet rects buffer (up to 8 rects * 4 floats)
      this.quietCount = 0;
      this.quietFlat = new Float32Array(32);

      // Auto-idle tracking so 0 GPU cost when completely transparent
      this._canvasDirty = true;

      this.gl = null;
      this.ctx2d = null;
      this._initRenderer();
      this.resize();
    }

    _initRenderer() {
      let gl = null;
      try {
        gl = this.canvas.getContext("webgl2", {
          alpha: true,
          antialias: false,
          premultipliedAlpha: true,
          depth: false,
          stencil: false,
          powerPreference: "high-performance",
        });
      } catch (_) {
        gl = null;
      }

      if (gl) {
        const prog = createProgram(gl, UV_VS, UV_FS);
        if (prog) {
          this.gl = gl;
          this.prog = prog;

          const quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
          this.vao = gl.createVertexArray();
          gl.bindVertexArray(this.vao);
          this.quadBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
          gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
          const aPos = gl.getAttribLocation(prog, "aPos");
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
          gl.bindVertexArray(null);

          this.loc = {
            uResolution: gl.getUniformLocation(prog, "uResolution"),
            uTime: gl.getUniformLocation(prog, "uTime"),
            uPointer: gl.getUniformLocation(prog, "uPointer"),
            uPointerVel: gl.getUniformLocation(prog, "uPointerVel"),
            uLoupeAlpha: gl.getUniformLocation(prog, "uLoupeAlpha"),
            uStrobe0: gl.getUniformLocation(prog, "uStrobe0"),
            uStrobe1: gl.getUniformLocation(prog, "uStrobe1"),
            uWaveProg: gl.getUniformLocation(prog, "uWaveProg"),
            uWaveDir: gl.getUniformLocation(prog, "uWaveDir"),
            uWaveInt: gl.getUniformLocation(prog, "uWaveInt"),
            uSubKick: gl.getUniformLocation(prog, "uSubKick"),
            uAirHat: gl.getUniformLocation(prog, "uAirHat"),
            uQuietCount: gl.getUniformLocation(prog, "uQuietCount"),
            uQuietRects: gl.getUniformLocation(prog, "uQuietRects[0]"),
          };
          return;
        }
      }

      // Graceful 2D fallback
      this.gl = null;
      this.ctx2d = this.canvas.getContext("2d", { alpha: true });
    }

    resize() {
      const w = Math.max(1, window.innerWidth || this.canvas.clientWidth || 1280);
      const h = Math.max(1, window.innerHeight || this.canvas.clientHeight || 720);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = w;
      this.height = h;
      this.canvas.width = Math.max(1, Math.round(w * this.dpr));
      this.canvas.height = Math.max(1, Math.round(h * this.dpr));
      this._canvasDirty = true;
    }

    setPointer(nx, ny, vx, vy) {
      if (
        typeof nx !== "number" ||
        !Number.isFinite(nx) ||
        typeof ny !== "number" ||
        !Number.isFinite(ny)
      ) {
        this.clearPointer();
        return;
      }

      const clampedNx = clamp(nx, 0, 1);
      const clampedNy = clamp(ny, 0, 1);
      const now = performance.now();
      const dt = this.lastPtrTs > 0 ? clamp((now - this.lastPtrTs) / 1000, 0.004, 0.1) : 0.016;

      if (!this.pointerInside) {
        this.nx = clampedNx;
        this.ny = clampedNy;
      }

      let velX = ((clampedNx - this.targetNx) * this.width) / dt;
      let velY = ((clampedNy - this.targetNy) * this.height) / dt;

      if (
        typeof vx === "number" &&
        Number.isFinite(vx) &&
        typeof vy === "number" &&
        Number.isFinite(vy)
      ) {
        const mag = Math.hypot(vx, vy);
        if (mag > 0.0001 && mag < 25) {
          velX = vx * this.width;
          velY = vy * this.height;
        } else if (mag >= 25) {
          velX = vx;
          velY = vy;
        }
      }

      this.targetNx = clampedNx;
      this.targetNy = clampedNy;
      this.vxPx = lerp(this.vxPx, clamp(velX, -3200, 3200), 0.45);
      this.vyPx = lerp(this.vyPx, clamp(velY, -3200, 3200), 0.45);
      this.pointerInside = true;
      this.idleSec = 0;
      this.lastPtrTs = now;
    }

    clearPointer() {
      this.pointerInside = false;
    }

    setQuietRects(rects) {
      if (!Array.isArray(rects) || rects.length === 0) {
        this.quietCount = 0;
        return;
      }
      const n = Math.min(8, rects.length);
      this.quietCount = n;
      for (let i = 0; i < n; i++) {
        const r = rects[i];
        const o = i * 4;
        this.quietFlat[o] = typeof r.x0 === "number" ? r.x0 : typeof r.left === "number" ? r.left : 0;
        this.quietFlat[o + 1] = typeof r.y0 === "number" ? r.y0 : typeof r.top === "number" ? r.top : 0;
        this.quietFlat[o + 2] = typeof r.x1 === "number" ? r.x1 : typeof r.right === "number" ? r.right : 0;
        this.quietFlat[o + 3] = typeof r.y1 === "number" ? r.y1 : typeof r.bottom === "number" ? r.bottom : 0;
      }
    }

    triggerStrobe(nx, ny, strength) {
      if (this.reducedMotion || (this.screenshotMode && !this.uvPreview)) return;
      const slot = this.strobes[this.nextStrobeSlot];
      this.nextStrobeSlot = (this.nextStrobeSlot + 1) % this.strobes.length;
      slot.active = true;
      slot.nx = clamp(typeof nx === "number" && Number.isFinite(nx) ? nx : 0.5, 0, 1);
      slot.ny = clamp(typeof ny === "number" && Number.isFinite(ny) ? ny : 0.5, 0, 1);
      slot.elapsed = 0;
      slot.duration = 0.24;
      slot.strength = clamp(
        typeof strength === "number" && Number.isFinite(strength) ? strength : 1.0,
        0.2,
        1.6
      );
    }

    setTransitionWavefront(progress, direction, intensity) {
      const p = typeof progress === "number" && Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
      const dir = typeof direction === "number" && Number.isFinite(direction) ? (direction >= 0 ? 1 : -1) : -1;
      const inten =
        typeof intensity === "number" && Number.isFinite(intensity) ? clamp(intensity, 0, 1.5) : 1.0;

      this.waveProg = p;
      this.waveDir = dir;
      this.waveInt = p > 0.002 && p < 0.998 ? inten : 0;
    }

    setAudioLevels(subKick, airHat) {
      this.targetSubKick =
        typeof subKick === "number" && Number.isFinite(subKick) ? clamp(subKick, 0, 1) : 0;
      this.targetAirHat =
        typeof airHat === "number" && Number.isFinite(airHat) ? clamp(airHat, 0, 1) : 0;
    }

    setReducedMotion(bool) {
      this.reducedMotion = Boolean(bool);
      if (this.reducedMotion) {
        this.loupeAlpha = 0;
        this.strobes[0].active = false;
        this.strobes[1].active = false;
      }
    }

    setEnabled(bool) {
      this.enabled = Boolean(bool);
    }

    _clearCanvas() {
      if (this.gl) {
        const gl = this.gl;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else if (this.ctx2d) {
        this.ctx2d.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx2d.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
      this._canvasDirty = false;
    }

    render(timeSec, dtSec) {
      const dt = clamp(typeof dtSec === "number" && Number.isFinite(dtSec) ? dtSec : 0.016, 0.001, 0.05);
      const t = typeof timeSec === "number" && Number.isFinite(timeSec) ? timeSec : 0;

      if (!this.enabled) {
        if (this._canvasDirty) this._clearCanvas();
        return;
      }

      // Smooth audio levels (fast attack, smooth release)
      const kickRate = this.targetSubKick > this.subKick ? 26 : 9;
      const hatRate = this.targetAirHat > this.airHat ? 28 : 11;
      this.subKick += (this.targetSubKick - this.subKick) * Math.min(1, dt * kickRate);
      this.airHat += (this.targetAirHat - this.airHat) * Math.min(1, dt * hatRate);

      // Update pollen wake opacity & pointer smoothing
      const allowLoupe =
        !this.reducedMotion &&
        !this.coarsePointer &&
        (!this.screenshotMode || this.uvPreview);

      if (this.uvPreview && this.screenshotMode) {
        this.nx = this.targetNx;
        this.ny = this.targetNy;
        this.vxPx = 120;
        this.vyPx = -45;
        this.loupeAlpha = 0.85;
      } else if (allowLoupe) {
        this.idleSec += dt;
        const ptrLerp = 1 - Math.exp(-dt * 16);
        this.nx += (this.targetNx - this.nx) * ptrLerp;
        this.ny += (this.targetNy - this.ny) * ptrLerp;

        const velDecay = Math.exp(-dt * 9);
        this.vxPx *= velDecay;
        this.vyPx *= velDecay;

        // Graceful fade-out after 1.8s -> 2.5s idle or pointer leave
        let targetAlpha = 0;
        if (this.pointerInside && this.idleSec < 2.5) {
          targetAlpha = this.idleSec < 1.8 ? 0.86 : 0.86 * clamp(1 - (this.idleSec - 1.8) / 0.7, 0, 1);
        }
        const alphaRate = targetAlpha > this.loupeAlpha ? 10 : 5.5;
        this.loupeAlpha += (targetAlpha - this.loupeAlpha) * (1 - Math.exp(-dt * alphaRate));
        if (this.loupeAlpha < 0.002) this.loupeAlpha = 0;
      } else {
        this.loupeAlpha = 0;
      }

      // Advance 240ms Xenon atmospheric flares
      let anyStrobe = false;
      for (let i = 0; i < this.strobes.length; i++) {
        const s = this.strobes[i];
        if (!s.active) continue;
        s.elapsed += dt;
        if (s.elapsed >= s.duration) {
          s.active = false;
          s.elapsed = s.duration;
        } else {
          anyStrobe = true;
        }
      }

      const waveActive =
        !this.reducedMotion &&
        this.waveInt > 0.002 &&
        this.waveProg > 0.002 &&
        this.waveProg < 0.998;

      // Auto-idle: 0 GPU draw calls when every optical layer is transparent
      if (this.loupeAlpha <= 0.002 && !anyStrobe && !waveActive) {
        if (this._canvasDirty) this._clearCanvas();
        return;
      }

      this._canvasDirty = true;

      if (this.gl) {
        this._renderWebGL(t, waveActive);
      } else if (this.ctx2d) {
        this._render2DFallback(t, waveActive);
      }
    }

    _renderWebGL(timeSec, waveActive) {
      const gl = this.gl;
      const loc = this.loc;

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.disable(gl.BLEND);
      gl.useProgram(this.prog);
      gl.bindVertexArray(this.vao);

      gl.uniform2f(loc.uResolution, this.width, this.height);
      gl.uniform1f(loc.uTime, timeSec);

      gl.uniform2f(loc.uPointer, this.nx, this.ny);
      gl.uniform2f(loc.uPointerVel, this.vxPx, this.vyPx);
      gl.uniform1f(loc.uLoupeAlpha, this.loupeAlpha);

      const s0 = this.strobes[0];
      const s1 = this.strobes[1];
      gl.uniform4f(
        loc.uStrobe0,
        s0.nx,
        s0.ny,
        s0.active ? clamp(s0.elapsed / s0.duration, 0, 1) : -1.0,
        s0.strength
      );
      gl.uniform4f(
        loc.uStrobe1,
        s1.nx,
        s1.ny,
        s1.active ? clamp(s1.elapsed / s1.duration, 0, 1) : -1.0,
        s1.strength
      );

      gl.uniform1f(loc.uWaveProg, this.waveProg);
      gl.uniform1f(loc.uWaveDir, this.waveDir);
      gl.uniform1f(loc.uWaveInt, waveActive ? this.waveInt : 0.0);

      gl.uniform1f(loc.uSubKick, this.subKick);
      gl.uniform1f(loc.uAirHat, this.airHat);

      gl.uniform1i(loc.uQuietCount, this.quietCount);
      if (this.quietCount > 0 && loc.uQuietRects) {
        gl.uniform4fv(loc.uQuietRects, this.quietFlat);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);
    }

    _render2DFallback(timeSec, waveActive) {
      const ctx = this.ctx2d;
      const w = this.width;
      const h = this.height;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.globalCompositeOperation = "screen";

      // Feature A fallback: whisper-soft air glow + orbiting iridescent pollen specks (no circle outline)
      if (this.loupeAlpha > 0.01) {
        const cx = this.nx * w;
        const cy = this.ny * h;
        const r = 178 + this.subKick * 9;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, `rgba(24, 224, 255, ${(this.loupeAlpha * 0.045).toFixed(3)})`);
        grad.addColorStop(1, "rgba(124, 58, 255, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();

        const palette = [
          "124, 58, 255",
          "24, 119, 255",
          "24, 224, 255",
          "56, 245, 168",
        ];
        for (let i = 0; i < 14; i++) {
          const orbitFrac = 0.28 + 0.78 * ((i * 0.6180339) % 1);
          const orbitR = r * orbitFrac;
          const angSpeed = (0.72 + 0.62 * ((i * 0.371) % 1)) * (i % 2 === 0 ? 1 : -1);
          const ang = i * 2.3999632 + timeSec * angSpeed;
          const sx = cx + Math.cos(ang) * orbitR;
          const sy = cy + Math.sin(ang) * orbitR;
          const speckR = 1.4 + ((i * 0.293) % 1) * 1.4;
          const twinkle = 0.58 + 0.42 * Math.sin(timeSec * 4.0 + i * 3.1);
          ctx.fillStyle = `rgba(${palette[i % palette.length]}, ${(this.loupeAlpha * twinkle * 0.45).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, speckR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Feature B fallback: Xenon flash core + soft 30-deg flare ribbon (no closed circle)
      for (let i = 0; i < this.strobes.length; i++) {
        const s = this.strobes[i];
        if (!s.active) continue;
        const p = clamp(s.elapsed / s.duration, 0, 1);
        const coreEnv = Math.exp(-p * 5.2) * s.strength;
        const ribbonEnv = Math.pow(1 - p, 1.45) * s.strength * 0.42;
        const cx = s.nx * w;
        const cy = s.ny * h;
        const coreR = 20 + 52 * p;
        const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 2.2);
        coreGrad.addColorStop(0, `rgba(245, 250, 255, ${(coreEnv * 0.85).toFixed(3)})`);
        coreGrad.addColorStop(1, "rgba(245, 250, 255, 0)");
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, coreR * 2.2, 0, Math.PI * 2);
        ctx.fill();

        const span = (85 + 480 * (1 - Math.pow(1 - p, 3))) * 0.5;
        ctx.strokeStyle = `rgba(24, 224, 255, ${(ribbonEnv * 0.7).toFixed(3)})`;
        ctx.lineWidth = 10 + 24 * p;
        ctx.beginPath();
        ctx.moveTo(cx - 0.8660254 * span, cy - 0.5 * span);
        ctx.lineTo(cx + 0.8660254 * span, cy + 0.5 * span);
        ctx.stroke();
      }

      // Feature C fallback: razor-thin 30-deg optical prism glint
      if (waveActive) {
        const sMax = w * 0.8660254 + h * 0.5;
        const sWave = this.waveDir >= 0 ? this.waveProg * sMax : (1 - this.waveProg) * sMax;
        const x0 = sWave / 0.8660254;
        const x1 = (sWave - h * 0.5) / 0.8660254;
        const alpha = Math.min(0.65, this.waveInt * Math.sin(this.waveProg * Math.PI));

        ctx.strokeStyle = `rgba(24, 224, 255, ${(alpha * 0.34).toFixed(3)})`;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(x0 + 4, 0);
        ctx.lineTo(x1 + 4, h);
        ctx.stroke();

        ctx.strokeStyle = `rgba(235, 62, 198, ${(alpha * 0.28).toFixed(3)})`;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(x0 - 4, 0);
        ctx.lineTo(x1 - 4, h);
        ctx.stroke();

        ctx.strokeStyle = `rgba(246, 250, 255, ${(alpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.lineTo(x1, h);
        ctx.stroke();
      }

      ctx.restore();
    }

    destroy() {
      if (this.gl) {
        const gl = this.gl;
        if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
        if (this.vao) gl.deleteVertexArray(this.vao);
        if (this.prog) gl.deleteProgram(this.prog);
      }
    }
  }

  global.UVPrismOverlay = UVPrismOverlay;
})(window);
