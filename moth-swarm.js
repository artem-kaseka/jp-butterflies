/* Butterflies - Interactive WebGL2 Nocturnal Moth Swarm ("Light Mode Is a Trap")
 * Single-draw-call instanced 3D hinged-wing mesh (8x6 grid) rendering ~116 genuine
 * nocturnal moths (Luna, Rosy Maple, Giant Leopard) with living MOTHS wreath framing,
 * 35mm inverse-square flash vignette + mip-blurred offset contact shadows, pointer
 * shooing physics, 30-degree prismatic scatter dispersion, deterministic seeded
 * snapshot mode, and graceful 2D canvas fallback.
 */

(function (global) {
  "use strict";

  const MOTH_SPECIES = [
    {
      id: "luna_moth",
      primary: "assets/specimens/luna_moth.webp",
      fallback: "./assets/specimens/luna_moth.webp",
      weight: 0.38,
      scaleBias: 1.14,
      flapBias: 0.88,
    },
    {
      id: "rosy_moth",
      primary: "assets/specimens/rosy_moth.webp",
      fallback: "./assets/specimens/rosy_moth.webp",
      weight: 0.31,
      scaleBias: 0.88,
      flapBias: 1.16,
    },
    {
      id: "pale_moth",
      primary: "assets/specimens/pale_moth.webp",
      fallback: "./assets/specimens/pale_moth.webp",
      weight: 0.31,
      scaleBias: 0.98,
      flapBias: 1.0,
    },
  ];

  // Deterministic mulberry32 PRNG (zero Math.random() anywhere in this module)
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

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function angleDiff(target, current) {
    let d = (target - current) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  const MOTH_VS = `#version 300 es
    precision highp float;

    in vec2 aGrid;
    in vec4 aInstPos;    // x_px, y_px, radius_px, rot_rad
    in vec4 aInstWing;   // flapAngle, flapVel, tiltX, yawY
    in vec4 aInstStyle;  // texIdx (0|1|2), opacity, scatterAmt, exposure

    uniform vec2 uResolution;

    out vec2 vUv;
    out vec2 vScreenUv;
    out float vFlashDot;
    out float vWingDist;
    out float vOpacity;
    out float vScatter;
    out float vExposure;
    flat out int vTexIdx;

    void main() {
      // Expand UV slightly (1.12x) with matching quad skirt so offset mip-blurred
      // contact shadows cast cleanly past wing edges without clipping or shrinking wings.
      vec2 rawUv = vec2(aGrid.x * 0.5 + 0.5, 1.0 - (aGrid.y * 0.5 + 0.5));
      vUv = (rawUv - 0.5) * 1.12 + 0.5;

      vec2 g = aGrid * 1.12;
      float ax = abs(g.x);
      float side = sign(g.x);
      float wingRaw = max((ax - 0.055) / 0.945, 0.0);
      float wing = clamp(wingRaw, 0.0, 1.0);
      float hindLag = mix(1.0, 0.84, smoothstep(0.15, -0.85, g.y));

      float theta = aInstWing.x * hindLag * (0.86 + 0.14 * wing) + aInstWing.y * 0.14 * wing * wing;
      theta = clamp(theta, -0.22, 1.18);

      float c = cos(theta);
      float s = sin(theta);

      float bx = side * (0.055 + 0.945 * wingRaw * c);
      float bz = 0.945 * wingRaw * s;
      float by = g.y - 0.04 * wing * s;

      // Per-moth 3D banking yaw around Y
      float cy = cos(aInstWing.w);
      float sy = sin(aInstWing.w);
      float px2 = bx * cy + bz * sy;
      float pz2 = -bx * sy + bz * cy;

      // Per-moth 3D pitch tilt around X
      float ct = cos(aInstWing.z);
      float st = sin(aInstWing.z);
      float py3 = by * ct - pz2 * st;
      float pz3 = by * st + pz2 * ct;

      float camDist = 3.1;
      float persp = camDist / (camDist - pz3 * 0.56);
      vec2 proj = vec2(px2, py3) * persp;

      float cr = cos(aInstPos.w);
      float sr = sin(aInstPos.w);
      vec2 rotP = vec2(proj.x * cr - proj.y * sr, proj.x * sr + proj.y * cr);

      vec2 centerNdc = vec2(
        (aInstPos.x / max(uResolution.x, 1.0)) * 2.0 - 1.0,
        1.0 - (aInstPos.y / max(uResolution.y, 1.0)) * 2.0
      );
      vec2 offsetNdc = (rotP * aInstPos.z) / max(uResolution * 0.5, vec2(1.0));

      gl_Position = vec4(centerNdc + offsetNdc, 0.0, 1.0);
      vScreenUv = gl_Position.xy * 0.5 + 0.5;

      vFlashDot = clamp(c, 0.30, 1.0);
      vWingDist = wing;
      vOpacity = aInstStyle.y;
      vScatter = aInstStyle.z;
      vExposure = aInstStyle.w;
      vTexIdx = int(floor(aInstStyle.x + 0.5));
    }
  `;

  const MOTH_FS = `#version 300 es
    precision highp float;

    in vec2 vUv;
    in vec2 vScreenUv;
    in float vFlashDot;
    in float vWingDist;
    in float vOpacity;
    in float vScatter;
    in float vExposure;
    flat in int vTexIdx;

    uniform sampler2D uTex0;
    uniform sampler2D uTex1;
    uniform sampler2D uTex2;
    uniform vec2 uSwitchUv;
    uniform float uFlashBoost;

    out vec4 fragColor;

    const vec2 DIAG_UV = vec2(0.8660254, 0.5);

    vec4 sampleMoth(int idx, vec2 uv) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4(0.0);
      }
      if (idx == 0) return texture(uTex0, uv);
      if (idx == 1) return texture(uTex1, uv);
      return texture(uTex2, uv);
    }

    vec4 sampleMothLod(int idx, vec2 uv, float lod) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4(0.0);
      }
      if (idx == 0) return textureLod(uTex0, uv, lod);
      if (idx == 1) return textureLod(uTex1, uv, lod);
      return textureLod(uTex2, uv, lod);
    }

    void main() {
      if (vOpacity < 0.01) discard;

      // Single-draw-call mip-blurred offset contact shadow cast onto moths underneath
      float shRaw = sampleMothLod(vTexIdx, vUv - vec2(0.030, 0.048), 3.0).a;

      vec3 col = vec3(0.0);
      float texAlpha = 0.0;

      if (vScatter > 0.02) {
        vec2 disp = DIAG_UV * (vScatter * 0.022 * (0.45 + 0.55 * vWingDist));
        vec4 tR = sampleMoth(vTexIdx, vUv + disp);
        vec4 tG = sampleMoth(vTexIdx, vUv);
        vec4 tB = sampleMoth(vTexIdx, vUv - disp);
        texAlpha = max(tG.a, max(tR.a, tB.a) * 0.72);
        if (texAlpha > 0.01) {
          col = vec3(tR.r, tG.g, tB.b);
          float edgeDiff = abs(tR.a - tB.a);
          col += vec3(0.14, 0.76, 1.0) * edgeDiff * vScatter * 0.26;
        }
      } else {
        vec4 tex = sampleMoth(vTexIdx, vUv);
        texAlpha = tex.a;
        col = tex.rgb;
      }

      float mothA = clamp(texAlpha * vOpacity, 0.0, 1.0);
      float shadowA = clamp(shRaw * 0.52 * vOpacity, 0.0, 1.0) * (1.0 - mothA);
      float outAlpha = clamp(mothA + shadowA, 0.0, 1.0);
      if (outAlpha < 0.01) discard;

      if (mothA > 0.005) {
        // 35mm inverse-square radial flash vignette + top-right switch lure light
        vec2 dCenter = (vScreenUv - vec2(0.5, 0.5)) * vec2(1.0, 0.78);
        float centerFlash = 1.0 / (1.0 + dot(dCenter, dCenter) * 1.55);
        vec2 dLure = vScreenUv - uSwitchUv;
        float lureFlash = 0.46 / (1.0 + dot(dLure, dLure) * 13.0);
        float flashVignette = clamp(centerFlash * 0.90 + lureFlash + 0.14, 0.26, 1.24);

        // Direct-flash nocturnal specimen shading matching atlas3d.js
        float specAngle = pow(clamp(vFlashDot, 0.0, 1.0), 1.35);
        float flashMod = mix(0.72, 1.12, specAngle) * (1.0 + uFlashBoost * 0.16 * vWingDist);
        col = pow(max(col, 0.0), vec3(1.18)) * 1.04 * flashMod * vExposure * flashVignette;

        // Crisp saturation lift & nocturnal highlight knee
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(luma), col, 1.16);

        // Subtle cool rim glint when startled/scattering
        col += vec3(0.16, 0.62, 0.94) * (vScatter * 0.12 * vWingDist * specAngle);

        float mx = max(col.r, max(col.g, col.b));
        if (mx > 0.90) {
          float mapped = 0.90 + (mx - 0.90) / (1.0 + (mx - 0.90) * 3.2);
          col *= mapped / mx;
        }
      }

      // Premultiplied alpha: moth composited over its own soft dark nocturnal shadow
      vec3 shadowTint = vec3(0.012, 0.015, 0.024);
      vec3 premulRgb = clamp(col, 0.0, 1.0) * mothA + shadowTint * shadowA;
      fragColor = vec4(premulRgb, outAlpha);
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

  function buildGridMesh(cols, rows) {
    const verts = [];
    for (let y = 0; y < rows; y++) {
      const y0 = -1 + (2 * y) / rows;
      const y1 = -1 + (2 * (y + 1)) / rows;
      for (let x = 0; x < cols; x++) {
        const x0 = -1 + (2 * x) / cols;
        const x1 = -1 + (2 * (x + 1)) / cols;
        verts.push(x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1);
      }
    }
    return new Float32Array(verts);
  }

  class MothSwarmTrap {
    constructor(canvas, options) {
      const opts = options || {};
      this.canvas = canvas;
      this.onCovered = typeof opts.onCovered === "function" ? opts.onCovered : null;
      this.onDeactivated = typeof opts.onDeactivated === "function" ? opts.onDeactivated : null;
      this.reducedMotion = Boolean(opts.reducedMotion);
      this.screenshotMode = Boolean(opts.screenshotMode);
      this.seed = typeof opts.seed === "number" ? opts.seed >>> 0 : 0x4d4f5448;
      this.desktopCount = typeof opts.desktopCount === "number" ? opts.desktopCount : 116;
      this.mobileCount = typeof opts.mobileCount === "number" ? opts.mobileCount : 56;
      this.maxMoths = Math.max(this.desktopCount, this.mobileCount, 128);

      this.width = 1;
      this.height = 1;
      this.dpr = 1;

      this.state = "idle"; // "idle" | "entering" | "swarming" | "scattering" | "snapshot"
      this.activeElapsed = 0;
      this.scatterElapsed = 0;
      this.coveredFired = false;
      this.flashBoost = 0;

      this.switchRect = null;
      this.titleRect = null;
      this.pointer = {
        active: false,
        x: -9999,
        y: -9999,
        vx: 0,
        vy: 0,
        lastTs: 0,
      };

      this.moths = [];
      this.rafId = 0;
      this.lastTs = 0;
      this.simTime = 0;
      this.activationCounter = 0;

      this.images = [null, null, null];
      this.textures = [null, null, null];
      this.texturesLoadedCount = 0;
      this._preloadPromise = null;

      this.gl = null;
      this.ctx2d = null;
      this.instData = new Float32Array(this.maxMoths * 12);

      this._initRenderer();
      this.resize();
    }

    _initRenderer() {
      let gl = null;
      try {
        gl = this.canvas.getContext("webgl2", {
          alpha: true,
          antialias: true,
          premultipliedAlpha: true,
          depth: false,
          stencil: false,
          powerPreference: "high-performance",
        });
      } catch (_) {
        gl = null;
      }

      if (gl) {
        const prog = createProgram(gl, MOTH_VS, MOTH_FS);
        if (prog) {
          this.gl = gl;
          this.prog = prog;

          this.uResolution = gl.getUniformLocation(prog, "uResolution");
          this.uTex0 = gl.getUniformLocation(prog, "uTex0");
          this.uTex1 = gl.getUniformLocation(prog, "uTex1");
          this.uTex2 = gl.getUniformLocation(prog, "uTex2");
          this.uSwitchUv = gl.getUniformLocation(prog, "uSwitchUv");
          this.uFlashBoost = gl.getUniformLocation(prog, "uFlashBoost");

          // 8x6 subdivided hinged-wing grid mesh
          const gridData = buildGridMesh(8, 6);
          this.gridVertCount = gridData.length / 2;

          this.vao = gl.createVertexArray();
          gl.bindVertexArray(this.vao);

          this.gridBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuf);
          gl.bufferData(gl.ARRAY_BUFFER, gridData, gl.STATIC_DRAW);
          const aGrid = gl.getAttribLocation(prog, "aGrid");
          gl.enableVertexAttribArray(aGrid);
          gl.vertexAttribPointer(aGrid, 2, gl.FLOAT, false, 0, 0);

          // Single interleaved per-instance buffer (12 floats = 48 bytes/moth)
          this.instBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
          gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

          const stride = 12 * 4;
          const aInstPos = gl.getAttribLocation(prog, "aInstPos");
          const aInstWing = gl.getAttribLocation(prog, "aInstWing");
          const aInstStyle = gl.getAttribLocation(prog, "aInstStyle");

          if (aInstPos >= 0) {
            gl.enableVertexAttribArray(aInstPos);
            gl.vertexAttribPointer(aInstPos, 4, gl.FLOAT, false, stride, 0);
            gl.vertexAttribDivisor(aInstPos, 1);
          }
          if (aInstWing >= 0) {
            gl.enableVertexAttribArray(aInstWing);
            gl.vertexAttribPointer(aInstWing, 4, gl.FLOAT, false, stride, 16);
            gl.vertexAttribDivisor(aInstWing, 1);
          }
          if (aInstStyle >= 0) {
            gl.enableVertexAttribArray(aInstStyle);
            gl.vertexAttribPointer(aInstStyle, 4, gl.FLOAT, false, stride, 32);
            gl.vertexAttribDivisor(aInstStyle, 1);
          }

          gl.bindVertexArray(null);

          // Bind 1x1 transparent placeholder textures until WebPs finish decoding
          for (let i = 0; i < MOTH_SPECIES.length; i++) {
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.RGBA,
              1,
              1,
              0,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              new Uint8Array([0, 0, 0, 0])
            );
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            this.textures[i] = tex;
          }
          return;
        }
      }

      // Graceful 2D fallback
      this.gl = null;
      this.ctx2d = this.canvas.getContext("2d", { alpha: true });
    }

    _uploadTexture(idx, img) {
      const gl = this.gl;
      if (!gl || !img || !img.complete || img.naturalWidth === 0) return;
      const tex = this.textures[idx] || gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.textures[idx] = tex;
    }

    preload() {
      if (this._preloadPromise) return this._preloadPromise;

      const loaders = MOTH_SPECIES.map((spec, idx) => {
        return new Promise((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          let settled = false;
          const done = (ok) => {
            if (settled) return;
            settled = true;
            if (ok) {
              this.images[idx] = img;
              this.texturesLoadedCount++;
              if (this.gl) this._uploadTexture(idx, img);
              if (this.state === "snapshot") {
                this._renderFrame();
              }
            }
            resolve(ok);
          };

          img.onload = () => done(true);
          img.onerror = () => {
            if (!img.dataset.triedFallback) {
              img.dataset.triedFallback = "1";
              img.src = spec.fallback;
            } else {
              done(false);
            }
          };
          img.src = spec.primary;
        });
      });

      this._preloadPromise = Promise.all(loaders).then(() => true);
      return this._preloadPromise;
    }

    whenReady() {
      return this.preload();
    }

    resize() {
      const w = Math.max(1, window.innerWidth || this.canvas.clientWidth || 1280);
      const h = Math.max(1, window.innerHeight || this.canvas.clientHeight || 720);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = w;
      this.height = h;
      this.canvas.width = Math.max(1, Math.round(w * this.dpr));
      this.canvas.height = Math.max(1, Math.round(h * this.dpr));

      if (this.state === "snapshot") {
        this._updateDynamicTargets();
        this._renderFrame();
      } else if (this.state === "idle") {
        this._clearCanvas();
      } else {
        this._updateDynamicTargets();
      }
    }

    _getSwitchCenter() {
      if (this.switchRect) {
        const r = this.switchRect;
        const left = typeof r.left === "number" ? r.left : typeof r.x === "number" ? r.x : this.width - 140;
        const top = typeof r.top === "number" ? r.top : typeof r.y === "number" ? r.y : 20;
        const width = typeof r.width === "number" ? r.width : typeof r.right === "number" ? r.right - left : 116;
        const height = typeof r.height === "number" ? r.height : typeof r.bottom === "number" ? r.bottom - top : 36;
        return {
          cx: clamp(left + width * 0.5, 24, this.width - 24),
          cy: clamp(top + height * 0.5, 20, this.height - 20),
          w: Math.max(60, width),
          h: Math.max(28, height),
        };
      }
      return {
        cx: Math.max(64, this.width - 84),
        cy: 38,
        w: 116,
        h: 36,
      };
    }

    _getTitleBox() {
      const w = this.width;
      const h = this.height;
      if (this.titleRect) {
        const r = this.titleRect;
        const left = typeof r.left === "number" ? r.left : typeof r.x === "number" ? r.x : w * 0.22;
        const top = typeof r.top === "number" ? r.top : typeof r.y === "number" ? r.y : h * 0.38;
        const width = typeof r.width === "number" ? r.width : typeof r.right === "number" ? r.right - left : 0;
        const height = typeof r.height === "number" ? r.height : typeof r.bottom === "number" ? r.bottom - top : 0;
        if (width > 12 && height > 12) {
          return {
            cx: left + width * 0.5,
            cy: top + height * 0.5,
            halfW: width * 0.5,
            halfH: height * 0.5,
          };
        }
      }
      // Default centered 0.56 * width x 0.20 * height box around (0.5 * w, 0.48 * h)
      return {
        cx: w * 0.5,
        cy: h * 0.48,
        halfW: w * 0.28,
        halfH: h * 0.10,
      };
    }

    // Push a moth perch cleanly outside the MOTHS wordmark box padded by ~0.58 * radiusPx
    // so the swarm frames MOTHS like a dramatic living nocturnal wreath across ALL layers.
    _enforceTitleWreath(x, y, radiusPx, titleBox, isStraggler, rand) {
      const w = this.width;
      const h = this.height;
      const padFactor = isStraggler ? 0.38 : 0.58;
      const padX = titleBox.halfW + radiusPx * padFactor;
      const padY = titleBox.halfH + radiusPx * padFactor;

      const dx = x - titleBox.cx;
      const dy = y - titleBox.cy;
      if (Math.abs(dx) >= padX || Math.abs(dy) >= padY) {
        return { x, y };
      }

      if (isStraggler) {
        // Deliberate subtle corner straggler (<= 12-15% overlap max at outer letter corners)
        const sx = dx >= 0 ? 1 : -1;
        const sy = dy >= 0 ? 1 : -1;
        const cornerX = titleBox.cx + sx * (titleBox.halfW + radiusPx * 0.36);
        const cornerY = titleBox.cy + sy * (titleBox.halfH + radiusPx * 0.34);
        return {
          x: clamp(cornerX, 12, w - 12),
          y: clamp(cornerY, 12, h - 12),
        };
      }

      const rx = Math.abs(dx) / Math.max(1, padX);
      const ry = Math.abs(dy) / Math.max(1, padY);
      const jitter = (0.06 + (rand ? rand() * 0.40 : 0.20)) * radiusPx;

      // On narrow portrait viewports where horizontal flanks are tighter than padX,
      // push vertically above/below the wordmark so clamping never forces moths back over MOTHS.
      const tightHorizontal = titleBox.cx - padX < 20 && titleBox.cx + padX > w - 20;

      if (!tightHorizontal && rx > ry) {
        const sx = dx >= 0 ? 1 : -1;
        const candX = titleBox.cx + sx * (padX + jitter);
        if (candX >= 10 && candX <= w - 10) {
          return { x: candX, y: clamp(y, 12, h - 12) };
        }
      }

      const sy = Math.abs(dy) < 4 ? (rand && rand() < 0.5 ? -1 : 1) : dy >= 0 ? 1 : -1;
      let outY = titleBox.cy + sy * (padY + jitter);
      if (outY < 10) outY = titleBox.cy + (padY + jitter);
      if (outY > h - 10) outY = titleBox.cy - (padY + jitter);
      return {
        x: clamp(x, 12, w - 12),
        y: clamp(outY, 10, h - 10),
      };
    }

    _updateDynamicTargets() {
      const sw = this._getSwitchCenter();
      const titleBox = this._getTitleBox();
      for (let i = 0; i < this.moths.length; i++) {
        const m = this.moths[i];
        if (m.isSwitchCluster) {
          m.perchX = clamp(sw.cx + m.switchOffX, -20, this.width + 20);
          m.perchY = clamp(sw.cy + m.switchOffY, -16, this.height + 20);
        } else {
          const rawX = m.normX * this.width;
          const rawY = m.normY * this.height;
          const framed = this._enforceTitleWreath(rawX, rawY, m.radiusPx, titleBox, m.isTitleStraggler, null);
          m.perchX = framed.x;
          m.perchY = framed.y;
        }
      }
    }

    setSwitchRect(rect) {
      if (rect && typeof rect === "object") {
        this.switchRect = {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        };
      }
      this._updateDynamicTargets();
    }

    setTitleRect(titleRect) {
      if (titleRect && typeof titleRect === "object") {
        this.titleRect = {
          left: titleRect.left,
          top: titleRect.top,
          right: titleRect.right,
          bottom: titleRect.bottom,
          width: titleRect.width,
          height: titleRect.height,
        };
      } else if (titleRect === null) {
        this.titleRect = null;
      }
      if (this.moths.length > 0) {
        this._updateDynamicTargets();
        if (this.state === "snapshot") {
          for (let i = 0; i < this.moths.length; i++) {
            this.moths[i].x = this.moths[i].perchX;
            this.moths[i].y = this.moths[i].perchY;
          }
          this._renderFrame();
        }
      }
    }

    setReducedMotion(bool) {
      this.reducedMotion = Boolean(bool);
      if (this.state === "snapshot") {
        this._renderFrame();
      }
    }

    isActive() {
      return this.state !== "idle";
    }

    _desiredCount() {
      return this.width <= 768 ? this.mobileCount : this.desktopCount;
    }

    _spawnMoths(forSnapshot) {
      const count = this._desiredCount();
      const seedVal = forSnapshot
        ? this.seed ^ 0x51a9507
        : (this.seed + this.activationCounter * 0x9e3779b9) >>> 0;
      const rand = mulberry32(seedVal);

      const w = this.width;
      const h = this.height;
      const isCompact = w <= 768;
      const baseUnit = clamp(Math.min(w, h) * (isCompact ? 0.145 : 0.118), 58, 126);
      const sw = this._getSwitchCenter();
      const titleBox = this._getTitleBox();

      // ~26% cluster around the top-right Light mode switch (drawn to the light!)
      const switchCount = Math.max(12, Math.round(count * 0.26));
      const fieldCount = count - switchCount;

      // Stratified organic grid for full-viewport wreath blanketing
      const aspect = w / Math.max(1, h);
      const cols = Math.max(4, Math.round(Math.sqrt(fieldCount * aspect)));
      const rows = Math.max(4, Math.ceil(fieldCount / cols));

      const rawMoths = [];
      let stragglerCount = 0;
      const maxStragglers = isCompact ? 2 : 3;

      for (let i = 0; i < count; i++) {
        const isSwitchCluster = i >= fieldCount;

        // Species pick: Luna 38%, Rosy Maple 31%, Giant Leopard 31%
        const spRoll = rand();
        let texIdx = 0;
        if (spRoll > MOTH_SPECIES[0].weight + MOTH_SPECIES[1].weight) {
          texIdx = 2;
        } else if (spRoll > MOTH_SPECIES[0].weight) {
          texIdx = 1;
        }
        const spec = MOTH_SPECIES[texIdx];

        // Depth layer: 0 = dark nocturnal shadow bed, 1 = mid flutter, 2 = bright flash foreground
        const layerRoll = rand();
        let layer = 1;
        if (isSwitchCluster) {
          layer = layerRoll < 0.35 ? 1 : 2;
        } else if (layerRoll < 0.44) {
          layer = 0;
        } else if (layerRoll < 0.80) {
          layer = 1;
        } else {
          layer = 2;
        }

        // Scale & 35mm flash exposure per depth layer
        const layerScale = layer === 0 ? 1.32 : layer === 1 ? 0.98 : 1.04;
        const sizeJitter = 0.78 + rand() * 0.46;
        let radiusPx = baseUnit * spec.scaleBias * layerScale * sizeJitter;

        // Deep back-layer shadow bed (0.16..0.32) eliminates flat sticker-collage look
        const exposure =
          layer === 0
            ? 0.16 + rand() * 0.16
            : layer === 1
            ? 0.54 + rand() * 0.24
            : 0.84 + rand() * 0.24;

        let normX = 0.5;
        let normY = 0.5;
        let switchOffX = 0;
        let switchOffY = 0;
        let perchX = 0;
        let perchY = 0;
        let isTitleStraggler = false;

        if (isSwitchCluster) {
          const ci = i - fieldCount;
          const golden = ci * 2.399963229728653;
          const frac = (ci + 0.5) / switchCount;
          // Keep switchCluster moths slightly outside r < 24px of (sw.cx, sw.cy)
          // so Dark mode peeks cleanly once nudged on mobile
          const rSpread = 26 + Math.sqrt(frac) * (isCompact ? 92 : 148);
          switchOffX = Math.cos(golden) * rSpread * 1.15 + (rand() - 0.5) * 18;
          switchOffY = Math.sin(golden) * rSpread * 0.78 + (rand() - 0.5) * 14;
          const offDist = Math.hypot(switchOffX, switchOffY);
          if (offDist < 26) {
            const ang = offDist > 0.1 ? Math.atan2(switchOffY, switchOffX) : golden;
            switchOffX = Math.cos(ang) * 27;
            switchOffY = Math.sin(ang) * 27;
          }
          perchX = clamp(sw.cx + switchOffX, 8, w + 12);
          perchY = clamp(sw.cy + switchOffY, 6, h - 12);
          normX = perchX / w;
          normY = perchY / h;
        } else {
          const col = i % cols;
          const row = Math.floor(i / cols) % rows;
          const rawX = clamp((col + 0.14 + rand() * 0.72) / cols, 0.015, 0.985) * w;
          const rawY = clamp((row + 0.14 + rand() * 0.72) / rows, 0.015, 0.985) * h;

          // Allow only 2-3 deliberate small outer-edge stragglers grazing MOTHS corners (<= 12-15% overlap)
          const dxT = Math.abs(rawX - titleBox.cx);
          const dyT = Math.abs(rawY - titleBox.cy);
          const nearCorner =
            dxT > titleBox.halfW * 0.65 &&
            dxT < titleBox.halfW + radiusPx * 0.5 &&
            dyT > titleBox.halfH * 0.45 &&
            dyT < titleBox.halfH + radiusPx * 0.5;

          if (nearCorner && stragglerCount < maxStragglers && layer >= 1) {
            isTitleStraggler = true;
            stragglerCount++;
            radiusPx = Math.min(radiusPx, baseUnit * 0.78);
          }

          // Enforce MOTHS wordmark wreath exclusion across ALL 3 layers in BOTH live and snapshot modes
          const framed = this._enforceTitleWreath(rawX, rawY, radiusPx, titleBox, isTitleStraggler, rand);
          perchX = framed.x;
          perchY = framed.y;
          normX = perchX / w;
          normY = perchY / h;
        }

        // Spawn outside nearest of the 4 viewport edges so swarm surges in from all sides
        const distLeft = perchX;
        const distRight = w - perchX;
        const distTop = perchY;
        const distBottom = h - perchY;
        let edge = 0; // 0: top, 1: right, 2: bottom, 3: left
        if (rand() < 0.74) {
          const minD = Math.min(distLeft, distRight, distTop, distBottom);
          if (minD === distTop) edge = 0;
          else if (minD === distRight) edge = 1;
          else if (minD === distBottom) edge = 2;
          else edge = 3;
        } else {
          edge = Math.floor(rand() * 4);
        }

        const margin = radiusPx * 1.45 + 36 + rand() * 140;
        let startX = perchX;
        let startY = perchY;
        if (edge === 0) {
          startX = clamp(perchX + (rand() - 0.5) * w * 0.35, -margin, w + margin);
          startY = -margin;
        } else if (edge === 1) {
          startX = w + margin;
          startY = clamp(perchY + (rand() - 0.5) * h * 0.35, -margin, h + margin);
        } else if (edge === 2) {
          startX = clamp(perchX + (rand() - 0.5) * w * 0.35, -margin, w + margin);
          startY = h + margin;
        } else {
          startX = -margin;
          startY = clamp(perchY + (rand() - 0.5) * h * 0.35, -margin, h + margin);
        }

        const dxIn = perchX - startX;
        const dyIn = perchY - startY;
        const lenIn = Math.max(1, Math.hypot(dxIn, dyIn));
        const initRot = Math.atan2(-dxIn / lenIn, -dyIn / lenIn);
        const perchRot = isSwitchCluster
          ? Math.atan2(-(sw.cx - perchX), -(sw.cy - perchY)) + (rand() - 0.5) * 0.9
          : (rand() - 0.5) * Math.PI * 2;

        // Staggered rapid surge: 0.0 -> 0.40s delay so swarm floods in over ~1.05s
        const delay = isSwitchCluster ? rand() * 0.30 : rand() * 0.40;
        const flapFreq = (5.4 + rand() * 3.8) * spec.flapBias;
        const flapPhase = rand() * Math.PI * 2;

        rawMoths.push({
          texIdx,
          layer,
          isSwitchCluster,
          isTitleStraggler,
          normX,
          normY,
          switchOffX,
          switchOffY,
          perchX,
          perchY,
          x: forSnapshot || this.reducedMotion ? perchX : startX,
          y: forSnapshot || this.reducedMotion ? perchY : startY,
          vx: forSnapshot || this.reducedMotion ? 0 : (dxIn / lenIn) * (540 + rand() * 420),
          vy: forSnapshot || this.reducedMotion ? 0 : (dyIn / lenIn) * (540 + rand() * 420),
          radiusPx,
          rot: forSnapshot || this.reducedMotion ? perchRot : initRot,
          perchRot,
          flapFreq,
          flapPhase,
          flapAngle: 0.15 + rand() * 0.72,
          flapVel: (rand() - 0.5) * 0.5,
          tiltX: (rand() - 0.5) * 0.44,
          yawY: (rand() - 0.5) * 0.52,
          exposure,
          opacity: forSnapshot ? 1.0 : this.reducedMotion ? 0.0 : 1.0,
          delay,
          arriveStiffness: 6.4 + rand() * 3.8,
          orbitAmpX: 5 + rand() * 11,
          orbitAmpY: 4 + rand() * 9,
          orbitFreq: 1.1 + rand() * 1.4,
          orbitPhase: rand() * Math.PI * 2,
          swirlSign: rand() < 0.5 ? -1 : 1,
          panic: 0,
          shooCooldown: 0,
          scatterAmt: 0,
          scatterVx: 0,
          scatterVy: 0,
          arrived: forSnapshot || this.reducedMotion,
        });
      }

      // Sort back-to-front by layer so contact shadows fall onto deeper layers cleanly
      rawMoths.sort((a, b) => {
        if (a.layer !== b.layer) return a.layer - b.layer;
        return (a.isSwitchCluster ? 1 : 0) - (b.isSwitchCluster ? 1 : 0);
      });

      this.moths = rawMoths;
    }

    activate(switchRect, titleRect) {
      if (switchRect) this.setSwitchRect(switchRect);
      if (titleRect !== undefined) this.setTitleRect(titleRect);
      this.preload();
      this.activationCounter++;
      this.activeElapsed = 0;
      this.scatterElapsed = 0;
      this.coveredFired = false;
      this.flashBoost = 0.85;
      this.state = "entering";
      this._spawnMoths(false);
      this._startLoop();
    }

    setPointer(nx, ny, clientX, clientY, vx, vy) {
      let px;
      let py;
      if (
        typeof clientX === "number" &&
        Number.isFinite(clientX) &&
        typeof clientY === "number" &&
        Number.isFinite(clientY)
      ) {
        px = clientX;
        py = clientY;
      } else if (
        typeof nx === "number" &&
        Number.isFinite(nx) &&
        typeof ny === "number" &&
        Number.isFinite(ny)
      ) {
        px = nx * this.width;
        py = ny * this.height;
      } else {
        this.clearPointer();
        return;
      }

      const now = performance.now();
      const dtPtr = this.pointer.lastTs > 0 ? clamp((now - this.pointer.lastTs) / 1000, 0.004, 0.1) : 0.016;
      const prevX = this.pointer.active ? this.pointer.x : px;
      const prevY = this.pointer.active ? this.pointer.y : py;

      let pvx = (px - prevX) / dtPtr;
      let pvy = (py - prevY) / dtPtr;
      if (
        typeof vx === "number" &&
        Number.isFinite(vx) &&
        typeof vy === "number" &&
        Number.isFinite(vy)
      ) {
        // Support both normalized screens/sec (|v| < 25) and CSS px/sec transparently
        const mag = Math.hypot(vx, vy);
        if (mag > 0.0001 && mag < 25) {
          pvx = vx * this.width;
          pvy = vy * this.height;
        } else if (mag >= 25) {
          pvx = vx;
          pvy = vy;
        }
      }

      this.pointer.active = true;
      this.pointer.x = px;
      this.pointer.y = py;
      this.pointer.vx = clamp(pvx, -4000, 4000);
      this.pointer.vy = clamp(pvy, -4000, 4000);
      this.pointer.lastTs = now;
    }

    clearPointer() {
      this.pointer.active = false;
      this.pointer.vx = 0;
      this.pointer.vy = 0;
    }

    deactivate() {
      if (this.state === "idle") return;
      this.state = "scattering";
      this.scatterElapsed = 0;
      this.flashBoost = 1.0;

      const cx = this.width * 0.5;
      const cy = this.height * 0.5;
      const diagX = 0.8660254;
      const diagY = 0.5;
      const rand = mulberry32((this.seed ^ 0x2c1b3c6d ^ (this.activationCounter * 2654435761)) >>> 0);

      for (let i = 0; i < this.moths.length; i++) {
        const m = this.moths[i];
        const dx = m.x - cx + (rand() - 0.5) * 90;
        const dy = m.y - cy + (rand() - 0.5) * 90;
        const len = Math.max(1, Math.hypot(dx, dy));
        const rx = dx / len;
        const ry = dy / len;

        // Blend radial outward burst with signature 30-degree diagonal scatter vector
        const diagSign = rx * diagX + ry * diagY >= 0 ? 1 : -1;
        const bx = rx * 0.58 + diagX * diagSign * 0.62;
        const by = ry * 0.58 + diagY * diagSign * 0.62;
        const bLen = Math.max(0.001, Math.hypot(bx, by));
        const speed = 1350 + rand() * 1150;

        m.scatterVx = (bx / bLen) * speed;
        m.scatterVy = (by / bLen) * speed;
        m.vx = m.scatterVx;
        m.vy = m.scatterVy;
        m.panic = 1.0;
        m.scatterAmt = 0.85 + rand() * 0.15;
      }

      this._startLoop();
    }

    setStaticSnapshot(active, switchRect, titleRect) {
      if (switchRect) this.setSwitchRect(switchRect);
      if (titleRect !== undefined) this.setTitleRect(titleRect);
      if (!active) {
        this._stopLoop();
        this.state = "idle";
        this.moths = [];
        this._clearCanvas();
        return Promise.resolve();
      }

      this._stopLoop();
      this.state = "snapshot";
      this.coveredFired = true;
      this.flashBoost = 0.35;
      this._spawnMoths(true);

      // Deterministic frozen mid-wingbeat angles for visual liveliness
      for (let i = 0; i < this.moths.length; i++) {
        const m = this.moths[i];
        const phase = m.flapPhase;
        m.flapAngle = 0.24 + 0.58 * (0.5 + 0.5 * Math.sin(phase));
        m.flapVel = Math.cos(phase) * 0.35;
        m.scatterAmt = 0.0;
        m.opacity = 1.0;
      }

      this._renderFrame();
      return this.preload().then(() => {
        if (this.state === "snapshot") {
          this._renderFrame();
        }
      });
    }

    _startLoop() {
      if (this.rafId) return;
      this.lastTs = performance.now();
      const tick = (ts) => {
        if (this.state === "idle" || this.state === "snapshot") {
          this.rafId = 0;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
        this.lastTs = ts;
        this.simTime += dt;
        this._step(dt);
        this._renderFrame();

        if (this.state !== "idle" && this.state !== "snapshot") {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = 0;
        }
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _stopLoop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }

    _step(dt) {
      const w = this.width;
      const h = this.height;
      this.flashBoost = Math.max(0.22, this.flashBoost - dt * 1.4);

      // Reduced-motion path: calm fade in/out with zero strobe or rapid motion
      if (this.reducedMotion) {
        if (this.state === "entering" || this.state === "swarming") {
          this.activeElapsed += dt;
          const fade = clamp(this.activeElapsed / 0.28, 0, 1);
          for (let i = 0; i < this.moths.length; i++) {
            const m = this.moths[i];
            m.opacity = fade;
            m.x = m.perchX;
            m.y = m.perchY;
            m.rot = m.perchRot;
            m.flapAngle = 0.36;
            m.flapVel = 0;
            m.scatterAmt = 0;
          }
          if (!this.coveredFired && fade >= 0.72) {
            this.coveredFired = true;
            this.state = "swarming";
            if (this.onCovered) this.onCovered();
          }
        } else if (this.state === "scattering") {
          this.scatterElapsed += dt;
          const fade = 1 - clamp(this.scatterElapsed / 0.26, 0, 1);
          for (let i = 0; i < this.moths.length; i++) {
            this.moths[i].opacity = fade;
          }
          if (this.scatterElapsed >= 0.28) {
            this._finishIdle();
          }
        }
        return;
      }

      if (this.state === "scattering") {
        this.scatterElapsed += dt;
        const p = clamp(this.scatterElapsed / 0.85, 0, 1);
        const fade = 1 - smoothstep(0.45, 0.96, p);

        for (let i = 0; i < this.moths.length; i++) {
          const m = this.moths[i];
          const accel = 1 + dt * 1.8;
          m.vx *= accel;
          m.vy *= accel;
          m.x += m.vx * dt;
          m.y += m.vy * dt;

          const spd = Math.hypot(m.vx, m.vy);
          if (spd > 5) {
            const targetRot = Math.atan2(-m.vx / spd, -m.vy / spd);
            m.rot += angleDiff(targetRot, m.rot) * Math.min(1, dt * 16);
          }

          m.flapPhase += dt * m.flapFreq * 2.45 * Math.PI * 2;
          m.flapAngle = 0.08 + 0.98 * (0.5 + 0.5 * Math.sin(m.flapPhase));
          m.flapVel = Math.cos(m.flapPhase) * 1.1;
          m.tiltX = lerp(m.tiltX, 0.34, dt * 6);
          m.yawY = clamp((m.vx / 1400) * 0.55, -0.6, 0.6);
          m.scatterAmt = lerp(m.scatterAmt, 1.0, dt * 8);
          m.opacity = fade;
        }

        if (this.scatterElapsed >= 0.88) {
          this._finishIdle();
        }
        return;
      }

      // Entering or Swarming state
      this.activeElapsed += dt;

      // Decay pointer velocity smoothly between move events while keeping hover clearing active
      const ptrDecay = Math.exp(-dt * 12);
      this.pointer.vx *= ptrDecay;
      this.pointer.vy *= ptrDecay;

      const isTouchLike = w <= 768 || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      const baseShooRadius = isTouchLike ? 120 : 165;
      const ptrSpeed = Math.hypot(this.pointer.vx, this.pointer.vy);
      const shooRadius = baseShooRadius + clamp(ptrSpeed * 0.024, 0, 44);
      const pointerFresh = this.pointer.active;

      let coveredWeight = 0;

      for (let i = 0; i < this.moths.length; i++) {
        const m = this.moths[i];
        const tLocal = this.activeElapsed - m.delay;
        if (tLocal <= 0) {
          m.opacity = 0;
          continue;
        }

        m.opacity = clamp(tLocal / 0.14, 0, 1);

        // Organic hover target around perch
        const hoverScale = m.arrived ? 1.0 : 0.3;
        const targetX =
          m.perchX + Math.cos(this.simTime * m.orbitFreq + m.orbitPhase) * m.orbitAmpX * hoverScale;
        const targetY =
          m.perchY + Math.sin(this.simTime * m.orbitFreq * 1.17 + m.orbitPhase) * m.orbitAmpY * hoverScale;

        const toTx = targetX - m.x;
        const toTy = targetY - m.y;
        const distTarget = Math.hypot(toTx, toTy);

        if (distTarget < 42) m.arrived = true;

        // Spring pull back toward perch (reduced temporarily right after being shooed)
        m.shooCooldown = Math.max(0, m.shooCooldown - dt);
        const returnFactor = m.shooCooldown > 0 ? 0.14 : m.arrived ? 0.62 : 1.42;
        const kSpring = m.arriveStiffness * returnFactor;
        m.vx += toTx * kSpring * dt;
        m.vy += toTy * kSpring * dt;

        // Pointer shooing force field (radial repulsion + tangential swirl)
        let shooedNow = false;
        if (pointerFresh) {
          const dxP = m.x - this.pointer.x;
          const dyP = m.y - this.pointer.y;
          const distP = Math.hypot(dxP, dyP);

          if (distP < shooRadius) {
            shooedNow = true;
            const norm = 1 - distP / shooRadius;
            const falloff = norm * Math.sqrt(norm);
            const invD = distP > 1 ? 1 / distP : 1;
            const rx = distP > 1 ? dxP * invD : Math.cos(m.orbitPhase);
            const ry = distP > 1 ? dyP * invD : Math.sin(m.orbitPhase);

            const tx = -ry * m.swirlSign;
            const ty = rx * m.swirlSign;

            const pushMag = (2400 + clamp(ptrSpeed * 1.4, 0, 1600)) * falloff;
            m.vx += (rx * 0.86 + tx * 0.44) * pushMag * dt + this.pointer.vx * 0.22 * falloff * dt;
            m.vy += (ry * 0.86 + ty * 0.44) * pushMag * dt + this.pointer.vy * 0.22 * falloff * dt;

            if (distP < shooRadius * 0.62) {
              const hardPush = (shooRadius * 0.62 - distP) * 9.0 * dt;
              m.x += rx * hardPush;
              m.y += ry * hardPush;
            }

            m.panic = Math.max(m.panic, clamp(0.45 + norm * 0.85, 0, 1));
            m.shooCooldown = Math.max(m.shooCooldown, 0.55 + norm * 0.45);
          }
        }

        if (!shooedNow) {
          m.panic = Math.max(0, m.panic - dt * 1.45);
        }

        // Velocity damping & speed limit
        const damp = Math.exp(-dt * (m.panic > 0.2 ? 3.2 : 4.8));
        m.vx *= damp;
        m.vy *= damp;

        const maxSpd = m.panic > 0.2 ? 1450 : 1200;
        const spd = Math.hypot(m.vx, m.vy);
        if (spd > maxSpd) {
          const s = maxSpd / spd;
          m.vx *= s;
          m.vy *= s;
        }

        m.x += m.vx * dt;
        m.y += m.vy * dt;

        // Soft containment inside viewport once arrived
        if (m.arrived && m.panic < 0.25) {
          const pad = m.radiusPx * 0.55;
          if (m.x < -pad) m.vx += 420 * dt;
          else if (m.x > w + pad) m.vx -= 420 * dt;
          if (m.y < -pad) m.vy += 420 * dt;
          else if (m.y > h + pad) m.vy -= 420 * dt;
        }

        // Heading rotation follows flight velocity when moving fast, settles to organic perch angle
        if (spd > 42) {
          const flyRot = Math.atan2(-m.vx / spd, -m.vy / spd);
          m.rot += angleDiff(flyRot, m.rot) * Math.min(1, dt * 10);
        } else {
          const idleWobble = Math.sin(this.simTime * 1.4 + m.orbitPhase) * 0.14;
          m.rot += angleDiff(m.perchRot + idleWobble, m.rot) * Math.min(1, dt * 3.5);
        }

        // Natural nocturnal wingbeats (2.2x faster when shooed/panicked or surging)
        const surgeBoost = m.arrived ? 0 : 0.65;
        const speedBoost = clamp(spd / 900, 0, 0.5);
        const flapRate = m.flapFreq * (1 + m.panic * 1.2 + surgeBoost + speedBoost * 0.35);
        m.flapPhase += dt * flapRate * Math.PI * 2;

        const sVal = Math.sin(m.flapPhase);
        const cVal = Math.cos(m.flapPhase);
        const amp = m.arrived ? 0.58 + m.panic * 0.42 : 0.94;
        m.flapAngle = 0.08 + amp * (0.5 + 0.5 * sVal) * (0.9 + 0.12 * sVal);
        m.flapVel = cVal * (0.45 + m.panic * 0.65);

        // Banking & subtle 3D pitch from velocity
        const targetYaw = clamp((m.vx / 650) * 0.52, -0.58, 0.58);
        const targetTilt = clamp(0.1 + (m.vy / 700) * 0.32 + m.panic * 0.18, -0.45, 0.55);
        m.yawY += (targetYaw - m.yawY) * Math.min(1, dt * 7);
        m.tiltX += (targetTilt - m.tiltX) * Math.min(1, dt * 7);

        // Subtle RGB dispersion when frantically shooed
        const targetScatter = clamp(m.panic * 0.78 + clamp((spd - 480) / 900, 0, 0.45), 0, 1);
        m.scatterAmt += (targetScatter - m.scatterAmt) * Math.min(1, dt * 10);

        // Coverage contribution: moth is onscreen and close to its perch
        if (m.x >= -20 && m.x <= w + 20 && m.y >= -20 && m.y <= h + 20) {
          const proximity = clamp(1 - distTarget / (Math.min(w, h) * 0.45), 0.25, 1.0);
          coveredWeight += proximity;
        }
      }

      // Fire onCovered() once coverage crosses ~70% (with 1.28s hard guarantee)
      if (!this.coveredFired && this.state === "entering") {
        const covRatio = this.moths.length > 0 ? coveredWeight / this.moths.length : 1;
        if (covRatio >= 0.70 || this.activeElapsed >= 1.28) {
          this.coveredFired = true;
          this.state = "swarming";
          if (this.onCovered) this.onCovered();
        }
      }
    }

    _finishIdle() {
      this._stopLoop();
      this.state = "idle";
      this.moths = [];
      this._clearCanvas();
      if (this.onDeactivated) this.onDeactivated();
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
    }

    _renderFrame() {
      if (this.moths.length === 0 || this.state === "idle") {
        this._clearCanvas();
        return;
      }
      if (this.gl) {
        this._renderWebGL();
      } else if (this.ctx2d) {
        this._render2DFallback();
      }
    }

    _renderWebGL() {
      const gl = this.gl;
      const count = Math.min(this.moths.length, this.maxMoths);
      const data = this.instData;

      for (let i = 0; i < count; i++) {
        const m = this.moths[i];
        const o = i * 12;
        data[o] = m.x;
        data[o + 1] = m.y;
        data[o + 2] = m.radiusPx;
        data[o + 3] = m.rot;
        data[o + 4] = m.flapAngle;
        data[o + 5] = m.flapVel;
        data[o + 6] = m.tiltX;
        data[o + 7] = m.yawY;
        data[o + 8] = m.texIdx;
        data[o + 9] = m.opacity;
        data[o + 10] = m.scatterAmt;
        data[o + 11] = m.exposure;
      }

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(this.prog);
      gl.bindVertexArray(this.vao);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * 12));

      const sw = this._getSwitchCenter();
      gl.uniform2f(this.uResolution, this.width, this.height);
      gl.uniform2f(this.uSwitchUv, sw.cx / Math.max(1, this.width), 1.0 - sw.cy / Math.max(1, this.height));
      gl.uniform1f(this.uFlashBoost, this.flashBoost);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[0]);
      gl.uniform1i(this.uTex0, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[1]);
      gl.uniform1i(this.uTex1, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[2]);
      gl.uniform1i(this.uTex2, 2);

      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.gridVertCount, count);

      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }

    _render2DFallback() {
      const ctx = this.ctx2d;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      for (let i = 0; i < this.moths.length; i++) {
        const m = this.moths[i];
        const img = this.images[m.texIdx];
        if (!img || m.opacity < 0.02) continue;

        ctx.save();
        ctx.globalAlpha = clamp(m.opacity * (0.4 + 0.6 * m.exposure), 0, 1);
        ctx.translate(m.x, m.y);
        ctx.rotate(-m.rot);
        const flapScaleX = 0.36 + 0.64 * Math.cos(m.flapAngle);
        ctx.scale(flapScaleX, 1);
        const sz = m.radiusPx * 2;
        ctx.drawImage(img, -m.radiusPx, -m.radiusPx, sz, sz);
        ctx.restore();
      }
    }

    destroy() {
      this._stopLoop();
      this.state = "idle";
      this.moths = [];
      if (this.gl) {
        const gl = this.gl;
        for (let i = 0; i < this.textures.length; i++) {
          if (this.textures[i]) gl.deleteTexture(this.textures[i]);
        }
        if (this.gridBuf) gl.deleteBuffer(this.gridBuf);
        if (this.instBuf) gl.deleteBuffer(this.instBuf);
        if (this.vao) gl.deleteVertexArray(this.vao);
        if (this.prog) gl.deleteProgram(this.prog);
      }
    }
  }

  global.MothSwarmTrap = MothSwarmTrap;
})(window);
