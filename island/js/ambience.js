// 空靈島環境音（2026-12-15 試做）：螢火森林一帶的微風、樹葉、鳥鳴、夜晚蟲鳴，讓空靈鼓退到背景
// - 自己一條音量線直接接喇叭，不經過鼓聲的 SND.out，也不改鼓聲系統；拿掉這個檔或 island.js 裡兩行 ISLAND_AMB 就完全關掉
// - 微風（風1）是程式合成；樹葉、鳥、蟲是 js/ambience-samples.js 裡的 Pixabay 音檔（來源見 AUDIO_CREDITS.md）
// - 2026-12-15 第二輪：水世界加海浪（浪3）、瀑布山壁的瀑布（瀑2，越近越大）、水下低沉聲＋氣泡（水下1），三個都是程式合成，參數跟試聽頁一樣
// - 第二輪下載的兩個 Pixabay 音檔：鷗1（沙灘偶爾的海鷗）、溪B（空島南端雲瀑的小水池和小溪）
// - 時間和天氣選單最下面多一排「環境音 開／關」，記在 localStorage kongling-island-amb；網址加 ?amb=1.5 可以調整整體音量倍數，?amb=0 關掉
(function () {
  'use strict';
  var KEY = 'kongling-island-amb';
  var WIND_GAIN = 0.032 * 1.5;          // 風1：評估的 −30 dB 起點 × 使用者選的 1.5 倍
  var LEAF_GAIN = 0.2, BUG_GAIN = 0.2, BIRD_GAIN = 0.3;
  var LEAD = 1105 / 24000;              // MP3 編碼器在開頭加的空白（瀏覽器沒有自動去掉時才用）
  var o = null, ac = null, bus = null, duckG = null, lp = null, L = {}, S = {}, loading = false, birdT = 10, lastT = 0, timer = 0;
  var WAVE_GAIN = 0.55, FALL_GAIN = 0.5, UNDER_GAIN = 0.9;   // 試聽頁的音量
  var SHORE = 9.3;                      // 水世界中間小島：沙灘到水面的半徑（seaProf 等於 0 的地方）
  var BROOK_GAIN = 0.22, GULL_GAIN = 0.16;
  var NB = {}, waveT = 0, bubT = 4, SYN = {}, gullT = 6;
  var mult = 1, on = true;
  try { var q = new URLSearchParams(location.search).get('amb'); if (q != null && q !== '' && isFinite(+q)) mult = Math.max(0, Math.min(4, +q)); } catch (e) {}
  try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) {}

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function to(g, v, rise) { if (Math.abs(g._v - v) < 0.0005) return; g._v = v; g.gain.setTargetAtTime(v, ac.currentTime, v > g._v0 ? 0.8 : 0.33); g._v0 = v; }
  function gainNode(v) { var g = ac.createGain(); g.gain.value = v || 0; g._v = v || 0; g._v0 = v || 0; return g; }

  // ---------- 程式合成的水聲（2026-12-15 第二輪，跟「空靈島全島環境音試聽」頁同一個做法） ----------
  function noise(type) {
    if (NB[type]) return NB[type];
    var n = ac.sampleRate * 6, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), i;
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, br = 0;
    for (i = 0; i < n; i++) {
      var w = Math.random() * 2 - 1;
      if (type === 'white') d[i] = w * 0.5;
      else if (type === 'pink') { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
      else { br = (br + 0.02 * w) / 1.02; d[i] = br * 3.5; }
    }
    var f = Math.floor(ac.sampleRate * 0.3);
    for (i = 0; i < f; i++) { var k = i / f; d[n - f + i] = d[n - f + i] * Math.cos(k * Math.PI / 2) + d[i] * Math.sin(k * Math.PI / 2); }
    return (NB[type] = b);
  }
  function loopSrc(type) { var s = ac.createBufferSource(); s.buffer = noise(type); s.loop = true; s.loopStart = 0.3; s.loopEnd = s.buffer.duration; s.start(0, Math.random() * 5); return s; }
  function filt(type, f, q) { var x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || 0.7; return x; }
  // 浪3：細碎沙灘浪，約 5 秒一波
  function buildWave() {
    var W = { per: 5, lp: 1500, foam: 0.55, peak: 0.8 };
    var s = loopSrc('pink'), lpf = filt('lowpass', W.lp * 0.4, 0.5), env = gainNode(0);
    var w = loopSrc('white'), hp = filt('highpass', 2500, 0.5), fenv = gainNode(0);
    L.wave = gainNode(0); s.connect(lpf); lpf.connect(env); env.connect(L.wave); w.connect(hp); hp.connect(fenv); fenv.connect(L.wave); L.wave.connect(bus);
    SYN.wave = function () {
      var t = ac.currentTime, per = W.per * (0.85 + Math.random() * 0.3), r = per * 0.42, pk = W.peak * (0.8 + Math.random() * 0.35);
      env.gain.cancelScheduledValues(t); env.gain.setValueAtTime(env.gain.value, t); env.gain.linearRampToValueAtTime(pk * 0.9, t + r); env.gain.setTargetAtTime(0.08, t + r, per * 0.22);
      lpf.frequency.cancelScheduledValues(t); lpf.frequency.setValueAtTime(lpf.frequency.value, t); lpf.frequency.linearRampToValueAtTime(W.lp, t + r); lpf.frequency.setTargetAtTime(W.lp * 0.35, t + r, per * 0.2);
      fenv.gain.cancelScheduledValues(t); fenv.gain.setValueAtTime(0, t); fenv.gain.setValueAtTime(0, t + r * 0.85); fenv.gain.linearRampToValueAtTime(W.foam * pk, t + r + 0.15); fenv.gain.setTargetAtTime(0, t + r + 0.2, per * 0.14);
      return per;
    };
  }
  // 瀑2：明亮水簾
  function buildFall() {
    var p = loopSrc('pink'), b = loopSrc('brown'), w = loopSrc('white');
    var lpf = filt('lowpass', 4500, 0.4), pg = gainNode(1), bg = gainNode(0.25), wg = gainNode(0.7 * 0.35), hp = filt('highpass', 3000, 0.5);
    p.connect(pg); pg.connect(lpf); b.connect(bg); bg.connect(lpf); w.connect(hp); hp.connect(wg); wg.connect(lpf);
    var lfo = ac.createOscillator(), lg = ac.createGain(); lg.gain.value = 0.08; lfo.frequency.value = 0.23; lfo.connect(lg); lg.connect(pg.gain); lfo.start();
    L.fall = gainNode(0); lpf.connect(L.fall); L.fall.connect(bus); SYN.fallLp = lpf;
  }
  // 水下1：低沉＋氣泡（不經過水下悶音濾波，直接接到 duckG）
  function buildUnder() {
    var b = loopSrc('brown'), p = loopSrc('pink'), lpf = filt('lowpass', 260, 1.2), bg = gainNode(1), pg = gainNode(0.25);
    b.connect(bg); bg.connect(lpf); p.connect(pg); pg.connect(lpf);
    var lfo = ac.createOscillator(), lg = ac.createGain(); lg.gain.value = 260 * 0.35; lfo.frequency.value = 0.07; lfo.connect(lg); lg.connect(lpf.frequency); lfo.start();
    L.under = gainNode(0); lpf.connect(L.under);
    var ub = gainNode(0); L.under.connect(ub); ub.connect(duckG); SYN.ub = ub;
    SYN.bub = gainNode(0.5); var blp = filt('lowpass', 1800, 0.5); SYN.bub.connect(blp); blp.connect(L.under);
  }
  function bubble(t, f0) {
    var o2 = ac.createOscillator(), g = gainNode(0); o2.type = 'sine';
    o2.frequency.setValueAtTime(f0, t); o2.frequency.exponentialRampToValueAtTime(f0 * 2.4, t + 0.06);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o2.connect(g); g.connect(SYN.bub); o2.start(t); o2.stop(t + 0.12);
  }
  function burst() { var t = ac.currentTime + 0.05, n = 3 + Math.floor(Math.random() * 7); for (var i = 0; i < n; i++) bubble(t + i * (0.05 + Math.random() * 0.12), 300 + Math.random() * 500); }

  function build() {
    ac = o.SND.ac;
    bus = gainNode(0); duckG = gainNode(1); lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
    bus.connect(lp); lp.connect(duckG); duckG.connect(ac.destination);
    // 風1：低沉、平穩的微風（跟試聽頁同一個做法）
    var n = ac.sampleRate * 4, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), l = 0, i;
    for (i = 0; i < n; i++) { l = l * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = l * 6; }
    var fade = Math.floor(ac.sampleRate * 0.05);
    for (i = 0; i < fade; i++) { var k = i / fade; d[n - fade + i] = d[n - fade + i] * (1 - k) + d[i] * k; }
    var src = ac.createBufferSource(); src.buffer = b; src.loop = true;
    var f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.5;
    var sway = gainNode(0.875), lfo = ac.createOscillator(), dep = ac.createGain(), lfoF = ac.createGain();
    lfo.frequency.value = 0.06; dep.gain.value = 0.125; lfo.connect(dep); dep.connect(sway.gain);
    lfoF.gain.value = 210; lfo.connect(lfoF); lfoF.connect(f.frequency);
    L.wind = gainNode(0);
    src.connect(f); f.connect(sway); sway.connect(L.wind); L.wind.connect(bus);
    src.start(); lfo.start();
    L.leaves = gainNode(0); L.leaves.connect(bus);
    L.crickets = gainNode(0); L.crickets.connect(bus);
    L.bird = gainNode(1); L.bird.connect(bus);
    L.brook = gainNode(0); L.brook.connect(bus);
    L.gull = gainNode(1); L.gull.connect(bus);
    // 水聲第一次進水世界才建（空島用不到，不佔手機效能）
  }
  function buildSea() { if (SYN.built) return; SYN.built = true; buildWave(); buildFall(); buildUnder(); }
  function loadSamples() {
    if (loading) return; loading = true;
    function decode() {
      var A = window.AMB_SAMPLES; if (!A || !window.atob) return;
      Object.keys(A).forEach(function (k) {
        var bin = atob(A[k].data), u = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        function done(buf) {
          var st = buf.duration > A[k].dur + 0.03 ? LEAD : 0;
          S[k] = { buf: buf, st: st, end: Math.min(buf.duration, st + A[k].dur) };
          if (A[k].loop) {
            var s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = st; s.loopEnd = S[k].end;
            s.connect(L[k]); s.start(0, st + Math.random() * A[k].dur * 0.8);
          }
        }
        try { var p = ac.decodeAudioData(u.buffer, done, function () {}); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      });
    }
    if (window.AMB_SAMPLES) decode();
    else { var sc = document.createElement('script'); sc.src = 'js/ambience-samples.js'; sc.onload = decode; document.head.appendChild(sc); }
  }
  function chirp(v, key, spread) {
    var B = S[key || 'bird']; if (!B) return; spread = spread || 0.08;
    var s = ac.createBufferSource(), g = gainNode(v * Math.pow(10, (Math.random() * 6 - 3) / 20)), out = g;
    s.buffer = B.buf; s.playbackRate.value = 1 - spread + Math.random() * spread * 2;
    if (ac.createStereoPanner) { var p = ac.createStereoPanner(); p.pan.value = Math.random() * 1.4 - 0.7; g.connect(p); out = p; }
    s.connect(g); out.connect(L[key || 'bird']);
    s.start(ac.currentTime + 0.02, B.st, B.end - B.st);
  }
  function tick() {
    if (!o || !o.SND.ac || o.SND.ac.state !== 'running') return;
    if (!ac) { build(); loadSamples(); }
    var now = ac.currentTime, dt = Math.min(1, lastT ? now - lastT : 0.25); lastT = now;
    var z = o.zone(), sky = o.sky(), quiet = !on || mult <= 0 || document.hidden || o.quiet(), under = o.under();
    to(bus, quiet ? 0 : mult);
    lp.frequency.setTargetAtTime(under ? 520 : 18000, now, 0.2);
    var dF = Math.hypot(o.player.x - o.forest.x, o.player.z - o.forest.z);
    var inSky = z === 'sky', near = inSky ? clamp01((26 - dF) / 16) : 0;   // 森林中心 10 公尺內最大，26 公尺外沒有
    to(L.wind, z === 'cave' ? 0 : WIND_GAIN * (under ? 0.6 : 1));
    to(L.leaves, under ? 0 : LEAF_GAIN * near * (sky === 'night' ? 0.6 : 1));
    to(L.crickets, under ? 0 : BUG_GAIN * near * (sky === 'night' ? 1 : sky === 'dusk' ? 0.35 : 0));
    // ---------- 水世界：海浪、瀑布山壁、水下 ----------
    var inSea = z === 'sea' && o.sea;
    if (inSea) buildSea();
    var dC = 999;
    if (SYN.built) {
      var sx = 0, sz = 0, dFall = 999;
      if (inSea) {
        sx = o.player.x - o.sea.x; sz = o.player.z - o.sea.z; dC = Math.hypot(sx, sz);
        var cl = o.cliff && o.cliff(); if (cl) dFall = Math.hypot(sx - cl.x, sz - cl.z) - (cl.r || 0);
      }
      var shore = inSea ? clamp01((30 - Math.abs(dC - SHORE)) / 22) : 0;   // 沙灘線 8 公尺內最大，30 公尺外沒有
      to(L.wave, WAVE_GAIN * shore * (under ? 0.3 : 1));
      waveT -= dt; if (waveT <= 0) waveT = SYN.wave();
      var fk = inSea ? clamp01((40 - dFall) / 32) : 0; fk = fk * fk;          // 瀑布：8 公尺內最大、40 公尺外沒有，越近越大
      to(L.fall, FALL_GAIN * fk * (under ? 0.5 : 1));
      SYN.fallLp.frequency.setTargetAtTime(4500 * (0.25 + 0.75 * fk), now, 0.3);
      var uw = inSea && under ? UNDER_GAIN : 0;
      to(L.under, uw); to(SYN.ub, quiet ? 0 : mult);
      bubT -= dt; if (bubT <= 0) { bubT = 3 + Math.random() * 7; if (uw && !quiet) burst(); }
    }
    // ---------- 溪B：空島南端雲瀑的小水池到島邊的小溪，離溪 4 公尺內最大、18 公尺外沒有 ----------
    var fl = o.falls && o.falls(), bk = 0;
    if (inSky && fl && fl.e) {
      var ax = fl.px, az = fl.pz, bx = fl.ca * fl.e, bz = fl.sa * fl.e, vx = bx - ax, vz = bz - az;
      var u = clamp01(((o.player.x - ax) * vx + (o.player.z - az) * vz) / (vx * vx + vz * vz));
      var dS = Math.hypot(o.player.x - (ax + vx * u), o.player.z - (az + vz * u));
      bk = clamp01((18 - dS) / 14);
    }
    to(L.brook, BROOK_GAIN * bk * bk * (under ? 0.5 : 1));
    // ---------- 鷗1：水世界沙灘白天、黃昏，每 15 到 40 秒偶爾叫一次 ----------
    gullT -= dt;
    if (gullT <= 0) {
      gullT = 15 + Math.random() * 25;
      var gs = SYN.built && inSea && !under && !quiet ? clamp01((30 - Math.abs(dC - SHORE)) / 22) : 0;
      if (gs > 0.15 && sky !== 'night') chirp(GULL_GAIN * gs, 'gull', 0.06);
    }
    birdT -= dt;
    if (birdT <= 0) {
      birdT = 8 + Math.random() * 17;                                   // 每 8 到 25 秒一聲
      var bn = inSky && !under && !quiet ? clamp01((24 - dF) / 14) : 0;
      if (bn > 0 && (sky === 'day' || (sky === 'dusk' && Math.random() < 0.5))) chirp(BIRD_GAIN * bn);
    }
  }
  function duck() {   // 空靈鼓響的時候，環境音降 4 dB，1.5 秒後慢慢回來
    if (!duckG) return;
    var t = ac.currentTime; duckG.gain.cancelScheduledValues(t); duckG.gain.setTargetAtTime(0.63, t, 0.05); duckG.gain.setTargetAtTime(1, t + 1.5, 0.6);
  }
  function setOn(v) {
    on = !!v; try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch (e) {}
    rows.forEach(sync); tick();
  }
  var rows = [];
  function sync(row) { row.querySelectorAll('[data-amb]').forEach(function (b) { b.setAttribute('aria-checked', String((b.dataset.amb === 'on') === on)); }); }
  function mountUI(box) {
    if (!box) return null;
    if (!document.getElementById('ambCss')) {
      var st = document.createElement('style'); st.id = 'ambCss';
      st.textContent = '.sm-amb{grid-template-columns:auto repeat(2,1fr);align-items:center;padding-top:10px;margin-top:10px;border-top:1px dashed var(--line)}' +
        '.sm-amb>b{font-family:var(--serif);font-size:15px;color:var(--gold);padding:0 6px 0 4px;line-height:1.2}.sm-amb>b small{display:block;font-size:11px;font-weight:400;color:var(--sub)}' +
        '.sm-row.sm-amb button{min-height:44px;flex-direction:row}';
      document.head.appendChild(st);
    }
    var row = document.createElement('div'); row.className = 'sm-row sm-amb'; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-label', '環境音');
    row.innerHTML = '<b>環境音<small>風、樹葉、鳥、蟲、海浪、水聲</small></b>' +
      '<button type="button" role="radio" data-amb="on" aria-checked="false"><span>開</span></button>' +
      '<button type="button" role="radio" data-amb="off" aria-checked="false"><span>關</span></button>';
    row.addEventListener('click', function (ev) { var b = ev.target.closest('[data-amb]'); if (b) setOn(b.dataset.amb === 'on'); });
    box.appendChild(row); rows.push(row); sync(row); return row;
  }
  function init(opts) {
    o = opts; if (opts.menu) mountUI(opts.menu);
    timer = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
  }
  window.ISLAND_AMB = { init: init, duck: duck, tick: tick, setOn: setOn, mountUI: mountUI,
    state: function () { return { on: on, mult: mult, built: !!ac, loaded: Object.keys(S), gains: ac ? { bus: bus._v, wind: L.wind._v, leaves: L.leaves._v, crickets: L.crickets._v, brook: L.brook._v, wave: L.wave ? L.wave._v : null, fall: L.fall ? L.fall._v : null, under: L.under ? L.under._v : null } : null, birdIn: birdT }; } };
})();
