/* Butterflies - WebGL2 Tetrachromat UV Flash-Loupe, 35mm Xenon Strobe Pop &
 * Aspect-Corrected 30-Degree Prismatic Transition Wavefront Overlay.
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

    // Feature A: Tetrachromat UV Flash-Loupe
    uniform vec2 uPointer;      // normalized [0..1] (0,0 = top-left)
    uniform vec2 uPointerVel;   // CSS px/sec
    uniform float uLoupeAlpha;  // 0..1

    // Feature B: Up to 2 simultaneous 240ms Xenon Strobe Pops
    // xy = norm [0..1], z = progress [0..1] (<0 inactive), w = strength
    uniform vec4 uStrobe0;
    uniform vec4 uStrobe1;

    // Feature C: Aspect-corrected 30-deg Prismatic Transition Wavefront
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

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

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

    // Procedural hexagonal chitin micro-scale SDF in pixel space
    // Returns vec4(localX, localY, edgeDist [0..0.5], cellHash [0..1])
    vec4 hexScaleSDF(vec2 p) {
      vec2 r = vec2(1.0, 1.7320508);
      vec2 h = r * 0.5;
      vec2 a = mod(p, r) - h;
      vec2 b = mod(p - h, r) - h;
      vec2 gv = dot(a, a) < dot(b, b) ? a : b;
      vec2 id = p - gv;
      float hexD = max(abs(gv.x), dot(abs(gv), vec2(0.5, 0.8660254)));
      float edgeDist = 0.5 - hexD;
      return vec4(gv.x, gv.y, edgeDist, hash12(id + 13.7));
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

    // Evaluate a single 240ms 35mm Xenon Strobe Pop + 30-deg prismatic RGB scan-ribbon
    vec3 evalStrobe(vec2 px, vec4 st) {
      if (st.z < 0.0 || st.z >= 1.0 || st.w <= 0.001) return vec3(0.0);

      float t = st.z;
      float strength = st.w;
      vec2 center = st.xy * uResolution;
      vec2 d = px - center;
      float dist = length(d);

      float easeOut = 1.0 - pow(1.0 - t, 3.0);
      float env = pow(1.0 - t, 1.45) * strength;

      // 1. Crisp expanding radial Xenon ring-flash with chromatic split
      float ringR = mix(12.0, 295.0 * clamp(strength, 0.65, 1.4), easeOut);
      float ringWidth = mix(3.2, 16.0, t);
      float split = mix(2.5, 11.5, easeOut);

      float rCore = exp(-abs(dist - ringR) / max(ringWidth * 0.42, 1.0));
      float rCyan = exp(-abs(dist - (ringR + split)) / max(ringWidth, 1.0));
      float rViolet = exp(-abs(dist - (ringR - split)) / max(ringWidth * 1.05, 1.0));

      vec3 ringCol =
        vec3(0.96, 0.98, 1.0) * rCore * 0.85 +
        vec3(0.094, 0.878, 1.0) * rCyan * 0.62 +
        vec3(0.68, 0.28, 1.0) * rViolet * 0.52;

      // 2. Instant hot central Xenon discharge pinpoint (fast decay)
      float hotCore = exp(-dist / mix(18.0, 62.0, t)) * exp(-t * 9.5) * strength;
      vec3 coreCol = vec3(0.95, 0.98, 1.0) * hotCore * 1.15;

      // 3. Directional 30-degree top-left-to-bottom-right prismatic RGB scan-ribbon burst
      float along = dot(d, DIAG30);
      float perp = dot(d, TANG30);
      float span = mix(65.0, 560.0 * clamp(strength, 0.7, 1.4), easeOut);
      float ribbonW = mix(2.4, 9.5, t);
      float rgbOff = mix(2.2, 12.0, easeOut);

      float alongEnv = exp(-abs(along) / max(span, 1.0));
      float gBand = exp(-abs(perp) / max(ribbonW * 0.65, 1.0)) * alongEnv;
      float rBand = exp(-abs(perp - rgbOff) / max(ribbonW, 1.0)) * alongEnv;
      float bBand = exp(-abs(perp + rgbOff) / max(ribbonW, 1.0)) * alongEnv;

      // Slight leading wave shimmer along the 30-deg scan line
      float frontPulse = exp(-abs(abs(along) - span * 0.62) / 48.0) * 0.55 + 0.45;
      vec3 ribbonCol = vec3(
        rBand * 0.95 + gBand * 0.82,
        gBand * 0.96 + bBand * 0.42,
        bBand * 1.00 + gBand * 0.88
      ) * frontPulse * 0.78;

      float audioSpark = 1.0 + uSubKick * 0.22 + uAirHat * 0.18;
      return (ringCol + ribbonCol) * env * audioSpark + coreCol;
    }

    // Feature C: Exact pixel-space aspect-corrected 30-degree prismatic transition wavefront
    vec3 evalWavefront(vec2 px) {
      if (uWaveInt <= 0.002 || uWaveProg <= 0.002 || uWaveProg >= 0.998) {
        return vec3(0.0);
      }

      float sMax = uResolution.x * DIAG30.x + uResolution.y * DIAG30.y;
      float sPx = dot(px, DIAG30);
      float distPx = uWaveDir >= 0.0
        ? (sPx - uWaveProg * sMax)
        : ((1.0 - uWaveProg) * sMax - sPx);

      // Fast early-out outside optical scatter envelope
      if (abs(distPx) > 135.0) return vec3(0.0);

      // Subtle optical refraction striations along the diagonal edge
      float tangCoord = dot(px, TANG30);
      float striation =
        0.84 +
        0.10 * sin(tangCoord * 0.022 + uTime * 4.5) +
        0.06 * sin(tangCoord * 0.067 - uTime * 7.2);

      // Smooth fade at extreme endpoints of the wipe
      float endFade = smoothstep(0.0, 0.07, uWaveProg) * smoothstep(1.0, 0.93, uWaveProg);
      float amp = uWaveInt * endFade * striation * (1.0 + uSubKick * 0.24 + uAirHat * 0.18);

      // 3-band glowing prismatic edge: leading cyan / flash-white core / trailing magenta-UV
      float coreWhite = exp(-abs(distPx) / 3.4);
      float bandCyan = exp(-abs(distPx - 10.5) / 13.5);
      float bandMagenta = exp(-abs(distPx + 10.5) / 14.5);
      float softBloom = exp(-abs(distPx) / 48.0);

      vec3 col =
        vec3(0.96, 0.985, 1.0) * coreWhite * 0.92 +
        vec3(0.094, 0.878, 1.0) * bandCyan * 0.72 +
        vec3(0.96, 0.24, 0.78) * bandMagenta * 0.64 +
        vec3(0.32, 0.56, 0.98) * softBloom * 0.16;

      return col * amp;
    }

    // Feature A: Tetrachromat UV Flash-Loupe (iridescent rim + hex chitin scales + pollen vortex)
    vec3 evalUVLoupe(vec2 px) {
      if (uLoupeAlpha <= 0.002) return vec3(0.0);

      vec2 ptrPx = uPointer * uResolution;
      vec2 delta = px - ptrPx;

      // Subtle velocity elongation along cursor motion
      float speed = length(uPointerVel);
      vec2 velDir = speed > 1.0 ? (uPointerVel / speed) : vec2(1.0, 0.0);
      float stretch = 1.0 + clamp(speed * 0.00024, 0.0, 0.26);
      float invStretch = 1.0 / stretch;
      float perpStretch = sqrt(stretch);

      float vAlong = dot(delta, velDir);
      vec2 vPerp = delta - velDir * vAlong;
      vec2 warped = velDir * (vAlong * invStretch) + vPerp * perpStretch;

      float baseR = 185.0 + uSubKick * 11.0;
      float rPx = length(warped);
      float rNorm = rPx / baseR;

      // Fast early-out outside loupe + orbiting pollen halo
      if (rNorm > 1.38) return vec3(0.0);

      float quietMask = computeQuietMask(px);

      // View-angle iridescence phase driven by pointer position (nx - 0.5, ny - 0.5)
      vec2 viewVec = uPointer - 0.5;
      vec2 dirNorm = rPx > 0.001 ? (warped / rPx) : vec2(1.0, 0.0);
      float polarPhase = atan(dirNorm.y, dirNorm.x) / 6.2831853;
      float viewShift =
        dot(viewVec, dirNorm) * 0.52 +
        length(viewVec) * 0.88 +
        uTime * 0.06 +
        uSubKick * 0.08;

      vec3 iridPrimary = thinFilmSpectrum(viewShift + polarPhase * 0.35);
      vec3 iridSecondary = thinFilmSpectrum(viewShift + polarPhase * 0.35 + 0.22);

      // 1. Thin-film structural interference Fresnel ring
      float rimPos = 0.94;
      float rimMain = exp(-abs(rNorm - rimPos) * 24.0);
      float rimOuter = exp(-abs(rNorm - (rimPos + 0.022)) * 18.0);
      float rimInner = exp(-abs(rNorm - (rimPos - 0.024)) * 20.0);

      vec3 rimCol =
        iridPrimary * rimMain * (0.44 + uSubKick * 0.24) +
        thinFilmSpectrum(viewShift + 0.14) * rimOuter * 0.22 +
        thinFilmSpectrum(viewShift - 0.14) * rimInner * 0.20;

      // Subtle inner aperture optical caustic hairline
      float innerRing = exp(-abs(rNorm - 0.58) * 34.0) * (0.065 + uAirHat * 0.075);
      rimCol += iridSecondary * innerRing;

      // 2. Procedural GLSL hexagonal chitin micro-scale lattice inside lens
      float insideMask = smoothstep(1.0, 0.82, rNorm) * smoothstep(0.02, 0.24, rNorm);
      vec3 hexCol = vec3(0.0);
      if (insideMask > 0.001) {
        // Rotate hex lattice along signature 30-degree axis
        vec2 hexP = vec2(dot(px, DIAG30), dot(px, TANG30)) / 15.5;
        vec4 hex = hexScaleSDF(hexP);

        // Crisp micro-scale ridge border + delicate shingled diffraction highlight
        float ridge = smoothstep(0.075, 0.012, hex.z);
        float glint = pow(clamp(0.5 + 0.5 * sin(hex.w * 19.7 + viewShift * 8.0 + uTime * 2.2), 0.0, 1.0), 3.0);
        vec3 scaleHue = thinFilmSpectrum(viewShift + hex.w * 0.42);

        float scaleEnergy =
          ridge * (0.11 + glint * 0.10 + uAirHat * 0.09) +
          (1.0 - ridge) * glint * (0.022 + uAirHat * 0.028);
        hexCol = scaleHue * scaleEnergy * insideMask;

        // Delicate ambient UV optical field tint inside the lens
        float fieldGlow = smoothstep(1.0, 0.0, rNorm) * 0.055;
        hexCol += mix(vec3(0.32, 0.18, 0.88), iridPrimary, 0.45) * fieldGlow;
      }

      // 3. Swirling UV pollen vortex specks orbiting cursor wake (14 procedural specks)
      vec3 vortexCol = vec3(0.0);
      vec2 wakeBias = -velDir * clamp(speed * 0.022, 0.0, 26.0);
      for (int i = 0; i < 14; i++) {
        float fi = float(i);
        float seedA = fi * 2.3999632;
        float orbitFrac = 0.34 + 0.78 * fract(fi * 0.6180339);
        float orbitR = baseR * orbitFrac;
        float angSpeed = (0.75 + 0.65 * fract(fi * 0.371)) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
        float ang = seedA + uTime * angSpeed;
        float wobble = 1.0 + 0.09 * sin(uTime * 2.3 + fi * 1.7);

        vec2 speckPos = ptrPx + wakeBias * (0.4 + 0.6 * orbitFrac) + vec2(cos(ang), sin(ang)) * (orbitR * wobble);
        float dSpeck = length(px - speckPos);
        float speckSize = 1.5 + fract(fi * 0.293) * 1.6;
        float dotGlow = exp(-(dSpeck * dSpeck) / (speckSize * speckSize * 2.2));
        float twinkle = 0.62 + 0.38 * sin(uTime * 4.2 + fi * 3.1) + uAirHat * 0.35;

        vortexCol += thinFilmSpectrum(viewShift + fi * 0.19) * dotGlow * twinkle * 0.46;
      }

      return (rimCol + hexCol + vortexCol) * uLoupeAlpha * quietMask;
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
      // Optimal premultiplied-alpha optical glow: guarantees 0 <= rgb <= alpha <= 1 across all compositors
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

      // 2 simultaneous 240ms Xenon strobe slots
      this.strobes = [
        { active: false, nx: 0.5, ny: 0.5, elapsed: 0, duration: 0.24, strength: 1.0 },
        { active: false, nx: 0.5, ny: 0.5, elapsed: 0, duration: 0.24, strength: 1.0 },
      ];
      this.nextStrobeSlot = 0;

      // 30-degree prismatic transition wavefront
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
      if (typeof nx !== "number" || !Number.isFinite(nx) || typeof ny !== "number" || !Number.isFinite(ny)) {
        this.clearPointer();
        return;
      }

      const clampedNx = clamp(nx, 0, 1);
      const clampedNy = clamp(ny, 0, 1);
      const now = performance.now();
      const dt = this.lastPtrTs > 0 ? clamp((now - this.lastPtrTs) / 1000, 0.004, 0.1) : 0.016;

      if (!this.pointerInside) {
        // Snap initial position cleanly so loupe doesn't streak in from center
        this.nx = clampedNx;
        this.ny = clampedNy;
      }

      let velX = ((clampedNx - this.targetNx) * this.width) / dt;
      let velY = ((clampedNy - this.targetNy) * this.height) / dt;

      if (typeof vx === "number" && Number.isFinite(vx) && typeof vy === "number" && Number.isFinite(vy)) {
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
      slot.strength = clamp(typeof strength === "number" && Number.isFinite(strength) ? strength : 1.0, 0.2, 1.6);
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

      // Update UV Flash-Loupe target opacity & pointer smoothing
      const allowLoupe =
        !this.reducedMotion &&
        !this.coarsePointer &&
        (!this.screenshotMode || this.uvPreview);

      if (this.uvPreview && this.screenshotMode) {
        this.nx = this.targetNx;
        this.ny = this.targetNy;
        this.vxPx = 120;
        this.vyPx = -45;
        this.loupeAlpha = 0.88;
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
          targetAlpha = this.idleSec < 1.8 ? 0.82 : 0.82 * clamp(1 - (this.idleSec - 1.8) / 0.7, 0, 1);
        }
        const alphaRate = targetAlpha > this.loupeAlpha ? 10 : 5.5;
        this.loupeAlpha += (targetAlpha - this.loupeAlpha) * (1 - Math.exp(-dt * alphaRate));
        if (this.loupeAlpha < 0.002) this.loupeAlpha = 0;
      } else {
        this.loupeAlpha = 0;
      }

      // Advance 240ms Xenon strobes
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
        this._render2DFallback(waveActive);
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

    _render2DFallback(waveActive) {
      const ctx = this.ctx2d;
      const w = this.width;
      const h = this.height;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.globalCompositeOperation = "screen";

      // UV Loupe fallback ring
      if (this.loupeAlpha > 0.01) {
        const cx = this.nx * w;
        const cy = this.ny * h;
        const r = 185 + this.subKick * 10;
        const grad = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r * 1.05);
        grad.addColorStop(0, "rgba(124, 58, 255, 0)");
        grad.addColorStop(0.75, `rgba(24, 224, 255, ${(this.loupeAlpha * 0.34).toFixed(3)})`);
        grad.addColorStop(0.92, `rgba(56, 245, 168, ${(this.loupeAlpha * 0.22).toFixed(3)})`);
        grad.addColorStop(1, "rgba(124, 58, 255, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.06, 0, Math.PI * 2);
        ctx.fill();
      }

      // Xenon strobe fallback
      for (let i = 0; i < this.strobes.length; i++) {
        const s = this.strobes[i];
        if (!s.active) continue;
        const p = clamp(s.elapsed / s.duration, 0, 1);
        const env = (1 - p) * (1 - p) * s.strength;
        const cx = s.nx * w;
        const cy = s.ny * h;
        const r = 14 + 270 * (1 - Math.pow(1 - p, 3));
        ctx.strokeStyle = `rgba(24, 224, 255, ${(env * 0.65).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 30-degree prismatic wavefront fallback
      if (waveActive) {
        const sMax = w * 0.8660254 + h * 0.5;
        const sWave = this.waveDir >= 0 ? this.waveProg * sMax : (1 - this.waveProg) * sMax;
        // Pick two points on line x*0.8660254 + y*0.5 = sWave
        const x0 = sWave / 0.8660254;
        const y0 = 0;
        const x1 = (sWave - h * 0.5) / 0.8660254;
        const y1 = h;
        const alpha = Math.min(0.85, this.waveInt * Math.sin(this.waveProg * Math.PI));

        ctx.strokeStyle = `rgba(24, 224, 255, ${(alpha * 0.6).toFixed(3)})`;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.strokeStyle = `rgba(246, 250, 255, ${(alpha * 0.9).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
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
