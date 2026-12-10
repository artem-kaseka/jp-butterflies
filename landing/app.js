/* Butterflies - Scroll-Driven 6-Scene 2.5D Multi-Plane Parallax & Full-Screen Video Engine
 * Pure reversible function of scroll progress p in [0, 1].
 * Deterministic QA hooks: ?p=<0..1>, ?screenshot=1, ?reducedMotion=1
 */

(function () {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const SCREENSHOT_MODE = params.get("screenshot") === "1";
  const URL_P = params.has("p") ? clamp(parseFloat(params.get("p")), 0, 1) : null;
  const REDUCED_PARAM = params.get("reducedMotion") === "1";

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

  // Asymmetric edge-clamp: prevents anchored cut edges from drifting inward into view,
  // while freely allowing outward tucking past the anchored borders.
  function clampEdge(tx, ty, edges) {
    let cx = tx;
    let cy = ty;
    if (edges.left && edges.right) {
      cx = 0;
    } else if (edges.left) {
      cx = Math.min(0, cx);
    } else if (edges.right) {
      cx = Math.max(0, cx);
    }
    if (edges.top && edges.bottom) {
      cy = 0;
    } else if (edges.top) {
      cy = Math.min(0, cy);
    } else if (edges.bottom) {
      cy = Math.max(0, cy);
    }
    return { x: cx, y: cy };
  }

  // Compute exact 30-degree top-left-to-bottom-right diagonal reveal clip-path polygon.
  // Wavefront: x + 0.58 * y <= d, for d in [0, 158].
  // Strictly zero area at u <= 0 so incoming scene never flashes at start - 0.001 or start.
  function diagonalRevealClip(u) {
    if (u <= 0.0005) return "polygon(0% 0%, 0% 0%, 0% 0%)";
    if (u >= 0.9995) return "none";

    const k = 0.58;
    const d = u * (100 + 100 * k);
    const pts = [[0, 0]];

    if (d <= 100) {
      pts.push([d, 0]);
    } else {
      pts.push([100, 0]);
      pts.push([100, clamp((d - 100) / k, 0, 100)]);
    }

    if (d >= 100 * k) {
      const bx = clamp(d - 100 * k, 0, 100);
      pts.push([bx, 100]);
      pts.push([0, 100]);
    } else {
      pts.push([0, clamp(d / k, 0, 100)]);
    }

    return (
      "polygon(" +
      pts.map((pt) => `${pt[0].toFixed(2)}% ${pt[1].toFixed(2)}%`).join(", ") +
      ")"
    );
  }

  // 6-Scene timeline windows and 5 strictly one-way transitions.
  // Guaranteed <= 6 active 4K textures at every scroll p.
  const TRANSITIONS = [
    { start: 0.12, end: 0.17 }, // T1: Scene 1 -> Scene 2
    { start: 0.29, end: 0.34 }, // T2: Scene 2 -> Scene 3
    { start: 0.46, end: 0.51 }, // T3: Scene 3 -> Scene 4
    { start: 0.63, end: 0.68 }, // T4: Scene 4 -> Scene 5
    { start: 0.81, end: 0.87 }, // T5: Scene 5 -> Scene 6 (Full-Screen Video Finale)
  ];

  const VIDEO_TRANS = TRANSITIONS[4];

  // Spatial choreography per photographic parallax scene (Scenes 1-5, synchronized with manifest.json).
  const SCENES = [
    {
      index: 1,
      activeStart: 0.0,
      activeEnd: TRANSITIONS[0].end,
      inTrans: null,
      outTrans: TRANSITIONS[0],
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
        s0: 1.02,
        s1: 1.22,
        x0: 0.6,
        x1: 11.0,
        y0: 0,
        y1: 0,
        ptrX: 28,
        ptrY: 0,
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
      copyWindow: { in0: 0.668, in1: 0.70, out0: 0.788, out1: 0.815 },
      sceneMotion: { s0: 1.06, s1: 1.13, x0: 0, x1: 0, y0: 1.4, y1: -1.0 },
      midMotion: {
        s0: 1.04,
        s1: 1.13,
        x0: 0,
        x1: 0,
        y0: 2.2,
        y1: 5.5,
        ptrX: 0,
        ptrY: 8,
        edges: { left: true, right: true, bottom: true },
      },
      nearMotion: {
        s0: 1.04,
        s1: 1.20,
        x0: 0,
        x1: 0,
        y0: 3.4,
        y1: 8.5,
        ptrX: 0,
        ptrY: 14,
        blurOut: 5.5,
        edges: { left: true, right: true, bottom: true },
      },
    },
  ];

  // DOM References
  const loaderEl = document.getElementById("stage-loader");
  const headerEl = document.getElementById("site-header");
  const brandHomeBtn = document.getElementById("brand-home-btn");
  const headerFilmBtn = document.getElementById("header-film-btn");
  const headerAtlasBtn = document.getElementById("header-atlas-btn");
  const finaleFilmBtn = document.getElementById("finale-film-btn");
  const coverTitleLayer = document.getElementById("cover-title-layer");
  const spacerEl = document.getElementById("scroll-spacer");
  const atmosphereCanvas = document.getElementById("atmosphere-canvas");

  // Scene 6 Full-Screen Video Finale
  const scene6El = document.getElementById("scene-6");
  const finaleVideoEl = document.getElementById("finale-fullscreen-video");
  const videoControlsEl = document.getElementById("video-controls");
  const videoPlayBtn = document.getElementById("video-play-btn");
  const videoSoundBtn = document.getElementById("video-sound-btn");

  const filmDialog = document.getElementById("film-dialog");
  const filmVideo = document.getElementById("film-video");
  const atlasDialog = document.getElementById("atlas-dialog");
  const atlasCanvas = document.getElementById("atlas-canvas");
  const atlasThumbs = document.getElementById("atlas-thumbs");
  const atlasNameEl = document.getElementById("atlas-species-name");
  const atlasLatinEl = document.getElementById("atlas-species-latin");
  const atlasDescEl = document.getElementById("atlas-species-desc");
  const atlasFlapSlider = document.getElementById("atlas-flap");
  const atlasFlapOut = document.getElementById("atlas-flap-out");
  const atlasSmearSlider = document.getElementById("atlas-smear");
  const atlasSmearOut = document.getElementById("atlas-smear-out");

  const labAngleSlider = document.getElementById("lab-angle");
  const labAngleOut = document.getElementById("lab-angle-out");
  const labIntensitySlider = document.getElementById("lab-intensity");
  const labIntensityOut = document.getElementById("lab-intensity-out");
  const labPulseInputs = document.querySelectorAll('input[name="wing-pulse"]');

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

  if (SCREENSHOT_MODE) {
    document.body.classList.add("screenshot-mode");
    if (loaderEl) loaderEl.style.display = "none";
  }

  // Real-Time Atmosphere Engine
  const atmosphere = window.JPPrismaticAtmosphere
    ? new window.JPPrismaticAtmosphere(atmosphereCanvas, {
        screenshotMode: SCREENSHOT_MODE,
        reducedMotion: isReducedMotion(),
      })
    : null;

  // Interactive 3D Specimen Atlas Viewer (lazy-started only while dialog is open)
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
  let videoControlsVisible = false;
  let userPausedFinaleVideo = false;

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

  function setVideoControlsState(visible) {
    if (!videoControlsEl || visible === videoControlsVisible) return;
    videoControlsVisible = visible;
    if (visible) {
      videoControlsEl.classList.add("is-visible");
      videoControlsEl.removeAttribute("inert");
      videoControlsEl.setAttribute("aria-hidden", "false");
    } else {
      videoControlsEl.classList.remove("is-visible");
      videoControlsEl.setAttribute("inert", "");
      videoControlsEl.setAttribute("aria-hidden", "true");
    }
  }

  function syncVideoControlLabels() {
    if (!finaleVideoEl) return;
    if (videoPlayBtn) {
      const paused = finaleVideoEl.paused || userPausedFinaleVideo;
      videoPlayBtn.textContent = paused ? "Play" : "Pause";
      videoPlayBtn.setAttribute("aria-pressed", paused ? "true" : "false");
    }
    if (videoSoundBtn) {
      const muted = finaleVideoEl.muted;
      videoSoundBtn.textContent = muted ? "Sound off" : "Sound on";
      videoSoundBtn.setAttribute("aria-pressed", muted ? "false" : "true");
    }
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
    const isActive = p >= VIDEO_TRANS.start;

    if (!isActive) {
      scene6El.classList.remove("is-active");
      scene6El.style.clipPath = "none";
      scene6El.style.willChange = "auto";
      setVideoControlsState(false);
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
      scene6El.style.clipPath = diagonalRevealClip(uIn);
      scene6El.style.willChange = "clip-path";
    } else {
      scene6El.style.clipPath = "none";
      scene6El.style.willChange = "auto";
    }

    setVideoControlsState(p >= VIDEO_TRANS.end - 0.01);

    const modalOpen = Boolean((filmDialog && filmDialog.open) || (atlasDialog && atlasDialog.open));
    if (finaleVideoEl && !SCREENSHOT_MODE) {
      if (!userPausedFinaleVideo && !modalOpen && !isReducedMotion()) {
        if (finaleVideoEl.paused) {
          finaleVideoEl.play().catch(() => {});
        }
      } else if (!finaleVideoEl.paused) {
        finaleVideoEl.pause();
      }
    }
    syncVideoControlLabels();
  }

  function renderStageAtP(p) {
    const reduced = isReducedMotion();
    const px = reduced || SCREENSHOT_MODE ? 0 : ptrX;
    const py = reduced || SCREENSHOT_MODE ? 0 : ptrY;

    // Header strictly hidden at p = 0; reveals smoothly once scrolling begins
    setHeaderState(p >= 0.028);

    // Compute peak transition intensity for atmosphere streak boost
    let transitionBoost = 0;
    for (let i = 0; i < TRANSITIONS.length; i++) {
      const tr = TRANSITIONS[i];
      if (p >= tr.start && p <= tr.end) {
        const u = (p - tr.start) / (tr.end - tr.start);
        transitionBoost = Math.max(transitionBoost, Math.sin(u * Math.PI));
      }
    }

    // Update each of the 5 photographic scenes with strict boundary gating and culling
    for (let i = 0; i < sceneEls.length; i++) {
      const item = sceneEls[i];
      const cfg = item.cfg;

      // Strict activation window: incoming scene MUST stay hidden for p < activeStart
      // and outgoing scene MUST cull once p >= activeEnd (when next scene is 100% revealed).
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

      // Incoming one-way 30-deg diagonal clip-path
      if (cfg.inTrans && p < cfg.inTrans.end) {
        const uIn = clamp(
          (p - cfg.inTrans.start) / (cfg.inTrans.end - cfg.inTrans.start),
          0,
          1
        );
        item.el.style.clipPath = diagonalRevealClip(uIn);
        item.el.style.willChange = "clip-path";
      } else {
        item.el.style.clipPath = "none";
        item.el.style.willChange = "auto";
      }

      // Normalized local scene progress t in [0, 1]
      const span = Math.max(0.001, Math.min(1, cfg.activeEnd) - cfg.activeStart);
      const localT = clamp((p - cfg.activeStart) / span, 0, 1);

      // Outgoing transition progress (0 before outTrans.start, 0..1 during exit)
      let exitU = 0;
      if (cfg.outTrans && p > cfg.outTrans.start) {
        exitU = clamp(
          (p - cfg.outTrans.start) / (cfg.outTrans.end - cfg.outTrans.start),
          0,
          1
        );
      }

      // z-scene (opposing pointer sign vs foreground mid/near)
      const sm = cfg.sceneMotion;
      const sScale = reduced ? sm.s0 : lerp(sm.s0, sm.s1, localT);
      const sTx = (reduced ? sm.x0 : lerp(sm.x0, sm.x1, localT)) - px * 0.5;
      const sTy = (reduced ? sm.y0 : lerp(sm.y0, sm.y1, localT)) - py * 0.35;
      applyLayerTransform(item.sceneImg, sTx, sTy, sScale, 0, true);

      // z-mid (with asymmetric edge clamp)
      const mm = cfg.midMotion;
      const mScale = reduced ? mm.s0 : lerp(mm.s0, mm.s1, localT);
      const rawMx = (reduced ? mm.x0 : lerp(mm.x0, mm.x1, localT)) + (px * mm.ptrX) / 140;
      const rawMy = (reduced ? mm.y0 : lerp(mm.y0, mm.y1, localT)) + (py * mm.ptrY) / 140;
      const mClamped = clampEdge(rawMx, rawMy, mm.edges || {});
      applyLayerTransform(item.midImg, mClamped.x, mClamped.y, mScale, 0, true);

      // z-near (faster parallax + opposing pointer + optional exit optical defocus)
      const nm = cfg.nearMotion;
      const nScale = reduced ? nm.s0 : lerp(nm.s0, nm.s1, localT) + exitU * 0.08;
      const rawNx = (reduced ? nm.x0 : lerp(nm.x0, nm.x1, localT)) + (px * nm.ptrX) / 140;
      const rawNy = (reduced ? nm.y0 : lerp(nm.y0, nm.y1, localT)) + (py * nm.ptrY) / 140;
      const nClamped = clampEdge(rawNx, rawNy, nm.edges || {});
      const nearBlur = nm.blurOut ? exitU * nm.blurOut : 0;
      applyLayerTransform(item.nearImg, nClamped.x, nClamped.y, nScale, nearBlur, true);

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

    // Scene 6: Full-Screen Edge-to-Edge Widescreen Video Finale
    updateScene6Video(p);

    // Hide particle atmosphere once Scene 6 video fully takes over (video has native particles)
    if (atmosphereCanvas) {
      atmosphereCanvas.style.visibility = p >= VIDEO_TRANS.end ? "hidden" : "visible";
    }

    return transitionBoost;
  }

  function updateAtmosphereQuietZones() {
    if (!atmosphere) return;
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
    atmosphere.setQuietRects(rects);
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
        allowBusyBg: Boolean(isCoverBeat && isCoverTitle),
      });
    }

    window.__QA_TEXT_BOXES__ = boxes;
    return boxes;
  }

  // Wait for specific <img> tags strictly via complete && naturalWidth > 0 + load/error + timeout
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
        const clampedTime = clamp(Math.min(targetSec, maxSeek > 0.2 ? maxSeek - 0.1 : targetSec), 0.1, Math.max(0.1, dur - 0.2));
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

  // Warm-decode offscreen 4K scenes and warm Scene 6 video metadata after Beat 0 boots
  function warmOffscreenLayers() {
    if (finaleVideoEl && finaleVideoEl.preload === "none") {
      finaleVideoEl.preload = "metadata";
    }
    const offscreen = Array.from(
      document.querySelectorAll("#scene-2 img, #scene-3 img, #scene-4 img, #scene-5 img")
    );
    let idx = 0;
    function next() {
      if (idx >= offscreen.length) return;
      const img = offscreen[idx++];
      if (typeof img.decode === "function") {
        img.decode().catch(() => {}).finally(() => {
          setTimeout(next, 40);
        });
      } else {
        setTimeout(next, 40);
      }
    }
    setTimeout(next, 250);
  }

  // Dialog & Scene 6 Playback Controls Wiring
  function wireDialogsAndVideo() {
    function openFilmModal() {
      if (!filmDialog || filmDialog.open) return;
      if (finaleVideoEl && !finaleVideoEl.paused) finaleVideoEl.pause();
      filmDialog.showModal();
      if (filmVideo && !isReducedMotion()) {
        filmVideo.play().catch(() => {});
      }
    }

    function openAtlasModal() {
      if (!atlasDialog || atlasDialog.open) return;
      if (finaleVideoEl && !finaleVideoEl.paused) finaleVideoEl.pause();
      atlasDialog.showModal();
      if (atlasViewer) atlasViewer.start();
    }

    function closeDialog(dlg) {
      if (!dlg || !dlg.open) return;
      if (dlg === filmDialog && filmVideo) {
        filmVideo.pause();
      }
      if (dlg === atlasDialog && atlasViewer) {
        atlasViewer.stop();
      }
      dlg.close();
      updateScene6Video(currentP);
    }

    if (brandHomeBtn) {
      brandHomeBtn.addEventListener("click", () => scrollToP(0, true));
    }
    if (headerFilmBtn) headerFilmBtn.addEventListener("click", openFilmModal);
    if (headerAtlasBtn) headerAtlasBtn.addEventListener("click", openAtlasModal);

    // Scene 5 CTA scrolls smoothly into Scene 6 full-screen video & enables audio
    if (finaleFilmBtn) {
      finaleFilmBtn.addEventListener("click", () => {
        userPausedFinaleVideo = false;
        if (finaleVideoEl) {
          finaleVideoEl.muted = false;
          finaleVideoEl.play().catch(() => {});
          syncVideoControlLabels();
        }
        scrollToP(0.96, true);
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
        syncVideoControlLabels();
      });
    }

    if (videoSoundBtn && finaleVideoEl) {
      videoSoundBtn.addEventListener("click", () => {
        finaleVideoEl.muted = !finaleVideoEl.muted;
        if (!finaleVideoEl.muted && finaleVideoEl.paused && !userPausedFinaleVideo) {
          finaleVideoEl.play().catch(() => {});
        }
        syncVideoControlLabels();
      });
    }

    for (const btn of document.querySelectorAll("[data-close-dialog]")) {
      btn.addEventListener("click", () => closeDialog(btn.closest("dialog")));
    }

    for (const dlg of [filmDialog, atlasDialog]) {
      if (!dlg) continue;
      dlg.addEventListener("cancel", () => {
        if (dlg === filmDialog && filmVideo) filmVideo.pause();
        if (dlg === atlasDialog && atlasViewer) atlasViewer.stop();
      });
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) closeDialog(dlg);
      });
    }

    // Build interactive 8-specimen thumbnail strip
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
        if (atlasLatinEl) atlasLatinEl.textContent = spec.latin;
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

  // Scene 4 Interactive Prismatic Lab Wiring
  function wirePrismaticLab() {
    if (labAngleSlider && labAngleOut) {
      labAngleSlider.addEventListener("input", () => {
        const deg = parseInt(labAngleSlider.value, 10);
        labAngleOut.textContent = `${deg}°`;
        if (atmosphere) atmosphere.setLabParams({ angleDeg: deg });
      });
    }

    if (labIntensitySlider && labIntensityOut) {
      labIntensitySlider.addEventListener("input", () => {
        const pct = parseInt(labIntensitySlider.value, 10);
        labIntensityOut.textContent = `${pct}%`;
        if (atmosphere) atmosphere.setLabParams({ intensity: pct / 100 });
      });
    }

    for (const radio of labPulseInputs) {
      radio.addEventListener("change", () => {
        if (!radio.checked) return;
        if (atmosphere) {
          atmosphere.setLabParams({ pulseMode: radio.value });
          if (radio.value === "burst") {
            atmosphere.triggerFlashBurst(0.66, 0.5, 1.0);
          }
        }
      });
    }
  }

  // Pointer parallax & click-to-flash smear bursts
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
      if (SCREENSHOT_MODE) {
        renderStageAtP(currentP);
        if (atmosphere) atmosphere.render(0, 0.016);
      }
    });

    window.addEventListener(
      "pointermove",
      (e) => {
        if (coarsePointerMedia.matches || isReducedMotion() || SCREENSHOT_MODE) return;
        targetPtrX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        targetPtrY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      },
      { passive: true }
    );

    window.addEventListener("pointerleave", () => {
      targetPtrX = 0;
      targetPtrY = 0;
    });

    // Click open stage to trigger 30-degree prismatic flash smear burst (Scenes 1-5)
    document.addEventListener("click", (e) => {
      if (SCREENSHOT_MODE || isReducedMotion() || currentP >= VIDEO_TRANS.start) return;
      if (
        e.target.closest(
          "button, a, input, label, dialog, .story-beat, .site-header, .video-controls"
        )
      ) {
        return;
      }
      if (atmosphere) {
        atmosphere.triggerFlashBurst(
          e.clientX / Math.max(1, window.innerWidth),
          e.clientY / Math.max(1, window.innerHeight),
          1.0
        );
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

      const transitionBoost = renderStageAtP(currentP);

      if (atmosphere && currentP < VIDEO_TRANS.end) {
        updateAtmosphereQuietZones();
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

      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  // Deterministic Bootstrap
  async function boot() {
    wireDialogsAndVideo();
    wirePrismaticLab();
    wireInputs();

    if (URL_P !== null) {
      currentP = URL_P;
      targetP = URL_P;
      prevP = URL_P;
      if (!SCREENSHOT_MODE) {
        scrollToP(URL_P, false);
      }
    }

    if (SCREENSHOT_MODE) {
      const transitionBoost = renderStageAtP(currentP);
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

      // Wait for visible scene images + fonts first so Playwright's networkidle settles cleanly
      const visibleImgs = Array.from(document.querySelectorAll(".scene.is-active img"));
      await waitForImages(visibleImgs, 12000);

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      // In Scene 6, wait briefly for Playwright networkidle (500ms quiet window) before streaming MP4
      if (currentP >= VIDEO_TRANS.start && finaleVideoEl) {
        await new Promise((r) => setTimeout(r, 650));
        await prepareVideoForScreenshot(finaleVideoEl, 4.7, 9000);
      }

      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r))
      );

      renderStageAtP(currentP);
      updateAtmosphereQuietZones();
      if (atmosphere && currentP < VIDEO_TRANS.end) {
        atmosphere.render(0, 0.016);
      }
      collectQATextBoxes(currentP);
      document.body.id = "screenshot-ready";
      return;
    }

    // Normal interactive boot: render Frame 0 immediately, gate loader strictly on Beat-0 images
    renderStageAtP(currentP);
    if (atmosphere) atmosphere.render(0, 0.016);

    const beat0Imgs = Array.from(document.querySelectorAll("#scene-1 img"));
    await waitForImages(beat0Imgs, 4500);
    if (loaderEl) loaderEl.classList.add("is-ready");

    warmOffscreenLayers();
    startRenderLoop();
  }

  boot();
})();
