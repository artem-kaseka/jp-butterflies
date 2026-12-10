/* JP Butterflies - Interactive WebGL2 3D Wing-Flapping & Prismatic Smear Specimen Viewer
 * Ported from the project's 3D perspective butterfly & 30-deg diagonal smear shaders,
 * with graceful 2D canvas fallback when WebGL2 is unavailable.
 */

(function (global) {
  "use strict";

  const SPECIMEN_CATALOG = [
    {
      id: "morpho_a",
      name: "Blue Morpho (Dorsal)",
      latin: "Morpho menelaus, 120-150 mm",
      short: "Morpho A",
      desc: "Structural photonic scales diffract direct strobe flash into electric cyan interference without blue pigment.",
    },
    {
      id: "morpho_b",
      name: "Blue Morpho (Banked)",
      latin: "Morpho menelaus, 120-150 mm",
      short: "Morpho B",
      desc: "Angled forewings shift from sapphire to metallic turquoise across each wingbeat under direct frontal flash.",
    },
    {
      id: "monarch",
      name: "Monarch Butterfly",
      latin: "Danaus plexippus, 89-102 mm",
      short: "Monarch",
      desc: "High-contrast burnt-orange membranes laced with jet-black veins and crisp white marginal spots.",
    },
    {
      id: "luna_moth",
      name: "Luna Moth",
      latin: "Actias luna, 114-178 mm",
      short: "Luna",
      desc: "Acid-lime hindwings taper into long twisted tails that catch sharp specular flash highlights.",
    },
    {
      id: "sunset_moth",
      name: "Madagascan Sunset Moth",
      latin: "Chrysiridia rhipheus, 70-90 mm",
      short: "Sunset",
      desc: "Curved multilayer scales produce full-spectrum emerald, gold, crimson, and violet iridescence.",
    },
    {
      id: "pale_moth",
      name: "Giant Leopard Moth",
      latin: "Hypercompe scribonia, 57-91 mm",
      short: "Leopard",
      desc: "Porcelain-white forewings stamped with crisp hollow indigo-black rings under frontal strobe flash.",
    },
    {
      id: "rosy_moth",
      name: "Rosy Maple Moth",
      latin: "Dryocampa rubicunda, 32-55 mm",
      short: "Rosy Maple",
      desc: "Velvety rose-magenta and butter-yellow wooly thorax glowing vividly against nocturnal shadow.",
    },
    {
      id: "swallowtail",
      name: "Eastern Tiger Swallowtail",
      latin: "Papilio glaucus, 79-140 mm",
      short: "Swallowtail",
      desc: "Bold sulfur-yellow forewings striped with tiger bands and sapphire-orange hindwing crescents.",
    },
  ];

  const BUTTERFLY_VS = `#version 300 es
    precision highp float;
    in vec2 aGrid;

    uniform float uScale;
    uniform float uRot;
    uniform float uFlap;
    uniform float uFlapVel;
    uniform float uTiltX;
    uniform float uYawY;

    out vec2 vUv;
    out float vFlashDot;
    out float vWingDist;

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

      // Interactive pointer yaw around Y
      float cy = cos(uYawY);
      float sy = sin(uYawY);
      float px2 = bx * cy + bz * sy;
      float pz2 = -bx * sy + bz * cy;

      // Interactive pointer tilt around X
      float ct = cos(uTiltX);
      float st = sin(uTiltX);
      float py3 = by * ct - pz2 * st;
      float pz3 = by * st + pz2 * ct;

      float camDist = 3.1;
      float persp = camDist / (camDist - pz3 * 0.56);
      vec2 proj = vec2(px2, py3) * persp;

      float cr = cos(uRot);
      float sr = sin(uRot);
      vec2 rotP = vec2(proj.x * cr - proj.y * sr, proj.x * sr + proj.y * cr);

      gl_Position = vec4(rotP * uScale, 0.0, 1.0);
      vFlashDot = clamp(c, 0.30, 1.0);
      vWingDist = wing;
    }
  `;

  const BUTTERFLY_FS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    in float vFlashDot;
    in float vWingDist;

    uniform sampler2D uTex;
    uniform float uFlashBoost;

    out vec4 fragColor;

    void main() {
      vec4 tex = texture(uTex, vUv);
      if (tex.a < 0.02) discard;

      vec3 col = tex.rgb;
      float specAngle = pow(clamp(vFlashDot, 0.0, 1.0), 1.35);
      float flashMod = mix(0.84, 1.1, specAngle) * (1.0 + uFlashBoost * 0.22 * vWingDist);
      col = pow(max(col, 0.0), vec3(1.14)) * 1.06 * flashMod;

      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 1.22);

      float mx = max(col.r, max(col.g, col.b));
      if (mx > 0.90) {
        float mapped = 0.90 + (mx - 0.90) / (1.0 + (mx - 0.90) * 3.2);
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
    uniform float uSmearLen;
    uniform float uRgbSplit;
    uniform float uFlashHit;
    uniform float uTime;

    out vec4 fragColor;

    const vec2 DIAG = vec2(0.8660254, -0.5);

    vec3 sampleSafe(vec2 uv) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
      return texture(uScene, uv).rgb;
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 uv = vUv;
      vec3 core;
      core.r = sampleSafe(uv + DIAG * (uRgbSplit * 0.45)).r;
      core.g = sampleSafe(uv).g;
      core.b = sampleSafe(uv - DIAG * (uRgbSplit * 0.45)).b;

      const int TAPS = 18;
      vec3 smearAcc = vec3(0.0);
      float wAcc = 0.0;

      for (int i = 0; i < TAPS; i++) {
        float fi = (float(i) + 0.5) / float(TAPS);
        float s = fi * 2.0 - 1.0;
        float dist = abs(s);
        float w = exp(-dist * 2.4);
        vec2 off = DIAG * (s * uSmearLen);
        float disp = uRgbSplit * (0.8 + dist * 1.4);

        vec3 sR = sampleSafe(uv + off + DIAG * disp);
        vec3 sG = sampleSafe(uv + off);
        vec3 sB = sampleSafe(uv + off - DIAG * disp);
        smearAcc += vec3(sR.r, sG.g, sB.b) * w;
        wAcc += w;
      }
      smearAcc /= max(wAcc, 0.001);

      vec3 col = core + smearAcc * (0.52 + uFlashHit * 0.9);
      col += vec3(0.02, 0.024, 0.032);

      // Subtle photographic grain
      float g = (hash12(gl_FragCoord.xy + fract(uTime * 17.0) * 100.0) - 0.5) * 0.045;
      col += g;

      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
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
      this.smearAmt = 0.55;
      this.flashHit = 0;
      this.targetTiltX = 0.14;
      this.targetYawY = 0;
      this.tiltX = 0.14;
      this.yawY = 0;

      this.activeId = SPECIMEN_CATALOG[0].id;
      this.images = new Map();
      this.textures = new Map();

      this.gl = null;
      this.ctx2d = null;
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

    _initRenderer() {
      let gl = null;
      try {
        gl = this.canvas.getContext("webgl2", {
          alpha: false,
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

          // Wing grid geometry (24x16 quads)
          const gridData = buildGridMesh(24, 16);
          this.gridVertCount = gridData.length / 2;
          this.gridVao = gl.createVertexArray();
          gl.bindVertexArray(this.gridVao);
          const gBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, gBuf);
          gl.bufferData(gl.ARRAY_BUFFER, gridData, gl.STATIC_DRAW);
          const aGrid = gl.getAttribLocation(progB, "aGrid");
          gl.enableVertexAttribArray(aGrid);
          gl.vertexAttribPointer(aGrid, 2, gl.FLOAT, false, 0, 0);

          // Fullscreen quad for post pass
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

          // Offscreen FBO for smear pass
          this.fboSize = this.canvas.width || 760;
          this.fboTex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            this.fboSize,
            this.fboSize,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
          );
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

          this.fbo = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
          gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            this.fboTex,
            0
          );
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          return;
        }
      }

      // Graceful 2D fallback
      this.gl = null;
      this.ctx2d = this.canvas.getContext("2d");
    }

    _bindPointer() {
      this.canvas.addEventListener("pointermove", (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        this.targetYawY = nx * 0.45;
        this.targetTiltX = 0.14 + ny * 0.36;
      });

      this.canvas.addEventListener("pointerleave", () => {
        this.targetYawY = 0;
        this.targetTiltX = 0.14;
      });

      this.canvas.addEventListener("click", () => {
        this.flashHit = 1.0;
      });
    }

    ensureSpecimenLoaded(id) {
      if (this.images.has(id)) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      const onLoaded = () => {
        this.images.set(id, img);
        if (this.gl) this._uploadTexture(id, img);
      };
      img.onload = onLoaded;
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
      this.flashHit = 0.65;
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
      this.flashHit = Math.max(0, this.flashHit - dt * 2.4);
      this.tiltX += (this.targetTiltX - this.tiltX) * Math.min(1, dt * 8);
      this.yawY += (this.targetYawY - this.yawY) * Math.min(1, dt * 8);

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
      const size = this.fboSize;

      // Pass 1: 3D wing-flapping butterfly into offscreen FBO
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.viewport(0, 0, size, size);
      gl.clearColor(0.02, 0.024, 0.032, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (tex) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.progB);
        gl.bindVertexArray(this.gridVao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);

        gl.uniform1i(gl.getUniformLocation(this.progB, "uTex"), 0);
        gl.uniform1f(gl.getUniformLocation(this.progB, "uScale"), 0.80);
        gl.uniform1f(gl.getUniformLocation(this.progB, "uRot"), -0.24);
        gl.uniform1f(gl.getUniformLocation(this.progB, "uFlap"), flap.angle);
        gl.uniform1f(gl.getUniformLocation(this.progB, "uFlapVel"), flap.vel);
        gl.uniform1f(gl.getUniformLocation(this.progB, "uTiltX"), this.tiltX);
        gl.uniform1f(gl.getUniformLocation(this.progB, "uYawY"), this.yawY);
        gl.uniform1f(gl.getUniformLocation(this.progB, "uFlashBoost"), 0.35 + this.flashHit * 1.1);

        gl.drawArrays(gl.TRIANGLES, 0, this.gridVertCount);
        gl.disable(gl.BLEND);
      }

      // Pass 2: 30-degree diagonal prismatic smear & RGB dispersion post pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.progP);
      gl.bindVertexArray(this.quadVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fboTex);

      const smearLen = (0.008 + this.smearAmt * 0.055) * (1 + this.flashHit * 2.2);
      const rgbSplit = (0.002 + this.smearAmt * 0.015) * (1 + this.flashHit * 2.4);

      gl.uniform1i(gl.getUniformLocation(this.progP, "uScene"), 0);
      gl.uniform1f(gl.getUniformLocation(this.progP, "uSmearLen"), smearLen);
      gl.uniform1f(gl.getUniformLocation(this.progP, "uRgbSplit"), rgbSplit);
      gl.uniform1f(gl.getUniformLocation(this.progP, "uFlashHit"), this.flashHit);
      gl.uniform1f(gl.getUniformLocation(this.progP, "uTime"), this.elapsed);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);
    }

    _render2DFallback(flap) {
      const ctx = this.ctx2d;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.fillStyle = "#050608";
      ctx.fillRect(0, 0, w, h);

      const img = this.images.get(this.activeId);
      if (!img) return;
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate(-0.22 + this.yawY * 0.3);
      const sx = 0.72 + Math.cos(flap.angle) * 0.24;
      const sy = 0.84;
      ctx.scale(sx, sy);
      ctx.drawImage(img, -w * 0.42, -h * 0.42, w * 0.84, h * 0.84);
      ctx.restore();
    }
  }

  global.JPSpecimenAtlasViewer = SpecimenAtlasViewer;
})(window);
