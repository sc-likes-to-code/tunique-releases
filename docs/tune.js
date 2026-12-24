// The Tunique tune: written for this page and played live by the browser, so it
// can change mood, key and speed while it plays. No sound file is loaded.

// Eight lines of two bars each. `at` is the beat of every syllable, `notes`
// the step of the scale it is sung on, `chords` the chord of each bar.
export const LINES = [
  { text: 'Turn it up, the road is long', at: [0, 1, 2, 3.5, 4, 5, 6], notes: [4, 2, 4, 4, 6, 5, 4], chords: [0, 4] },
  { text: 'No ads between me and my song', at: [0, .5, 1.5, 2.5, 3, 4, 5, 6], notes: [5, 5, 7, 5, 4, 5, 4, 3], chords: [5, 3] },
  { text: "Signal's gone, I'm still in tune", at: [0, 1, 2, 3.5, 4, 5, 6], notes: [4, 2, 4, 4, 6, 7, 8], chords: [0, 4] },
  { text: 'Singing underneath the moon', at: [0, 1, 2, 3, 3.5, 5, 6], notes: [7, 5, 7, 5, 6, 5, 4], chords: [3, 4] },
  { text: 'You play it there, I hear it here', at: [0, .5, 1.5, 2.5, 3, 4, 5, 6], notes: [9, 9, 7, 9, 8, 7, 6, 5], chords: [5, 3] },
  { text: 'The same old chorus, loud and clear', at: [0, .5, 1.5, 2.5, 3, 4, 5, 6], notes: [7, 7, 9, 7, 9, 8, 7, 6], chords: [0, 4] },
  { text: 'Every minute, every line', at: [0, .5, 1.5, 2.5, 4, 4.5, 6], notes: [7, 5, 7, 7, 8, 7, 5], chords: [3, 1] },
  { text: 'All my music, all of it mine', at: [0, 1, 2, 3, 4, 4.5, 5, 6], notes: [6, 6, 8, 6, 9, 9, 8, 7], chords: [4, 0] },
];
// How many syllables each word takes, to light up words as they are sung.
const SYLLABLES = [
  [1, 1, 1, 1, 1, 1, 1], [1, 1, 2, 1, 1, 1, 1], [2, 1, 1, 1, 1, 1], [2, 3, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 2, 1, 1, 1], [2, 2, 2, 1], [1, 1, 2, 1, 1, 1, 1],
];
LINES.forEach((l, i) => {
  let s = 0;
  l.words = l.text.split(' ').map((word, w) => {
    const from = l.at[s];
    s += SYLLABLES[i][w];
    return { word, from };
  });
});
export const BEATS = LINES.length * 8;

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];

// The same tune, five ways to feel it.
export const MOODS = {
  energetic: { bpm: 126, root: 57, scale: MINOR, lead: 'saw', bass: 'eighths', drums: 'house', pad: .5, cut: 2600, wet: .16 },
  happy: { bpm: 112, root: 60, scale: MAJOR, lead: 'mallet', bass: 'bounce', drums: 'claps', pad: .35, cut: 2200, wet: .16 },
  focus: { bpm: 84, root: 62, scale: MAJOR, lead: 'soft', bass: 'long', drums: 'tick', pad: .8, cut: 900, wet: .32, arp: true },
  chill: { bpm: 78, root: 58, scale: MAJOR, lead: 'keys', bass: 'lazy', drums: 'lofi', pad: .8, cut: 1000, wet: .24, swing: .12 },
  melancholy: { bpm: 66, root: 57, scale: MINOR, lead: 'piano', bass: 'long', drums: '', pad: 1, cut: 800, wet: .42 },
};

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export class Tune {
  constructor(context) {
    this.mood = 'melancholy';
    this.key = 0;
    this.speed = 1;
    this.playing = false;
    this._beat = 0;
    this._context = context;
  }

  _open() {
    if (this.ctx) return;
    const c = this.ctx = this._context ?? new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
    this.out = c.createGain();
    this.bus = c.createGain();
    const squeeze = c.createDynamicsCompressor();
    squeeze.threshold.value = -16;
    squeeze.ratio.value = 4;
    this.meter = c.createAnalyser();
    this.meter.fftSize = 256;
    this.meter.smoothingTimeConstant = .72;
    this.levels = new Uint8Array(this.meter.frequencyBinCount);
    // A room, made of fading noise.
    const room = c.createConvolver(), n = Math.floor(c.sampleRate * 1.7), ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < n; i++) {
        low += ((Math.random() * 2 - 1) * (1 - i / n) ** 2.6 - low) * .45;
        d[i] = low;
      }
    }
    room.buffer = ir;
    this.wet = c.createGain();
    this.bus.connect(squeeze);
    this.bus.connect(this.wet).connect(room).connect(squeeze);
    // Never louder than the speaker can take.
    const top = c.createDynamicsCompressor();
    top.threshold.value = -5;
    top.ratio.value = 20;
    top.attack.value = .002;
    top.release.value = .12;
    squeeze.connect(top).connect(this.out).connect(this.meter).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  get bpm() { return MOODS[this.mood].bpm * this.speed; }

  /** Where the tune is, in beats. */
  get beat() {
    if (!this.playing) return this._beat;
    const b = this._from + Math.max(0, this.ctx.currentTime - this._since) * this.bpm / 60;
    return b % BEATS;
  }

  get seconds() { return this.beat * 60 / this.bpm; }
  get length() { return BEATS * 60 / this.bpm; }

  play() {
    this._open();
    this.ctx.resume();
    this.playing = true;
    this._anchor(this._beat);
    this.out.gain.cancelScheduledValues(this.ctx.currentTime);
    this.out.gain.setTargetAtTime(.72, this.ctx.currentTime, .06);
    clearInterval(this._timer);
    this._timer = setInterval(() => this._schedule(), 40);
    this._schedule();
  }

  pause() {
    if (!this.playing) return;
    this._beat = this.beat;
    this.playing = false;
    clearInterval(this._timer);
    this.out.gain.cancelScheduledValues(this.ctx.currentTime);
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, .07);
    clearTimeout(this._sleep);
    this._sleep = setTimeout(() => this.playing || this.ctx.suspend(), 700);
  }

  seek(beat) {
    this._beat = (beat + BEATS) % BEATS;
    if (this.playing) this._anchor(this._beat);
  }

  /** Changes mood, key or speed without losing the place. */
  set(change) {
    const at = this.beat;
    Object.assign(this, change);
    this._beat = at;
    if (this.playing) this._anchor(at);
  }

  _anchor(beat) {
    clearTimeout(this._sleep);
    this._from = beat;
    this._since = this.ctx.currentTime + .05;
    // Steps are half beats; the next one that is not over yet.
    this._step = Math.ceil(beat * 2 - 1e-6);
    this.wet.gain.setTargetAtTime(MOODS[this.mood].wet, this.ctx.currentTime, .1);
  }

  _schedule(ahead = .16) {
    const until = this.ctx.currentTime + ahead;
    for (;;) {
      const half = 30 / this.bpm;
      const t = this._since + (this._step / 2 - this._from) * 60 / this.bpm;
      if (t > until) break;
      if (t >= this.ctx.currentTime - .02) this._playStep(this._step % (BEATS * 2), Math.max(t, this.ctx.currentTime), half);
      this._step++;
    }
  }

  _note(degree, octave = 0) {
    const { scale, root } = MOODS[this.mood];
    return root + this.key + scale[((degree % 7) + 7) % 7] + 12 * (Math.floor(degree / 7) + octave);
  }

  _playStep(step, t0, half) {
    const m = MOODS[this.mood];
    const beat = step / 2, line = LINES[Math.floor(beat / 8)], inLine = beat % 8, bar = Math.floor(inLine / 4), inBar = inLine % 4;
    const t = t0 + (step % 2 ? (m.swing ?? 0) * half * 2 : 0);
    const chord = line.chords[bar];
    const up = m.root < 59 ? 1 : 0;

    // What the words are sung on.
    const i = line.at.indexOf(inLine);
    if (i >= 0) this._lead(m.lead, hz(this._note(line.notes[i], up)), t, ((line.at[i + 1] ?? 8) - inLine) * half * 2);

    if (inBar === 0) this._pad([0, 2, 4, 6].map((n) => hz(this._note(chord + n, 0))), t, half * 8, m);

    const low = hz(this._note(chord, -2 + (m.root < 60 ? 1 : 0) - (chord > 3 ? 1 : 0)));
    const deep = low < 80 ? low * 2 : low;
    if (m.bass === 'eighths' && step % 2) this._bass(deep, t, half * .8, .24);
    if (m.bass === 'bounce' && [0, 1.5, 2, 3.5].includes(inBar)) this._bass(deep * (inBar === 3.5 ? 1.5 : 1), t, half * .8, .28);
    if (m.bass === 'long' && inBar === 0) this._bass(deep, t, half * 7.4, .2);
    if (m.bass === 'lazy' && [0, 2.5].includes(inBar)) this._bass(deep, t, half * (inBar ? 2.4 : 4), .28);

    if (m.arp) this._lead('drop', hz(this._note(chord + [0, 4, 2, 4, 7, 4, 2, 4][inBar * 2], 1)), t, half);

    if (m.drums === 'house') {
      if (step % 2 === 0) this._kick(t, .5);
      else this._hiss(t, .05, 7500, .2);
      if (inBar === 1 || inBar === 3) this._hiss(t, .16, 1700, .32, 'bandpass');
    } else if (m.drums === 'claps') {
      if (inBar === 0 || inBar === 2) this._kick(t, .4);
      if (inBar === 1 || inBar === 3) { this._hiss(t, .12, 1500, .4, 'bandpass'); this._hiss(t + .012, .1, 1900, .25, 'bandpass'); }
      this._hiss(t, .03, 8000, step % 2 ? .12 : .06);
    } else if (m.drums === 'lofi') {
      if (inBar === 0 || inBar === 2.5) this._kick(t, .42);
      if (inBar === 1 || inBar === 3) this._hiss(t, .14, 1200, .22, 'bandpass');
      this._hiss(t, .025, 6500, step % 2 ? .05 : .09);
    } else if (m.drums === 'tick' && step % 2 === 0) this._hiss(t, .015, 5200, inBar ? .05 : .09);
  }

  _voice(type, f, t, peak, attack, fade, to, detune = 0) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, fade);
    o.connect(g).connect(to ?? this.bus);
    o.start(t);
    o.stop(t + attack + fade * 6);
    return o;
  }

  _filter(type, f, q = .7) {
    const n = this.ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(this.bus);
    return n;
  }

  _lead(kind, f, t, long) {
    if (kind === 'saw') {
      const lp = this._filter('lowpass', 900, 3);
      lp.frequency.setValueAtTime(3400, t);
      lp.frequency.setTargetAtTime(1100, t, .12);
      this._voice('sawtooth', f, t, .2, .006, Math.min(.22, long * .5), lp, -6);
      this._voice('sawtooth', f, t, .2, .006, Math.min(.22, long * .5), lp, 7);
    } else if (kind === 'mallet') {
      this._voice('sine', f, t, .5, .003, .17);
      this._voice('sine', f * 4, t, .1, .002, .04);
      this._voice('triangle', f * 2, t, .06, .002, .09);
    } else if (kind === 'soft') {
      this._voice('sine', f, t, .34, .05, long * .4);
      this._voice('triangle', f, t, .07, .08, long * .35);
    } else if (kind === 'keys') {
      // A sine that shakes another: an electric piano.
      const mod = this.ctx.createOscillator(), depth = this.ctx.createGain();
      mod.frequency.value = f * 2;
      depth.gain.setValueAtTime(f * 1.5, t);
      depth.gain.setTargetAtTime(f * .15, t, .18);
      const o = this._voice('sine', f, t, .42, .006, Math.min(.5, long * .5));
      mod.connect(depth).connect(o.frequency);
      mod.start(t);
      mod.stop(t + 3);
    } else if (kind === 'piano') {
      const lp = this._filter('lowpass', 2600);
      [[1, .3, .75], [2, .1, .45], [3, .05, .28], [4.01, .02, .16]].forEach(([k, v, d]) => this._voice('sine', f * k, t, v, .005, d, lp));
      this._voice('triangle', f, t, .07, .004, .5, lp, 4);
    } else {
      this._voice('sine', f, t, .1, .004, .16);
    }
  }

  _pad(tones, t, long, m) {
    const lp = this._filter('lowpass', m.cut);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.05 * m.pad, t + long * .25);
    g.gain.setValueAtTime(.05 * m.pad, t + long * .75);
    g.gain.linearRampToValueAtTime(0, t + long * 1.15);
    g.connect(lp);
    for (const [i, f] of tones.entries()) {
      for (const cents of i % 2 ? [5] : [-6, 6]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = cents;
        o.connect(g);
        o.start(t);
        o.stop(t + long * 1.2);
      }
    }
  }

  _bass(f, t, long, v) {
    this._voice('triangle', f, t, v, .012, long * .45);
    this._voice('sine', f, t, v * .5, .01, long * .45);
  }

  _kick(t, v) {
    const o = this._voice('sine', 130, t, v, .002, .085);
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(46, t + .09);
  }

  _hiss(t, long, f, v, type = 'highpass') {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.noise;
    g.gain.setValueAtTime(v, t);
    g.gain.setTargetAtTime(0, t, long * .4);
    s.connect(g).connect(this._filter(type, f, type === 'bandpass' ? .9 : .7));
    s.start(t, Math.random() * .5);
    s.stop(t + long * 3);
  }

  /** The sound right now in `count` bands, from 0 to 1. */
  bands(count) {
    const out = new Array(count).fill(0);
    if (!this.meter || !this.playing) return out;
    this.meter.getByteFrequencyData(this.levels);
    for (let i = 0; i < count; i++) {
      const a = Math.floor(2 ** (i / count * 6.2)), b = Math.max(a + 1, Math.floor(2 ** ((i + 1) / count * 6.2)));
      let top = 0;
      for (let k = a; k < b; k++) top = Math.max(top, this.levels[k] / 255);
      out[i] = top;
    }
    return out;
  }
}
