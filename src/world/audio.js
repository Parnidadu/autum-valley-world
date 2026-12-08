// Procedural Web Audio API Autumn Nature Ambience
// Synthesizes babbling mountain river, dynamic autumn breeze through leaves, and distant birds

export function createNatureAudio() {
  let ctx = null;
  let masterGain = null;
  let natureBus = null;
  let matrixBus = null;
  let windFilter = null;
  let windGain = null;
  let riverGain = null;
  let enabled = false;
  let birdTimer = null;
  let currentMatrixMix = 0;

  function createNoiseBuffer(audioCtx, seconds = 3) {
    const length = audioCtx.sampleRate * seconds;
    const buffer = audioCtx.createBuffer(2, length, audioCtx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      // Pink-ish warm filtered noise
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  function scheduleBirdChirp() {
    if (!enabled || !ctx) return;
    const delay = 4500 + Math.random() * 9000;
    birdTimer = setTimeout(() => {
      if (!enabled || !ctx) return;
      playDistantBird();
      scheduleBirdChirp();
    }, delay);
  }

  function playDistantBird() {
    const now = ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 2);
    const baseFreq = 2100 + Math.random() * 1100;

    for (let n = 0; n < notes; n++) {
      const t0 = now + n * (0.14 + Math.random() * 0.08);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * (0.94 + Math.random() * 0.12), t0);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * (1.12 + Math.random() * 0.16), t0 + 0.06);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, t0 + 0.14);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.018, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);

      panner.pan.value = (Math.random() * 2 - 1) * 0.8;

      osc.connect(gain);
      gain.connect(panner);
      panner.connect(natureBus);

      osc.start(t0);
      osc.stop(t0 + 0.18);
    }
  }

  function init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);

    natureBus = ctx.createGain();
    natureBus.gain.value = 1.0 - currentMatrixMix * 0.85;
    natureBus.connect(masterGain);

    matrixBus = ctx.createGain();
    matrixBus.gain.value = currentMatrixMix;
    matrixBus.connect(masterGain);

    // 3. Matrix Simulation Construct Ambient Drone (deep detuned sub-synth + telemetry hum)
    const droneOsc1 = ctx.createOscillator();
    droneOsc1.type = 'sawtooth';
    droneOsc1.frequency.value = 55.0; // Deep A1
    const droneOsc2 = ctx.createOscillator();
    droneOsc2.type = 'triangle';
    droneOsc2.frequency.value = 82.41; // E2 fifth harmonic
    const droneOsc3 = ctx.createOscillator();
    droneOsc3.type = 'sine';
    droneOsc3.frequency.value = 110.35; // Slight eerie detune

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 260;
    droneFilter.Q.value = 3.5;

    const droneLfo = ctx.createOscillator();
    droneLfo.frequency.value = 0.14;
    const droneLfoGain = ctx.createGain();
    droneLfoGain.gain.value = 95;
    droneLfo.connect(droneLfoGain);
    droneLfoGain.connect(droneFilter.frequency);

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.18;

    droneOsc1.connect(droneFilter);
    droneOsc2.connect(droneFilter);
    droneOsc3.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(matrixBus);

    droneOsc1.start();
    droneOsc2.start();
    droneOsc3.start();
    droneLfo.start();

    const noiseBuf = createNoiseBuffer(ctx, 4);

    // 1. Mountain River Stream (dual bandpass layered rush + gentle babble LFO)
    const riverSrc = ctx.createBufferSource();
    riverSrc.buffer = noiseBuf;
    riverSrc.loop = true;

    const riverLow = ctx.createBiquadFilter();
    riverLow.type = 'bandpass';
    riverLow.frequency.value = 520;
    riverLow.Q.value = 0.7;

    const riverHigh = ctx.createBiquadFilter();
    riverHigh.type = 'highpass';
    riverHigh.frequency.value = 1400;

    const riverHighGain = ctx.createGain();
    riverHighGain.gain.value = 0.22;

    // Gentle babble modulation
    const babbleLfo = ctx.createOscillator();
    babbleLfo.frequency.value = 0.35;
    const babbleDepth = ctx.createGain();
    babbleDepth.gain.value = 110;
    babbleLfo.connect(babbleDepth);
    babbleDepth.connect(riverLow.frequency);
    babbleLfo.start();

    riverGain = ctx.createGain();
    riverGain.gain.value = 0.48;

    riverSrc.connect(riverLow);
    riverLow.connect(riverGain);
    riverSrc.connect(riverHigh);
    riverHigh.connect(riverHighGain);
    riverHighGain.connect(riverGain);
    riverGain.connect(natureBus);
    riverSrc.start();

    // 2. Autumn Breeze Rustling Through Canopy
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.4;

    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.13;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 140;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    windLfo.start();

    windGain = ctx.createGain();
    windGain.gain.value = 0.32;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(natureBus);
    windSrc.start();
  }

  return {
    toggle() {
      if (!ctx) init();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      enabled = !enabled;
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(enabled ? 0.55 : 0.0001, now + 0.6);

      if (enabled) {
        scheduleBirdChirp();
      } else if (birdTimer) {
        clearTimeout(birdTimer);
        birdTimer = null;
      }
      return enabled;
    },
    setWind(wind01) {
      if (!ctx || !windGain || !windFilter) return;
      const now = ctx.currentTime;
      windGain.gain.setTargetAtTime(0.1 + wind01 * 0.52, now, 0.2);
      windFilter.frequency.setTargetAtTime(220 + wind01 * 480, now, 0.25);
    },
    setRiverProximity(distToRiver) {
      if (!ctx || !riverGain) return;
      const proximity = Math.max(0.18, Math.min(1.0, 1.0 - (distToRiver - 8) / 55));
      riverGain.gain.setTargetAtTime(0.58 * proximity, ctx.currentTime, 0.25);
    },
    setMatrixMix(m) {
      currentMatrixMix = Math.max(0, Math.min(1, m));
      if (!ctx || !natureBus || !matrixBus) return;
      const now = ctx.currentTime;
      natureBus.gain.setTargetAtTime(1.0 - currentMatrixMix * 0.85, now, 0.25);
      matrixBus.gain.setTargetAtTime(currentMatrixMix * 0.9, now, 0.25);
    },
    playRealityGlitch(enteringMatrix = true) {
      if (!ctx) init();
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;

      // Deep cinematic sub-bass breach pulse
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(enteringMatrix ? 145 : 52, now);
      sub.frequency.exponentialRampToValueAtTime(enteringMatrix ? 36 : 132, now + 0.95);
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.26, now + 0.06);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 1.15);

      // Digital telemetry shimmer burst
      for (let i = 0; i < 6; i++) {
        const t = now + i * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        const freq = enteringMatrix
          ? 380 + i * 190 + Math.random() * 140
          : 1200 - i * 150;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.032, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.06);
      }
    }
  };
}
