/**
 * Procedural Web Audio synthesizer for warm wooden chess sounds
 * (piece thud, capture clack, castle double-tap, check chime, victory fanfare).
 */
(function (global) {
  'use strict';

  let ctx = null;
  let enabled = true;

  function getCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function woodTap(freq = 220, duration = 0.09, gainLevel = 0.24, delay = 0) {
    const ac = getCtx();
    if (!ac) return;
    const now = ac.currentTime + delay;

    // Warm hollow wood body resonance
    const osc = ac.createOscillator();
    const oscGain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + duration);
    oscGain.gain.setValueAtTime(gainLevel, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(oscGain);
    oscGain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    // Crisp transient click
    const bufferSize = Math.floor(ac.sampleRate * 0.025);
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 5.2, now);
    filter.Q.setValueAtTime(1.8, now);
    const nGain = ac.createGain();
    nGain.gain.setValueAtTime(gainLevel * 0.9, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ac.destination);
    noise.start(now);
  }

  function chime(notes, gainLevel = 0.12) {
    const ac = getCtx();
    if (!ac) return;
    const now = ac.currentTime;
    notes.forEach((n) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(gainLevel, now + n.t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    });
  }

  const SoundFX = {
    isEnabled: () => enabled,
    setEnabled(val) {
      enabled = Boolean(val);
    },
    unlock() {
      getCtx();
    },
    move() {
      woodTap(210, 0.085, 0.26, 0);
    },
    capture() {
      woodTap(310, 0.06, 0.25, 0);
      woodTap(165, 0.11, 0.34, 0.038);
    },
    castle() {
      woodTap(205, 0.075, 0.22, 0);
      woodTap(250, 0.085, 0.24, 0.11);
    },
    check() {
      woodTap(240, 0.08, 0.22, 0);
      chime([
        { f: 587.33, t: 0.02, d: 0.18 },
        { f: 783.99, t: 0.11, d: 0.26 }
      ], 0.11);
    },
    win() {
      chime([
        { f: 523.25, t: 0.0, d: 0.24 },
        { f: 659.25, t: 0.11, d: 0.24 },
        { f: 783.99, t: 0.22, d: 0.32 },
        { f: 1046.5, t: 0.35, d: 0.55 }
      ], 0.12);
    },
    lose() {
      chime([
        { f: 392.0, t: 0.0, d: 0.25 },
        { f: 349.23, t: 0.16, d: 0.28 },
        { f: 311.13, t: 0.34, d: 0.5 }
      ], 0.11);
    },
    click() {
      woodTap(420, 0.04, 0.08, 0);
    },
    start() {
      woodTap(190, 0.07, 0.18, 0);
      chime([
        { f: 440, t: 0.05, d: 0.18 },
        { f: 554.37, t: 0.14, d: 0.25 }
      ], 0.09);
    },
    illegal() {
      woodTap(115, 0.09, 0.22, 0);
    },
    coin() {
      chime([
        { f: 987.77, t: 0.0, d: 0.12 },
        { f: 1318.51, t: 0.08, d: 0.24 }
      ], 0.1);
    }
  };

  global.SoundFX = SoundFX;
})(window);
