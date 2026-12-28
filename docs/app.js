import { Tune, LINES, BEATS } from './tune.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const tune = new Tune();

const MOODS = [
  { id: 'chill', name: 'Chill', c: '#7fa8ff', title: 'Amber Skies' },
  { id: 'energetic', name: 'Energetic', c: '#ff6f61', title: 'Neon Laundry' },
  { id: 'happy', name: 'Happy', c: '#ffcf5c', title: 'Paper Suns' },
  { id: 'focus', name: 'Focus', c: '#4fd1a5', title: 'Fern' },
  { id: 'melancholy', name: 'Melancholy', c: '#b794f6', title: 'Salt and Static' },
];
const SCREENS = [
  ['home', 'Home. Your most played songs and the right mix for the time of day.'],
  ['now-playing', 'The player takes the colours of the cover, and the cover leans with your phone.'],
  ['lyrics', 'Lyrics inside the player. Tap a line to jump there.'],
  ['wrapped', 'Wrapped. Your year as a story, played with your own songs.'],
  ['friends', 'Friends. A ring glows around whoever is listening right now.'],
  ['blend', 'Blend. One playlist from what you and a friend both love.'],
  ['stats', 'Stats. Your hours, your top songs and your whole year.'],
  ['medals', 'Goals. Real medals for real listening, and you can turn them over.'],
  ['search', 'Search. Even a line you remember from the lyrics is enough.'],
  ['studio', 'Studio. Change the key, slow it down, loop the hard part.'],
];

// ---------------------------------------------------------------- one loop for everything that moves
const movers = [];
let running = false, last = 0;
function wake() {
  if (running || document.hidden) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(frame);
}
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  let busy = tune.playing;
  for (const m of movers) busy = m(dt, now / 1000) || busy;
  running = busy && !document.hidden;
  if (running) requestAnimationFrame(frame);
}
/** Whether an element is on screen. */
function seen(el, margin = '0px') {
  const s = { on: false };
  new IntersectionObserver(([e]) => { s.on = e.isIntersecting; if (s.on) wake(); }, { rootMargin: margin }).observe(el);
  return s;
}
function surface(canvas) {
  const g = canvas.getContext('2d');
  const fit = () => {
    const k = Math.min(devicePixelRatio || 1, 2), r = canvas.getBoundingClientRect();
    if (r.width) { canvas.width = Math.round(r.width * k); canvas.height = Math.round(r.height * k); }
    canvas._k = k;
  };
  new ResizeObserver(() => { fit(); canvas._drawn = false; wake(); }).observe(canvas);
  fit();
  return g;
}

// ---------------------------------------------------------------- a crate of covers or screens
class Crate {
  constructor(el, items, { step, turn, onPick }) {
    Object.assign(this, { el, items, step, turn, onPick, at: 0, to: 0, speed: 0, index: 0, lean: [0, 0], leanTo: [0, 0] });
    this.width = () => items[0].offsetWidth || 300;
    this.seen = seen(el, '100px');
    movers.push((dt) => this.move(dt));
    this.place();
    new ResizeObserver(() => this.place()).observe(el);
    let start = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      start = { x: e.clientX, y: e.clientY, at: this.at, t: performance.now(), v: 0, last: e.clientX, id: e.pointerId, moved: false };
    });
    el.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      if (!start.moved && Math.abs(dx) < 6) return;
      if (!start.moved) { start.moved = true; el.setPointerCapture(e.pointerId); }
      const now = performance.now();
      start.v = .6 * start.v + .4 * ((e.clientX - start.last) / Math.max(1, now - start.t));
      start.t = now;
      start.last = e.clientX;
      this.held = true;
      this.at = start.at - dx / (this.width() * this.step);
      this.place();
    });
    const end = (e) => {
      if (!start || e.pointerId !== start.id) return;
      const s = start;
      start = null;
      this.held = false;
      if (s.moved) {
        const by = e.type === 'pointercancel' ? 0 : clamp(-s.v * 260 / this.width(), -1, 1);
        this.go(Math.round(this.at + by * .7));
      } else if (e.type === 'pointerup') {
        const r = el.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / this.width();
        if (Math.abs(x) > .52) this.go(this.index + Math.sign(x));
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); this.go(this.index + (e.key === 'ArrowRight' ? 1 : -1)); }
    });
  }

  go(i, quiet) {
    this.to = i;
    const n = this.items.length, index = ((i % n) + n) % n;
    const changed = index !== this.pick;
    this.index = i;
    this.pick = index;
    if (calm.matches) { this.at = i; this.place(); }
    if (changed && !quiet) this.onPick(index);
    wake();
  }

  move(dt) {
    if (this.held) return false;
    const [lx, ly] = this.lean, [tx, ty] = this.leanTo, k = 1 - Math.exp(-9 * dt);
    this.lean = [lx + (tx - lx) * k, ly + (ty - ly) * k];
    const leaning = Math.abs(tx - lx) + Math.abs(ty - ly) > .004;
    const far = this.to - this.at;
    const still = Math.abs(far) < .0006 && Math.abs(this.speed) < .004;
    if (still && !leaning) { if (this.at !== this.to) { this.at = this.to; this.speed = 0; this.place(); } return false; }
    // A spring that settles with one small overshoot.
    this.speed += (far * 170 - this.speed * 19) * dt;
    this.at += this.speed * dt;
    this.place();
    return true;
  }

  place() {
    const n = this.items.length, w = this.width();
    this.items.forEach((el, i) => {
      let d = i - this.at;
      d -= Math.round(d / n) * n;
      const a = Math.abs(d), near = clamp(d, -1, 1);
      el.style.visibility = a > Math.min(2.4, n / 2 - .1) ? 'hidden' : '';
      el.style.zIndex = 10 - Math.round(a * 2);
      const x = (near * this.step + (d - near) * .42) * w, mid = 1 - Math.min(1, a);
      el.style.transform = `translate3d(${x}px,0,${-a * w * .22}px) rotateY(${-near * this.turn + this.lean[0] * 13 * mid}deg) rotateX(${-this.lean[1] * 11 * mid}deg)`;
      const tilt = Math.hypot(...this.lean) * mid;
      el.style.setProperty('--shine', Math.min(1, tilt).toFixed(2));
      el.style.setProperty('--at', `${50 - this.lean[0] * 50}%`);
      el.style.filter = a > .05 ? `brightness(${(1 - Math.min(a, 2) * .24).toFixed(2)})` : '';
    });
  }
}

// ---------------------------------------------------------------- the player
const covers = MOODS.map((m) => {
  const f = document.createElement('figure');
  f.innerHTML = `<img src="img/${m.id}.webp" alt="" draggable="false">`;
  $('#covers').append(f);
  return f;
});
let mood = 0;
const crate = new Crate($('#covers'), covers, { step: .92, turn: 52, onPick: (i) => setMood(i, true) });

function setMood(i, fromCrate) {
  mood = i;
  const m = MOODS[i];
  document.body.dataset.mood = m.id;
  tune.set({ mood: m.id });
  $('#mood-name').textContent = $('#mini-title').textContent = m.name;
  $('#mini-cover').src = `img/${m.id}.webp`;
  $('#like').setAttribute('aria-pressed', liked.has(i));
  $$('.tile').forEach((t, k) => t.setAttribute('aria-pressed', k === i));
  if (!fromCrate) {
    // The shortest way round.
    const n = MOODS.length, now = ((crate.index % n) + n) % n;
    let d = i - now;
    d -= Math.round(d / n) * n;
    crate.go(crate.index + d, true);
  }
  requestAnimationFrame(() => {
    $('meta[name=theme-color]').content = { chill: '#3f1d55', energetic: '#261a57', happy: '#64290f', focus: '#194822', melancholy: '#0f4a5f' }[m.id];
  });
  showTime();
}

const liked = new Set();
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function showTime() {
  $('#time').textContent = fmt(tune.seconds);
  $('#length').textContent = fmt(tune.length);
}

function setPlaying(on) {
  try { on ? tune.play() : tune.pause(); } catch (e) { console.warn(e); return; }
  document.body.classList.toggle('playing', tune.playing);
  $$('[data-play]').forEach((b) => b.setAttribute('aria-label', tune.playing ? 'Pause' : 'Play'));
  if (on) askTilt();
  wake();
}
$$('[data-play]').forEach((b) => b.addEventListener('click', () => setPlaying(!tune.playing)));
$('#prev').onclick = () => crate.go(crate.index - 1);
$('#next').onclick = () => crate.go(crate.index + 1);
$('#seek').addEventListener('input', (e) => { tune.seek(+e.target.value % BEATS); line = -2; wake(); follow(); });
document.addEventListener('visibilitychange', () => (document.hidden ? setPlaying(false) : wake()));

// The cover leans with the mouse, or with the phone.
$('.player').addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || calm.matches) return;
  const r = $('#covers').getBoundingClientRect(), s = crate.width();
  crate.leanTo = [clamp((e.clientX - r.left - r.width / 2) / s * 1.6, -1, 1), clamp((e.clientY - r.top - r.height / 2) / s * 1.6, -1, 1)];
  wake();
});
$('.player').addEventListener('pointerleave', () => { crate.leanTo = [0, 0]; wake(); });
let tilting = false, level = null;
function askTilt() {
  if (tilting || calm.matches || !matchMedia('(pointer: coarse)').matches) return;
  tilting = true;
  addEventListener('deviceorientation', (e) => {
    if (e.gamma == null || !crate.seen.on) return;
    level = level ? [level[0] + (e.gamma - level[0]) * .01, level[1] + (e.beta - level[1]) * .01] : [e.gamma, e.beta];
    crate.leanTo = [clamp((e.gamma - level[0]) / 26, -1, 1), clamp((e.beta - level[1]) / 26, -1, 1)];
    wake();
  });
}

// The heart throws out the bars of the logo.
{
  const b = $('#like'), c = b.querySelector('canvas'), g = c.getContext('2d');
  let t = 1;
  b.onclick = () => {
    liked.has(mood) ? liked.delete(mood) : liked.add(mood);
    b.setAttribute('aria-pressed', liked.has(mood));
    if (liked.has(mood) && !calm.matches) { t = 0; wake(); }
  };
  movers.push((dt) => {
    if (t >= 1) return false;
    t = Math.min(1, t + dt / .5);
    g.clearRect(0, 0, 132, 132);
    if (t < 1) {
      g.strokeStyle = `rgba(255,176,32,${1 - t})`;
      g.lineWidth = 5;
      g.lineCap = 'round';
      const o = 1 - (1 - t) ** 3;
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a), r = 34 + 22 * o * o, R = 36 + (i % 2 ? 18 : 27) * o;
        g.beginPath();
        g.moveTo(66 + x * r, 66 + y * r);
        g.lineTo(66 + x * R, 66 + y * R);
        g.stroke();
      }
    }
    return true;
  });
}

// ---------------------------------------------------------------- the logo and the headline move with the sound
const h1 = $('h1');
let count = 0;
for (const s of h1.children) {
  s.innerHTML = [...s.textContent].map((c) => (c === ' ' ? ' ' : `<i style="--i:${count++}">${c}</i>`)).join('');
}
const letters = [...h1.querySelectorAll('i')], tall = letters.map(() => 1), headSeen = seen(h1);
let energy = 0, opening = 1.9;
{
  const g = $('#logo').getContext('2d'), pattern = [6, 9, 11, 8, 5, 7, 10, 6, 4, 8, 11, 7, 5, 9, 6, 4];
  const logo = (t, bands, e) => {
    g.setTransform(96 / 72, 0, 0, 96 / 72, 0, 0);
    g.clearRect(0, 0, 72, 72);
    g.strokeStyle = '#ffb020';
    g.lineCap = 'round';
    g.lineWidth = 2.4;
    g.beginPath();
    for (let i = 0; i < 32; i++) {
      const k = i < 16 ? i : 31 - i, a = -Math.PI / 2 + 2 * Math.PI * i / 32;
      const live = bands ? 3 + bands[k] * 11 : 6.5 + 4.5 * Math.sin(t * (3 + k % 5) + k * 1.7);
      const r = 19 + (pattern[k] + (live - pattern[k]) * e) * 1.05;
      g.moveTo(36 + 19 * Math.cos(a), 36 + 19 * Math.sin(a));
      g.lineTo(36 + r * Math.cos(a), 36 + r * Math.sin(a));
    }
    g.stroke();
    g.lineWidth = 4.4;
    g.beginPath();
    g.moveTo(27.5, 28.5); g.lineTo(44.5, 28.5); g.moveTo(36, 28.5); g.lineTo(36, 46);
    g.stroke();
  };
  logo(0, null, 0);
  movers.push((dt, t) => {
    if (calm.matches) return false;
    opening = Math.max(0, opening - dt);
    energy = clamp(energy + (tune.playing ? dt : -dt) * 2.5, 0, 1);
    const e = Math.max(energy, Math.min(1, opening * 2));
    if (!headSeen.on && scrollY > 200) return e > 0;
    const bands = energy > 0 ? tune.bands(16) : null;
    logo(t, bands, e);
    if (bands) {
      letters.forEach((l, i) => {
        // The deep sounds move the first letters, the high ones the last.
        const to = 1 + .34 * energy * bands[Math.floor(i / letters.length * 13)] ** 1.6;
        tall[i] += (to - tall[i]) * Math.min(1, dt * 18);
        l.style.transform = `scaleY(${tall[i].toFixed(3)})`;
      });
    }
    return e > 0;
  });
}

// The lights behind the page, one round in 32 beats.
{
  const [a, b] = $$('.flow i');
  let turn = 0;
  movers.push((dt) => {
    if (!tune.playing || calm.matches) return false;
    turn += dt * tune.bpm / 60 / 32 * 2 * Math.PI;
    a.style.transform = `translate(${-34 * Math.cos(turn)}vmax,${26 * Math.cos(turn * 2)}vmax)`;
    b.style.transform = `translate(${38 * Math.cos(turn + .4)}vmax,${-24 * Math.cos(turn * .5)}vmax)`;
    return true;
  });
}

// ---------------------------------------------------------------- seek bars: a wave while playing, flat when paused
{
  const bars = [[$('#wave'), 6, 8, 11], [$('#mini-wave'), 3, 3, 5]].map(([c, w, h, r]) => ({ c, w, h, r, g: surface(c), seen: seen(c) }));
  let shown = -1;
  movers.push((dt, t) => {
    const beat = tune.beat, e = calm.matches ? 0 : energy;
    for (const { c, w, h, r, g, seen } of bars) {
      if (!seen.on || (c._drawn && !tune.playing && e === 0 && c._beat === beat)) continue;
      const k = c._k, W = c.width / k, y = c.height / k / 2, x1 = r + (W - 2 * r) * beat / BEATS;
      c._drawn = true;
      c._beat = beat;
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, W, y * 2);
      g.lineWidth = w;
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = 'rgba(255,255,255,.26)';
      g.beginPath(); g.moveTo(x1, y); g.lineTo(W - w / 2, y); g.stroke();
      g.strokeStyle = g.fillStyle = '#ffb020';
      g.beginPath();
      for (let x = w / 2; ; x += 3) {
        const p = Math.min(x, x1), edge = Math.min(1, (p - w / 2) / 20, (x1 - p) / 20);
        g.lineTo(p, y + h * .8 * e * Math.max(0, edge) * Math.sin(p / 30 * 2 * Math.PI - t * 5));
        if (p >= x1) break;
      }
      g.stroke();
      g.beginPath(); g.arc(x1, y, r, 0, 7); g.fill();
    }
    const s = Math.floor(tune.seconds);
    if (s !== shown) { shown = s; showTime(); $('#seek').value = beat; $('#seek').setAttribute('aria-valuetext', fmt(s)); }
    return false;
  });
}

// ---------------------------------------------------------------- lyrics
const rows = LINES.map((l, i) => {
  const b = document.createElement('button');
  b.innerHTML = l.words.map((w) => `<span>${w.word}</span>`).join(' ');
  b.onclick = () => { tune.seek(i * 8); line = -2; setPlaying(true); };
  $('#lines').append(b);
  return { b, spans: [...b.children] };
});
let line = -1, word = -1;
const hint = $('#hint'), firstHint = hint.textContent;
function follow() {
  const beat = tune.beat, i = Math.floor(beat / 8), inLine = beat % 8;
  const started = tune.playing || beat > 0;
  let w = -1;
  LINES[i].words.forEach((x, k) => { if (inLine >= x.from - .05) w = k; });
  if (i !== line) {
    rows.forEach((r, k) => { r.b.classList.toggle('on', started && k === i); r.spans.forEach((s) => s.classList.remove('sung')); });
    line = i;
    word = -1;
    if (started) {
      hint.textContent = LINES[i].text;
      hint.classList.add('sung');
      $('#mini-line').textContent = LINES[i].text;
    } else {
      hint.textContent = firstHint;
    }
  }
  if (started && w !== word) { rows[i].spans.forEach((s, k) => s.classList.toggle('sung', k <= w)); word = w; }
}
movers.push(() => { if (tune.playing) follow(); return false; });

// ---------------------------------------------------------------- moods: each one moves the way it sounds
{
  const paint = {
    energetic(g, t, w, h, c) {
      g.fillStyle = c + '66';
      for (let i = 0; i < 9; i++) {
        const b = .3 + .7 * Math.abs(Math.sin(t * 6.4 + i * 1.3)) * (.6 + .4 * Math.sin(t * 2.3 + i)), H = h * .6 * b * (.35 + i / 12);
        g.beginPath(); g.roundRect(w * .34 + i * w * .07, h * .38 - H / 2, w * .036, H, w * .018); g.fill();
      }
    },
    happy(g, t, w, h, c) {
      g.fillStyle = c + '66';
      for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(w * (.42 + i * .12), h * (.48 - .32 * Math.abs(Math.sin(t * 3.6 - i * .7))), w * (.03 + .008 * (i % 3)), 0, 7); g.fill(); }
    },
    focus(g, t, w, h, c) {
      g.lineWidth = 2.5; g.strokeStyle = c;
      for (let i = 0; i < 4; i++) { const f = (t / 7 + i / 4) % 1; g.globalAlpha = .6 * (1 - f); g.beginPath(); g.arc(w * .72, h * .36, w * .5 * f, 0, 7); g.stroke(); }
      g.globalAlpha = 1; g.fillStyle = c; g.beginPath(); g.arc(w * .72, h * .36, 5, 0, 7); g.fill();
    },
    chill(g, t, w, h, c) {
      g.lineWidth = 3; g.strokeStyle = c;
      for (let i = 0; i < 3; i++) {
        g.globalAlpha = .28 + .16 * i; g.beginPath();
        for (let x = -4; x <= w + 4; x += 5) g.lineTo(x, h * (.22 + i * .14) + Math.sin(x / w * 5.6 + t * .7 + i * 1.1) * h * .07);
        g.stroke();
      }
      g.globalAlpha = 1;
    },
    melancholy(g, t, w, h, c) {
      g.lineWidth = 2.5; g.lineCap = 'round'; g.strokeStyle = c;
      for (let i = 0; i < 14; i++) {
        const f = (t * (.16 + (i % 4) * .03) + i * .37) % 1, x = w * (.1 + (i * .173) % .88), y = h * (f * 1.2 - .1);
        g.globalAlpha = .6 * Math.sin(f * Math.PI); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y + h * .08); g.stroke();
      }
      g.globalAlpha = 1;
    },
  };
  const row = $('#mood-row');
  const tiles = MOODS.map((m, i) => {
    const b = document.createElement('button');
    b.className = 'tile';
    b.style.setProperty('--c', m.c);
    b.setAttribute('aria-pressed', i === 0);
    b.innerHTML = `<canvas aria-hidden="true"></canvas><span>${m.name}</span>`;
    b.onclick = () => { setMood(i); setPlaying(true); };
    row.append(b);
    const c = b.firstChild;
    return { m, c, g: surface(c) };
  });
  const inView = seen(row);
  let skip = false;
  movers.push((dt, t) => {
    if (!inView.on) return false;
    if ((skip = !skip)) return !calm.matches; // 30 steps a second are enough
    for (const { m, c, g } of tiles) {
      const k = c._k;
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      paint[m.id](g, calm.matches ? 2 : t, c.width / k, c.height / k, m.c);
    }
    return !calm.matches;
  });
}

// ---------------------------------------------------------------- key and speed
const fill = (el) => el.style.setProperty('--fill', `${(el.value - el.min) / (el.max - el.min) * 100}%`);
{
  const key = $('#key'), speed = $('#speed'), undo = $('#undo');
  const update = () => {
    const k = +key.value, s = +speed.value;
    $('#key-out').textContent = k ? `${Math.abs(k)} ${k > 0 ? 'up' : 'down'}` : 'as recorded';
    $('#speed-out').textContent = `${+s.toFixed(2)}×`;
    fill(key); fill(speed);
    undo.hidden = !k && s === 1;
    tune.set({ key: k, speed: s });
    showTime();
  };
  for (const el of [key, speed]) {
    el.addEventListener('input', update);
    // Changing it is only useful when it can be heard.
    el.addEventListener('change', () => tune.playing || setPlaying(true));
  }
  undo.onclick = () => { key.value = 0; speed.value = 1; update(); key.focus(); };
  update();
}

// ---------------------------------------------------------------- blend: two shelves slide together as you scroll
{
  const box = $('#blend');
  const shelf = [['happy', -2], ['chill', -1], ['melancholy', 2], ['energetic', 1], ['focus', 0]].map(([id, side]) => {
    const f = document.createElement('figure');
    f.innerHTML = `<img src="img/${id}.webp" alt="" loading="lazy">`;
    if (!side) f.className = 'both';
    box.append(f);
    return { f, side };
  });
  const inView = seen(box, '80px');
  let p = 0, drawn = -1;
  const back = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
  movers.push((dt) => {
    if (!inView.on) return false;
    const r = box.getBoundingClientRect();
    const to = calm.matches ? 1 : clamp((innerHeight * .98 - r.top) / (innerHeight * .55), 0, 1);
    p += (to - p) * Math.min(1, dt * 10);
    if (Math.abs(to - p) < .001) p = to;
    if (p === drawn) return false;
    drawn = p;
    const near = back(clamp(p / .8, 0, 1)), meet = back(clamp((p - .5) / .5, 0, 1)), w = box.clientWidth;
    for (const { f, side } of shelf) {
      if (!side) { f.style.transform = `scale(${Math.max(0, meet)})`; f.style.zIndex = 5; continue; }
      const s = Math.sign(side), o = Math.abs(side) - 1;
      f.style.zIndex = 3 - o;
      f.style.transform = `translateX(${s * (w * (.62 - .38 * near) + o * w * .13)}px) rotateY(${-s * (62 - 36 * near)}deg) scale(${1 - o * .16})`;
    }
    return p !== to;
  });
  addEventListener('scroll', () => inView.on && wake(), { passive: true });
}

// ---------------------------------------------------------------- next year in minutes
{
  const input = $('#minutes'), c = $('#year'), g = surface(c), n = new Intl.NumberFormat('en-IN');
  let shown = 0, target = 0, grown = 0;
  const card = $('#card'), inView = seen(card);
  const update = () => {
    const m = +input.value, h = Math.floor(m / 60);
    target = m * 365;
    $('#minutes-out').textContent = h ? `${h} ${h > 1 ? 'hours' : 'hour'}${m % 60 ? ` ${m % 60} min` : ''}` : `${m} minutes`;
    const days = target / 1440;
    $('#days').textContent = days < 10 ? `${days.toFixed(1)} days` : `${Math.round(days)} days`;
    $('#songs').textContent = `${n.format(Math.round(target / 3.4 / 100) * 100)} songs`;
    fill(input);
    c._drawn = false;
    wake();
  };
  // In December it is about the year to come.
  const now = new Date(), year = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0);
  $('#wrapped-year').textContent = year;
  $('#wrapped-title').textContent = now.getMonth() === 11 ? `Your ${year} Wrapped starts on 1 January` : `Start filling your ${year} Wrapped`;
  input.addEventListener('input', update);
  movers.push((dt) => {
    if (!inView.on || (shown === target && grown === 1 && c._drawn)) return false;
    shown = calm.matches || Math.abs(target - shown) < 6 ? target : shown + (target - shown) * Math.min(1, dt * 8);
    grown = calm.matches ? 1 : Math.min(1, grown + dt * .9);
    $('#total').textContent = n.format(Math.round(shown));
    const k = c._k, W = c.width / k, H = c.height / k, gap = 8, w = (W - 11 * gap) / 12, level = .42 + .56 * Math.sqrt(input.value / 240);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#1a1200';
    [.7, .62, .78, .66, .84, .74, .7, .88, .8, .92, .9, 1].forEach((v, i) => {
      const t = clamp(grown * 1.8 - i / 12 * .8, 0, 1), b = Math.max(4, H * v * level * (1 - (1 - t) ** 3));
      g.beginPath(); g.roundRect(i * (w + gap), H - b, w, b, 6); g.fill();
    });
    c._drawn = true;
    return shown !== target || grown < 1;
  });
  update();
}

// ---------------------------------------------------------------- pictures of the app
{
  const shots = SCREENS.map(([id]) => {
    const f = document.createElement('figure');
    f.innerHTML = `<img src="img/screen-${id}.webp" alt="" loading="lazy" draggable="false">`;
    $('#screens').append(f);
    return f;
  });
  new Crate($('#screens'), shots, { step: 1.06, turn: 40, onPick: (i) => { $('#screen-text').textContent = SCREENS[i][1]; } });
}

// ---------------------------------------------------------------- the small player shows when the large one is gone
new IntersectionObserver(([e]) => {
  const up = !e.isIntersecting && e.boundingClientRect.top < 0;
  $('#mini').classList.toggle('up', up);
  $('#mini').inert = !up;
}).observe($('.controls'));

// The page has a <base>, so links within it are followed here.
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const to = $(a.getAttribute('href'));
  if (!to) return;
  e.preventDefault();
  scrollTo({ top: a.getAttribute('href') === '#top' ? 0 : to.offsetTop, behavior: calm.matches ? 'auto' : 'smooth' });
}));

// ---------------------------------------------------------------- downloading
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('up');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('up'), 5000);
}

const REPO = 'sc-likes-to-code/tunique-releases';
let version = '1.12.0';
function link(v, small, all) {
  version = v;
  const at = `https://github.com/${REPO}/releases/download/v${v}/Tunique-${v}`;
  $$('[data-download]').forEach((a) => { a.href = `${at}-arm64.apk`; });
  $$('[data-download-all]').forEach((a) => { a.href = `${at}.apk`; });
  if (small) $$('[data-size]').forEach((s) => { s.textContent = `${Math.round(small / 1e6)} MB`; });
}
link(version);
fetch(`https://api.github.com/repos/${REPO}/releases/latest`).then((r) => (r.ok ? r.json() : null)).then((r) => {
  const v = r?.tag_name?.replace(/^v/, ''), find = (n) => r.assets.find((a) => a.name === n);
  const small = v && find(`Tunique-${v}-arm64.apk`);
  if (small && find(`Tunique-${v}.apk`)) link(v, small.size);
}).catch(() => {});

async function share() {
  const what = { title: 'Tunique', text: 'A free music player for Android. No ads, works offline, and we can see what each other is playing.', url: 'https://tunique.shourjya.me' };
  try {
    if (navigator.share) return await navigator.share(what);
    await navigator.clipboard.writeText(what.url);
    toast('Link copied. Paste it in a message.');
  } catch (e) {
    if (e.name !== 'AbortError') toast('Copy this link: tunique.shourjya.me');
  }
}
$$('[data-share]').forEach((b) => b.addEventListener('click', share));

const ua = navigator.userAgent, android = /Android/i.test(ua);
const apple = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
if (apple) {
  // An iPhone can't use it, but can pass it on.
  $$('[data-download-label]').forEach((s) => { s.textContent = 'Send to an Android phone'; });
  $$('[data-download-short]').forEach((s) => { s.textContent = 'Send'; });
  $('[data-download-note]').textContent = 'Tunique is for Android phones only.';
}
$$('[data-download]').forEach((a) => a.addEventListener('click', (e) => {
  if (apple) { e.preventDefault(); share(); return; }
  const steps = $('#install').offsetTop;
  if (android) {
    toast('The download has started. Here is what to tap next.');
    setTimeout(() => scrollTo({ top: steps, behavior: calm.matches ? 'auto' : 'smooth' }), 700);
  } else {
    toast('This file is for an Android phone. Send it there, or scan the code at the top.');
  }
}));

// tunique.shourjya.me/#samsung opens the Samsung steps.
const samsung = $('#samsung');
const openSamsung = () => {
  if (location.hash !== '#samsung') return;
  samsung.open = true;
  samsung.scrollIntoView();
};
addEventListener('hashchange', openSamsung);
if (document.readyState === 'complete') openSamsung(); else addEventListener('load', openSamsung);

// Instagram, Facebook and others open links in their own small browser, which can't save files.
if (android && /Instagram|FBAN|FBAV|FB_IAB|Snapchat|Line\/|Twitter|; wv\)/i.test(ua)) {
  $('#inapp').hidden = false;
  const chrome = `intent://tunique.shourjya.me#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent('https://tunique.shourjya.me')};end`;
  $('#open-chrome').href = chrome;
  $$('[data-download], [data-download-all]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = chrome;
  }, true));
}

window.tunique = { tune, setMood, setPlaying, crate, wake }; // for tests
wake();
