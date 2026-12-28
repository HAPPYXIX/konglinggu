// 空靈鼓鼓面（俯視）＋兩支鼓棒動畫＋合成鼓聲。
// 音位照 Canva 第1堂第40頁：由上方順時針 6、2、高音1、4、7、3、5、1。
(function () {
  const ANGLE = { 6: -67.5, 2: -22.5, H: 22.5, 4: 67.5, 7: 112.5, 3: 157.5, 5: 202.5, 1: 247.5 };
  const SIZE = { 1: 1.18, 2: 1.12, 3: 1.06, 4: 1.0, 5: 0.95, 6: 0.9, 7: 0.86, H: 0.82 };
  const KEYS = ["1", "2", "3", "4", "5", "6", "7", "H"];
  // 在這些欄位裡打字時，鍵盤 1～8 不敲鼓；勾選框、速度拉桿不算（勾完選項還要能直接用鍵盤敲）
  const TYPING = "textarea, select, input:not([type=checkbox]):not([type=range])";
  const COLOR = { L: "#2f6db5", R: "#c0601a" };
  const C = 450;
  const NS = "http://www.w3.org/2000/svg";
  const pos = (n) => {
    const a = (ANGLE[n] * Math.PI) / 180;
    return [C + Math.cos(a) * 262, C + Math.sin(a) * 262];
  };

  // ---------- 聲音 ----------
  let ctx = null, master = null, wet = null;
  function audio() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.9;
    // 很多音疊在一起時壓一下，避免爆音（平常音量碰不到）
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -6;
    lim.knee.value = 6;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.2;
    master.connect(lim).connect(ctx.destination);
    // 簡單殘響：用衰減雜訊當脈衝響應，增加空靈感
    const len = ctx.sampleRate * 2.6;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    wet = ctx.createGain();
    wet.gain.value = 0.32;
    conv.connect(wet).connect(master);
    master._conv = conv;
    return ctx;
  }
  const freqOf = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
  let pending = [];
  // 取消所有排好但還沒響的音（已經響的讓它自然延音）
  function cancelPending() {
    if (!ctx) return;
    const now = ctx.currentTime;
    pending.forEach((p) => { if (p.t0 > now) p.out.disconnect(); });
    pending = [];
    if (window.PracticeTime) PracticeTime.stop();
  }

  // ---------- 真實鼓聲（2026-11-23 x1x 錄的 C 調 8 音空靈鼓，資料在 js/drum-samples.js） ----------
  // 網頁一打開就先把錄音解碼好（用 OfflineAudioContext，不必等使用者點；解碼好的 AudioBuffer 任何 AudioContext 都能播）。
  // 還沒解碼好、或瀏覽器解不開時，退回下面的合成鼓聲。
  // 實際的鼓比網站的 midi 高八度，而且每片有一點不準：播放時依實測音高（freq）調速度，對準 midi + 12。
  const samples = {}; // key → { midi, realMidi, takes: [{ buf, off, freq }] }（takes 由輕到重）
  const lastTake = {};
  function decodeB64(dc, b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Promise((res, rej) => {
      const p = dc.decodeAudioData(bytes.buffer, res, rej); // 舊 Safari 只支援 callback 寫法
      if (p && p.catch) p.catch(rej);
    });
  }
  // mp3 解碼後前面會多一小段空白：找到第一個明顯有聲音的地方，從那裡開始播，避免延遲
  function onsetOf(buf) {
    const d = buf.getChannelData(0);
    const lim = Math.min(d.length, Math.floor(buf.sampleRate * 0.2));
    for (let i = 0; i < lim; i++) if (Math.abs(d[i]) > 0.02) return Math.max(0, i / buf.sampleRate - 0.001);
    return 0;
  }
  function loadSamples(dc) {
    const S = window.DRUM_SAMPLES;
    if (!S || !dc || !window.atob) return;
    Object.keys(S).forEach((k) => {
      Promise.all(S[k].takes.map((t) => decodeB64(dc, t.data).then((buf) => ({ buf, off: onsetOf(buf), freq: t.freq }))))
        .then((takes) => { samples[k] = { midi: S[k].midi, realMidi: S[k].realMidi, takes }; })
        .catch(() => {});
    });
  }
  let samplesStarted = false;
  function startLoading(ac) {
    if (samplesStarted) return;
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    let dc = null;
    try { dc = OAC ? new OAC(1, 1, 44100) : ac; } catch (e) { dc = ac; }
    if (!dc) return;
    samplesStarted = true;
    loadSamples(dc);
  }
  try { startLoading(null); } catch (e) {}
  // 最接近這個 midi 的錄音（只有 8 個音；不在鼓上的音用最近的那片變速）
  function sampleFor(midi) {
    let best = null;
    for (const k in samples) {
      const s = samples[k];
      if (!best || Math.abs(s.midi - midi) < Math.abs(best.midi - midi)) best = s;
    }
    return best && Math.abs(best.midi - midi) <= 7 ? best : null;
  }
  // 輕敲（vel < 0.6）用最輕的那一下；其他從比較重的幾下輪流挑，避免每次一模一樣
  function pickTake(s, vel) {
    const t = s.takes;
    if (t.length === 1 || vel < 0.6) return t[0];
    const pool = t.slice(1);
    let i = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && pool[i] === lastTake[s.midi]) i = (i + 1) % pool.length;
    return (lastTake[s.midi] = pool[i]);
  }
  function playSample(ac, s, midi, vel, t0, out) {
    const tk = pickTake(s, vel);
    const src = ac.createBufferSource();
    src.buffer = tk.buf;
    src.playbackRate.value = freqOf(midi + 12) / tk.freq;
    src.connect(out);
    src.start(t0, tk.off);
  }

  // 鼓聲模式（2026-11-23 x1x 要求）：真實鼓聲（預設）／電腦合成。真實的鼓如果走音，可以切回電腦合成對照。
  // 開關是所有 .real-toggle 勾選框（曲目練習設定、課堂活動、遊戲挑戰各一個，互相同步），存在 localStorage。
  const SOUND_KEY = "kongling-drum-sound";
  function realOn() { try { return localStorage.getItem(SOUND_KEY) !== "synth"; } catch (e) { return true; } }
  function setReal(v) {
    try { localStorage.setItem(SOUND_KEY, v ? "real" : "synth"); } catch (e) {}
    document.querySelectorAll(".real-toggle").forEach((x) => (x.checked = !!v));
  }
  function bindRealToggles() {
    document.querySelectorAll(".real-toggle").forEach((c) => {
      c.checked = realOn();
      c.addEventListener("change", () => setReal(c.checked)); // 播放中切換：已排好的 0.3 秒照舊，之後的音就換
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindRealToggles);
  else bindRealToggles();

  // 網站自己發出鼓聲的時間（AudioContext 時間）：麥克風聽音時，喇叭放出來的聲音不算學生敲的
  let siteHits = [];
  function siteSoundNear(t, before = 0.06, after = 0.2) {
    return siteHits.some((h) => t > h - before && t < h + after);
  }

  function strike(midi, vel = 0.9, when = 0) {
    const ac = audio();
    if (ac.state === "suspended") ac.resume();
    startLoading(ac);
    const t0 = Math.max(ac.currentTime, when || 0);
    if (window.PracticeTime) PracticeTime.mark((t0 - ac.currentTime) * 1000); // 每天練習時間
    siteHits.push(t0);
    if (siteHits.length > 64) siteHits = siteHits.slice(-32);
    const s = realOn() ? sampleFor(midi) : null;
    const out = ac.createGain();
    out.connect(master);
    // 記下「還沒響」的音，暫停／停止時可以取消
    if (t0 > ac.currentTime + 0.005) {
      pending = pending.filter((p) => p.t0 > ac.currentTime);
      pending.push({ out, t0 });
    }
    if (s) {
      // 錄音本身已有房間的回音，殘響只加一點點
      out.gain.value = 0.6 * Math.pow(vel, 1.3);
      const send = ac.createGain();
      send.gain.value = 0.3;
      out.connect(send).connect(master._conv);
      playSample(ac, s, midi, vel, t0, out);
      return;
    }
    synthStrike(ac, midi, vel, t0, out);
  }

  // 合成鼓聲（錄音還沒載入或載入失敗時用）
  function synthStrike(ac, midi, vel, t0, out) {
    const f = freqOf(midi);
    const tau = 1.6 * Math.sqrt(261.63 / f);
    out.gain.value = 0.22 * vel;
    out.connect(master._conv);
    // 基音＋泛音（含一個金屬感的非諧和泛音）
    [[1, 1.0, tau], [2, 0.42, tau * 0.55], [3, 0.1, tau * 0.3], [4.18, 0.05, tau * 0.12]].forEach(([m, a, d]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = f * m;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(a, t0 + 0.004);
      g.gain.setTargetAtTime(0, t0 + 0.004, d);
      o.connect(g).connect(out);
      o.start(t0);
      o.stop(t0 + d * 7);
    });
    // 鼓棒碰到鋼片的短促聲
    const nb = ac.createBuffer(1, ac.sampleRate * 0.03, ac.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
    const ns = ac.createBufferSource();
    ns.buffer = nb;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2200;
    const ng = ac.createGain();
    ng.gain.value = 0.25;
    ns.connect(lp).connect(ng).connect(out);
    ns.start(t0);
  }

  function tick(when, strong) {
    const ac = audio();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = strong ? 1500 : 1000;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.25, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    o.connect(g).connect(master);
    pending.push({ out: g, t0: when });
    o.start(when);
    o.stop(when + 0.08);
  }

  // ---------- 畫面 ----------
  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  let uid = 0;
  function create(host, { onHit } = {}) {
    // 每個鼓面的漸層 id 加編號：頁面上有兩個鼓時，不會借到藏起來那個鼓的漸層（會變黑）
    const u = ++uid === 1 ? "" : "-" + uid;
    const svg = el("svg", { viewBox: "-60 -30 1020 1220", class: "drum-svg", role: "img", "aria-label": "空靈鼓鼓面" });
    const defs = el("defs", {}, svg);
    defs.innerHTML = `
      <radialGradient id="steel${u}" cx="42%" cy="36%" r="72%"><stop offset="0" class="ds0" stop-color="#6a707b"/><stop offset="0.55" class="ds1" stop-color="#30343c"/><stop offset="1" class="ds2" stop-color="#15171b"/></radialGradient>
      <radialGradient id="tongue${u}" cx="40%" cy="35%" r="80%"><stop offset="0" class="dt0" stop-color="#454a54"/><stop offset="1" class="dt1" stop-color="#23262c"/></radialGradient>
      <linearGradient id="wood${u}" gradientUnits="userSpaceOnUse" x1="-7" y1="0" x2="7" y2="0"><stop offset="0" stop-color="#8a5a2b"/><stop offset="0.5" stop-color="#c08a52"/><stop offset="1" stop-color="#7a4c22"/></linearGradient>
      <radialGradient id="ballL${u}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#8fb6e8"/><stop offset="1" stop-color="#1f4f8c"/></radialGradient>
      <radialGradient id="ballR${u}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#f3b07a"/><stop offset="1" stop-color="#9a4710"/></radialGradient>
      <filter id="shadow${u}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>`;
    el("ellipse", { cx: C + 14, cy: C + 26, rx: 446, ry: 446, fill: "#000", opacity: 0.35, filter: `url(#shadow${u})` }, svg);
    el("circle", { cx: C, cy: C, r: 440, fill: `url(#steel${u})`, stroke: "#101215", "stroke-width": 6, class: "dbody" }, svg);
    el("circle", { cx: C, cy: C, r: 120, fill: "none", stroke: "#7b808a", "stroke-width": 3, opacity: 0.55, class: "dring" }, svg);
    el("circle", { cx: C, cy: C, r: 46, fill: "#1b1d22", stroke: "#5b606a", "stroke-width": 3, class: "dhole" }, svg);

    const parts = {};
    KEYS.forEach((n) => {
      const k = SIZE[n];
      const [x, y] = pos(n);
      const hand = JP.HAND(n);
      const rot = `rotate(${ANGLE[n]} ${x} ${y})`;
      const g = el("g", { class: "tongue", "data-key": n, tabindex: 0, role: "button", "aria-label": n === "H" ? "高音 1" : n }, svg);
      el("ellipse", { cx: x, cy: y, rx: 104 * k, ry: 80 * k, transform: rot, fill: `url(#tongue${u})`, stroke: "#8d929b", "stroke-width": 4, class: "dtongue" }, g);
      // 鋼片切割線（U 形）
      el("ellipse", { cx: x, cy: y, rx: 104 * k, ry: 80 * k, transform: rot, fill: "none", stroke: "#0d0f12", "stroke-width": 3, opacity: 0.6 }, g);
      const glow = el("ellipse", { cx: x, cy: y, rx: 104 * k, ry: 80 * k, transform: rot, fill: COLOR[hand], stroke: "#f6f0e1", "stroke-width": 5, opacity: 0, class: "glow" }, g);
      const ring = el("g", { class: "ring", opacity: 0 }, g);
      el("ellipse", { cx: x, cy: y, rx: 112 * k, ry: 88 * k, transform: rot, fill: "none", stroke: COLOR[hand], "stroke-width": 8 }, ring);
      const next = el("ellipse", { cx: x, cy: y, rx: 118 * k, ry: 94 * k, transform: rot, fill: "none", stroke: "#f2d27a", "stroke-width": 7, "stroke-dasharray": "16 10", opacity: 0, class: "next" }, g);
      el("circle", { cx: x, cy: y, r: 42, fill: "#f6f0e1", stroke: COLOR[hand], "stroke-width": 7 }, g);
      const t = el("text", { x, y: y + 16, "text-anchor": "middle", class: "dn" }, g);
      t.textContent = n === "H" ? "1" : n;
      if (n === "H") el("circle", { cx: x, cy: y - 26, r: 5.5, fill: "#22251f", class: "ddot" }, g);
      // 唱名加深色圓角底，跨過鋼片邊線時看起來是標籤，不像字跑出去
      const solText = n === "H" ? "高音Do" : JP.SOLFA[+n];
      const fs = 26, padX = 11, h = 34;
      const w = [...solText].reduce((s, c) => s + (/[一-鿿]/.test(c) ? 1 : 0.58), 0) * fs + padX * 2;
      el("rect", { x: x - w / 2, y: y + 80 - fs * 0.36 - h / 2, width: w, height: h, rx: h / 2, class: "dsol-bg" }, g);
      const sol = el("text", { x, y: y + 80, "text-anchor": "middle", class: "dsol" }, g);
      sol.textContent = solText;
      parts[n] = { g, glow, ring, next, x, y };
      g.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        hit(n, { user: true });
      });
    });

    // 鼓棒：棒頭在 (0,0)，棒身往下延伸；用 CSS transform 移動
    const sticks = {};
    ["L", "R"].forEach((h) => {
      const shadow = el("g", { class: "stick-shadow" }, svg);
      el("line", { x1: 0, y1: 0, x2: 0, y2: 360, stroke: "#000", "stroke-width": 16, "stroke-linecap": "round", opacity: 0.28, filter: `url(#shadow${u})` }, shadow);
      el("circle", { cx: 0, cy: 0, r: 30, fill: "#000", opacity: 0.3, filter: `url(#shadow${u})` }, shadow);
      const g = el("g", { class: "stick" }, svg);
      el("line", { x1: 0, y1: 24, x2: 0, y2: 360, stroke: `url(#wood${u})`, "stroke-width": 14, "stroke-linecap": "round" }, g);
      el("line", { x1: 0, y1: 250, x2: 0, y2: 360, stroke: "#3b2a1a", "stroke-width": 18, "stroke-linecap": "round", opacity: 0.85 }, g);
      el("circle", { cx: 0, cy: 0, r: 30, fill: `url(#ball${h}${u})`, stroke: "#f6f0e1", "stroke-width": 3 }, g);
      const rest = h === "L" ? { x: 215, y: 790 } : { x: 685, y: 790 };
      sticks[h] = { g, shadow, rest, x: rest.x, y: rest.y, anim: null, sanim: null };
      place(sticks[h], rest.x, rest.y, 1.18);
    });

    // 棒身傾斜角度。鼓面上方（1、6 那一排）改成接近垂直（左右各偏 8 度），
    // 不然停在 1 時棒身會壓過 3、停在 6 時壓過高音 1。y 在 234～300 之間慢慢過渡。
    function angleFor(h, x, y) {
      const base = (h === "L" ? 28 : -28) + (x - C) * 0.045;
      const top = h === "L" ? 8 : -8;
      const t = Math.max(0, Math.min(1, (300 - y) / 66));
      return base + (top - base) * t;
    }
    function tf(h, x, y, s) {
      return `translate(${x}px, ${y}px) rotate(${angleFor(h, x, y)}deg) scale(${s})`;
    }
    function place(st, x, y, s) {
      const h = st === sticks.L ? "L" : "R";
      st.g.style.transform = tf(h, x, y, s);
      st.shadow.style.transform = tf(h, x + 18 * s, y + 30 * s, 1);
      st.x = x; st.y = y;
    }

    // 敲一下：鼓棒從目前位置（上一個音的上方）抬起 → 落到鋼片 → 彈起停在這個音上方等下一個音；
    // lead = 鼓棒提前多久出發（秒）。user = 自由敲：閒置 3 秒才回原位；示範播放不自己回原位（由 parkSticks 收）。
    const HOVER = { dx: 12, dy: 26 };
    function swing(n, lead = 0.11, user = false) {
      const h = JP.HAND(n);
      const st = sticks[h];
      const { x, y } = parts[n];
      const from = tf(h, st.x, st.y, 1.12);
      const up = tf(h, (st.x + x) / 2, (st.y + y) / 2 - 30, 1.22);
      const down = tf(h, x, y, 1.0);
      const hx = x + (h === "L" ? -HOVER.dx : HOVER.dx), hy = y + HOVER.dy;
      const after = tf(h, hx, hy, 1.14);
      const ms = Math.max(60, lead * 1000);
      st.anim && st.anim.cancel();
      st.sanim && st.sanim.cancel();
      st.anim = st.g.animate(
        [{ transform: from }, { transform: up, offset: 0.55 }, { transform: down, offset: 0.78 }, { transform: after }],
        { duration: ms / 0.78, easing: "ease-in", fill: "forwards" }
      );
      const sh = (xx, yy) => tf(h, xx + 18, yy + 30, 1);
      st.sanim = st.shadow.animate(
        [{ transform: sh(st.x, st.y) }, { transform: sh(x, y), offset: 0.78 }, { transform: sh(hx, hy) }],
        { duration: ms / 0.78, fill: "forwards" }
      );
      st.x = hx;
      st.y = hy;
      clearTimeout(st.home);
      if (user) st.home = setTimeout(() => goHome(h), ms / 0.78 + 3000);
    }
    function goHome(h) {
      const st = sticks[h];
      clearTimeout(st.home);
      if (st.x === st.rest.x && st.y === st.rest.y) return;
      const a = st.g.animate([{ transform: tf(h, st.x, st.y, 1.14) }, { transform: tf(h, st.rest.x, st.rest.y, 1.18) }], { duration: 600, easing: "ease-in-out", fill: "forwards" });
      st.shadow.animate([{ transform: tf(h, st.x + 18, st.y + 30, 1) }, { transform: tf(h, st.rest.x + 21, st.rest.y + 35, 1) }], { duration: 600, easing: "ease-in-out", fill: "forwards" });
      st.anim = a;
      st.x = st.rest.x; st.y = st.rest.y;
    }

    function flash(n) {
      const p = parts[n];
      p.glow.animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 650, easing: "ease-out" });
      p.ring.animate(
        [{ opacity: 0.9, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.35)" }],
        { duration: 700, easing: "ease-out" }
      );
    }

    // 外部呼叫：敲某個鍵。user = 使用者自己點；when = 預定的聲音時間（AudioContext 時間）
    // silent = 麥克風聽到真的鼓：只亮、不出聲（喇叭再放一次會被麥克風聽回去）
    function hit(n, { user = false, vel = 0.9, midi = null, when = 0, lead = 0, silent = false } = {}) {
      if (!parts[n]) return;
      const m = midi != null ? midi : 60 + JP.SCALE[n === "H" ? 1 : +n] + (n === "H" ? 12 : 0);
      if (user) {
        if (silent) { if (window.PracticeTime) PracticeTime.mark(0); }
        else strike(m, vel);
        swing(n, 0.06, true);
        setTimeout(() => flash(n), 60);
        onHit && onHit(n);
      } else {
        const ac = audio();
        const wait = Math.max(0, when - ac.currentTime);
        strike(m, vel, when);
        // 鼓棒停在同一隻手的上一個音上方；離下一個音越久，越早出發（最多提前 0.35 秒，最多用掉間隔的 6 成）
        const h = JP.HAND(n);
        const gap = when - lastWhen[h];
        lastWhen[h] = when;
        const l = Math.max(0.06, Math.min(0.35, gap * 0.6, lead || 0.35));
        timers.push(setTimeout(() => swing(n, Math.min(l, wait)), Math.max(0, (wait - l) * 1000)));
        timers.push(setTimeout(() => flash(n), wait * 1000));
        if (timers.length > 200) timers = timers.slice(-100);
      }
    }
    let timers = [];
    const lastWhen = { L: -Infinity, R: -Infinity };
    // 兩支鼓棒回原位（播完、暫停、回到開頭、換曲目）
    function parkSticks() {
      goHome("L");
      goHome("R");
    }
    // 暫停／停止：排好的鼓聲和鼓棒動作都取消；keepSticks = 鼓棒留在原處（點簡譜跳轉接著播時）
    function cancel({ keepSticks = false } = {}) {
      timers.forEach(clearTimeout);
      timers = [];
      cancelPending();
      lastWhen.L = lastWhen.R = -Infinity;
      if (!keepSticks) parkSticks();
    }

    function showNext(n) {
      KEYS.forEach((k) => parts[k].g.classList.toggle("is-next", k === n));
    }
    function wrong(n) {
      const p = parts[n];
      p.g.animate([{ transform: "translateX(0)" }, { transform: "translateX(-10px)" }, { transform: "translateX(10px)" }, { transform: "translateX(0)" }], { duration: 260 });
    }
    function setHands(on) {
      svg.classList.toggle("no-hands", !on);
    }
    function setSticks(on) {
      svg.classList.toggle("no-sticks", !on);
    }

    // 鍵盤：1~7、8 = 高音 1。只有目前看得到的分頁裡的鼓會響（曲目練習、課堂活動各有一個鼓）
    window.addEventListener("keydown", (e) => {
      if (e.target.closest && e.target.closest(TYPING)) return;
      if (!host.closest(".view.is-on") || host.closest("[hidden]")) return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key === "8" ? "H" : /^[1-7]$/.test(e.key) ? e.key : null;
      if (k) { e.preventDefault(); hit(k, { user: true }); }
    });
    // 麥克風聽到真的鼓（js/mic.js 發出）：一樣只有目前看得到的鼓會亮
    window.addEventListener("drum:mic", (e) => {
      if (!host.closest(".view.is-on") || host.closest("[hidden]")) return;
      hit(e.detail.key, { user: true, silent: true });
    });

    host.appendChild(svg);
    return { hit, cancel, parkSticks, showNext, wrong, setHands, setSticks, svg };
  }

  // ---------- 答對／答錯音效（課堂活動用） ----------
  // 答對：兩聲往上的「叮咚」（C6→E6）；答錯：兩聲往下的低音「嘟嘟」。音量放輕，不蓋過鼓聲。
  // delay：晚一點響（例如先讓學生敲的鼓聲出來）。「答對答錯音效」開關關掉時不響（存在 localStorage）。
  const SFX_KEY = "kongling-act-sfx";
  function sfxOn() { try { return localStorage.getItem(SFX_KEY) !== "off"; } catch (e) { return true; } }
  function beep(freq, at, len, gain, type) {
    const ac = audio();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + len + 0.05);
  }
  function sfx(kind, delay = 0) {
    if (!sfxOn()) return;
    const ac = audio();
    if (ac.state === "suspended") ac.resume();
    const t = ac.currentTime + 0.02 + delay;
    if (kind === "ok") { beep(1046.5, t, 0.28, 0.16, "sine"); beep(1318.5, t + 0.1, 0.4, 0.16, "sine"); }
    // 答錯：2026-11-10 使用者說太小聲 → 音量 0.13 → 0.32、音高往上移（D4→降B3，低音在小喇叭上聽不清楚），
    // 再疊一層很小聲的方波讓聲音比較清楚
    else {
      beep(294, t, 0.2, 0.32, "triangle"); beep(233, t + 0.17, 0.3, 0.32, "triangle");
      beep(294, t, 0.2, 0.05, "square"); beep(233, t + 0.17, 0.3, 0.05, "square");
    }
  }
  const Sfx = {
    ok: (delay) => sfx("ok", delay),
    no: (delay) => sfx("no", delay),
    get on() { return sfxOn(); },
    set on(v) { try { localStorage.setItem(SFX_KEY, v ? "on" : "off"); } catch (e) {} },
  };

  // samples：解碼好的真實鼓聲（之後「麥克風聽音」可用 realMidi／freq 比對音高）
  window.Drum = { create, strike, tick, audio, freqOf, KEYS, cancelAll: cancelPending, Sfx, samples,
    samplesReady: () => Object.keys(samples).length === 8,
    get real() { return realOn(); }, set real(v) { setReal(v); }, siteSoundNear };
})();
