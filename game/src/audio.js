// Synthesised sound: a puttering radial engine, slipstream wind, ring chimes
// and landing thumps, all WebAudio — no audio files, no network.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 620;
    this.oscA = ctx.createOscillator();
    this.oscA.type = "sawtooth";
    this.oscB = ctx.createOscillator();
    this.oscB.type = "square";
    const gB = ctx.createGain();
    gB.gain.value = 0.4;
    this.oscA.connect(lp);
    this.oscB.connect(gB).connect(lp);
    lp.connect(this.engineGain).connect(this.master);
    this.oscA.start();
    this.oscB.start();

    // Wind: looped filtered noise, level follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 2.4;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 900;
    bp.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(bp).connect(this.windGain).connect(this.master);
    src.start();
  }

  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + throttle * 74 + speed * 0.14;
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm * 1.503, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.055 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.16, speed * 0.0016) : 0, t, 0.2);
  }

  tone(freq, dur, type = "sine", vol = 0.16, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  ring(combo) {
    const base = 659.25 * Math.pow(1.0595, Math.min(combo, 8));
    this.tone(base, 0.55, "sine", 0.18);
    this.tone(base * 1.5, 0.7, "sine", 0.12, 0.07);
    this.tone(base * 2, 0.9, "triangle", 0.08, 0.14);
  }

  thump(hard) {
    this.tone(hard ? 58 : 74, 0.32, "sine", hard ? 0.4 : 0.24);
    this.tone(132, 0.16, "triangle", 0.1, 0.02);
  }

  stallWarn() {
    this.tone(880, 0.11, "square", 0.045);
    this.tone(880, 0.11, "square", 0.045, 0.16);
  }

  fanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, 0.8, "triangle", 0.15, i * 0.13));
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }
}
