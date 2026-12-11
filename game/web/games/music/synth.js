// Tiny Web Audio synth for the music game: instrument timbres + drum kit. window.synth.
(function () {
  let ctx = null,
    master = null;
  function ac() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
      master = ctx.createDynamicsCompressor();
      master.threshold.value = -14;
      master.ratio.value = 4;
      const g = ctx.createGain();
      g.gain.value = 0.9;
      master.connect(g).connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  window.addEventListener("pointerdown", () => ac(), { capture: true });

  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function osc(type, f, t, dur, peak, a, out, detune) {
    const c = ctx,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.value = detune;
    env(g, t, a || 0.01, peak, dur);
    o.connect(g).connect(out || master);
    o.start(t);
    o.stop(t + (a || 0.01) + dur + 0.05);
    return o;
  }
  function noise(t, dur, peak, filterType, freq, q) {
    const c = ctx,
      len = Math.ceil(c.sampleRate * (dur + 0.05)),
      buf = c.createBuffer(1, len, c.sampleRate),
      d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = buf;
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q || 1;
    env(g, t, 0.003, peak, dur);
    s.connect(f).connect(g).connect(master);
    s.start(t);
    s.stop(t + dur + 0.05);
  }
  function lowpass(freq, t, to, dur) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    f.connect(master);
    return f;
  }

  // Instruments: note(freq, when=0, vol=1)
  const INST = {
    piano(f, t, v) {
      osc("triangle", f, t, 1.1, 0.32 * v, 0.005);
      osc("sine", f * 2, t, 0.6, 0.08 * v, 0.005);
      osc("sine", f * 3, t, 0.3, 0.03 * v, 0.005);
    },
    xylophone(f, t, v) {
      osc("sine", f * 2, t, 0.45, 0.35 * v, 0.002);
      osc("sine", f * 8, t, 0.08, 0.06 * v, 0.002);
    },
    guitar(f, t, v) {
      const lp = lowpass(3200, t, 500, 0.8);
      osc("sawtooth", f, t, 1.0, 0.2 * v, 0.004, lp);
      osc("triangle", f * 2, t, 0.5, 0.06 * v, 0.004, lp);
    },
    flute(f, t, v) {
      const o = osc("sine", f * 2, t, 0.7, 0.26 * v, 0.07);
      const lfo = ctx.createOscillator(),
        lg = ctx.createGain();
      lfo.frequency.value = 5.5;
      lg.gain.value = 6;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + 0.9);
      noise(t, 0.12, 0.03 * v, "bandpass", f * 4, 2);
    },
    bells(f, t, v) {
      osc("sine", f * 2, t, 1.8, 0.22 * v, 0.002);
      osc("sine", f * 5.4, t, 0.9, 0.07 * v, 0.002);
      osc("sine", f * 8.9, t, 0.4, 0.03 * v, 0.002);
    },
    trumpet(f, t, v) {
      const lp = lowpass(900, t, 2600, 0.08);
      osc("sawtooth", f, t, 0.55, 0.22 * v, 0.04, lp);
      osc("square", f, t, 0.5, 0.05 * v, 0.05, lp, 6);
    },
    violin(f, t, v) {
      const lp = lowpass(2600, t);
      const o = osc("sawtooth", f, t, 0.9, 0.17 * v, 0.12, lp);
      const lfo = ctx.createOscillator(),
        lg = ctx.createGain();
      lfo.frequency.value = 6;
      lg.gain.value = 5;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + 1.2);
    },
    harmonica(f, t, v) {
      const lp = lowpass(1800, t);
      osc("square", f, t, 0.6, 0.12 * v, 0.05, lp);
      osc("square", f * 1.003, t, 0.6, 0.08 * v, 0.05, lp);
    },
  };
  const DRUM = {
    kick(t, v) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
      env(g, t, 0.003, 0.9 * v, 0.28);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.35);
    },
    snare(t, v) {
      noise(t, 0.16, 0.35 * v, "highpass", 1500);
      osc("triangle", 190, t, 0.1, 0.25 * v, 0.002);
    },
    hat(t, v) {
      noise(t, 0.05, 0.12 * v, "highpass", 7000);
    },
    tambourine(t, v) {
      noise(t, 0.22, 0.25 * v, "bandpass", 8000, 3);
      noise(t + 0.06, 0.15, 0.15 * v, "bandpass", 9000, 3);
    },
    maracas(t, v) {
      noise(t, 0.09, 0.3 * v, "highpass", 5000);
      noise(t + 0.12, 0.07, 0.2 * v, "highpass", 5000);
    },
    tom(t, v) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(110, t + 0.25);
      env(g, t, 0.003, 0.6 * v, 0.35);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.4);
    },
  };

  window.synth = {
    get ctx() {
      return ac();
    },
    now: () => (ac() ? ctx.currentTime : 0),
    note(inst, f, when, vol) {
      if (!ac()) return;
      (INST[inst] || INST.piano)(
        f,
        when || ctx.currentTime,
        vol == null ? 1 : vol,
      );
    },
    drum(name, when, vol) {
      if (!ac()) return;
      DRUM[name](when || ctx.currentTime, vol == null ? 1 : vol);
    },
    pad(freqs, when, dur, vol) {
      if (!ac()) return;
      const t = when || ctx.currentTime;
      const lp = lowpass(900, t);
      freqs.forEach((f) => {
        const o = ctx.createOscillator(),
          g = ctx.createGain();
        o.type = "triangle";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05 * (vol || 1), t + 0.3);
        g.gain.setValueAtTime(0.05 * (vol || 1), t + dur - 0.3);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(lp);
        o.start(t);
        o.stop(t + dur + 0.05);
      });
    },
    INST: Object.keys(INST),
  };
})();
