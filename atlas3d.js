/* Butterflies - Full-Bleed WebGL2 3D Wing-Flapping & Thin-Film Structural Iridescence Viewer
 * True WebGL depth testing, wide +-1.05 rad 3D yaw, view-angle thin-film Morpho iridescence
 * (electric cyan -> deep cobalt -> ultraviolet -> emerald), touch drag, and 30-deg smear post pass.
 */

(function (global) {
  "use strict";

  const SPECIMEN_CATALOG = [
    {
      id: "morpho_a",
      name: "Blue Morpho",
      latin: "Morpho menelaus",
      span: "120-150 mm",
      short: "Morpho A",
      iridescence: 1.0,
      desc: "Tilt the wing to watch zero-pigment chitin ridges shift from electric cyan through cobalt and ultraviolet to emerald.",
    },
    {
      id: "morpho_b",
      name: "Blue Morpho (Banked)",
      latin: "Morpho menelaus",
      span: "120-150 mm",
      short: "Morpho B",
      iridescence: 1.0,
      desc: "Angled photonic lamellae diffract strobe flash across the blue-violet spectrum while brown undersides vanish when folded.",
    },
    {
      id: "monarch",
      name: "Monarch Butterfly",
      latin: "Danaus plexippus",
      span: "89-102 mm",
      short: "Monarch",
      iridescence: 0.0,
      desc: "Migrates 4,800 kilometers using a time-compensated sun-compass and light-sensitive magnetic receptors in its antennae.",
    },
    {
      id: "luna_moth",
      name: "Luna Moth",
      latin: "Actias luna",
      span: "114-178 mm",
      short: "Luna",
      iridescence: 0.12,
      desc: "Emerges without a mouth to fly for one luminous week; long twisted hindwing tails deflect bat echolocation pulses.",
    },
    {
      id: "sunset_moth",
      name: "Madagascan Sunset Moth",
      latin: "Chrysiridia rhipheus",
      span: "70-90 mm",
      short: "Sunset",
      iridescence: 0.65,
      desc: "Curved multilayer scales bounce light twice between adjacent ridges, generating emerald, gold, crimson, and violet interference.",
    },
    {
      id: "pale_moth",
      name: "Giant Leopard Moth",
      latin: "Hypercompe scribonia",
      span: "57-91 mm",
      short: "Leopard",
      iridescence: 0.18,
      desc: "Porcelain-white forewings stamped with hollow indigo rings reveal a flash of iridescent blue abdomen scales when startled.",
    },
    {
      id: "rosy_moth",
      name: "Rosy Maple Moth",
      latin: "Dryocampa rubicunda",
      span: "32-55 mm",
      short: "Rosy Maple",
      iridescence: 0.0,
      desc: "Dense wooly rose and yellow thorax fur muffles ultrasonic reflections in mid-air during nocturnal maple canopy flights.",
    },
    {
      id: "swallowtail",
      name: "Eastern Tiger Swallowtail",
      latin: "Papilio glaucus",
      span: "79-140 mm",
      short: "Swallowtail",
      iridescence: 0.15,
      desc: "Powerful forewing clap-and-fling strokes spin low-pressure vortices that lift it smoothly over ridgelines and treetops.",
    },
  ];

  const BUTTERFLY_VS = `#version 300 es
    precision highp float;
    in vec2 aGrid;

    uniform float uScale;
    uniform float uAspect;
    uniform float uRot;
    uniform float uFlap;
    uniform float uFlapVel;
    uniform float uTiltX;
    uniform float uYawY;

    out vec2 vUv;
    out float vFlashDot;
    out float vWingDist;
    out float vNdV;

    void main() {
      vUv = vec2(aGrid.x * 0.5 + 0.5, 1.0 - (aGrid.y * 0.5 + 0.5));

      float ax = abs(aGrid.x);
      float side = sign(aGrid.x);
      float wing = clamp((ax - 0.055) / 0.945, 0.0, 1.0);
      float hindLag = mix(1.0, 0.84, smoothstep(0.15, -0.85, aGrid.y));

      float theta = uFlap * hindLag * (0.86 + 0.14 * wing) + uFlapVel * 0.14 * wing * wing;
      theta = clamp(theta, -0.22, 1.18);

      float c = cos(theta);
      float s = sin(theta);

      float bx = side * (0.055 + 0.945 * wing * c);
      float bz = 0.945 * wing * s;
      float by = aGrid.y - 0.04 * wing * s;

      // Local wing surface normal before global yaw/tilt
      vec3 nLocal = normalize(vec3(-side * s * wing, 0.04 * s, max(0.22, c)));

      // Interactive yaw around Y (+-1.05 rad)
      float cy = cos(uYawY);
      float sy = sin(uYawY);
      float px2 = bx * cy + bz * sy;
      float pz2 = -bx * sy + bz * cy;
      vec3 n2 = vec3(nLocal.x * cy + nLocal.z * sy, nLocal.y, -nLocal.x * sy + nLocal.z * cy);

      // Interactive tilt around X
      float ct = cos(uTiltX);
      float st = sin(uTiltX);
      float py3 = by * ct - pz2 * st;
      float pz3 = by * st + pz2 * ct;
      vec3 n3 = normalize(vec3(n2.x, n2.y * ct - n2.z * st, n2.y * st + n2.z * ct));

      float camDist = 3.15;
      float persp = camDist / (camDist - pz3 * 0.58);
      vec2 proj = vec2(px2, py3) * persp;

      float cr = cos(uRot);
      float sr = sin(uRot);
      vec2 rotP = vec2(proj.x * cr - proj.y * sr, proj.x * sr + proj.y * cr);

      // Preserve true 1:1 natural butterfly proportions across widescreen or portrait viewports
      vec2 aspectAdj = uAspect >= 1.0 ? vec2(rotP.x / uAspect, rotP.y) : vec2(rotP.x, rotP.y * uAspect);
      float ndcZ = clamp(-pz3 * 0.22, -0.95, 0.95);
      gl_Position = vec4(aspectAdj * uScale, ndcZ, 1.0);

      vFlashDot = clamp(abs(n3.z), 0.22, 1.0);
      vNdV = clamp(abs(n3.z), 0.0, 1.0);
      vWingDist = wing;
    }
  `;

  const BUTTERFLY_FS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    in float vFlashDot;
    in float vWingDist;
    in float vNdV;

    uniform sampler2D uTex;
    uniform float uFlashBoost;
    uniform float uIridescent;
    uniform float uYawY;
    uniform float uTiltX;

    out vec4 fragColor;

    // Physically grounded Bragg thin-film spectrum: emerald -> cyan -> royal cobalt -> deep indigo
    vec3 thinFilmSpectrum(float phase) {
      vec3 emerald = vec3(0.08, 0.93, 0.74);
      vec3 cyan = vec3(0.05, 0.82, 1.00);
      vec3 cobalt = vec3(0.08, 0.32, 1.00);
      vec3 ultra = vec3(0.24, 0.09, 0.82);

      float p = clamp(phase, 0.0, 1.0);
      if (p < 0.34) {
        return mix(emerald, cyan, p / 0.34);
      } else if (p < 0.70) {
        return mix(cyan, cobalt, (p - 0.34) / 0.36);
      }
      return mix(cobalt, ultra, (p - 0.70) / 0.30);
    }

    void main() {
      vec4 tex = texture(uTex, vUv);
      if (tex.a < 0.04) discard;

      vec3 col = tex.rgb;
      float specAngle = pow(clamp(vFlashDot, 0.0, 1.0), 1.25);
      float flashMod = mix(0.82, 1.12, specAngle) * (1.0 + uFlashBoost * 0.22 * vWingDist);
      col = pow(max(col, 0.0), vec3(1.12)) * 1.06 * flashMod;

      // Real asymmetric view-angle Bragg iridescence with jet-black veins preserved (zero floor lift)
      if (uIridescent > 0.01) {
        float blueMask = smoothstep(0.06, 0.42, tex.b - tex.r * 0.55) * smoothstep(0.12, 0.55, max(tex.b, tex.g));
        float grazing = 1.0 - clamp(vNdV, 0.0, 1.0);
        float tiltShift = clamp(0.14 + pow(grazing, 0.85) * 0.84 + (vWingDist - 0.5) * 0.10 - uTiltX * 0.12, 0.0, 1.0);
        vec3 filmCol = thinFilmSpectrum(tiltShift);
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        float angularReflect = mix(1.22, 0.56, smoothstep(0.42, 0.92, grazing));
        float shiftStrength = uIridescent * blueMask * clamp(0.24 + grazing * 0.92 + abs(uYawY) * 0.42, 0.0, 0.94);
        col = mix(col, filmCol * (lum * 1.52 * angularReflect), shiftStrength);
      }

      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 1.2);

      float mx = max(col.r, max(col.g, col.b));
      if (mx > 0.90) {
        float mapped = 0.90 + (mx - 0.90) / (1.0 + (mx - 0.90) * 3.0);
        col *= mapped / mx;
      }

      fragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `;

  const POST_VS = `#version 300 es
    precision highp float;
    in vec2 aPos;
    out vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const POST_FS = `#version 300 es
    precision highp float;
    in vec2 vUv;

    uniform sampler2D uScene;
    uniform float uAspect;
    uniform float uSmearLen;
    uniform float uRgbSplit;
    uniform float uFlashHit;
    uniform float uTime;

    out vec4 fragColor;

    vec4 sampleSafe(vec2 uv) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
      return texture(uScene, uv);
    }

    void main() {
      vec2 uv = vUv;
      // Pixel-space true 30-degree top-left to bottom-right diagonal vector
      vec2 diag = normalize(vec2(0.8660254 / max(uAspect, 0.5), -0.5));

      vec4 cG = sampleSafe(uv);
      vec4 cR = sampleSafe(uv + diag * (uRgbSplit * 0.45));
      vec4 cB = sampleSafe(uv - diag * (uRgbSplit * 0.45));
      vec3 core = vec3(cR.r, cG.g, cB.b);
      float coreAlpha = max(cG.a, max(cR.a, cB.a) * 0.72);

      const int TAPS = 14;
      vec3 smearAcc = vec3(0.0);
      float smearAlpha = 0.0;
      float wAcc = 0.0;

      for (int i = 0; i < TAPS; i++) {
        float fi = (float(i) + 0.5) / float(TAPS);
        float s = fi * 2.0 - 1.0;
        float dist = abs(s);
        float w = exp(-dist * 2.5);
        vec2 off = diag * (s * uSmearLen);
        float disp = uRgbSplit * (0.8 + dist * 1.4);

        vec4 sR = sampleSafe(uv + off + diag * disp);
        vec4 sG = sampleSafe(uv + off);
        vec4 sB = sampleSafe(uv + off - diag * disp);
        smearAcc += vec3(sR.r, sG.g, sB.b) * w;
        smearAlpha += max(sG.a, max(sR.a, sB.a)) * w;
        wAcc += w;
      }
      smearAcc /= max(wAcc, 0.001);
      smearAlpha /= max(wAcc, 0.001);

      float smearMix = 0.45 + uFlashHit * 0.85;
      vec3 col = core + smearAcc * smearMix;
      float outAlpha = clamp(max(coreAlpha, smearAlpha * (0.55 + uFlashHit * 0.4)), 0.0, 1.0);

      fragColor = vec4(clamp(col, 0.0, 1.0), outAlpha);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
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
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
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

  class SpecimenAtlasViewer {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.reducedMotion = Boolean(opts && opts.reducedMotion);
      this.running = false;
      this.rafId = 0;
      this.lastTs = 0;
      this.elapsed = 0;

      this.bpm = 128;
      this.smearAmt = 0.45;
      this.flashHit = 0;
      this.targetTiltX = 0.14;
      this.targetYawY = 0;
      this.tiltX = 0.14;
      this.yawY = 0;
      this.dragging = false;

      this.activeId = SPECIMEN_CATALOG[0].id;
      this.images = new Map();
      this.textures = new Map();

      this.gl = null;
      this.ctx2d = null;
      this.fboW = 0;
      this.fboH = 0;
      this._initRenderer();
      this._bindPointer();
    }

    static getCatalog() {
      return SPECIMEN_CATALOG;
    }

    static getPrimarySrc(id) {
      return `assets/specimens/${id}.webp`;
    }

    static getFallbackSrc(id) {
      return `./assets/specimens/${id}.webp`;
    }

    _getActiveSpec() {
      return SPECIMEN_CATALOG.find((s) => s.id === this.activeId) || SPECIMEN_CATALOG[0];
    }

    _initRenderer() {
      let gl = null;
      try {
        gl = this.canvas.getContext("webgl2", {
          alpha: true,
          depth: true,
          antialias: true,
          premultipliedAlpha: false,
        });
      } catch (_) {
        gl = null;
      }

      if (gl) {
        const progB = createProgram(gl, BUTTERFLY_VS, BUTTERFLY_FS);
        const progP = createProgram(gl, POST_VS, POST_FS);
        if (progB && progP) {
          this.gl = gl;
          this.progB = progB;
          this.progP = progP;

          // Cache all uniform locations once (zero per-frame getUniformLocation calls)
          this.uB = {
            uTex: gl.getUniformLocation(progB, "uTex"),
            uScale: gl.getUniformLocation(progB, "uScale"),
            uAspect: gl.getUniformLocation(progB, "uAspect"),
            uRot: gl.getUniformLocation(progB, "uRot"),
            uFlap: gl.getUniformLocation(progB, "uFlap"),
            uFlapVel: gl.getUniformLocation(progB, "uFlapVel"),
            uTiltX: gl.getUniformLocation(progB, "uTiltX"),
            uYawY: gl.getUniformLocation(progB, "uYawY"),
            uFlashBoost: gl.getUniformLocation(progB, "uFlashBoost"),
            uIridescent: gl.getUniformLocation(progB, "uIridescent"),
          };
          this.uP = {
            uScene: gl.getUniformLocation(progP, "uScene"),
            uAspect: gl.getUniformLocation(progP, "uAspect"),
            uSmearLen: gl.getUniformLocation(progP, "uSmearLen"),
            uRgbSplit: gl.getUniformLocation(progP, "uRgbSplit"),
            uFlashHit: gl.getUniformLocation(progP, "uFlashHit"),
            uTime: gl.getUniformLocation(progP, "uTime"),
          };

          const gridData = buildGridMesh(28, 18);
          this.gridVertCount = gridData.length / 2;
          this.gridVao = gl.createVertexArray();
          gl.bindVertexArray(this.gridVao);
          const gBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, gBuf);
          gl.bufferData(gl.ARRAY_BUFFER, gridData, gl.STATIC_DRAW);
          const aGrid = gl.getAttribLocation(progB, "aGrid");
          gl.enableVertexAttribArray(aGrid);
          gl.vertexAttribPointer(aGrid, 2, gl.FLOAT, false, 0, 0);

          const quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
          this.quadVao = gl.createVertexArray();
          gl.bindVertexArray(this.quadVao);
          const qBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
          gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
          const aPos = gl.getAttribLocation(progP, "aPos");
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
          gl.bindVertexArray(null);

          this.fbo = gl.createFramebuffer();
          this.fboTex = gl.createTexture();
          this.depthRb = gl.createRenderbuffer();
          this.resize();
          return;
        }
      }

      this.gl = null;
      this.ctx2d = this.canvas.getContext("2d");
      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.round((rect.width || window.innerWidth) * dpr));
      const h = Math.max(320, Math.round((rect.height || window.innerHeight * 0.72) * dpr));
      if (this.canvas.width === w && this.canvas.height === h && this.fboW === w && this.fboH === h) {
        return;
      }
      this.canvas.width = w;
      this.canvas.height = h;
      this.fboW = w;
      this.fboH = h;

      if (this.gl) {
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    }

    _updatePointerFromEvent(e) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      this.targetYawY = nx * 1.05;
      this.targetTiltX = 0.14 + ny * 0.48;
    }

    _bindPointer() {
      this.canvas.addEventListener("pointerdown", (e) => {
        this.dragging = true;
        this._updatePointerFromEvent(e);
        this.flashHit = 1.0;
        if (this.canvas.setPointerCapture) {
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      });

      this.canvas.addEventListener("pointermove", (e) => {
        if (e.pointerType === "touch" && !this.dragging) return;
        this._updatePointerFromEvent(e);
      });

      this.canvas.addEventListener("pointerup", () => {
        this.dragging = false;
      });

      this.canvas.addEventListener("pointercancel", () => {
        this.dragging = false;
      });

      this.canvas.addEventListener("pointerleave", () => {
        if (!this.dragging) {
          this.targetYawY = 0;
          this.targetTiltX = 0.14;
        }
      });
    }

    ensureSpecimenLoaded(id) {
      if (this.images.has(id)) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.images.set(id, img);
        if (this.gl) this._uploadTexture(id, img);
      };
      img.onerror = () => {
        if (!img.dataset.triedFallback) {
          img.dataset.triedFallback = "1";
          img.src = SpecimenAtlasViewer.getFallbackSrc(id);
        }
      };
      img.src = SpecimenAtlasViewer.getPrimarySrc(id);
    }

    _uploadTexture(id, img) {
      const gl = this.gl;
      if (!gl || !img.complete || img.naturalWidth === 0) return;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.textures.set(id, tex);
    }

    setSpecimen(id) {
      this.activeId = id;
      this.ensureSpecimenLoaded(id);
      this.flashHit = 0.72;
    }

    setBpm(bpm) {
      this.bpm = Math.max(0, Math.min(200, Number(bpm) || 0));
    }

    setSmear(pct) {
      this.smearAmt = Math.max(0, Math.min(1, (Number(pct) || 0) / 100));
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.resize();
      this.ensureSpecimenLoaded(this.activeId);
      this.lastTs = performance.now();
      const tick = (ts) => {
        if (!this.running) return;
        const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
        this.lastTs = ts;
        this.elapsed += dt;
        this._renderFrame(dt);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    stop() {
      this.running = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }

    _computeFlap() {
      if (this.reducedMotion || this.bpm <= 1) {
        return { angle: 0.16, vel: 0 };
      }
      const beatSec = 60 / this.bpm;
      const u = (this.elapsed % beatSec) / beatSec;
      let angle;
      let vel;
      if (u < 0.24) {
        const p = u / 0.24;
        angle = 0.06 + 0.96 * Math.sin(p * Math.PI * 0.5);
        vel = 1 - p;
      } else if (u < 0.56) {
        const p = (u - 0.24) / 0.32;
        angle = 1.02 - 1.05 * (1 - Math.pow(1 - p, 3));
        vel = -(1 - p);
      } else {
        const p = (u - 0.56) / 0.44;
        angle = -0.03 + 0.12 * Math.sin(p * Math.PI);
        vel = 0.15 * Math.cos(p * Math.PI);
      }
      return { angle, vel };
    }

    _renderFrame(dt) {
      this.flashHit = Math.max(0, this.flashHit - dt * 2.5);
      this.tiltX += (this.targetTiltX - this.tiltX) * Math.min(1, dt * 8.5);
      this.yawY += (this.targetYawY - this.yawY) * Math.min(1, dt * 8.5);

      const flap = this._computeFlap();
      if (this.gl) {
        this._renderWebGL(flap);
      } else if (this.ctx2d) {
        this._render2DFallback(flap);
      }
    }

    _renderWebGL(flap) {
      const gl = this.gl;
      const tex = this.textures.get(this.activeId);
      const spec = this._getActiveSpec();
      const w = this.fboW;
      const h = this.fboH;
      const aspect = w / Math.max(1, h);

      // Pass 1: 3D wing-flapping butterfly with true depth testing & thin-film iridescence
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0.0, 0.0, 0.0, 0.0);
      gl.clearDepth(1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      if (tex) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(
          gl.SRC_ALPHA,
          gl.ONE_MINUS_SRC_ALPHA,
          gl.ONE,
          gl.ONE_MINUS_SRC_ALPHA
        );

        gl.useProgram(this.progB);
        gl.bindVertexArray(this.gridVao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);

        gl.uniform1i(this.uB.uTex, 0);
        gl.uniform1f(this.uB.uScale, 0.82);
        gl.uniform1f(this.uB.uAspect, aspect);
        gl.uniform1f(this.uB.uRot, -0.18);
        gl.uniform1f(this.uB.uFlap, flap.angle);
        gl.uniform1f(this.uB.uFlapVel, flap.vel);
        gl.uniform1f(this.uB.uTiltX, this.tiltX);
        gl.uniform1f(this.uB.uYawY, this.yawY);
        gl.uniform1f(this.uB.uFlashBoost, 0.35 + this.flashHit * 1.1);
        gl.uniform1f(this.uB.uIridescent, spec.iridescence || 0.0);

        gl.drawArrays(gl.TRIANGLES, 0, this.gridVertCount);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
      }

      // Pass 2: True pixel-space 30-degree diagonal prismatic smear & RGB dispersion
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0.0, 0.0, 0.0, 0.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(this.progP);
      gl.bindVertexArray(this.quadVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fboTex);

      const smearLen = (0.005 + this.smearAmt * 0.042) * (1 + this.flashHit * 2.2);
      const rgbSplit = (0.0015 + this.smearAmt * 0.011) * (1 + this.flashHit * 2.4);

      gl.uniform1i(this.uP.uScene, 0);
      gl.uniform1f(this.uP.uAspect, aspect);
      gl.uniform1f(this.uP.uSmearLen, smearLen);
      gl.uniform1f(this.uP.uRgbSplit, rgbSplit);
      gl.uniform1f(this.uP.uFlashHit, this.flashHit);
      gl.uniform1f(this.uP.uTime, this.elapsed);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);
    }

    _render2DFallback(flap) {
      const ctx = this.ctx2d;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.clearRect(0, 0, w, h);

      const img = this.images.get(this.activeId);
      if (!img) return;
      const sz = Math.min(w, h) * 0.78;
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate(-0.18 + this.yawY * 0.25);
      const sx = 0.72 + Math.cos(flap.angle) * 0.24;
      ctx.scale(sx, 0.86);
      ctx.drawImage(img, -sz * 0.5, -sz * 0.5, sz, sz);
      ctx.restore();
    }
  }

  global.JPSpecimenAtlasViewer = SpecimenAtlasViewer;
})(window);
