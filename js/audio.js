/**
 * Pure Web Audio API synthesized tactile jelly/silicone sound effects
 * Zero external audio assets; activates gracefully on first user gesture.
 */
(function (global) {
  'use strict';

  function createAudioEngine() {
    let ctx = null;
    let enabled = true;
    let noiseBuf = null;
    let lastSquishTime = 0;

    function ensureContext() {
      if (!enabled) return null;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
        // Create short soft pink-ish noise buffer for gummy friction foley
        const sr = ctx.sampleRate;
        const len = Math.floor(sr * 0.4);
        noiseBuf = ctx.createBuffer(1, len, sr);
        const data = noiseBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2) * 0.6;
        }
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function playSquish(intensity, morphProgress) {
      const c = ensureContext();
      if (!c) return;
      const now = c.currentTime;
      if (now - lastSquishTime < 0.065) return;
      lastSquishTime = now;

      const clamped = Math.min(1, Math.max(0.08, intensity));

      // Soft low-mid rubbery pitch bend
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      const baseFreq = 115 + morphProgress * 65 + clamped * 55;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.38, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, now + 0.13);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055 * clamped, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.15);

      // Subtle filtered gummy rub texture
      if (noiseBuf) {
        const src = c.createBufferSource();
        src.buffer = noiseBuf;
        const filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(420 + clamped * 480 + morphProgress * 220, now);
        filter.Q.setValueAtTime(3.2, now);

        const nGain = c.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.028 * clamped, now + 0.02);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(c.destination);
        src.start(now);
        src.stop(now + 0.1);
      }
    }

    function playBounce(strength) {
      const c = ensureContext();
      if (!c) return;
      const now = c.currentTime;
      const s = Math.min(1, Math.max(0.15, strength));

      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165 + s * 40, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.22);

      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(480, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.075 * s, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    function playTransformChime(toAntigravity) {
      const c = ensureContext();
      if (!c) return;
      const now = c.currentTime;
      const notes = toAntigravity
        ? [523.25, 659.25, 783.99, 1046.5] // Ascending Cmaj7 shimmer
        : [783.99, 659.25, 523.25];        // Gentle descending settle

      notes.forEach((freq, idx) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.055;
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.045, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);

        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(t);
        osc.stop(t + 0.68);
      });
    }

    function setEnabled(val) {
      enabled = !!val;
    }

    function isEnabled() {
      return enabled;
    }

    return { playSquish, playBounce, playTransformChime, setEnabled, isEnabled };
  }

  global.MorphAudio = { createAudioEngine };
})(window);
