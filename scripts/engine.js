/**
 * jp-butterflies — Deterministic WebGL2 Prismatic Diagonal Smear Engine (Refined v2)
 * 1080x1080 @ 60fps, 14.40s (150 BPM, 1 beat = 0.40s, 1 bar = 1.60s)
 * Pure deterministic math (zero Math.random(), zero Date.now(), zero network fetches).
 */

(function () {
  "use strict";

  const DURATION = 15.0;
  const BEAT = 60 / 128; // 128 BPM house groove -> 0.46875s per beat, 1.875s per bar (8 bars = 15.00s)
  const BAR = BEAT * 4;
  const W = 1080;
  const H = 1080;

  // 8 Nano Banana 3 photographic flash-on-black specimens
  const SPECIMENS = [
    { id: "morpho_a", domId: "tex-morpho-a" },
    { id: "morpho_b", domId: "tex-morpho-b" },
    { id: "monarch", domId: "tex-monarch" },
    { id: "luna_moth", domId: "tex-luna-moth" },
    { id: "pale_moth", domId: "tex-pale-moth" },
    { id: "sunset_moth", domId: "tex-sunset-moth" },
    { id: "rosy_moth", domId: "tex-rosy-moth" },
    { id: "swallowtail", domId: "tex-swallowtail" },
  ];

  // Deterministic PRNG (mulberry32)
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

  function hash1(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeOutExpo(x) {
    const t = clamp(x, 0, 1);
    return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }

  function easeOutCubic(x) {
    const t = clamp(x, 0, 1);
    return 1 - Math.pow(1 - t, 3);
  }

  // Exact synced 128 BPM 4-on-the-floor house beat & buildup hit timestamps (matching scripts/generate_audio.py)
  const BEAT_HITS = [];
  for (let bar = 0; bar < 8; bar++) {
    const b0 = bar * BAR;
    for (let beat = 0; beat < 4; beat++) {
      if (bar === 6 && beat >= 2) continue; // kick drops for Bar 6 house snare/clap buildup roll!
      BEAT_HITS.push({
        t: b0 + beat * BEAT,
        accent: beat === 0 ? 1.05 : beat === 2 ? 0.92 : 0.80,
      });
      // Subtle off-beat open-hat / bass syncopation accent
      if (bar >= 1) {
        BEAT_HITS.push({
          t: b0 + (beat + 0.5) * BEAT,
          accent: 0.45,
        });
      }
    }
  }
  // Bar 6 house snare/clap buildup roll (12.1875s -> 13.125s) + Bar 7 Climax Drop & Aftershocks
  const ROLL_B0 = 6 * BAR; // 11.25s
  const EXTRA_HITS = [
    { t: ROLL_B0 + 8 * (BEAT / 4), accent: 0.78 },
    { t: ROLL_B0 + 10 * (BEAT / 4), accent: 0.85 },
    { t: ROLL_B0 + 11 * (BEAT / 4), accent: 0.92 },
    { t: ROLL_B0 + 12 * (BEAT / 4), accent: 1.00 },
    { t: ROLL_B0 + 13 * (BEAT / 4), accent: 1.06 },
    { t: ROLL_B0 + 14 * (BEAT / 4), accent: 1.12 },
    { t: ROLL_B0 + 14.5 * (BEAT / 4), accent: 1.18 },
    { t: ROLL_B0 + 15 * (BEAT / 4), accent: 1.24 },
    { t: ROLL_B0 + 15.5 * (BEAT / 4), accent: 1.32 },
    { t: 7 * BAR, accent: 1.75 }, // 13.125s CLIMAX HOUSE DROP & PRISMATIC SMEAR BURST
  ];
  const ALL_HITS = BEAT_HITS.concat(EXTRA_HITS).sort((a, b) => a.t - b.t);

  function beatImpulse(t, decayRate = 12.5) {
    let best = 0;
    for (let i = 0; i < ALL_HITS.length; i++) {
      const dt = t - ALL_HITS[i].t;
      if (dt >= -0.002 && dt < 0.42) {
        const val = ALL_HITS[i].accent * Math.exp(-Math.max(0, dt) * decayRate);
        if (val > best) best = val;
      }
    }
    return best;
  }

  // Snappy wing-flap angle & velocity driven by exact beat grid + phase offset
  function computeWingFlap(t, phaseOffset, speedMult, intensity) {
    const lt = t * speedMult + phaseOffset;
    const beatPos = ((lt % BEAT) + BEAT) % BEAT;
    const u = beatPos / BEAT;

    let angle;
    let vel;
    if (u < 0.22) {
      const p = u / 0.22;
      const e = Math.sin(p * Math.PI * 0.5);
      angle = lerp(0.05, 1.04, e);
      vel = 1.0 - p;
    } else if (u < 0.52) {
      const p = (u - 0.22) / 0.3;
      const e = 1.0 - Math.pow(1.0 - p, 3.0);
      angle = lerp(1.04, -0.03, e);
      vel = -(1.0 - p) * 1.1;
    } else {
      const p = (u - 0.52) / 0.48;
      angle = -0.03 + 0.14 * Math.sin(p * Math.PI) + 0.04 * Math.sin(p * Math.PI * 2.0);
      vel = 0.16 * Math.cos(p * Math.PI);
    }

    const hit = beatImpulse(t - phaseOffset * 0.08, 15.0);
    angle = clamp(angle * intensity + hit * 0.14, -0.08, 1.14);
    return { angle, vel: vel * intensity };
  }

  function wipeEnvelope(t, tc, halfWidth) {
    const d = Math.abs(t - tc);
    if (d >= halfWidth) return 0;
    const u = 1.0 - d / halfWidth;
    return u * u * (3.0 - 2.0 * u);
  }

  // =========================================================================
  // SHADERS
  // =========================================================================

  // 1. 3D Wing-Flapping Photographic Butterfly Shader
  const BUTTERFLY_VS = `#version 300 es
    precision highp float;
    in vec2 aGrid; // [-1, 1] x [-1, 1]

    uniform vec2 uPos;
    uniform float uScale;
    uniform float uRot;
    uniform float uFlap;
    uniform float uFlapVel;
    uniform float uTiltX;

    out vec2 vUv;
    out float vFlashDot;
    out float vWingDist;

    void main() {
      vUv = aGrid * 0.5 + 0.5;

      float ax = abs(aGrid.x);
      float side = sign(aGrid.x);
      float wing = clamp((ax - 0.055) / 0.945, 0.0, 1.0);
      float hindLag = mix(1.0, 0.84, smoothstep(0.15, -0.85, aGrid.y));

      float theta = uFlap * hindLag * (0.86 + 0.14 * wing) + uFlapVel * 0.15 * wing * wing;
      theta = clamp(theta, -0.20, 1.22);

      float c = cos(theta);
      float s = sin(theta);

      float bx = side * (0.055 + 0.945 * wing * c);
      float bz = 0.945 * wing * s;
      float by = aGrid.y - 0.042 * wing * s;

      float ct = cos(uTiltX);
      float st = sin(uTiltX);
      float py3 = by * ct - bz * st;
      float pz3 = by * st + bz * ct;

      float camDist = 3.15;
      float persp = camDist / (camDist - pz3 * 0.56);
      vec2 proj = vec2(bx, py3) * persp;

      float cr = cos(uRot);
      float sr = sin(uRot);
      vec2 rotP = vec2(proj.x * cr - proj.y * sr, proj.x * sr + proj.y * cr);

      vec2 finalPos = uPos + rotP * uScale;
      gl_Position = vec4(finalPos, 0.0, 1.0);

      vFlashDot = clamp(c, 0.30, 1.0);
      vWingDist = wing;
    }
  `;

  // Exposure-disciplined direct-flash photographic shader: preserves microscopic wing scales,
  // dark veins, spots & eyespots with harsh flash contrast and vivid saturation (ZERO white blowout!)
  const BUTTERFLY_FS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    in float vFlashDot;
    in float vWingDist;

    uniform sampler2D uTex;
    uniform float uFlashBoost;
    uniform float uAlpha;
    uniform float uDepthDim;

    out vec4 fragColor;

    void main() {
      vec4 tex = texture(uTex, vUv);
      if (tex.a < 0.02) discard;

      vec3 col = tex.rgb;

      // Subtle direct-flash specular modulation as wings angle toward frontal flash
      float specAngle = pow(clamp(vFlashDot, 0.0, 1.0), 1.4);
      float flashMod = mix(0.84, 1.08, specAngle) * (1.0 + uFlashBoost * 0.16 * vWingDist);

      // Harsh frontal flash micro-contrast: deepen dark veins/margins, keep highlights rich & colored
      col = pow(max(col, 0.0), vec3(1.16)) * 1.05 * flashMod * uDepthDim;

      // Vivid saturated color without blowing highlights to white
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 1.24);

      // Gentle highlight rolloff per specimen so bright luna/pale moths keep crisp texture
      float mx = max(col.r, max(col.g, col.b));
      if (mx > 0.88) {
        float mapped = 0.88 + (mx - 0.88) / (1.0 + (mx - 0.88) * 3.5);
        col *= mapped / mx;
      }

      fragColor = vec4(clamp(col, 0.0, 1.0), tex.a * uAlpha);
    }
  `;

  // 2. Multicolored Glowing Particles & Short 30-deg Diagonal Dash Specks Shader
  const PARTICLE_VS = `#version 300 es
    precision highp float;
    in vec2 aQuad;
    in vec2 aPos;
    in vec3 aColor;
    in vec4 aProps; // x=sizePx, y=dashAspect, z=brightness, w=angleJitter

    uniform float uStutterPx;
    uniform float uStreakBoost;

    out vec2 vLocal;
    out vec3 vColor;
    out float vBright;

    void main() {
      // Strictly 30 degrees down from horizontal (top-left to bottom-right)
      float ang = -0.5235987756 + aProps.w * 0.035;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec2 perp = vec2(-dir.y, dir.x);

      // Keep particles crisp tiny specks & short diagonal dashes (only elongate strongly during wipes)
      float aspect = aProps.y * (1.0 + uStreakBoost * 0.65);
      float r = aProps.x / 540.0;

      vec2 offset = dir * (aQuad.x * r * aspect) + perp * (aQuad.y * r);
      vec2 stutter = dir * (uStutterPx / 540.0);

      gl_Position = vec4(aPos + offset + stutter, 0.0, 1.0);
      vLocal = aQuad;
      vColor = aColor;
      vBright = aProps.z;
    }
  `;

  const PARTICLE_FS = `#version 300 es
    precision highp float;
    in vec2 vLocal;
    in vec3 vColor;
    in float vBright;

    out vec4 fragColor;

    void main() {
      float d2 = dot(vLocal, vLocal);
      if (d2 > 1.0) discard;
      float d = sqrt(d2);

      float core = exp(-d * d * 11.0);
      float halo = exp(-d * d * 3.2) * 0.42;
      float intensity = (core * 1.25 + halo) * vBright;

      vec3 col = mix(vColor, vec3(1.0), core * 0.38) * intensity;
      fragColor = vec4(col, clamp(intensity, 0.0, 1.0));
    }
  `;

  // 3. Signature Jen Panepinto Prismatic 30-deg Diagonal Smear, RGB Ghosting & Grain Post Shader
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
    uniform float uFrame;
    uniform float uSmearLen;     // directional smear length in UV
    uniform float uRgbSplit;     // chromatic RGB ghost separation in UV
    uniform float uStutterDir;   // discrete stepped polarity (-1..+1)
    uniform float uGhostAmt;     // discrete RGB ghost echo intensity
    uniform float uRibbonTear;   // diagonal scan-ribbon micro-stutter amount
    uniform float uFlashHit;     // flash impact punch
    uniform float uWipeAmt;      // diagonal streak wipe transition intensity (0..1)
    uniform float uGrainAmt;     // heavy photographic film grain amount

    out vec4 fragColor;

    // Strictly top-left to bottom-right, 30 degrees down from horizontal!
    const vec2 DIAG = vec2(0.8660254, -0.5);
    const vec2 PERP = vec2(0.5, 0.8660254);

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float hash11(float p) {
      p = fract(p * 0.1031);
      p *= p + 33.33;
      p *= p + p;
      return fract(p);
    }

    vec3 sampleClamp(vec2 uv) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
      return texture(uScene, uv).rgb;
    }

    float highlightWeight(vec3 c) {
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      return smoothstep(0.26, 0.88, l);
    }

    // Chroma-preserving soft highlight knee: keeps neon cyan/orange/lime/magenta vivid
    // instead of clipping to featureless solid white!
    vec3 chromaSoftKnee(vec3 c, float knee) {
      float mx = max(c.r, max(c.g, c.b));
      if (mx <= knee) return c;
      float excess = mx - knee;
      float mapped = knee + excess / (1.0 + excess * 2.4);
      // Slight gentle highlight desaturation only at extreme peaks
      vec3 scaled = c * (mapped / mx);
      float lum = dot(scaled, vec3(0.299, 0.587, 0.114));
      return mix(scaled, vec3(lum), smoothstep(1.3, 3.2, mx) * 0.22);
    }

    void main() {
      vec2 uv = vUv;

      // 1. Discrete diagonal scan-ribbon micro-stutter strictly along 30deg DIAG
      float perpCoord = dot(uv - 0.5, PERP);
      float qTick = floor(uFrame / 3.0);
      float bandFine = floor(perpCoord * 190.0);
      float bandMed  = floor(perpCoord * 48.0);
      float rFine = hash11(bandFine * 13.7 + qTick * 7.3) - 0.5;
      float rMed  = hash11(bandMed * 29.1 + qTick * 11.9) - 0.5;
      float tearMask = step(0.34, abs(rMed)) * rMed + rFine * 0.30;
      vec2 uvStutter = uv + DIAG * (tearMask * uRibbonTear * (1.0 + uWipeAmt * 2.4));

      // 2. Razor-sharp photographic core with crisp diagonal RGB micro-fringe
      float coreSplit = uRgbSplit * 0.38;
      vec3 core;
      core.r = sampleClamp(uvStutter + DIAG * (coreSplit * (1.0 + 0.35 * uStutterDir))).r;
      core.g = sampleClamp(uvStutter).g;
      core.b = sampleClamp(uvStutter - DIAG * (coreSplit * (1.0 - 0.35 * uStutterDir))).b;

      // 3. 28-tap Prismatic Directional Smear STRICTLY along DIAG (top-left to bottom-right)
      const int TAPS = 28;
      vec3 smearAcc = vec3(0.0);
      vec3 prismAcc = vec3(0.0);
      float wAcc = 0.0;

      float bias = uStutterDir * 0.42;

      for (int i = 0; i < TAPS; i++) {
        float fi = (float(i) + 0.5) / float(TAPS);
        float s = (fi * 2.0 - 1.0) + bias;
        float dist = abs(s);

        float w = exp(-dist * (2.5 - uWipeAmt * 1.45));
        vec2 baseOff = DIAG * (s * uSmearLen);

        // Spectral RGB dispersion along the exact same 30deg diagonal
        float disp = uRgbSplit * (0.85 + 1.25 * dist + uWipeAmt * 1.6);
        vec3 sR = sampleClamp(uvStutter + baseOff + DIAG * disp);
        vec3 sG = sampleClamp(uvStutter + baseOff);
        vec3 sB = sampleClamp(uvStutter + baseOff - DIAG * disp);

        vec3 tapCol = vec3(sR.r, sG.g, sB.b);
        float hl = max(max(highlightWeight(sR), highlightWeight(sG)), highlightWeight(sB));

        smearAcc += tapCol * w;
        prismAcc += tapCol * (hl * hl * 1.35 + 0.12) * w;
        wAcc += w;
      }

      smearAcc /= max(wAcc, 0.001);
      prismAcc /= max(wAcc, 0.001);

      // 4. Discrete Chromatic RGB Ghost Copies offset strictly along 30deg DIAG!
      float g1 = uRgbSplit * (2.2 + uWipeAmt * 2.8);
      float g2 = uRgbSplit * (3.9 + uWipeAmt * 4.2);

      vec3 ghost1;
      ghost1.r = sampleClamp(uvStutter + DIAG * (g1 * (1.0 + 0.25 * uStutterDir))).r;
      ghost1.g = sampleClamp(uvStutter + DIAG * (g1 * 0.16 * uStutterDir)).g;
      ghost1.b = sampleClamp(uvStutter - DIAG * (g1 * (1.0 - 0.25 * uStutterDir))).b;

      vec3 ghost2;
      ghost2.r = sampleClamp(uvStutter + DIAG * g2).r;
      ghost2.g = sampleClamp(uvStutter - DIAG * (g2 * 0.22)).g;
      ghost2.b = sampleClamp(uvStutter - DIAG * g2).b;

      // Focus ghost echoes on crisp highlights & edges
      vec3 g1Hl = ghost1 * smoothstep(0.18, 0.80, ghost1);
      vec3 g2Hl = ghost2 * smoothstep(0.32, 0.90, ghost2);

      // 5. Energy-Disciplined Compositing (preserves crisp photographic butterfly detail inside,
      //    while projecting blazing prismatic RGB streaks & ghost copies into the pitch black!)
      float smearMix = clamp(0.22 + uWipeAmt * 0.68, 0.0, 0.90);
      vec3 col = mix(core, smearAcc, smearMix);

      // Screen-weighted prismatic trail addition: full neon strength over dark edges/void,
      // controlled headroom over bright wings so photographic textures stay RAZOR-SHARP!
      vec3 headroom = clamp(1.0 - col * 0.78, 0.14, 1.0);
      col += prismAcc * headroom * (0.42 + uFlashHit * 0.30 + uWipeAmt * 0.55);
      col += g1Hl * headroom * (uGhostAmt * 0.54);
      col += g2Hl * headroom * (uGhostAmt * 0.30);

      // Diagonal streak wipe electric ribbon accent (strictly colored streaks, never flat white)
      if (uWipeAmt > 0.02) {
        float streakNoise = hash11(floor(perpCoord * 135.0) + floor(uFrame) * 3.1);
        float wipeBand = uWipeAmt * uWipeAmt * (0.20 + 0.52 * streakNoise);
        col += prismAcc * headroom * wipeBand * 0.95;
      }

      // 6. Harsh Direct-Flash Contrast, Pitch-Black Floor & Chroma-Preserving Neon Shoulder
      col = max(col - vec3(0.012), vec3(0.0));
      col *= (1.02 + uFlashHit * 0.14);
      col = chromaSoftKnee(col, 0.78);

      // Vivid flash saturation
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 1.22);

      // 7. Heavy Deterministic 35mm Film Grain
      vec2 pix = floor(uv * vec2(1080.0, 1080.0));
      float gLuma = hash12(pix + vec2(uFrame * 17.31, uFrame * 43.17)) - 0.5;
      float gR = hash12(pix + vec2(uFrame * 29.73 + 11.0, uFrame * 51.91)) - 0.5;
      float gB = hash12(pix + vec2(uFrame * 61.19 + 23.0, uFrame * 19.43)) - 0.5;
      vec3 grain = vec3(gLuma * 0.76 + gR * 0.24, gLuma, gLuma * 0.76 + gB * 0.24);

      float subjectPresence = smoothstep(0.008, 0.22, luma);
      float grainStrength = uGrainAmt * (0.20 + 0.92 * subjectPresence);
      col += grain * grainStrength;

      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  // =========================================================================
  // CHOREOGRAPHY: 4 ACTS + MULTICOLORED GLOWING PARTICLE FIELD
  // =========================================================================

  // 720 crisp multicolored glowing star/pollen specks & short 30deg diagonal dashes
  function buildParticles() {
    const rng = mulberry32(884210);
    const PALETTE = [
      [0.14, 0.56, 1.0],   // electric blue
      [0.05, 0.96, 1.0],   // neon cyan
      [1.0, 0.44, 0.04],   // blazing orange
      [1.0, 0.92, 0.12],   // vivid yellow
      [0.32, 1.0, 0.20],   // acid lime green
      [1.0, 0.16, 0.74],   // hot magenta pink
      [0.94, 0.97, 1.0],   // flash white
      [0.54, 0.28, 1.0],   // electric violet
    ];

    const list = [];
    const COUNT = 940;
    for (let i = 0; i < COUNT; i++) {
      const col = PALETTE[Math.floor(rng() * PALETTE.length)];
      const isDash = rng() < 0.58; // mix of pinpoint glowing specks & short diagonal dashes
      const isFront = i >= 660;    // 280 crisp foreground specks floating among the wings
      let x = rng() * 2.2 - 1.1;
      let y = rng() * 2.2 - 1.1;
      if (rng() < 0.30) {
        const d = (rng() - 0.5) * 1.95;
        const spread = (rng() - 0.5) * 1.05;
        x = d * 0.78 + spread * 0.62;
        y = d * 0.68 - spread * 0.62;
      }
      list.push({
        x0: x,
        y0: y,
        vx: (rng() - 0.5) * 0.05 + 0.018,
        vy: (rng() - 0.5) * 0.05 - 0.010,
        depth: isFront ? lerp(1.12, 1.48, rng()) : lerp(0.35, 1.02, rng()),
        sizePx: isDash ? lerp(1.4, 3.0, Math.pow(rng(), 1.45)) : lerp(1.7, 4.0, Math.pow(rng(), 1.7)),
        aspect: isDash ? lerp(2.2, 4.8, rng()) : lerp(1.0, 1.5, rng()),
        bright: lerp(0.58, 1.48, Math.pow(rng(), 0.7)),
        twinkleFreq: lerp(4.0, 14.0, rng()),
        twinklePhase: rng() * Math.PI * 2,
        angleJitter: (rng() - 0.5) * 1.8,
        r: col[0],
        g: col[1],
        b: col[2],
        front: isFront,
      });
    }
    return list;
  }

  // Act 3 Swarm: 11 distinct butterflies & moths floating in a loose diagonal stream (bottom-left -> top-right)
  // Better spatial separation so every single insect silhouette & pattern reads cleanly!
  const ACT3_SWARM = [
    { sp: "morpho_b",    x: -0.70, y: -0.66, scale: 0.28, rot: -0.52, z: 0.15, ph: 0.04, spd: 1.0, dim: 0.84 },
    { sp: "pale_moth",   x: -0.34, y: -0.50, scale: 0.27, rot: -0.38, z: 0.22, ph: 0.16, spd: 1.0, dim: 0.86 },
    { sp: "swallowtail", x:  0.54, y:  0.62, scale: 0.30, rot: -0.58, z: 0.28, ph: 0.28, spd: 1.0, dim: 0.88 },
    { sp: "rosy_moth",   x: -0.02, y:  0.34, scale: 0.25, rot: -0.32, z: 0.32, ph: 0.10, spd: 1.0, dim: 0.88 },
    { sp: "luna_moth",   x: -0.54, y: -0.18, scale: 0.36, rot: -0.46, z: 0.48, ph: 0.22, spd: 1.0, dim: 0.94 },
    { sp: "sunset_moth", x:  0.08, y: -0.34, scale: 0.34, rot: -0.30, z: 0.55, ph: 0.30, spd: 1.0, dim: 0.95 },
    { sp: "morpho_a",    x:  0.64, y:  0.22, scale: 0.34, rot: -0.64, z: 0.62, ph: 0.14, spd: 1.0, dim: 0.96 },
    { sp: "monarch",     x:  0.28, y:  0.02, scale: 0.38, rot: -0.56, z: 0.72, ph: 0.08, spd: 1.0, dim: 0.98 },
    { sp: "pale_moth",   x: -0.44, y:  0.22, scale: 0.36, rot: -0.26, z: 0.80, ph: 0.20, spd: 1.0, dim: 1.00 },
    { sp: "morpho_a",    x: -0.06, y: -0.02, scale: 0.44, rot: -0.48, z: 0.88, ph: 0.00, spd: 1.0, dim: 1.02 },
    { sp: "monarch",     x:  0.32, y:  0.48, scale: 0.40, rot: -0.42, z: 0.95, ph: 0.12, spd: 1.0, dim: 1.00 },
  ];

  // Act 4 Full Diagonal Cluster: anchored bottom-left & center, reaching diagonally up-right,
  // with crisp visual separation between colorful overlapping wings & dramatic pitch-black corners!
  const ACT4_CLUSTER = [
    // Deep backdrop layer
    { sp: "morpho_b",    x: -0.66, y: -0.64, scale: 0.36, rot: -0.42, z: 0.12, ph: 0.06, dim: 0.84, sx: -0.62, sy: -0.35, srot: -0.45 },
    { sp: "swallowtail", x: -0.10, y: -0.60, scale: 0.38, rot: -0.22, z: 0.18, ph: 0.18, dim: 0.88, sx:  0.18, sy: -0.58, srot:  0.35 },
    { sp: "sunset_moth", x: -0.68, y: -0.16, scale: 0.38, rot: -0.58, z: 0.24, ph: 0.28, dim: 0.90, sx: -0.68, sy:  0.20, srot: -0.55 },
    { sp: "luna_moth",   x:  0.54, y:  0.60, scale: 0.40, rot: -0.52, z: 0.30, ph: 0.12, dim: 0.92, sx:  0.66, sy:  0.54, srot:  0.42 },
    { sp: "rosy_moth",   x: -0.28, y:  0.24, scale: 0.35, rot: -0.30, z: 0.36, ph: 0.24, dim: 0.93, sx: -0.32, sy:  0.64, srot: -0.35 },
    { sp: "monarch",     x:  0.62, y:  0.14, scale: 0.36, rot: -0.68, z: 0.42, ph: 0.04, dim: 0.94, sx:  0.72, sy: -0.16, srot:  0.52 },
    // Mid-cluster colorful body
    { sp: "pale_moth",   x: -0.42, y: -0.40, scale: 0.42, rot: -0.24, z: 0.52, ph: 0.16, dim: 0.96, sx: -0.56, sy: -0.48, srot: -0.30 },
    { sp: "swallowtail", x:  0.26, y:  0.52, scale: 0.42, rot: -0.46, z: 0.58, ph: 0.32, dim: 0.98, sx:  0.42, sy:  0.66, srot:  0.38 },
    { sp: "sunset_moth", x:  0.24, y: -0.24, scale: 0.44, rot: -0.54, z: 0.64, ph: 0.08, dim: 0.98, sx:  0.54, sy: -0.46, srot:  0.45 },
    { sp: "rosy_moth",   x:  0.46, y:  0.32, scale: 0.38, rot: -0.28, z: 0.70, ph: 0.20, dim: 0.99, sx:  0.68, sy:  0.28, srot:  0.32 },
    // Hero foreground focal cluster (blue morpho, orange monarch, lime luna moth, ivory leopard moth)
    { sp: "luna_moth",   x:  0.26, y:  0.18, scale: 0.48, rot: -0.38, z: 0.78, ph: 0.10, dim: 0.99, sx:  0.48, sy:  0.34, srot:  0.28 },
    { sp: "monarch",     x: -0.50, y: -0.48, scale: 0.50, rot: -0.50, z: 0.84, ph: 0.22, dim: 1.02, sx: -0.60, sy: -0.42, srot: -0.40 },
    { sp: "pale_moth",   x: -0.18, y:  0.28, scale: 0.41, rot: -0.18, z: 0.90, ph: 0.30, dim: 0.96, sx: -0.28, sy:  0.52, srot: -0.25 },
    { sp: "morpho_a",    x: -0.16, y: -0.16, scale: 0.56, rot: -0.46, z: 0.96, ph: 0.00, dim: 1.04, sx: -0.24, sy: -0.14, srot: -0.20 },
  ];

  function evaluateState(t) {
    const frame = Math.floor(t * 60 + 0.0001);
    const hit = beatImpulse(t, 13.0);
    const fastHit = beatImpulse(t, 24.0);

    // Discrete Stepped Stutter Shimmer (jumps cleanly between 4 discrete quantized values!)
    const tick = Math.floor(t * 16.5);
    const r0 = hash1(tick * 19.37 + 3.1);
    const r1 = hash1(tick * 41.73 + 9.7);
    let discreteStutter;
    if (r0 < 0.32) discreteStutter = 0.22;
    else if (r0 < 0.62) discreteStutter = 0.52;
    else if (r0 < 0.85) discreteStutter = 0.88;
    else discreteStutter = 1.28;

    const stutterDir = r1 < 0.38 ? -1.0 : r1 > 0.62 ? 1.0 : 0.12;

    // Scene transition diagonal streak wipes locked to exact 128 BPM bar downbeats!
    const wipe1 = wipeEnvelope(t, 3.75, 0.16);   // Bar 2 downbeat (Act 1 -> Act 2A)
    const cut2b = wipeEnvelope(t, 5.625, 0.08);  // Bar 3 downbeat (Act 2A -> Act 2B RGB cut)
    const wipe2 = wipeEnvelope(t, 7.50, 0.16);   // Bar 4 downbeat (Act 2 -> Act 3 Swarm)
    const punch3 = wipeEnvelope(t, 9.375, 0.09); // Bar 5 downbeat (Act 3 camera punch)
    const wipe3 = wipeEnvelope(t, 11.25, 0.16);  // Bar 6 downbeat (Act 3 -> Act 4 Full Cluster)

    // Opening explosive impact (0.00 -> 0.24s)
    const openImpact = t < 0.24 ? Math.pow(1.0 - t / 0.24, 2.2) : 0.0;

    // House snare/clap buildup stutter roll (12.1875s -> 13.125s)
    const buildup = smoothstep(12.15, 13.10, t) * (t < 13.125 ? 1.0 : 0.0);

    // Climax House Drop & Prismatic Smear Burst at 13.125s (Bar 7 Beat 1)!
    let climaxBurst = 0.0;
    if (t >= 13.08 && t < 13.95) {
      const dt = t - 13.125;
      if (dt < 0) {
        climaxBurst = smoothstep(-0.045, 0.0, dt);
      } else {
        climaxBurst = Math.exp(-dt * 4.8);
      }
    }

    const totalWipe = clamp(
      Math.max(wipe1, wipe2, wipe3, cut2b * 0.65, punch3 * 0.45, openImpact * 0.62, climaxBurst * 0.92),
      0.0,
      1.0
    );

    // Calibrated smear length: crisp short prismatic streaks on normal beats (16-48px),
    // dramatic sweeping diagonal streak wipes during brief transitions (up to ~170px)!
    const smearLen = clamp(
      0.012 +
        discreteStutter * 0.014 +
        hit * 0.022 +
        buildup * 0.028 +
        totalWipe * 0.135,
      0.011,
      0.185
    );

    // Crisp chromatic RGB ghosting separation strictly along 30deg diagonal
    const rgbSplit = clamp(
      0.0042 +
        discreteStutter * 0.0062 +
        hit * 0.0095 +
        buildup * 0.011 +
        totalWipe * 0.032,
      0.0038,
      0.052
    );

    const ghostAmt = clamp(
      0.34 + discreteStutter * 0.34 + hit * 0.48 + buildup * 0.38 + totalWipe * 0.65,
      0.24,
      1.35
    );

    const ribbonTear = clamp(
      0.0035 + discreteStutter * 0.0065 + fastHit * 0.010 + buildup * 0.014 + totalWipe * 0.022,
      0.003,
      0.042
    );

    const flashHit = clamp(fastHit * 0.65 + openImpact * 0.72 + climaxBurst * 0.95 + cut2b * 0.6, 0.0, 1.15);

    // -----------------------------------------------------------------------
    // Scene Specimens
    // -----------------------------------------------------------------------
    const items = [];
    let particleDriftX = 0;
    let particleDriftY = 0;
    let particleZoom = 1.0;

    if (t < 3.75) {
      // ACT 1 (Bars 0-1, 0.00 -> 3.75s): Giant Iridescent Blue Morpho Macro Hero
      const lt = t;
      const punch = smoothstep(1.83, 1.94, lt); // Bar 1 downbeat (1.875s) scale punch!
      const introDrop = 1.0 - easeOutExpo(lt / 0.24);
      const flap = computeWingFlap(lt, 0.0, 1.0, 1.05);

      const scale = lerp(0.84, 0.98, punch) + introDrop * 0.28 + fastHit * 0.045;
      const rot = lerp(-0.28, 0.16, punch) + Math.sin(lt * 1.8) * 0.032;
      const cx = lerp(-0.02, 0.02, punch) + Math.cos(lt * 2.2) * 0.014;
      const cy = lerp(-0.02, 0.01, punch) + Math.sin(lt * 2.6) * 0.016 + Math.sin(flap.angle) * 0.022;

      items.push({
        sp: "morpho_a",
        x: cx,
        y: cy,
        scale,
        rot,
        flap: flap.angle,
        vel: flap.vel,
        tiltX: 0.12 - punch * 0.08,
        z: 0.9,
        alpha: 1.0,
        dim: 1.05,
      });

      particleZoom = lerp(1.0, 1.14, punch);
      particleDriftX = lt * 0.055;
      particleDriftY = -lt * 0.032;
    } else if (t < 5.625) {
      // ACT 2A (Bar 2, 3.75 -> 5.625s): Chromatic Macro Duet — Orange Monarch + Acid-Lime Luna Moth + Sapphire Morpho
      const lt = t - 3.75;
      const enter = easeOutExpo(lt / 0.22);
      const punch = fastHit * 0.04;

      const f1 = computeWingFlap(t, 0.0, 1.0, 1.02);
      const f2 = computeWingFlap(t, BEAT * 0.5, 1.0, 1.02);
      const f3 = computeWingFlap(t, BEAT * 0.25, 1.0, 0.95);

      items.push({
        sp: "morpho_b",
        x: 0.02 + Math.sin(lt * 1.7) * 0.018,
        y: 0.05 + Math.cos(lt * 1.9) * 0.018,
        scale: 0.44 * (0.9 + 0.1 * enter) + punch * 0.4,
        rot: -0.58 + lt * 0.05,
        flap: f3.angle,
        vel: f3.vel,
        tiltX: 0.14,
        z: 0.35,
        alpha: 1.0,
        dim: 0.90,
      });

      items.push({
        sp: "luna_moth",
        x: lerp(0.48, 0.29, enter) + Math.sin(lt * 2.1) * 0.018,
        y: lerp(0.44, 0.28, enter) + Math.cos(lt * 2.4) * 0.018,
        scale: 0.64 + punch,
        rot: -0.34 + Math.sin(lt * 1.4) * 0.04,
        flap: f2.angle,
        vel: f2.vel,
        tiltX: 0.10,
        z: 0.65,
        alpha: 1.0,
        dim: 0.98,
      });

      items.push({
        sp: "monarch",
        x: lerp(-0.48, -0.28, enter) + Math.cos(lt * 2.0) * 0.018,
        y: lerp(-0.44, -0.26, enter) + Math.sin(lt * 2.3) * 0.018,
        scale: 0.68 + punch * 1.1,
        rot: -0.48 - Math.sin(lt * 1.6) * 0.04,
        flap: f1.angle,
        vel: f1.vel,
        tiltX: 0.08,
        z: 0.90,
        alpha: 1.0,
        dim: 1.04,
      });

      particleDriftX = 0.22 + lt * 0.075;
      particleDriftY = -0.12 - lt * 0.042;
    } else if (t < 7.50) {
      // ACT 2B (Bar 3, 5.625 -> 7.50s): Sharp RGB-Split Flash Cut — Ivory Leopard Moth + Rainbow Sunset Moth + Neon Rosy Maple
      const lt = t - 5.625;
      const enter = easeOutExpo(lt / 0.16);
      const punch = fastHit * 0.042;

      const f1 = computeWingFlap(t, 0.0, 1.0, 1.04);
      const f2 = computeWingFlap(t, BEAT * 0.45, 1.0, 1.04);
      const f3 = computeWingFlap(t, BEAT * 0.70, 1.0, 0.96);

      items.push({
        sp: "rosy_moth",
        x: -0.42 + Math.sin(lt * 2.2) * 0.018,
        y: 0.42 + Math.cos(lt * 1.9) * 0.018,
        scale: 0.44 * (0.9 + 0.1 * enter) + punch * 0.5,
        rot: 0.24 - lt * 0.06,
        flap: f3.angle,
        vel: f3.vel,
        tiltX: 0.12,
        z: 0.45,
        alpha: 1.0,
        dim: 0.96,
      });

      items.push({
        sp: "sunset_moth",
        x: lerp(0.46, 0.28, enter) + Math.cos(lt * 2.1) * 0.016,
        y: lerp(0.36, 0.22, enter) + Math.sin(lt * 2.5) * 0.016,
        scale: 0.68 + punch,
        rot: -0.42 + Math.sin(lt * 1.7) * 0.04,
        flap: f2.angle,
        vel: f2.vel,
        tiltX: 0.08,
        z: 0.72,
        alpha: 1.0,
        dim: 1.04,
      });

      items.push({
        sp: "pale_moth",
        x: lerp(-0.44, -0.26, enter) + Math.sin(lt * 1.9) * 0.016,
        y: lerp(-0.38, -0.24, enter) + Math.cos(lt * 2.2) * 0.016,
        scale: 0.68 + punch * 1.05,
        rot: -0.22 + Math.cos(lt * 1.5) * 0.035,
        flap: f1.angle,
        vel: f1.vel,
        tiltX: 0.10,
        z: 0.92,
        alpha: 1.0,
        dim: 0.95,
      });

      particleZoom = 1.10;
      particleDriftX = 0.40 + lt * 0.08;
      particleDriftY = -0.23 - lt * 0.046;
    } else if (t < 11.25) {
      // ACT 3 (Bars 4-5, 7.50 -> 11.25s): Swarm of 11 Butterflies & Moths scattering along the diagonal
      const lt = t - 7.50;
      const enter = easeOutCubic(lt / 0.28);
      const camZoom = lerp(1.0, 1.12, smoothstep(9.32, 9.46, t)); // Bar 5 downbeat (9.375s) zoom punch!
      const camShift = lt * 0.062;

      for (let i = 0; i < ACT3_SWARM.length; i++) {
        const b = ACT3_SWARM[i];
        const flap = computeWingFlap(t, b.ph, b.spd, 1.04);
        const depthPar = 0.55 + b.z * 0.85;
        const glide = (camShift - 0.11) * depthPar;
        const bx = (b.x + glide * 0.72 + Math.sin(lt * 3.1 + i * 1.9) * 0.022) * camZoom;
        const by = (b.y + glide * 0.60 + Math.cos(lt * 2.8 + i * 2.3) * 0.022 + Math.sin(flap.angle) * 0.014) * camZoom;

        items.push({
          sp: b.sp,
          x: bx - (1.0 - enter) * 0.22 * depthPar,
          y: by - (1.0 - enter) * 0.20 * depthPar,
          scale: b.scale * camZoom * (0.94 + 0.06 * enter) + fastHit * 0.022 * b.z,
          rot: b.rot + Math.sin(lt * 2.2 + i) * 0.045,
          flap: flap.angle,
          vel: flap.vel,
          tiltX: 0.14 * (1.0 - b.z * 0.4),
          z: b.z,
          alpha: 1.0,
          dim: b.dim,
        });
      }

      particleZoom = camZoom;
      particleDriftX = 0.65 + lt * 0.10;
      particleDriftY = -0.36 - lt * 0.058;
    } else {
      // ACT 4 (Bars 6-7, 11.25 -> 15.00s): FULL DIAGONAL CLUSTER -> HOUSE DROP & PRISMATIC SCATTER BURST!
      const lt = t - 11.25;
      const enter = easeOutExpo(lt / 0.22);

      let scatter = 0.0;
      if (t >= 13.125) {
        scatter = easeOutCubic((t - 13.125) / 1.25);
      }

      const speedMult = t >= 12.1875 && t < 13.85 ? 1.5 : 1.0;
      const clusterScale = 1.0 + smoothstep(12.15, 13.10, t) * 0.06 - scatter * 0.06 + fastHit * 0.028;

      for (let i = 0; i < ACT4_CLUSTER.length; i++) {
        const b = ACT4_CLUSTER[i];
        const flap = computeWingFlap(t, b.ph, speedMult, 1.05);

        const vibAmp = buildup * 0.016;
        const vibX = Math.sin(frame * 1.9 + i * 4.3) * vibAmp;
        const vibY = Math.cos(frame * 2.3 + i * 3.7) * vibAmp;

        const scAmt = scatter * 0.68;
        const bx = lerp(b.x * 0.86, b.x, enter) * clusterScale + b.sx * scAmt + Math.sin(lt * 2.4 + i * 1.7) * 0.014 + vibX;
        const by = lerp(b.y * 0.86, b.y, enter) * clusterScale + b.sy * scAmt + Math.cos(lt * 2.1 + i * 2.1) * 0.014 + Math.sin(flap.angle) * 0.014 + vibY;

        items.push({
          sp: b.sp,
          x: bx,
          y: by,
          scale: b.scale * clusterScale * (1.0 - scatter * 0.12) + fastHit * 0.024 * b.z,
          rot: b.rot + b.srot * scatter + Math.sin(lt * 1.9 + i) * 0.032,
          flap: flap.angle,
          vel: flap.vel,
          tiltX: 0.10 + scatter * 0.10,
          z: b.z,
          alpha: 1.0,
          dim: b.dim,
        });
      }

      particleZoom = 1.0 + scatter * 0.30;
      particleDriftX = 1.05 + lt * 0.08 + scatter * 0.40;
      particleDriftY = -0.58 - lt * 0.046 - scatter * 0.23;
    }

    items.sort((a, b) => a.z - b.z);

    return {
      frame,
      hit,
      fastHit,
      smearLen,
      rgbSplit,
      stutterDir,
      ghostAmt,
      ribbonTear,
      flashHit,
      wipeAmt: totalWipe,
      grainAmt: 0.155,
      particleDriftX,
      particleDriftY,
      particleZoom,
      particleStutterPx: stutterDir * (discreteStutter * 6.5 + fastHit * 9.5 + totalWipe * 22.0),
      particleStreakBoost: clamp(discreteStutter * 0.25 + fastHit * 0.35 + totalWipe * 1.6, 0.0, 2.0),
      items,
    };
  }

  // =========================================================================
  // WEBGL2 CONTEXT & RENDERER INITIALIZATION
  // =========================================================================

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error("Shader compile error: " + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error("Program link error: " + gl.getProgramInfoLog(p));
    }
    return p;
  }

  function createSubdividedGrid(gl, cols, rows) {
    const verts = [];
    const indices = [];
    for (let y = 0; y <= rows; y++) {
      const fy = (y / rows) * 2 - 1;
      for (let x = 0; x <= cols; x++) {
        const fx = (x / cols) * 2 - 1;
        verts.push(fx, fy);
      }
    }
    const stride = cols + 1;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i0 = y * stride + x;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i1, i2, i1, i3, i2);
      }
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  function initEngine() {
    const canvas = document.getElementById("stage");
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (!gl) {
      throw new Error("WebGL2 unavailable");
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    const butterflyProg = createProgram(gl, BUTTERFLY_VS, BUTTERFLY_FS);
    const particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);
    const postProg = createProgram(gl, POST_VS, POST_FS);

    const wingMesh = createSubdividedGrid(gl, 32, 16);

    const fsVao = gl.createVertexArray();
    gl.bindVertexArray(fsVao);
    const fsBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fsBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const particles = buildParticles();
    const backCount = particles.filter((p) => !p.front).length;
    const frontCount = particles.length - backCount;
    const maxInst = Math.max(backCount, frontCount);

    const pVao = gl.createVertexArray();
    gl.bindVertexArray(pVao);

    const pQuadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pQuadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const locQuad = gl.getAttribLocation(particleProg, "aQuad");
    gl.enableVertexAttribArray(locQuad);
    gl.vertexAttribPointer(locQuad, 2, gl.FLOAT, false, 0, 0);

    const instBuf = gl.createBuffer();
    const instStride = 9;
    const instData = new Float32Array(maxInst * instStride);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);

    const locPos = gl.getAttribLocation(particleProg, "aPos");
    const locCol = gl.getAttribLocation(particleProg, "aColor");
    const locProps = gl.getAttribLocation(particleProg, "aProps");
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, instStride * 4, 0);
    gl.vertexAttribDivisor(locPos, 1);

    gl.enableVertexAttribArray(locCol);
    gl.vertexAttribPointer(locCol, 3, gl.FLOAT, false, instStride * 4, 8);
    gl.vertexAttribDivisor(locCol, 1);

    gl.enableVertexAttribArray(locProps);
    gl.vertexAttribPointer(locProps, 4, gl.FLOAT, false, instStride * 4, 20);
    gl.vertexAttribDivisor(locProps, 1);
    gl.bindVertexArray(null);

    const sceneTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const textures = {};
    let ready = false;
    let pendingTime = 0;

    function uploadTextures() {
      for (const s of SPECIMENS) {
        const img = document.getElementById(s.domId);
        if (!img || !img.complete || img.naturalWidth === 0) return false;
      }
      for (const s of SPECIMENS) {
        const img = document.getElementById(s.domId);
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        textures[s.id] = tex;
      }
      ready = true;
      return true;
    }

    const bLoc = {
      uPos: gl.getUniformLocation(butterflyProg, "uPos"),
      uScale: gl.getUniformLocation(butterflyProg, "uScale"),
      uRot: gl.getUniformLocation(butterflyProg, "uRot"),
      uFlap: gl.getUniformLocation(butterflyProg, "uFlap"),
      uFlapVel: gl.getUniformLocation(butterflyProg, "uFlapVel"),
      uTiltX: gl.getUniformLocation(butterflyProg, "uTiltX"),
      uTex: gl.getUniformLocation(butterflyProg, "uTex"),
      uFlashBoost: gl.getUniformLocation(butterflyProg, "uFlashBoost"),
      uAlpha: gl.getUniformLocation(butterflyProg, "uAlpha"),
      uDepthDim: gl.getUniformLocation(butterflyProg, "uDepthDim"),
    };

    const pLoc = {
      uStutterPx: gl.getUniformLocation(particleProg, "uStutterPx"),
      uStreakBoost: gl.getUniformLocation(particleProg, "uStreakBoost"),
    };

    const postLoc = {
      uScene: gl.getUniformLocation(postProg, "uScene"),
      uFrame: gl.getUniformLocation(postProg, "uFrame"),
      uSmearLen: gl.getUniformLocation(postProg, "uSmearLen"),
      uRgbSplit: gl.getUniformLocation(postProg, "uRgbSplit"),
      uStutterDir: gl.getUniformLocation(postProg, "uStutterDir"),
      uGhostAmt: gl.getUniformLocation(postProg, "uGhostAmt"),
      uRibbonTear: gl.getUniformLocation(postProg, "uRibbonTear"),
      uFlashHit: gl.getUniformLocation(postProg, "uFlashHit"),
      uWipeAmt: gl.getUniformLocation(postProg, "uWipeAmt"),
      uGrainAmt: gl.getUniformLocation(postProg, "uGrainAmt"),
    };

    function drawParticleLayer(isFront, t, st, scaleMul) {
      let count = 0;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.front !== isFront) continue;

        let x = p.x0 + (p.vx * t + st.particleDriftX * 0.25) * p.depth;
        let y = p.y0 + (p.vy * t + st.particleDriftY * 0.25) * p.depth;
        x = ((((x + 1.1) % 2.2) + 2.2) % 2.2) - 1.1;
        y = ((((y + 1.1) % 2.2) + 2.2) % 2.2) - 1.1;
        x *= st.particleZoom;
        y *= st.particleZoom;

        const tw = 0.55 + 0.45 * Math.sin(t * p.twinkleFreq + p.twinklePhase);
        const bright = p.bright * (0.72 + 0.48 * tw + st.fastHit * 0.35) * scaleMul;

        const o = count * instStride;
        instData[o + 0] = x;
        instData[o + 1] = y;
        instData[o + 2] = p.r;
        instData[o + 3] = p.g;
        instData[o + 4] = p.b;
        instData[o + 5] = p.sizePx;
        instData[o + 6] = p.aspect;
        instData[o + 7] = bright;
        instData[o + 8] = p.angleJitter;
        count++;
      }

      gl.useProgram(particleProg);
      gl.uniform1f(pLoc.uStutterPx, st.particleStutterPx * (isFront ? 1.1 : 0.7));
      gl.uniform1f(pLoc.uStreakBoost, st.particleStreakBoost);

      gl.bindVertexArray(pVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * instStride));

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }

    function renderAtTime(timeSec) {
      const t = clamp(Number(timeSec) || 0, 0, DURATION);
      pendingTime = t;
      if (!ready && !uploadTextures()) {
        return;
      }

      const st = evaluateState(t);

      // PASS 1: Scene FBO on pure pitch black (#000000)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0.0, 0.0, 0.0, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      // Back glowing multicolored specks & short diagonal dashes (go through subtle smear)
      drawParticleLayer(false, t, st, 0.85);

      // Solid alpha-composited 3D-flapping photographic butterflies & moths
      gl.useProgram(butterflyProg);
      gl.bindVertexArray(wingMesh.vao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(bLoc.uTex, 0);

      for (let i = 0; i < st.items.length; i++) {
        const it = st.items[i];
        const tex = textures[it.sp];
        if (!tex) continue;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform2f(bLoc.uPos, it.x, it.y);
        gl.uniform1f(bLoc.uScale, it.scale);
        gl.uniform1f(bLoc.uRot, it.rot);
        gl.uniform1f(bLoc.uFlap, it.flap);
        gl.uniform1f(bLoc.uFlapVel, it.vel);
        gl.uniform1f(bLoc.uTiltX, it.tiltX);
        gl.uniform1f(bLoc.uFlashBoost, 0.22 + st.flashHit * 0.58);
        gl.uniform1f(bLoc.uAlpha, it.alpha);
        gl.uniform1f(bLoc.uDepthDim, it.dim);
        gl.drawElements(gl.TRIANGLES, wingMesh.count, gl.UNSIGNED_SHORT, 0);
      }

      // PASS 2: Signature 30-deg Prismatic Diagonal Smear, RGB Ghosting & Film Grain
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);

      gl.useProgram(postProg);
      gl.bindVertexArray(fsVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(postLoc.uScene, 0);
      gl.uniform1f(postLoc.uFrame, st.frame);
      gl.uniform1f(postLoc.uSmearLen, st.smearLen);
      gl.uniform1f(postLoc.uRgbSplit, st.rgbSplit);
      gl.uniform1f(postLoc.uStutterDir, st.stutterDir);
      gl.uniform1f(postLoc.uGhostAmt, st.ghostAmt);
      gl.uniform1f(postLoc.uRibbonTear, st.ribbonTear);
      gl.uniform1f(postLoc.uFlashHit, st.flashHit);
      gl.uniform1f(postLoc.uWipeAmt, st.wipeAmt);
      gl.uniform1f(postLoc.uGrainAmt, st.grainAmt);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // PASS 2B: Crisp foreground tiny multicolored glowing specks & short diagonal dashes
      // Drawn AFTER the heavy smear so pinpoint multicolored stars/pollen stay jewel-sharp!
      drawParticleLayer(true, t, st, 1.12 * (1.0 - st.wipeAmt * 0.45));

      gl.flush();
    }

    window.__renderAtTime = renderAtTime;

    const checkAndStart = () => {
      if (uploadTextures()) {
        renderAtTime(pendingTime);
      }
    };

    for (const s of SPECIMENS) {
      const img = document.getElementById(s.domId);
      if (img && !img.complete) {
        img.addEventListener("load", checkAndStart);
      }
    }
    checkAndStart();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initEngine);
  } else {
    initEngine();
  }
})();
