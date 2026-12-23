/**
 * Main interactive controller:
 *  - Pointer/Touch kneading ("揉搓") physics that accumulates morph progress Gemini -> Antigravity
 *  - Seamless 3D orbit inspection (Video 2 reveal: top-down = Gemini, 45° side = Antigravity "A")
 *  - Jelly (Video 1) vs Satin Clay (Video 2) material blending
 */
(function () {
  'use strict';

  const canvas = document.getElementById('stage-canvas');
  const titleEl = document.getElementById('brand-title');
  const subtitleEl = document.getElementById('brand-subtitle');
  const progressWrap = document.getElementById('progress-wrap');
  const progressFill = document.getElementById('progress-fill');
  const hintEl = document.getElementById('knead-hint');
  const soundBtn = document.getElementById('btn-sound');
  const resetBtn = document.getElementById('btn-reset');
  const modeRadios = document.querySelectorAll('input[name="interact-mode"]');
  const matRadios = document.querySelectorAll('input[name="material-mode"]');
  const viewRadios = document.querySelectorAll('input[name="view-preset"]');

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const mesh = window.MorphMesh.createSoftLogoMesh();
  const renderer = window.MorphRenderer.createRenderer(canvas, mesh);
  const audio = window.MorphAudio.createAudioEngine();

  // Camera presets matching Video 1 & Video 2 exact optical angles & generous framing
  const CAM_GEMINI = { azimuth: Math.PI * 0.5, elevation: Math.PI * 0.5 - 0.002, distance: 5.35 };
  const CAM_OBLIQUE = { azimuth: Math.PI * 0.34, elevation: 0.42, distance: 5.55 };
  const CAM_ANTIGRAVITY = { azimuth: Math.PI * 0.25, elevation: 0.04, distance: 5.45 };

  const state = {
    // Morph & progress
    kneadProgress: 0.0,     // 0 = Gemini, 1 = Antigravity
    morph: 0.0,             // Smoothed morph value passed to mesh & shader
    isAntigravity: false,
    autoMorphTarget: null,  // When user clicks preset or double-taps

    // Interaction mode: 'knead' | 'orbit'
    mode: 'knead',
    manualCamera: false,

    // Material mode: 'silicone' (V2) | 'jelly' (V1) | 'clay' (Video 2)
    material: 'silicone',
    jellyTarget: 0.0,
    jelly: 0.0,
    clayTarget: 0.0,
    clay: 0.0,

    // Camera spherical orbit
    azimuth: CAM_GEMINI.azimuth,
    elevation: CAM_GEMINI.elevation,
    distance: CAM_GEMINI.distance,
    targetAzimuth: CAM_GEMINI.azimuth,
    targetElevation: CAM_GEMINI.elevation,
    targetDistance: CAM_GEMINI.distance,

    // Elastic global tilt spring
    tiltX: 0, tiltY: 0, tiltZ: 0,
    tiltVelX: 0, tiltVelY: 0, tiltVelZ: 0,

    // Visual effects
    energy: 0,
    pulse: 0,
    time: 0,
    hasInteracted: false,
    kneadStreak: 0
  };

  // Pointer tracking (supports mouse + multi-touch)
  const pointers = new Map();
  let activeDragMode = null; // 'knead' | 'orbit'
  let lastClientX = 0;
  let lastClientY = 0;
  let lastTapTime = 0;
  let totalDragDist = 0;
  // Slowly-following anchor in model space so dragging builds taut silicone pull/fold tension
  let grabAnchor = [0, 0, 0];
  let grabCurrent = [0, 0, 0];
  let grabViewDir = [0, 1, 0];

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + diff * t;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function setActivePresetRadio(value) {
    viewRadios.forEach((r) => {
      r.checked = r.value === value;
    });
  }

  function updateCaptionUI() {
    const pct = Math.round(state.kneadProgress * 100);
    progressFill.style.transform = `scaleX(${clamp(state.kneadProgress, 0, 1)})`;

    const showBar = state.kneadProgress > 0.02 && state.kneadProgress < 0.995;
    progressWrap.classList.toggle('is-visible', showBar);

    if (state.isAntigravity) {
      if (titleEl.textContent !== 'Antigravity') {
        titleEl.textContent = 'Antigravity';
        titleEl.classList.add('is-antigravity');
      }
      if (state.mode === 'orbit' || state.manualCamera) {
        subtitleEl.textContent = '旋转观察 · 俯视 Gemini / 侧视 Antigravity';
      } else {
        subtitleEl.textContent = 'Defying gravity';
      }
    } else {
      if (titleEl.textContent !== 'Gemini') {
        titleEl.textContent = 'Gemini';
        titleEl.classList.remove('is-antigravity');
      }
      if (pct > 3) {
        subtitleEl.textContent = `揉搓塑形中 · ${pct}%`;
      } else {
        subtitleEl.textContent = 'Standing by';
      }
    }

    if (state.hasInteracted && !hintEl.classList.contains('is-hidden')) {
      hintEl.classList.add('is-hidden');
    }

    // Update reset button label/title
    resetBtn.setAttribute(
      'aria-label',
      state.isAntigravity ? '还原为 Gemini' : '一键变形为 Antigravity'
    );
    resetBtn.title = state.isAntigravity ? '还原为 Gemini' : '一键变形为 Antigravity';
  }

  function triggerTransformToAntigravity() {
    if (state.isAntigravity) return;
    state.isAntigravity = true;
    state.kneadProgress = 1.0;
    state.pulse = 1.0;
    state.manualCamera = false;
    state.targetAzimuth = CAM_ANTIGRAVITY.azimuth;
    state.targetElevation = CAM_ANTIGRAVITY.elevation;
    state.targetDistance = CAM_ANTIGRAVITY.distance;
    mesh.applyPopImpulse(3.2, state.material === 'jelly');
    audio.playTransformChime(true);
    setActivePresetRadio('antigravity');
    updateCaptionUI();
  }

  function triggerResetToGemini() {
    state.isAntigravity = false;
    state.kneadProgress = 0.0;
    state.autoMorphTarget = 0.0;
    state.manualCamera = false;
    state.targetAzimuth = CAM_GEMINI.azimuth;
    state.targetElevation = CAM_GEMINI.elevation;
    state.targetDistance = CAM_GEMINI.distance;
    mesh.applyPopImpulse(2.4, state.material === 'jelly');
    audio.playTransformChime(false);
    setActivePresetRadio('gemini');
    updateCaptionUI();
  }

  function clientToNDC(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const y = -(((clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1);
    return [x, y];
  }

  // ---- Pointer Events ----
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    state.hasInteracted = true;
    state.autoMorphTarget = null;
    totalDragDist = 0;

    // Right-click, Shift-drag, 2-finger touch, or Orbit mode -> 3D Orbit
    const wantsOrbit =
      e.button === 2 ||
      e.shiftKey ||
      pointers.size >= 2 ||
      state.mode === 'orbit';

    activeDragMode = wantsOrbit ? 'orbit' : 'knead';
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    canvas.classList.add('is-grabbing');

    if (activeDragMode === 'knead') {
      const [ndcX, ndcY] = clientToNDC(e.clientX, e.clientY);
      const hit = renderer.screenToModelPlane(ndcX, ndcY, state);
      grabAnchor = [hit.point[0], hit.point[1], hit.point[2]];
      grabCurrent = [hit.point[0], hit.point[1], hit.point[2]];
      grabViewDir = [hit.viewDir[0], hit.viewDir[1], hit.viewDir[2]];

      if (state.material === 'jelly') {
        // V1 fluid jelly initial press impulse
        mesh.applyFluidKneadImpulse(
          hit.point[0], hit.point[1], hit.point[2],
          0, 0, 0,
          hit.viewDir[0], hit.viewDir[1], hit.viewDir[2],
          2.2, 0.52
        );
      } else {
        // V2 cohesive silicone / clay direct thumb press
        mesh.setGrabState(
          true,
          grabAnchor[0], grabAnchor[1], grabAnchor[2],
          0, 0, 0,
          grabViewDir[0], grabViewDir[1], grabViewDir[2],
          0.85
        );
      }
      audio.playSquish(0.26, state.kneadProgress);
    }
    updateCaptionUI();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const dx = e.clientX - lastClientX;
    const dy = e.clientY - lastClientY;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    const stepDist = Math.hypot(dx, dy);
    totalDragDist += stepDist;

    if (pointers.size >= 2) {
      activeDragMode = 'orbit';
    }

    if (activeDragMode === 'orbit') {
      state.manualCamera = true;
      // If user orbits while still flat Gemini, gently inflate into 3D canopy so Video 2 illusion is visible!
      if (state.kneadProgress < 0.99 && state.mode === 'orbit') {
        state.kneadProgress = clamp(state.kneadProgress + stepDist * 0.004, 0, 1);
      }
      state.targetAzimuth -= dx * 0.0085;
      state.targetElevation = clamp(state.targetElevation + dy * 0.0085, -0.45, Math.PI * 0.5 - 0.002);
      updateCaptionUI();
      return;
    }

    // Active kneading ("揉搓") — switches physics cleanly between V1 Fluid Jelly & V2 Cohesive Silicone/Clay
    const rect = canvas.getBoundingClientRect();
    const normScale = Math.max(Math.min(rect.width, rect.height), 320);
    const [ndcX, ndcY] = clientToNDC(e.clientX, e.clientY);
    const hitNow = renderer.screenToModelPlane(ndcX, ndcY, state);

    if (state.material === 'jelly') {
      const [prevNdcX, prevNdcY] = clientToNDC(e.clientX - dx, e.clientY - dy);
      const hitPrev = renderer.screenToModelPlane(prevNdcX, prevNdcY, state);
      const dragMX = hitNow.point[0] - hitPrev.point[0];
      const dragMY = hitNow.point[1] - hitPrev.point[1];
      const dragMZ = hitNow.point[2] - hitPrev.point[2];

      mesh.applyFluidKneadImpulse(
        hitNow.point[0], hitNow.point[1], hitNow.point[2],
        dragMX * 22.0, dragMY * 22.0, dragMZ * 22.0,
        hitNow.viewDir[0], hitNow.viewDir[1], hitNow.viewDir[2],
        1.65, 0.56
      );

      state.tiltVelX += (dy / normScale) * 14.0;
      state.tiltVelZ -= (dx / normScale) * 14.0;
      state.tiltVelY += ((dx * ndcY - dy * ndcX) / normScale) * 8.0;
    } else {
      grabCurrent = [hitNow.point[0], hitNow.point[1], hitNow.point[2]];
      grabViewDir = [hitNow.viewDir[0], hitNow.viewDir[1], hitNow.viewDir[2]];

      const trail = clamp(stepDist / (normScale * 0.42), 0.0, 0.24);
      grabAnchor[0] = lerp(grabAnchor[0], grabCurrent[0], trail);
      grabAnchor[1] = lerp(grabAnchor[1], grabCurrent[1], trail);
      grabAnchor[2] = lerp(grabAnchor[2], grabCurrent[2], trail);

      const pullX = (grabCurrent[0] - grabAnchor[0]) * 1.15;
      const pullY = (grabCurrent[1] - grabAnchor[1]) * 1.15;
      const pullZ = (grabCurrent[2] - grabAnchor[2]) * 1.15;

      mesh.setGrabState(
        true,
        grabCurrent[0], grabCurrent[1], grabCurrent[2],
        pullX, pullY, pullZ,
        grabViewDir[0], grabViewDir[1], grabViewDir[2],
        1.0
      );

      state.tiltVelX += (dy / normScale) * 8.5;
      state.tiltVelZ -= (dx / normScale) * 8.5;
      state.tiltVelY += ((dx * ndcY - dy * ndcX) / normScale) * 4.5;
    }

    // Accumulate kneading progress while rubbing near/over the logo
    const distFromCenter = Math.hypot(ndcX, ndcY);
    if (distFromCenter < 0.95 && stepDist > 0.5) {
      const speedNorm = stepDist / normScale;
      audio.playSquish(Math.min(1, speedNorm * 14.0), state.kneadProgress);

      if (!state.isAntigravity) {
        // Takes ~6-8 satisfying rubs to knead smoothly into Antigravity
        const gain = speedNorm * 0.56;
        state.kneadProgress = clamp(state.kneadProgress + gain, 0, 1);
        state.kneadStreak += gain;

        // Smoothly glide camera alongside kneading progress (unless manually orbited)
        if (!state.manualCamera) {
          const p = state.kneadProgress;
          const camT = p * p * (3 - 2 * p);
          state.targetAzimuth = lerp(CAM_GEMINI.azimuth, CAM_ANTIGRAVITY.azimuth, camT);
          state.targetElevation = lerp(CAM_GEMINI.elevation, CAM_ANTIGRAVITY.elevation, camT);
          state.targetDistance = lerp(CAM_GEMINI.distance, CAM_ANTIGRAVITY.distance, camT);
        }

        if (state.kneadProgress >= 0.985) {
          triggerTransformToAntigravity();
        }
      }
      updateCaptionUI();
    }
  });

  function handlePointerEnd(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);

    if (pointers.size === 0) {
      canvas.classList.remove('is-grabbing');
      mesh.setGrabState(false, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0);
      if (activeDragMode === 'knead') {
        if (totalDragDist > 12) {
          audio.playBounce(Math.min(1, totalDragDist / 180));
        } else {
          // Quick tap / double-tap detection
          const now = performance.now();
          if (now - lastTapTime < 320) {
            if (state.isAntigravity) {
              triggerResetToGemini();
            } else {
              state.autoMorphTarget = 1.0;
              state.manualCamera = false;
              triggerTransformToAntigravity();
            }
            lastTapTime = 0;
          } else {
            lastTapTime = now;
            mesh.applyPopImpulse(1.35, state.material === 'jelly');
            audio.playBounce(0.35);
          }
        }
      }
      activeDragMode = null;
    }
  }

  canvas.addEventListener('pointerup', handlePointerEnd);
  canvas.addEventListener('pointercancel', handlePointerEnd);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Mouse wheel gentle zoom
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.targetDistance = clamp(state.targetDistance + e.deltaY * 0.003, 3.6, 7.6);
  }, { passive: false });

  // ---- Controls Wiring ----
  modeRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      state.mode = radio.value;
      canvas.dataset.mode = state.mode;
      if (state.mode === 'orbit' && state.kneadProgress < 0.85) {
        // When entering 3D inspect mode, smoothly inflate to the 3D canopy so user sees Video 2's geometry
        state.autoMorphTarget = 1.0;
        state.isAntigravity = true;
        state.kneadProgress = 1.0;
        state.targetAzimuth = CAM_OBLIQUE.azimuth;
        state.targetElevation = CAM_OBLIQUE.elevation;
        state.targetDistance = CAM_OBLIQUE.distance;
        setActivePresetRadio('oblique');
      }
      updateCaptionUI();
    });
  });

  matRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      state.material = radio.value;
      state.jellyTarget = radio.value === 'jelly' ? 1.0 : 0.0;
      state.clayTarget = radio.value === 'clay' ? 1.0 : 0.0;
      document.body.classList.toggle('is-clay', radio.value === 'clay');
      mesh.setGrabState(false, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0);
      mesh.applyPopImpulse(1.1, state.material === 'jelly');
    });
  });

  viewRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      state.hasInteracted = true;
      state.manualCamera = false;
      if (radio.value === 'gemini') {
        state.isAntigravity = false;
        state.kneadProgress = 0.0;
        state.targetAzimuth = CAM_GEMINI.azimuth;
        state.targetElevation = CAM_GEMINI.elevation;
        state.targetDistance = CAM_GEMINI.distance;
        mesh.applyPopImpulse(1.8, state.material === 'jelly');
      } else if (radio.value === 'oblique') {
        // Video 2 3/4 canopy view (proving top-down = Gemini, side = Antigravity)
        state.isAntigravity = true;
        state.kneadProgress = 1.0;
        state.manualCamera = true;
        state.targetAzimuth = CAM_OBLIQUE.azimuth;
        state.targetElevation = CAM_OBLIQUE.elevation;
        state.targetDistance = CAM_OBLIQUE.distance;
        mesh.applyPopImpulse(1.6, state.material === 'jelly');
      } else if (radio.value === 'antigravity') {
        state.isAntigravity = true;
        state.kneadProgress = 1.0;
        state.pulse = 0.85;
        state.targetAzimuth = CAM_ANTIGRAVITY.azimuth;
        state.targetElevation = CAM_ANTIGRAVITY.elevation;
        state.targetDistance = CAM_ANTIGRAVITY.distance;
        mesh.applyPopImpulse(2.6, state.material === 'jelly');
        audio.playTransformChime(true);
      }
      updateCaptionUI();
    });
  });

  soundBtn.addEventListener('click', () => {
    const next = !audio.isEnabled();
    audio.setEnabled(next);
    soundBtn.setAttribute('aria-pressed', String(next));
    soundBtn.classList.toggle('is-muted', !next);
    soundBtn.title = next ? '关闭音效' : '开启音效';
  });

  resetBtn.addEventListener('click', () => {
    state.hasInteracted = true;
    if (state.isAntigravity) {
      triggerResetToGemini();
    } else {
      triggerTransformToAntigravity();
    }
  });

  // Keyboard shortcuts for accessibility
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      state.hasInteracted = true;
      if (state.isAntigravity) triggerResetToGemini();
      else triggerTransformToAntigravity();
    } else if (e.key === 'r' || e.key === 'R') {
      triggerResetToGemini();
    }
  });

  // ---- Main Animation Loop ----
  let lastTime = performance.now();

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    state.time += dt;

    // Smooth material & morph transitions
    const smoothK = reducedMotion ? 1.0 : 1.0 - Math.exp(-8.5 * dt);
    const matK = 1.0 - Math.exp(-7.0 * dt);
    state.morph = lerp(state.morph, state.kneadProgress, smoothK);
    state.jelly = lerp(state.jelly, state.jellyTarget, matK);
    state.clay = lerp(state.clay, state.clayTarget, matK);

    // Smooth camera orbit interpolation
    const camK = reducedMotion ? 1.0 : 1.0 - Math.exp(-7.5 * dt);
    state.azimuth = lerpAngle(state.azimuth, state.targetAzimuth, camK);
    state.elevation = lerp(state.elevation, state.targetElevation, camK);
    state.distance = lerp(state.distance, state.targetDistance, camK);

    // Elastic tilt spring-damper matched to active material regime
    const isJelly = state.material === 'jelly';
    const tiltStiff = isJelly ? 68.0 : 148.0;
    const tiltDamp = Math.exp(-(isJelly ? 7.5 : 12.5) * dt);
    const tiltMax = isJelly ? 0.55 : 0.34;
    state.tiltVelX = (state.tiltVelX - state.tiltX * tiltStiff * dt) * tiltDamp;
    state.tiltVelY = (state.tiltVelY - state.tiltY * tiltStiff * dt) * tiltDamp;
    state.tiltVelZ = (state.tiltVelZ - state.tiltZ * tiltStiff * dt) * tiltDamp;
    state.tiltX = clamp(state.tiltX + state.tiltVelX * dt, -tiltMax, tiltMax);
    state.tiltY = clamp(state.tiltY + state.tiltVelY * dt, -tiltMax, tiltMax);
    state.tiltZ = clamp(state.tiltZ + state.tiltVelZ * dt, -tiltMax, tiltMax);

    // Decay shockwave pulse
    if (state.pulse > 0) {
      state.pulse = Math.max(0, state.pulse - dt * 1.15);
    }

    // Step soft-body vertex physics with active material regime
    const rawEnergy = mesh.step(dt, state.morph, state.time, reducedMotion, state.material);
    state.energy = lerp(state.energy, Math.min(1.0, rawEnergy * 3.5), 0.18);

    renderer.render(state);
    requestAnimationFrame(frame);
  }

  updateCaptionUI();
  requestAnimationFrame(frame);
})();
