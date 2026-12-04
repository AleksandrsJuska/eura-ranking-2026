/* ETS 2027 explained: a tiny seekable timeline.
   Every frame is computed from the time t, so the page can be paused, scrubbed and recorded frame by
   frame (?record hides the controls; window.MOTION.seek(t) renders any moment).

   Markup:
     <section class="scene" data-from="4" data-to="9">  visible from 4 s to 9 s, 0.4 s cross-fades
     data-a="up@4.2:0.6 dim@7"   animations: type@start[:duration]; several are combined
     data-base="skewX(-24deg)"   a fixed transform kept under the animated one
     data-count="0>1095@8:1.2"   a number that counts from 0 to 1,095 starting at 8 s
   Types: fade up down left right pop stroke wipe dim out drop dropl exitl exitr */
(() => {
  const stage = document.querySelector('.stage');
  const D = parseFloat(stage.dataset.duration);
  const params = new URLSearchParams(location.search);
  const record = params.has('record');

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  const easeIn = (p) => p * p * p;
  const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const easeBack = (p) => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2);

  const parse = (s) =>
    s.trim().split(/\s+/).map((tok) => {
      const m = tok.match(/^(\w+)@([\d.]+)(?::([\d.]+))?$/);
      if (!m) throw new Error('Bad animation: ' + tok);
      return { type: m[1], at: +m[2], dur: m[3] ? +m[3] : 0.6 };
    });

  const els = [...stage.querySelectorAll('[data-a]')].map((el) => ({
    el, anims: parse(el.dataset.a), base: el.dataset.base || '',
  }));
  const counters = [...stage.querySelectorAll('[data-count]')].map((el) => {
    const m = el.dataset.count.match(/^([\d.]+)>([\d.]+)@([\d.]+)(?::([\d.]+))?$/);
    return { el, from: +m[1], to: +m[2], at: +m[3], dur: m[4] ? +m[4] : 1.2 };
  });
  const scenes = [...stage.querySelectorAll('.scene')].map((el) => ({
    el, from: +el.dataset.from, to: +el.dataset.to,
  }));
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  function render(t) {
    for (const s of scenes) {
      const fi = s.from <= 0 ? 1 : clamp((t - s.from) / 0.4, 0, 1);
      const fo = s.to >= D ? 1 : clamp((s.to - t) / 0.4, 0, 1);
      const o = Math.min(fi, fo);
      s.el.style.opacity = o;
      s.el.style.visibility = o > 0 ? 'visible' : 'hidden';
    }
    for (const { el, anims, base } of els) {
      let op = 1, tx = 0, ty = 0, sc = 1, sx = 1, rot = 0, clip = null;
      for (const a of anims) {
        const raw = clamp((t - a.at) / a.dur, 0, 1);
        const p = easeOut(raw);
        switch (a.type) {
          case 'fade': op *= p; break;
          case 'up': op *= p; ty += (1 - p) * 70; break;
          case 'down': op *= p; ty -= (1 - p) * 70; break;
          case 'left': op *= p; tx -= (1 - p) * 140; break;
          case 'right': op *= p; tx += (1 - p) * 140; break;
          case 'pop': op *= Math.min(1, raw * 3); sc *= 0.7 + 0.3 * easeBack(raw); break;
          case 'stroke': sx *= p; break;
          case 'wipe': clip = `inset(-10% ${(1 - p) * 100}% -10% 0)`; break;
          case 'dim': op *= 1 - 0.72 * p; break;
          case 'out': op *= 1 - p; ty -= p * 50; break;
          case 'drop': op *= 1 - easeIn(raw); ty += easeIn(raw) * 700; rot += raw * 16; break;
          case 'dropl': op *= 1 - easeIn(raw); ty += easeIn(raw) * 700; rot -= raw * 16; break;
          case 'exitl': op *= 1 - p; tx -= p * 260; break;
          case 'exitr': op *= 1 - p; tx += p * 260; break;
          default: throw new Error('Unknown animation type: ' + a.type);
        }
      }
      el.style.opacity = op;
      el.style.transform = `translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${sc}) scaleX(${sx}) ${base}`;
      if (clip !== null) el.style.clipPath = clip;
    }
    for (const c of counters) {
      const p = easeInOut(clamp((t - c.at) / c.dur, 0, 1));
      c.el.textContent = fmt(c.from + (c.to - c.from) * p);
    }
    if (ui) {
      ui.range.value = t;
      ui.time.textContent = `${t.toFixed(1)} / ${D.toFixed(1)} s`;
    }
  }

  // Fit the 1080×1920 frame into the window.
  function fit() {
    if (record) { stage.style.transform = 'none'; return; }
    const room = innerHeight - 70;
    const s = Math.min(innerWidth / 1080, room / 1920);
    stage.style.transform = `translate(${(innerWidth - 1080 * s) / 2}px, ${(room - 1920 * s) / 2 + 6}px) scale(${s})`;
  }

  let t = parseFloat(params.get('t') || '0');
  let playing = !record && !params.has('t');
  let last = performance.now();
  let ui = null;

  if (!record) {
    const bar = document.createElement('div');
    bar.className = 'controls';
    bar.innerHTML = `<button data-k="play">Pause</button><button data-k="restart">Restart</button>
      <input type="range" min="0" max="${D}" step="0.01" value="0"><span class="time"></span>`;
    document.body.append(bar);
    ui = { play: bar.querySelector('[data-k=play]'), range: bar.querySelector('input'), time: bar.querySelector('.time') };
    const setPlaying = (v) => { playing = v; ui.play.textContent = v ? 'Pause' : 'Play'; last = performance.now(); };
    ui.play.onclick = () => { if (t >= D) t = 0; setPlaying(!playing); };
    bar.querySelector('[data-k=restart]').onclick = () => { t = 0; setPlaying(true); };
    ui.range.oninput = () => { t = +ui.range.value; setPlaying(false); render(t); };
    addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); ui.play.click(); } });
    setPlaying(playing);
  }

  function tick(now) {
    if (playing) {
      t += (now - last) / 1000;
      if (t >= D) { t = D; playing = false; if (ui) ui.play.textContent = 'Play'; }
    }
    last = now;
    render(t);
    requestAnimationFrame(tick);
  }

  window.MOTION = { duration: D, seek: (x) => { t = x; playing = false; render(x); } };
  addEventListener('resize', fit);
  fit();
  document.fonts.ready.then(() => requestAnimationFrame(tick));
})();
