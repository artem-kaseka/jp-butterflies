/* Butterflies - Scroll-Driven 6-Scene 2.5D Multi-Plane Parallax, Light Mode Moth Trap,
 * Tetrachromat UV Prism, Web Audio Analyser & Full-Screen Widescreen Video Engine.
 * Deterministic QA hooks: ?p=<0..1>, ?screenshot=1, ?reducedMotion=1, ?moths=1, ?uvPreview=1
 */

(function () {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const SCREENSHOT_MODE = params.get("screenshot") === "1";
  const URL_P = params.has("p") ? clamp(parseFloat(params.get("p")), 0, 1) : null;
  const REDUCED_PARAM = params.get("reducedMotion") === "1";
  const MOTHS_PARAM = params.get("moths") === "1";
  const UV_PREVIEW_PARAM = params.get("uvPreview") === "1";

  const reducedMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
  const coarsePointerMedia = window.matchMedia("(pointer: coarse)");

  function isReducedMotion() {
    return REDUCED_PARAM || reducedMedia.matches;
  }

  function clamp(v, lo, hi) {
    if (Number.isNaN(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Smooth C1 tanh soft-knee clamping: prevents anchored cut borders from pulling into view
  // while preserving gentle parallax response instead of hitting a hard brick wall.
  function softMaxZero(v, headroom) {
    if (v >= 0) return v;
    return headroom * Math.tanh(v / Math.max(0.1, headroom));
  }

  function softMinZero(v, headroom) {
    if (v <= 0) return v;
    return headroom * Math.tanh(v / Math.max(0.1, headroom));
  }

  function softClampEdge(tx, ty, edges, headroom = 1.6) {
    let cx = tx;
    let cy = ty;
    if (edges.left && edges.right) {
      cx = headroom * Math.tanh(cx / Math.max(0.1, headroom));
    } else if (edges.left) {
      cx = softMinZero(cx, headroom * 0.45);
    } else if (edges.right) {
      cx = softMaxZero(cx, headroom * 0.45);
    }

    if (edges.top && edges.bottom) {
      cy = headroom * Math.tanh(cy / Math.max(0.1, headroom));
    } else if (edges.top) {
      cy = softMinZero(cy, headroom * 0.45);
    } else if (edges.bottom) {
      cy = softMaxZero(cy, headroom * 0.45);
    }
    return { x: cx, y: cy };
  }

  // Exact pixel-space 30-degree diagonal reveal clip-path polygon.
  // direction = +1: enters top-left -> bottom-right (for Scene 3 left-side trio).
  // direction = -1: enters bottom-right -> top-left (for Scenes 2, 4, 5, 6 right/bottom subjects).
  // Strictly zero area at u <= 0.0005 so zero pre-wipe flashes ever occur.
  function diagonalRevealClip(u, direction) {
    if (u <= 0.0005) {
      return direction < 0
        ? "polygon(100% 100%, 100% 100%, 100% 100%)"
        : "polygon(0% 0%, 0% 0%, 0% 0%)";
    }
    if (u >= 0.9995) return "none";

    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    // Exact pixel-space 30-degree slope in percentage coordinates
    const k = Math.tan(Math.PI / 6) * (vh / vw);
    const dMax = 100 + 100 * k;
    const d = u * dMax;

    const pts = [[0, 0]];
    if (d <= 100) {
      pts.push([d, 0]);
    } else {
      pts.push([100, 0]);
      pts.push([100, clamp((d - 100) / k, 0, 100)]);
    }

    if (d >= 100 * k) {
      pts.push([clamp(d - 100 * k, 0, 100), 100]);
      pts.push([0, 100]);
    } else {
      pts.push([0, clamp(d / k, 0, 100)]);
    }

    const mapped =
      direction < 0 ? pts.map(([x, y]) => [100 - x, 100 - y]) : pts;

    return (
      "polygon(" +
      mapped.map((pt) => `${pt[0].toFixed(2)}% ${pt[1].toFixed(2)}%`).join(", ") +
      ")"
    );
  }

  // 6-Scene timeline windows and 5 strictly one-way pixel-true 30-degree transitions.
  // direction: -1 enters bottom-right -> top-left (butterfly side); +1 enters top-left -> bottom-right.
  const TRANSITIONS = [
    { start: 0.12, end: 0.17, dir: -1 }, // T1: Scene 1 -> Scene 2 (Morpho right)
    { start: 0.29, end: 0.34, dir: 1 },  // T2: Scene 2 -> Scene 3 (Trio left)
    { start: 0.46, end: 0.51, dir: -1 }, // T3: Scene 3 -> Scene 4 (Swarm right)
    { start: 0.63, end: 0.68, dir: -1 }, // T4: Scene 4 -> Scene 5 (Constellation bottom)
    { start: 0.81, end: 0.87, dir: -1 }, // T5: Scene 5 -> Scene 6 (Full-Screen Video)
  ];

  const VIDEO_TRANS = TRANSITIONS[4];

  // Spatial choreography per photographic parallax scene (Scenes 1-5)
  const SCENES = [
    {
      index: 1,
      activeStart: 0.0,
      activeEnd: TRANSITIONS[0].end,
      inTrans: null,
      outTrans: TRANSITIONS[0],
      mobileShiftX: 0,
      sceneMotion: { s0: 1.04, s1: 1.13, x0: 0, x1: -1.6, y0: 0, y1: -1.2 },
      midMotion: {
        s0: 1.02,
        s1: 1.18,
        x0: 0,
        x1: -5.5,
        y0: 0,
        y1: 4.0,
        ptrX: 14,
        ptrY: 9,
        edges: { left: true, bottom: true },
      },
      nearMotion: {
        s0: 1.01,
        s1: 1.28,
        x0: 0,
        x1: 3.5,
        y0: 0,
        y1: 12.0,
        ptrX: 28,
        ptrY: 18,
        blurOut: 7,
        edges: { bottom: true },
      },
    },
    {
      index: 2,
      activeStart: TRANSITIONS[0].start,
      activeEnd: TRANSITIONS[1].end,
      inTrans: TRANSITIONS[0],
      outTrans: TRANSITIONS[1],
      mobileShiftX: -14,
      copyWindow: { in0: 0.158, in1: 0.188, out0: 0.268, out1: 0.294 },
      sceneMotion: { s0: 1.05, s1: 1.13, x0: 1.2, x1: -1.8, y0: 0.8, y1: -1.0 },
      midMotion: {
        s0: 1.02,
        s1: 1.14,
        x0: 0,
        x1: 2.5,
        y0: 0.8,
        y1: 5.2,
        ptrX: 14,
        ptrY: 10,
        edges: { bottom: true },
      },
      nearMotion: {
        s0: 1.02,
        s1: 1.22,
        x0: 0.4,
        x1: 9.5,
        y0: -0.6,
        y1: -6.0,
        ptrX: 26,
        ptrY: 16,
        blurOut: 5.5,
        edges: { right: true, top: true },
      },
    },
    {
      index: 3,
      activeStart: TRANSITIONS[1].start,
      activeEnd: TRANSITIONS[2].end,
      inTrans: TRANSITIONS[1],
      outTrans: TRANSITIONS[2],
      mobileShiftX: 14,
      copyWindow: { in0: 0.328, in1: 0.358, out0: 0.438, out1: 0.464 },
      sceneMotion: { s0: 1.09, s1: 1.15, x0: -0.6, x1: 1.4, y0: 4.0, y1: 2.2 },
      midMotion: {
        s0: 1.02,
        s1: 1.14,
        x0: 0.4,
        x1: 5.8,
        y0: 0.6,
        y1: 5.2,
        ptrX: 15,
        ptrY: 10,
        edges: { right: true, bottom: true },
      },
      nearMotion: {
        s0: 1.01,
        s1: 1.24,
        x0: -6.0,
        x1: -12.5,
        y0: -7.5,
        y1: -12.5,
        ptrX: 26,
        ptrY: 16,
        blurOut: 6.0,
        edges: { left: true, top: true },
      },
    },
    {
      index: 4,
      activeStart: TRANSITIONS[2].start,
      activeEnd: TRANSITIONS[3].end,
      inTrans: TRANSITIONS[2],
      outTrans: TRANSITIONS[3],
      mobileShiftX: -12,
      copyWindow: { in0: 0.498, in1: 0.528, out0: 0.608, out1: 0.634 },
      sceneMotion: { s0: 1.04, s1: 1.14, x0: 1.4, x1: -1.4, y0: 1.2, y1: -1.2 },
      midMotion: {
        s0: 1.02,
        s1: 1.16,
        x0: 0.8,
        x1: 7.0,
        y0: 0.8,
        y1: 5.5,
        ptrX: 16,
        ptrY: 10,
        edges: { right: true, bottom: true },
      },
      nearMotion: {
        s0: 1.04,
        s1: 1.22,
        x0: 0.6,
        x1: 11.0,
        y0: 0,
        y1: 0,
        ptrX: 28,
        ptrY: 14,
        blurOut: 6.5,
        edges: { right: true, top: true, bottom: true },
      },
    },
    {
      index: 5,
      activeStart: TRANSITIONS[3].start,
      activeEnd: TRANSITIONS[4].end,
      inTrans: TRANSITIONS[3],
      outTrans: TRANSITIONS[4],
      mobileShiftX: 0,
      copyWindow: { in0: 0.668, in1: 0.70, out0: 0.788, out1: 0.815 },
      sceneMotion: { s0: 1.06, s1: 1.13, x0: 0, x1: 0, y0: 1.4, y1: -1.0 },
      midMotion: {
        s0: 1.06,
        s1: 1.15,
        x0: 0,
        x1: 0,
        y0: 2.2,
        y1: 5.5,
        ptrX: 12,
        ptrY: 8,
        edges: { left: true, right: true, bottom: true },
      },
      nearMotion: {
        s0: 1.06,
        s1: 1.22,
        x0: 0,
        x1: 0,
        y0: 3.4,
        y1: 8.5,
        ptrX: 22,
        ptrY: 14,
        blurOut: 5.5,
        edges: { left: true, right: true, bottom: true },
      },
    },
  ];

  // DOM References
  const siteAudio = document.getElementById("site-audio");
  const loaderEl = document.getElementById("stage-loader");
  const headerEl = document.getElementById("site-header");
  const brandHomeBtn = document.getElementById("brand-home-btn");
  const themeTrapBtn = document.getElementById("theme-trap-btn");
  const openAtlasBtn = document.getElementById("open-atlas-btn");
  const finaleAtlasBtn = document.getElementById("finale-atlas-btn");
  const finaleReplayBtn = document.getElementById("finale-replay-btn");
  const finalePillEl = document.getElementById("finale-pill");
  const coverTitleLayer = document.getElementById("cover-title-layer");
  const coverTitleEl = document.getElementById("cover-title");
  const coverHairlineEl = document.getElementById("cover-hairline");
  const spacerEl = document.getElementById("scroll-spacer");
  const atmosphereCanvas = document.getElementById("atmosphere-canvas");
  const uvPrismCanvas = document.getElementById("uv-prism-canvas");
  const mothSwarmCanvas = document.getElementById("moth-swarm-canvas");

  // Scene 6 Full-Screen Video Finale & Corner Controls
  const scene6El = document.getElementById("scene-6");
  const finaleVideoEl = document.getElementById("finale-fullscreen-video");
  const videoPlayBtn = document.getElementById("video-play-btn");
  const siteSoundBtn = document.getElementById("site-sound-btn");

  const atlasDialog = document.getElementById("atlas-dialog");
  const atlasCanvas = document.getElementById("atlas-canvas");
  const atlasThumbs = document.getElementById("atlas-thumbs");
  const atlasBgLatinEl = document.getElementById("atlas-bg-latin");
  const atlasNameEl = document.getElementById("atlas-dialog-title");
  const atlasLatinEl = document.getElementById("atlas-species-latin");
  const atlasDescEl = document.getElementById("atlas-species-desc");
  const atlasFlapSlider = document.getElementById("atlas-flap");
  const atlasFlapOut = document.getElementById("atlas-flap-out");
  const atlasSmearSlider = document.getElementById("atlas-smear");
  const atlasSmearOut = document.getElementById("atlas-smear-out");

  const sceneEls = SCENES.map((cfg) => {
    const el = document.getElementById(`scene-${cfg.index}`);
    return {
      cfg,
      el,
      sceneImg: el.querySelector(".layer-scene"),
      midImg: el.querySelector(".layer-mid"),
      nearImg: el.querySelector(".layer-near"),
      copyEl: document.getElementById(`copy-${cfg.index}`),
    };
  });

  // Select responsive 1080p mobile plates on <= 1024px viewports & mobile video on <= 768px
  const USE_MOBILE_LAYERS = window.innerWidth <= 1024;
  const USE_MOBILE_VIDEO = window.innerWidth <= 768;

  if (USE_MOBILE_LAYERS) {
    for (const img of document.querySelectorAll("img[data-mobile-src]")) {
      const mSrc = img.getAttribute("data-mobile-src");
      if (mSrc) img.src = mSrc;
    }
  }
  if (USE_MOBILE_VIDEO && finaleVideoEl) {
    const mVid = finaleVideoEl.getAttribute("data-mobile-src");
    if (mVid) finaleVideoEl.src = mVid;
  }

  if (SCREENSHOT_MODE) {
    document.documentElement.classList.add("is-screenshot");
    document.body.classList.add("screenshot-mode");
    if (loaderEl) loaderEl.style.display = "none";
    if (siteAudio) siteAudio.preload = "none";
  }

  // Real-Time Atmosphere Engine
  const atmosphere = window.JPPrismaticAtmosphere
    ? new window.JPPrismaticAtmosphere(atmosphereCanvas, {
        screenshotMode: SCREENSHOT_MODE,
        reducedMotion: isReducedMotion(),
      })
    : null;

  // WebGL2 Tetrachromat UV Flash-Loupe, Strobe Pop & 30-Deg Wavefront Overlay
  const uvPrism = window.UVPrismOverlay
    ? new window.UVPrismOverlay(uvPrismCanvas, {
        screenshotMode: SCREENSHOT_MODE && !UV_PREVIEW_PARAM,
        uvPreview: UV_PREVIEW_PARAM,
        reducedMotion: isReducedMotion(),
      })
    : null;

  // WebGL2 Light Mode Trap Moth Swarm
  let lightTrapActive = false;
  let mothCovered = false;

  const mothSwarm = window.MothSwarmTrap
    ? new window.MothSwarmTrap(mothSwarmCanvas, {
        reducedMotion: isReducedMotion(),
        screenshotMode: SCREENSHOT_MODE,
        onCovered: () => {
          if (!lightTrapActive) return;
          applyMothCoveredState(true);
        },
      })
    : null;

  // Interactive Full-Bleed 3D Iridescent Species Atlas Viewer
  const atlasViewer = window.JPSpecimenAtlasViewer
    ? new window.JPSpecimenAtlasViewer(atlasCanvas, {
        reducedMotion: isReducedMotion(),
      })
    : null;

  // State
  let targetP = URL_P !== null ? URL_P : 0;
  let currentP = targetP;
  let prevP = currentP;
  let smoothVelocity = 0;

  let targetPtrX = 0;
  let targetPtrY = 0;
  let ptrX = 0;
  let ptrY = 0;

  let lastTs = performance.now();
  let startTs = lastTs;
  let headerVisible = false;
  let finaleVisible = false;
  let userPausedFinaleVideo = false;
  let userMutedAudio = false;
  let audioUnlockAttached = false;
  let audioStarting = false;
  let autoplayBlocked = false;
  let videoPreloaded = false;
  let videoPhaseSynced = false;

  // Cached quietRects (recomputed ONLY on resize or active beat/header change - zero 60fps reflow!)
  let cachedQuietKey = "";
  let cachedQuietRects = [];
  const warmedScenes = new Set([1]);

  // Fallback Web Audio Buffer player (only used if native <audio>.play() fails on a user click)
  let fallbackCtx = null;
  let fallbackGain = null;
  let fallbackBuffer = null;
  let fallbackSource = null;
  let fallbackPlaying = false;
  let fallbackStartCtxTime = 0;
  let fallbackOffsetSec = 0;
  let smoothSubKick = 0;
  let smoothAirHat = 0;

  function maxScrollY() {
    const total = spacerEl ? spacerEl.offsetHeight : document.documentElement.scrollHeight;
    return Math.max(1, total - window.innerHeight);
  }

  function readScrollP() {
    if (URL_P !== null && SCREENSHOT_MODE) return URL_P;
    return clamp(window.scrollY / maxScrollY(), 0, 1);
  }

  function scrollToP(p, smooth) {
    const y = Math.round(clamp(p, 0, 1) * maxScrollY());
    window.scrollTo({
      top: y,
      behavior: smooth && !isReducedMotion() ? "smooth" : "auto",
    });
  }

  function getSwitchRect() {
    return themeTrapBtn ? themeTrapBtn.getBoundingClientRect() : null;
  }

  // Measure the exact rendered text bounds of "MOTHS" via Range so the moth wreath frames it cleanly
  function getMothsTitleRect() {
    if (!coverTitleEl) return null;
    const prevText = coverTitleEl.textContent;
    const needsTempSwap = prevText.trim() !== "MOTHS";
    if (needsTempSwap) coverTitleEl.textContent = "MOTHS";
    let rect = null;
    try {
      const range = document.createRange();
      range.selectNodeContents(coverTitleEl);
      const r = range.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }
    } catch (_) {
      rect = null;
    }
    if (needsTempSwap) coverTitleEl.textContent = prevText;
    return rect;
  }

  function applyMothCoveredState(covered) {
    mothCovered = covered;
    if (covered) {
      document.body.classList.add("moth-covered");
      if (coverTitleEl) {
        coverTitleEl.textContent = "MOTHS";
        coverTitleEl.setAttribute("data-qa-label", "cover-title: MOTHS");
      }
      if (brandHomeBtn) brandHomeBtn.textContent = "Moths";
      if (themeTrapBtn) {
        themeTrapBtn.textContent = "Dark mode";
        themeTrapBtn.setAttribute("aria-pressed", "true");
      }
      if (mothSwarm && typeof mothSwarm.setTitleRect === "function") {
        mothSwarm.setTitleRect(getMothsTitleRect());
      }
    } else {
      document.body.classList.remove("moth-covered");
      if (coverTitleEl) {
        coverTitleEl.textContent = "BUTTERFLIES";
        coverTitleEl.setAttribute("data-qa-label", "cover-title: BUTTERFLIES");
      }
      if (brandHomeBtn) brandHomeBtn.textContent = "Butterflies";
      if (themeTrapBtn) {
        themeTrapBtn.textContent = "Light mode";
        themeTrapBtn.setAttribute("aria-pressed", "false");
      }
    }
  }

  function toggleLightModeTrap() {
    if (!lightTrapActive) {
      lightTrapActive = true;
      document.body.classList.add("light-trap");
      if (themeTrapBtn) themeTrapBtn.setAttribute("aria-pressed", "true");
      if (uvPrism && typeof uvPrism.setEnabled === "function") uvPrism.setEnabled(false);
      if (mothSwarm) {
        mothSwarm.activate(getSwitchRect(), getMothsTitleRect());
      } else {
        applyMothCoveredState(true);
      }
    } else {
      lightTrapActive = false;
      document.body.classList.remove("light-trap");
      applyMothCoveredState(false);
      if (uvPrism && typeof uvPrism.setEnabled === "function") uvPrism.setEnabled(true);
      if (mothSwarm) {
        mothSwarm.deactivate();
      }
    }
  }

  // Lazy-decode ONLY the adjacent next scene to keep mobile GPU memory lean
  function warmSceneIndex(sceneNum) {
    if (warmedScenes.has(sceneNum) || sceneNum < 1 || sceneNum > 5) return;
    warmedScenes.add(sceneNum);
    const imgs = document.querySelectorAll(`#scene-${sceneNum} img`);
    imgs.forEach((img) => {
      if (typeof img.decode === "function") {
        img.decode().catch(() => {});
      }
    });
  }

  function applyLayerTransform(img, tx, ty, scale, blurPx, active) {
    if (!img) return;
    if (!active) {
      img.style.willChange = "auto";
      img.style.filter = "none";
      return;
    }
    img.style.willChange = "transform";
    img.style.transform = `translate3d(${tx.toFixed(3)}%, ${ty.toFixed(3)}%, 0) scale(${scale.toFixed(4)})`;
    if (blurPx > 0.15 && !isReducedMotion()) {
      img.style.filter = `blur(${blurPx.toFixed(2)}px)`;
    } else {
      img.style.filter = "none";
    }
  }

  function setHeaderState(visible) {
    if (visible === headerVisible) return;
    headerVisible = visible;
    if (visible) {
      headerEl.classList.remove("is-hidden");
      headerEl.removeAttribute("inert");
    } else {
      headerEl.classList.add("is-hidden");
      headerEl.setAttribute("inert", "");
    }
  }

  function setFinaleUIState(inScene6) {
    if (finalePillEl && inScene6 !== finaleVisible) {
      finaleVisible = inScene6;
      if (inScene6) {
        finalePillEl.classList.add("is-visible");
        finalePillEl.removeAttribute("inert");
        finalePillEl.setAttribute("aria-hidden", "false");
      } else {
        finalePillEl.classList.remove("is-visible");
        finalePillEl.setAttribute("inert", "");
        finalePillEl.setAttribute("aria-hidden", "true");
      }
    }
    if (videoPlayBtn) {
      videoPlayBtn.hidden = !inScene6;
    }
  }

  function isSoundPlaying() {
    const htmlPlaying = Boolean(siteAudio && !siteAudio.paused && !siteAudio.muted);
    return (htmlPlaying || fallbackPlaying) && !userMutedAudio;
  }

  function getSoundTimeSec() {
    if (siteAudio && !siteAudio.paused && !siteAudio.muted) {
      return siteAudio.currentTime || 0;
    }
    if (fallbackPlaying && fallbackCtx) {
      const dur = (fallbackBuffer && fallbackBuffer.duration) || 15.0;
      return (fallbackOffsetSec + Math.max(0, fallbackCtx.currentTime - fallbackStartCtxTime)) % dur;
    }
    return -1;
  }

  function stopWebAudioFallback() {
    if (fallbackSource) {
      if (fallbackPlaying && fallbackCtx) {
        const dur = (fallbackBuffer && fallbackBuffer.duration) || 15.0;
        fallbackOffsetSec =
          (fallbackOffsetSec + Math.max(0, fallbackCtx.currentTime - fallbackStartCtxTime)) % dur;
      }
      try {
        fallbackSource.stop();
        fallbackSource.disconnect();
      } catch (_) {}
      fallbackSource = null;
    }
    fallbackPlaying = false;
  }

  function pauseAllSound() {
    userMutedAudio = true;
    autoplayBlocked = false;
    audioStarting = false;
    stopWebAudioFallback();
    if (siteAudio) {
      siteAudio.muted = true;
      siteAudio.pause();
    }
    syncAudioAndVideoLabels();
  }

  async function startWebAudioFallback() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || userMutedAudio) return false;
    try {
      if (!fallbackCtx) {
        fallbackCtx = new Ctx();
        fallbackGain = fallbackCtx.createGain();
        fallbackGain.gain.value = 0.72;
        fallbackGain.connect(fallbackCtx.destination);
      }
      if (fallbackCtx.state !== "running") {
        await fallbackCtx.resume();
      }
      if (!fallbackBuffer) {
        const urls = [
          "assets/audio/soundtrack.mp3",
          "assets/audio/soundtrack.ogg",
          "assets/audio/soundtrack.m4a",
        ];
        for (const u of urls) {
          try {
            const resp = await fetch(u);
            if (!resp.ok) continue;
            const ab = await resp.arrayBuffer();
            fallbackBuffer = await fallbackCtx.decodeAudioData(ab);
            if (fallbackBuffer) break;
          } catch (_) {}
        }
      }
      if (!fallbackBuffer || userMutedAudio) return false;
      stopWebAudioFallback();
      const src = fallbackCtx.createBufferSource();
      src.buffer = fallbackBuffer;
      src.loop = true;
      src.connect(fallbackGain);
      const offset = fallbackOffsetSec % (fallbackBuffer.duration || 15.0);
      src.start(0, offset);
      fallbackSource = src;
      fallbackStartCtxTime = fallbackCtx.currentTime;
      fallbackPlaying = true;
      autoplayBlocked = false;
      syncAudioAndVideoLabels();
      return true;
    } catch (_) {
      return false;
    }
  }

  function syncAudioAndVideoLabels() {
    if (siteSoundBtn && siteAudio) {
      const playing = isSoundPlaying();
      if (SCREENSHOT_MODE) {
        siteSoundBtn.textContent = "Sound";
        siteSoundBtn.setAttribute("aria-pressed", "false");
        siteSoundBtn.classList.remove("is-awaiting-sound");
      } else if (playing) {
        autoplayBlocked = false;
        siteSoundBtn.textContent = "Sound on";
        siteSoundBtn.setAttribute("aria-pressed", "true");
        siteSoundBtn.classList.remove("is-awaiting-sound");
      } else if (autoplayBlocked && !userMutedAudio) {
        siteSoundBtn.textContent = "Play sound";
        siteSoundBtn.setAttribute("aria-pressed", "false");
        siteSoundBtn.classList.add("is-awaiting-sound");
      } else {
        siteSoundBtn.textContent = "Sound off";
        siteSoundBtn.setAttribute("aria-pressed", "false");
        siteSoundBtn.classList.remove("is-awaiting-sound");
      }
    }
    if (videoPlayBtn && finaleVideoEl) {
      const paused = finaleVideoEl.paused || userPausedFinaleVideo;
      videoPlayBtn.textContent = paused ? "Play" : "Pause";
      videoPlayBtn.setAttribute("aria-pressed", paused ? "true" : "false");
    }
  }

  // Phase-locked 128 BPM kick & offbeat hi-hat envelopes from live soundtrack clock
  const BEAT_SEC_128 = 60 / 128;
  function sampleAudioBands(dt) {
    const t = getSoundTimeSec();
    if (t < 0) {
      smoothSubKick = Math.max(0, smoothSubKick - dt * 4);
      smoothAirHat = Math.max(0, smoothAirHat - dt * 5);
      return { subKick: smoothSubKick, airHat: smoothAirHat };
    }
    const beatPos = (t % BEAT_SEC_128) / BEAT_SEC_128;
    const hatPos = ((t + BEAT_SEC_128 * 0.5) % BEAT_SEC_128) / BEAT_SEC_128;
    const rawKick = Math.exp(-beatPos * 7.5);
    const rawAir = Math.exp(-hatPos * 12.0) * 0.72;
    smoothSubKick += (rawKick - smoothSubKick) * Math.min(1, dt * 22);
    smoothAirHat += (rawAir - smoothAirHat) * Math.min(1, dt * 20);
    return { subKick: smoothSubKick, airHat: smoothAirHat };
  }

  function startSiteAudioPlayback(fromUserGesture) {
    if (!siteAudio || SCREENSHOT_MODE || userMutedAudio) return Promise.resolve(false);
    if (isSoundPlaying()) {
      autoplayBlocked = false;
      if (siteAudio && !siteAudio.paused) siteAudio.volume = 0.72;
      syncAudioAndVideoLabels();
      return Promise.resolve(true);
    }
    // Never ignore an explicit user gesture even if an earlier boot play() is still settling
    if (audioStarting && !fromUserGesture) return Promise.resolve(false);
    audioStarting = true;

    // If native <audio> errored or never found a source, force reload before playing
    if (siteAudio.error || siteAudio.networkState === 3) {
      try {
        siteAudio.load();
      } catch (_) {}
    }

    siteAudio.muted = false;
    siteAudio.volume = 0.72;

    const p = siteAudio.play();
    const onSuccess = () => {
      audioStarting = false;
      autoplayBlocked = false;
      stopWebAudioFallback();
      siteAudio.muted = false;
      siteAudio.volume = 0.72;
      syncAudioAndVideoLabels();
      return true;
    };

    if (p && typeof p.then === "function") {
      return p
        .then(onSuccess)
        .catch(() => {
          audioStarting = false;
          // On a real user gesture, automatically fall back to Web Audio buffer playback
          if (fromUserGesture && !userMutedAudio) {
            return startWebAudioFallback().then((ok) => {
              if (!ok && !userMutedAudio) {
                autoplayBlocked = true;
                syncAudioAndVideoLabels();
              }
              return ok;
            });
          }
          if (!userMutedAudio) autoplayBlocked = true;
          syncAudioAndVideoLabels();
          return false;
        });
    }
    return Promise.resolve(onSuccess());
  }

  // Seamless site-wide looping soundtrack autoplay on open + instant first-gesture unlock
  function initSiteAudio() {
    if (!siteAudio || SCREENSHOT_MODE) {
      syncAudioAndVideoLabels();
      return;
    }

    const unlockEvents = [
      "pointerdown",
      "mousedown",
      "touchstart",
      "touchend",
      "click",
      "keydown",
    ];

    function detachUnlock() {
      if (!audioUnlockAttached) return;
      audioUnlockAttached = false;
      for (const evt of unlockEvents) {
        window.removeEventListener(evt, onFirstGesture, true);
      }
    }

    function onFirstGesture(e) {
      if (userMutedAudio) {
        detachUnlock();
        return;
      }
      if (e && e.target && e.target.closest && e.target.closest("#site-sound-btn")) {
        detachUnlock();
        return;
      }
      if (!siteAudio.paused && !siteAudio.muted) {
        detachUnlock();
        syncAudioAndVideoLabels();
        return;
      }
      startSiteAudioPlayback(true).then((ok) => {
        if (ok) detachUnlock();
      });
    }

    function attachUnlock() {
      if (audioUnlockAttached) return;
      audioUnlockAttached = true;
      for (const evt of unlockEvents) {
        window.addEventListener(evt, onFirstGesture, { passive: true, capture: true });
      }
    }

    function retryAutoplay() {
      if (userMutedAudio || !siteAudio.paused) return;
      startSiteAudioPlayback(false);
    }

    siteAudio.addEventListener("play", () => {
      autoplayBlocked = false;
      syncAudioAndVideoLabels();
    });
    siteAudio.addEventListener("pause", syncAudioAndVideoLabels);
    siteAudio.addEventListener("volumechange", syncAudioAndVideoLabels);
    siteAudio.addEventListener("canplay", retryAutoplay, { once: true });
    window.addEventListener("load", retryAutoplay, { once: true });
    window.addEventListener("pageshow", retryAutoplay);

    // Boot unmuted autoplay immediately; if browser policy blocks it, unlock on first gesture anywhere
    attachUnlock();
    startSiteAudioPlayback(false);
  }

  function updateCopyBeat(copyEl, cfg, p) {
    if (!copyEl || !cfg.copyWindow) return;
    const { in0, in1, out0, out1 } = cfg.copyWindow;

    let alpha = 0;
    if (p >= in0 && p <= out1) {
      const fadeIn = smoothstep(in0, in1, p);
      const fadeOut = 1 - smoothstep(out0, out1, p);
      alpha = fadeIn * fadeOut;
    }

    const visible = alpha > 0.02;
    if (visible) {
      const lift = isReducedMotion() ? 0 : (1 - smoothstep(in0, in1, p)) * 16;
      copyEl.classList.add("is-visible");
      copyEl.style.opacity = alpha.toFixed(4);
      copyEl.style.transform = `translate3d(0, ${lift.toFixed(2)}px, 0)`;
      if (alpha > 0.4) {
        copyEl.removeAttribute("inert");
        copyEl.setAttribute("aria-hidden", "false");
      } else {
        copyEl.setAttribute("inert", "");
        copyEl.setAttribute("aria-hidden", "true");
      }
    } else {
      copyEl.classList.remove("is-visible");
      copyEl.style.opacity = "0";
      copyEl.setAttribute("inert", "");
      copyEl.setAttribute("aria-hidden", "true");
    }
  }

  function updateScene6Video(p) {
    if (!scene6El) return;

    // Preload self-contained calm-graded video gently once user reaches Scene 4/5 (p >= 0.55)
    if (!SCREENSHOT_MODE && !videoPreloaded && p >= 0.55 && finaleVideoEl) {
      videoPreloaded = true;
      finaleVideoEl.preload = "auto";
      finaleVideoEl.load();
    }

    const isActive = p >= VIDEO_TRANS.start;
    if (finaleVideoEl) finaleVideoEl.muted = true;

    if (!isActive) {
      scene6El.classList.remove("is-active");
      scene6El.style.clipPath = "none";
      scene6El.style.willChange = "auto";
      videoPhaseSynced = false;
      if (finaleVideoEl && !finaleVideoEl.paused) {
        finaleVideoEl.pause();
      }
      return;
    }

    scene6El.classList.add("is-active");
    if (p < VIDEO_TRANS.end) {
      const uIn = clamp(
        (p - VIDEO_TRANS.start) / (VIDEO_TRANS.end - VIDEO_TRANS.start),
        0,
        1
      );
      scene6El.style.clipPath = diagonalRevealClip(uIn, VIDEO_TRANS.dir);
      scene6El.style.willChange = "clip-path";
    } else {
      scene6El.style.clipPath = "none";
      scene6El.style.willChange = "auto";
    }

    const modalOpen = Boolean(atlasDialog && atlasDialog.open);
    if (finaleVideoEl && !SCREENSHOT_MODE) {
      if (!userPausedFinaleVideo && !modalOpen && !isReducedMotion()) {
        // Phase-lock video to the 15.0s looping soundtrack on first entry
        if (!videoPhaseSynced && siteAudio && !siteAudio.paused && finaleVideoEl.readyState >= 1) {
          videoPhaseSynced = true;
          try {
            const targetT = siteAudio.currentTime % 15.0;
            if (Math.abs(finaleVideoEl.currentTime - targetT) > 0.18) {
              finaleVideoEl.currentTime = targetT;
            }
          } catch (_) {}
        }
        if (finaleVideoEl.paused) {
          finaleVideoEl.play().catch(() => {});
        }
      } else if (!finaleVideoEl.paused) {
        finaleVideoEl.pause();
      }
    }
  }

  function renderStageAtP(p, timeSec) {
    const reduced = isReducedMotion();
    const px = reduced || SCREENSHOT_MODE ? 0 : ptrX;
    const py = reduced || SCREENSHOT_MODE ? 0 : ptrY;
    const isPortraitMobile = window.innerWidth <= 680;

    // Gentle idle hover-breathing (+-0.28% Y) so Frame 0 feels alive before mouse movement
    const breathY =
      reduced || SCREENSHOT_MODE ? 0 : Math.sin((timeSec || 0) * 1.15) * 0.28;

    const scrolled = p >= 0.028;
    setHeaderState(scrolled);
    setFinaleUIState(p >= VIDEO_TRANS.end - 0.01);

    if (coverHairlineEl) {
      const hAlpha = 1 - smoothstep(0.0, 0.03, p);
      coverHairlineEl.style.opacity = (hAlpha * 0.85).toFixed(3);
      coverHairlineEl.style.visibility = hAlpha > 0.02 ? "visible" : "hidden";
    }

    // Track active transition wavefront for UVPrismOverlay + atmosphere boost
    let transitionBoost = 0;
    let waveProgress = -1;
    let waveDirection = -1;
    let waveIntensity = 0;

    for (let i = 0; i < TRANSITIONS.length; i++) {
      const tr = TRANSITIONS[i];
      if (p >= tr.start && p <= tr.end) {
        const u = clamp((p - tr.start) / (tr.end - tr.start), 0, 1);
        const env = Math.sin(u * Math.PI);
        if (env >= transitionBoost) {
          transitionBoost = env;
          waveProgress = u;
          waveDirection = tr.dir;
          waveIntensity = env;
        }
      }
    }

    if (uvPrism && typeof uvPrism.setTransitionWavefront === "function") {
      uvPrism.setTransitionWavefront(
        waveProgress >= 0 ? waveProgress : 0,
        waveDirection,
        SCREENSHOT_MODE ? 0 : waveIntensity
      );
    }

    // Update each of the 5 photographic scenes with strict boundary gating, culling & adjacent lazy warm
    for (let i = 0; i < sceneEls.length; i++) {
      const item = sceneEls[i];
      const cfg = item.cfg;
      const isActive = p >= cfg.activeStart && p < cfg.activeEnd;

      if (!isActive) {
        item.el.classList.remove("is-active");
        item.el.style.clipPath = "none";
        item.el.style.willChange = "auto";
        applyLayerTransform(item.sceneImg, 0, 0, 1, 0, false);
        applyLayerTransform(item.midImg, 0, 0, 1, 0, false);
        applyLayerTransform(item.nearImg, 0, 0, 1, 0, false);
        updateCopyBeat(item.copyEl, cfg, p);
        continue;
      }

      item.el.classList.add("is-active");
      if (!SCREENSHOT_MODE) {
        warmSceneIndex(cfg.index + 1);
      }

      if (cfg.inTrans && p < cfg.inTrans.end) {
        const uIn = clamp(
          (p - cfg.inTrans.start) / (cfg.inTrans.end - cfg.inTrans.start),
          0,
          1
        );
        item.el.style.clipPath = diagonalRevealClip(uIn, cfg.inTrans.dir);
        item.el.style.willChange = "clip-path";
      } else {
        item.el.style.clipPath = "none";
        item.el.style.willChange = "auto";
      }

      const span = Math.max(0.001, Math.min(1, cfg.activeEnd) - cfg.activeStart);
      const localT = clamp((p - cfg.activeStart) / span, 0, 1);

      let exitU = 0;
      if (cfg.outTrans && p > cfg.outTrans.start) {
        exitU = clamp(
          (p - cfg.outTrans.start) / (cfg.outTrans.end - cfg.outTrans.start),
          0,
          1
        );
      }

      const mobilePan = isPortraitMobile ? cfg.mobileShiftX || 0 : 0;

      // z-scene (opposing pointer sign vs foreground mid/near + mobile focal pan)
      const sm = cfg.sceneMotion;
      const sScale = reduced ? sm.s0 : lerp(sm.s0, sm.s1, localT);
      const sTx = (reduced ? sm.x0 : lerp(sm.x0, sm.x1, localT)) - px * 0.5 + mobilePan;
      const sTy = (reduced ? sm.y0 : lerp(sm.y0, sm.y1, localT)) - py * 0.35 + breathY * 0.4;
      applyLayerTransform(item.sceneImg, sTx, sTy, sScale, 0, true);

      // z-mid (with smooth C1 tanh soft-knee clamping)
      const mm = cfg.midMotion;
      const mScale = reduced ? mm.s0 : lerp(mm.s0, mm.s1, localT);
      const rawMx = (reduced ? mm.x0 : lerp(mm.x0, mm.x1, localT)) + (px * mm.ptrX) / 140;
      const rawMy = (reduced ? mm.y0 : lerp(mm.y0, mm.y1, localT)) + (py * mm.ptrY) / 140 + breathY * 0.7;
      const mClamped = softClampEdge(rawMx, rawMy, mm.edges || {}, 1.6);
      applyLayerTransform(item.midImg, mClamped.x + mobilePan, mClamped.y, mScale, 0, true);

      // z-near (faster parallax + opposing pointer + optional exit optical defocus)
      const nm = cfg.nearMotion;
      const nScale = reduced ? nm.s0 : lerp(nm.s0, nm.s1, localT) + exitU * 0.08;
      const rawNx = (reduced ? nm.x0 : lerp(nm.x0, nm.x1, localT)) + (px * nm.ptrX) / 140;
      const rawNy = (reduced ? nm.y0 : lerp(nm.y0, nm.y1, localT)) + (py * nm.ptrY) / 140 + breathY;
      const nClamped = softClampEdge(rawNx, rawNy, nm.edges || {}, 1.8);
      const nearBlur = nm.blurOut ? exitU * nm.blurOut : 0;
      applyLayerTransform(item.nearImg, nClamped.x + mobilePan, nClamped.y, nScale, nearBlur, true);

      // Scene 1 Z-sandwiched monumental cover title choreography
      if (cfg.index === 1 && coverTitleLayer) {
        const titleFade = 1 - smoothstep(0.028, 0.11, p);
        const titleDriftY = reduced ? 0 : -smoothstep(0, 0.115, p) * 11;
        const titleScale = reduced ? 1 : 1 + smoothstep(0, 0.115, p) * 0.08;
        const titlePtrX = px * 0.28;
        const titlePtrY = py * 0.22;

        coverTitleLayer.style.opacity = titleFade.toFixed(4);
        coverTitleLayer.style.visibility = titleFade > 0.01 ? "visible" : "hidden";
        coverTitleLayer.style.transform = `translate3d(${titlePtrX.toFixed(3)}%, ${(titleDriftY + titlePtrY).toFixed(3)}%, 0) scale(${titleScale.toFixed(4)})`;
      }

      updateCopyBeat(item.copyEl, cfg, p);
    }

    updateScene6Video(p);
    syncAudioAndVideoLabels();

    if (atmosphereCanvas) {
      atmosphereCanvas.style.visibility = p >= VIDEO_TRANS.end ? "hidden" : "visible";
    }

    return transitionBoost;
  }

  // Recompute quietRects ONLY on resize or active beat/header state change (zero 60fps reflow!)
  function syncQuietZonesIfChanged(force) {
    let key = `${window.innerWidth}x${window.innerHeight}:${headerVisible ? 1 : 0}:`;
    for (let i = 0; i < sceneEls.length; i++) {
      const c = sceneEls[i].copyEl;
      key += c && c.classList.contains("is-visible") ? "1" : "0";
    }
    if (!force && key === cachedQuietKey) return;
    cachedQuietKey = key;

    const rects = [];
    const pad = 28;
    for (let i = 0; i < sceneEls.length; i++) {
      const c = sceneEls[i].copyEl;
      if (!c || !c.classList.contains("is-visible")) continue;
      const r = c.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects.push({
          x0: r.left - pad,
          y0: r.top - pad,
          x1: r.right + pad,
          y1: r.bottom + pad,
        });
      }
    }
    if (headerVisible && headerEl) {
      const hr = headerEl.getBoundingClientRect();
      rects.push({ x0: 0, y0: 0, x1: window.innerWidth, y1: hr.bottom + 14 });
    }
    cachedQuietRects = rects;

    if (atmosphere) atmosphere.setQuietRects(cachedQuietRects);
    if (uvPrism && typeof uvPrism.setQuietRects === "function") {
      uvPrism.setQuietRects(cachedQuietRects);
    }
  }

  // Deterministic QA Text Box Extractor (populates window.__QA_TEXT_BOXES__)
  function collectQATextBoxes(p) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const boxes = [];
    const selector =
      "h1, h2, h3, p, a, button, label, output, legend, .cover-title, .brand-mark";

    function effectiveOpacity(el) {
      let cur = el;
      let op = 1;
      while (cur && cur.nodeType === 1) {
        const cs = getComputedStyle(cur);
        if (cs.display === "none" || cs.visibility === "hidden") return 0;
        op *= parseFloat(cs.opacity || "1");
        if (op <= 0) return 0;
        cur = cur.parentElement;
      }
      return op;
    }

    const isCoverBeat = p < TRANSITIONS[0].start;

    for (const el of document.querySelectorAll(selector)) {
      if (el.closest("dialog:not([open])")) continue;
      if (el.closest(".stage-loader")) continue;
      if (el.hidden) continue;
      const text = (el.innerText || el.textContent || "").trim();
      if (!text) continue;

      const op = effectiveOpacity(el);
      if (op < 0.25) continue;

      const r = el.getBoundingClientRect();
      if (
        r.width < 4 ||
        r.height < 4 ||
        r.right <= 0 ||
        r.left >= vw ||
        r.bottom <= 0 ||
        r.top >= vh
      ) {
        continue;
      }

      const cs = getComputedStyle(el);
      const tag = el.tagName.toLowerCase();
      const x0 = Math.max(0, Math.round(r.left));
      const y0 = Math.max(0, Math.round(r.top));
      const x1 = Math.min(vw, Math.round(r.right));
      const y1 = Math.min(vh, Math.round(r.bottom));
      if (x1 - x0 < 4 || y1 - y0 < 4) continue;

      const isCoverTitle = tag === "h1" || el.classList.contains("cover-title");
      boxes.push({
        label:
          el.getAttribute("data-qa-label") ||
          `${tag}: ${text.replace(/\s+/g, " ").slice(0, 36)}`,
        color: cs.color,
        opacity: op,
        fontSize: parseFloat(cs.fontSize || "16"),
        fontWeight: parseInt(cs.fontWeight || "400", 10) || 400,
        x0,
        y0,
        x1,
        y1,
        allowBusyBg: Boolean((isCoverBeat && isCoverTitle) || MOTHS_PARAM),
      });
    }

    window.__QA_TEXT_BOXES__ = boxes;
    return boxes;
  }

  function waitForImages(imgs, timeoutMs) {
    return new Promise((resolve) => {
      const pending = imgs.filter((img) => img && !(img.complete && img.naturalWidth > 0));
      if (pending.length === 0) {
        resolve();
        return;
      }

      let remaining = pending.length;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };

      const onSettle = () => {
        remaining -= 1;
        if (remaining <= 0) finish();
      };

      const timer = setTimeout(finish, timeoutMs);
      for (const img of pending) {
        img.addEventListener("load", onSettle, { once: true });
        img.addEventListener("error", onSettle, { once: true });
      }
    });
  }

  // Deterministic video hero-frame seek for ?screenshot=1 captures in Scene 6
  function prepareVideoForScreenshot(videoEl, targetSec, timeoutMs) {
    return new Promise((resolve) => {
      if (!videoEl) {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);

      const onFrameReady = () => {
        if (typeof videoEl.requestVideoFrameCallback === "function") {
          const vfcTimer = setTimeout(finish, 300);
          videoEl.requestVideoFrameCallback(() => {
            clearTimeout(vfcTimer);
            finish();
          });
        } else {
          requestAnimationFrame(() => requestAnimationFrame(finish));
        }
      };

      const doSeek = () => {
        videoEl.pause();
        const dur = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 15;
        const maxSeek =
          videoEl.seekable && videoEl.seekable.length > 0
            ? videoEl.seekable.end(videoEl.seekable.length - 1)
            : dur;
        const clampedTime = clamp(
          Math.min(targetSec, maxSeek > 0.2 ? maxSeek - 0.1 : targetSec),
          0.1,
          Math.max(0.1, dur - 0.2)
        );
        if (Math.abs(videoEl.currentTime - clampedTime) < 0.05 && videoEl.readyState >= 2) {
          onFrameReady();
          return;
        }
        videoEl.addEventListener("seeked", onFrameReady, { once: true });
        try {
          videoEl.currentTime = clampedTime;
        } catch (_) {
          finish();
        }
      };

      const onCanSeek = () => {
        const hasRange =
          videoEl.seekable &&
          videoEl.seekable.length > 0 &&
          videoEl.seekable.end(videoEl.seekable.length - 1) >= targetSec;
        if (hasRange || videoEl.readyState >= 4) {
          doSeek();
        } else {
          const fallbackTimer = setTimeout(doSeek, 2500);
          videoEl.addEventListener(
            "canplaythrough",
            () => {
              clearTimeout(fallbackTimer);
              doSeek();
            },
            { once: true }
          );
        }
      };

      videoEl.addEventListener("error", finish, { once: true });
      if (videoEl.readyState >= 2) {
        onCanSeek();
      } else {
        videoEl.addEventListener("loadeddata", onCanSeek, { once: true });
        videoEl.preload = "auto";
        videoEl.load();
      }
    });
  }

  // Controls, Light Mode Trap, Finale Pill & Full-Bleed Species Atlas Wiring
  function wireControlsAndAtlas() {
    function openAtlasModal() {
      if (!atlasDialog || atlasDialog.open) return;
      if (finaleVideoEl && !finaleVideoEl.paused) finaleVideoEl.pause();
      atlasDialog.showModal();
      if (atlasViewer) {
        atlasViewer.resize();
        atlasViewer.start();
      }
    }

    function closeDialog(dlg) {
      if (!dlg || !dlg.open) return;
      if (dlg === atlasDialog && atlasViewer) {
        atlasViewer.stop();
      }
      dlg.close();
      updateScene6Video(currentP);
    }

    if (brandHomeBtn) {
      brandHomeBtn.addEventListener("click", () => scrollToP(0, true));
    }
    if (themeTrapBtn) {
      themeTrapBtn.addEventListener("click", toggleLightModeTrap);
    }
    if (openAtlasBtn) {
      openAtlasBtn.addEventListener("click", openAtlasModal);
    }
    if (finaleAtlasBtn) {
      finaleAtlasBtn.addEventListener("click", openAtlasModal);
    }
    if (finaleReplayBtn) {
      finaleReplayBtn.addEventListener("click", () => {
        if (finaleVideoEl) {
          userPausedFinaleVideo = false;
          try {
            finaleVideoEl.currentTime = 0;
          } catch (_) {}
        }
        scrollToP(0, true);
      });
    }

    if (videoPlayBtn && finaleVideoEl) {
      videoPlayBtn.addEventListener("click", () => {
        if (finaleVideoEl.paused) {
          userPausedFinaleVideo = false;
          finaleVideoEl.play().catch(() => {});
        } else {
          userPausedFinaleVideo = true;
          finaleVideoEl.pause();
        }
        syncAudioAndVideoLabels();
      });
    }

    if (siteSoundBtn && siteAudio) {
      siteSoundBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!isSoundPlaying()) {
          userMutedAudio = false;
          autoplayBlocked = false;
          startSiteAudioPlayback(true);
        } else {
          pauseAllSound();
        }
      });
    }

    for (const btn of document.querySelectorAll("[data-close-dialog]")) {
      btn.addEventListener("click", () => closeDialog(btn.closest("dialog")));
    }

    if (atlasDialog) {
      atlasDialog.addEventListener("cancel", () => {
        if (atlasViewer) atlasViewer.stop();
      });
      atlasDialog.addEventListener("click", (e) => {
        if (e.target === atlasDialog) closeDialog(atlasDialog);
      });
    }

    // Build interactive 8-species thumbnail dock
    if (atlasThumbs && window.JPSpecimenAtlasViewer) {
      const catalog = window.JPSpecimenAtlasViewer.getCatalog();
      atlasThumbs.innerHTML = "";
      catalog.forEach((spec, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "atlas-thumb-btn";
        btn.setAttribute("role", "radio");
        btn.setAttribute("aria-checked", idx === 0 ? "true" : "false");
        btn.dataset.specimenId = spec.id;

        const img = document.createElement("img");
        img.className = "atlas-thumb-img";
        img.alt = spec.name;
        img.loading = "lazy";
        img.src = window.JPSpecimenAtlasViewer.getPrimarySrc(spec.id);
        img.addEventListener("error", () => {
          if (!img.dataset.triedFallback) {
            img.dataset.triedFallback = "1";
            img.src = window.JPSpecimenAtlasViewer.getFallbackSrc(spec.id);
          }
        });

        const label = document.createElement("span");
        label.className = "atlas-thumb-name";
        label.textContent = spec.short;

        btn.appendChild(img);
        btn.appendChild(label);
        btn.addEventListener("click", () => selectSpecimen(spec));
        atlasThumbs.appendChild(btn);
      });

      function selectSpecimen(spec) {
        if (atlasNameEl) atlasNameEl.textContent = spec.name;
        if (atlasBgLatinEl) atlasBgLatinEl.textContent = spec.latin;
        if (atlasLatinEl) {
          atlasLatinEl.textContent = spec.span ? `${spec.latin}, ${spec.span}` : spec.latin;
        }
        if (atlasDescEl) atlasDescEl.textContent = spec.desc;
        for (const b of atlasThumbs.querySelectorAll(".atlas-thumb-btn")) {
          b.setAttribute("aria-checked", b.dataset.specimenId === spec.id ? "true" : "false");
        }
        if (atlasViewer) atlasViewer.setSpecimen(spec.id);
      }

      if (atlasFlapSlider && atlasFlapOut) {
        atlasFlapSlider.addEventListener("input", () => {
          const val = parseInt(atlasFlapSlider.value, 10);
          atlasFlapOut.textContent = val === 0 ? "Paused" : `${val} BPM`;
          if (atlasViewer) atlasViewer.setBpm(val);
        });
      }

      if (atlasSmearSlider && atlasSmearOut) {
        atlasSmearSlider.addEventListener("input", () => {
          const val = parseInt(atlasSmearSlider.value, 10);
          atlasSmearOut.textContent = `${val}%`;
          if (atlasViewer) atlasViewer.setSmear(val);
        });
      }
    }
  }

  // Pointer parallax, UV Flash-Loupe, Moth Shooing & Xenon Strobe Pop
  function wireInputs() {
    window.addEventListener(
      "scroll",
      () => {
        if (SCREENSHOT_MODE && URL_P !== null) return;
        targetP = readScrollP();
      },
      { passive: true }
    );

    window.addEventListener("resize", () => {
      if (atmosphere) atmosphere.resize();
      if (uvPrism && typeof uvPrism.resize === "function") uvPrism.resize();
      if (mothSwarm) {
        if (typeof mothSwarm.resize === "function") mothSwarm.resize();
        if (typeof mothSwarm.setSwitchRect === "function") {
          mothSwarm.setSwitchRect(getSwitchRect());
        }
        if (typeof mothSwarm.setTitleRect === "function") {
          mothSwarm.setTitleRect(getMothsTitleRect());
        }
      }
      if (atlasViewer && atlasDialog && atlasDialog.open) atlasViewer.resize();
      syncQuietZonesIfChanged(true);
      if (SCREENSHOT_MODE) {
        renderStageAtP(currentP, 0);
        if (atmosphere) atmosphere.render(0, 0.016);
      }
    });

    window.addEventListener(
      "pointerdown",
      (e) => {
        if (!lightTrapActive || !mothSwarm || typeof mothSwarm.setPointer !== "function") return;
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        mothSwarm.setPointer(e.clientX / vw, e.clientY / vh, e.clientX, e.clientY);
      },
      { passive: true }
    );

    window.addEventListener(
      "pointermove",
      (e) => {
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        const norm01X = e.clientX / vw;
        const norm01Y = e.clientY / vh;

        // Pass coordinates ONLY so both modules compute true dt-normalized px/sec velocity internally
        if (lightTrapActive && mothSwarm && typeof mothSwarm.setPointer === "function") {
          mothSwarm.setPointer(norm01X, norm01Y, e.clientX, e.clientY);
        }

        if (coarsePointerMedia.matches || isReducedMotion() || SCREENSHOT_MODE) return;
        targetPtrX = norm01X * 2 - 1;
        targetPtrY = norm01Y * 2 - 1;

        if (!lightTrapActive && uvPrism && typeof uvPrism.setPointer === "function") {
          uvPrism.setPointer(norm01X, norm01Y);
        }
      },
      { passive: true }
    );

    const clearTouchMothPointer = (e) => {
      if (e.pointerType !== "mouse" && lightTrapActive && mothSwarm && typeof mothSwarm.clearPointer === "function") {
        mothSwarm.clearPointer();
      }
    };
    window.addEventListener("pointerup", clearTouchMothPointer, { passive: true });
    window.addEventListener("pointercancel", clearTouchMothPointer, { passive: true });

    window.addEventListener("pointerleave", () => {
      targetPtrX = 0;
      targetPtrY = 0;
      if (uvPrism && typeof uvPrism.clearPointer === "function") uvPrism.clearPointer();
      if (mothSwarm && typeof mothSwarm.clearPointer === "function") mothSwarm.clearPointer();
    });

    // Click open stage to trigger 30-degree Xenon Strobe Pop + chromatic flash burst
    document.addEventListener("click", (e) => {
      if (SCREENSHOT_MODE || isReducedMotion()) return;
      if (
        e.target.closest(
          "button, a, input, label, dialog, .story-beat, .site-header, .stage-controls, .finale-pill, .theme-trap-anchor"
        )
      ) {
        return;
      }
      const nx = e.clientX / Math.max(1, window.innerWidth);
      const ny = e.clientY / Math.max(1, window.innerHeight);
      if (uvPrism && typeof uvPrism.triggerStrobe === "function") {
        uvPrism.triggerStrobe(nx, ny, 1.0);
      }
      if (atmosphere && currentP < VIDEO_TRANS.start) {
        atmosphere.triggerFlashBurst(nx, ny, 1.0);
      }
    });
  }

  // Main Animation Loop
  function startRenderLoop() {
    function tick(ts) {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const elapsedSec = (ts - startTs) / 1000;

      const reduced = isReducedMotion();
      if (reduced) {
        currentP = targetP;
        ptrX = 0;
        ptrY = 0;
      } else {
        const scrollAlpha = 1 - Math.exp(-dt * 14);
        currentP += (targetP - currentP) * scrollAlpha;
        if (Math.abs(targetP - currentP) < 0.00005) currentP = targetP;

        const ptrAlpha = 1 - Math.exp(-dt * 7.5);
        ptrX += (targetPtrX - ptrX) * ptrAlpha;
        ptrY += (targetPtrY - ptrY) * ptrAlpha;
      }

      const instVel = (currentP - prevP) / dt;
      prevP = currentP;
      smoothVelocity += (instVel - smoothVelocity) * Math.min(1, dt * 10);

      const { subKick, airHat } = sampleAudioBands(dt);
      const audioTime = getSoundTimeSec();

      const transitionBoost = renderStageAtP(currentP, elapsedSec);
      syncQuietZonesIfChanged(false);

      if (atmosphere && currentP < VIDEO_TRANS.end) {
        atmosphere.setAudioLevels(subKick, airHat, audioTime);
        atmosphere.setMotionState({
          p: currentP,
          velocity: smoothVelocity,
          transitionBoost,
          pointerX: ptrX,
          pointerY: ptrY,
          reducedMotion: reduced,
        });
        atmosphere.render(elapsedSec, dt);
      }

      if (uvPrism) {
        if (typeof uvPrism.setAudioLevels === "function") {
          uvPrism.setAudioLevels(subKick, airHat);
        }
        if (typeof uvPrism.render === "function") {
          uvPrism.render(elapsedSec, dt);
        }
      }

      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  // Deterministic Bootstrap
  async function boot() {
    wireControlsAndAtlas();
    wireInputs();
    initSiteAudio();

    if (URL_P !== null) {
      currentP = URL_P;
      targetP = URL_P;
      prevP = URL_P;
      if (!SCREENSHOT_MODE) {
        scrollToP(URL_P, false);
      }
    }

    if (SCREENSHOT_MODE) {
      if (MOTHS_PARAM) {
        lightTrapActive = true;
        document.body.classList.add("light-trap");
        applyMothCoveredState(true);
      }

      const transitionBoost = renderStageAtP(currentP, 0);
      syncQuietZonesIfChanged(true);

      if (atmosphere && currentP < VIDEO_TRANS.end) {
        atmosphere.setMotionState({
          p: currentP,
          velocity: 0,
          transitionBoost,
          pointerX: 0,
          pointerY: 0,
          reducedMotion: isReducedMotion(),
        });
        atmosphere.render(0, 0.016);
      }

      const visibleImgs = Array.from(document.querySelectorAll(".scene.is-active img"));
      await waitForImages(visibleImgs, 12000);

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      if (MOTHS_PARAM && mothSwarm) {
        const swRect = getSwitchRect();
        const titleRect = getMothsTitleRect();
        if (uvPrism && typeof uvPrism.setEnabled === "function") uvPrism.setEnabled(false);
        if (typeof mothSwarm.setSwitchRect === "function") {
          mothSwarm.setSwitchRect(swRect);
        }
        if (typeof mothSwarm.setTitleRect === "function") {
          mothSwarm.setTitleRect(titleRect);
        }
        if (typeof mothSwarm.setStaticSnapshot === "function") {
          await mothSwarm.setStaticSnapshot(true, swRect, titleRect);
        } else if (typeof mothSwarm.activate === "function") {
          mothSwarm.activate(swRect, titleRect);
        }
      }

      if (currentP >= VIDEO_TRANS.start && finaleVideoEl) {
        await new Promise((r) => setTimeout(r, 650));
        await prepareVideoForScreenshot(finaleVideoEl, 4.7, 9000);
      }

      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r))
      );

      renderStageAtP(currentP, 0);
      syncQuietZonesIfChanged(true);
      if (atmosphere && currentP < VIDEO_TRANS.end) {
        atmosphere.render(0, 0.016);
      }
      if (UV_PREVIEW_PARAM && uvPrism) {
        if (typeof uvPrism.setPointer === "function") uvPrism.setPointer(0.64, 0.56, 0.01, -0.005);
        if (typeof uvPrism.render === "function") uvPrism.render(1.2, 0.016);
      }
      collectQATextBoxes(currentP);
      document.body.id = "screenshot-ready";
      return;
    }

    // Normal interactive boot: render Frame 0 immediately, gate loader strictly on Beat-0 images
    renderStageAtP(currentP, 0);
    syncQuietZonesIfChanged(true);
    if (atmosphere) atmosphere.render(0, 0.016);

    const beat0Imgs = Array.from(document.querySelectorAll("#scene-1 img"));
    await waitForImages(beat0Imgs, 4500);
    if (loaderEl) loaderEl.classList.add("is-ready");

    warmSceneIndex(2);
    if (mothSwarm && typeof mothSwarm.preload === "function") mothSwarm.preload();
    startRenderLoop();
  }

  boot();
})();
