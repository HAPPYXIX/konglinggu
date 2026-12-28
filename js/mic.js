// 麥克風聽真的鼓（2026-11-23 x1x 要求）：敲真實的空靈鼓，網站聽到後亮起對應的鋼片。
// 做法：
//   1. 每 12 毫秒看一次麥克風音量，音量突然變大＝敲了一下（起音）。
//   2. 起音後約 0.09 秒，比較「敲之前」和「敲之後」的頻譜，取新增最多的頻率（前一個音還在響也不會搞混）。
//   3. 跟 x1x 那顆鼓實測的 8 個音高（js/drum-samples.js 的 realMidi）比，差不到半音就算那一片。
//      只認這顆鼓的音域（說話聲常落在低八度，會誤認）；1 和高音 1 的泛音會互相混，看低八度有沒有能量來分。
//   4. 發出 "drum:mic" 事件，目前看得到的鼓會亮（不出聲）；跟著敲、課堂活動、遊戲都當作學生敲了那一片。
// 網站自己放出來的鼓聲（示範、遊戲出題）會被麥克風聽到，那段時間的起音不算（Drum.siteSoundNear）。
// 開關：所有 .mic-toggle（曲目練習設定、課堂活動、遊戲挑戰的麥克風按鈕，鼓靈感應分頁的「開始感應」），
// 不記住，每次都要自己打開（要麥克風權限）。
(function () {
  const KEYS = ["1", "2", "3", "4", "5", "6", "7", "H"];
  const NAME = { 1: "1", 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", H: "高音1" };
  const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
  // 目標音高：x1x 的鼓實測值；沒有錄音資料時用標準 C5～C6
  const TARGET = KEYS.map((k, i) => {
    const s = window.DRUM_SAMPLES && window.DRUM_SAMPLES[k];
    return { key: k, midi: s && s.realMidi ? s.realMidi : 72 + SCALE[i] };
  });
  const TOL = 0.55;          // 容許差多少半音
  const POLL = 12;           // 毫秒
  const WAIT = 0.09;         // 起音後多久判斷音高（秒）
  const GAP = 0.09;          // 兩下之間至少隔多久（秒）
  // 環境（靈敏度）：鼓靈感應分頁可選，存在 localStorage。min = 音量太小的不算（RMS）；
  // over = 要比背景大幾倍；clear = 鋼片聲很「純」（能量集中在一個音高），雜音低於這個比例不算
  const SENS = {
    // 2026-11-23 x1x 實測：真的麥克風收到的音量比錄音小很多（約 -40 dB），原本 min 0.006 全被擋掉 → 改低，主要靠「比背景大幾倍」
    quiet: { min: 0.0005, over: 3, clear: 0.35 },
    normal: { min: 0.001, over: 3.5, clear: 0.42 },
    noisy: { min: 0.004, over: 5, clear: 0.55 },
  };
  const SENS_KEY = "kongling-mic-sens";
  let sens = "normal";
  try { if (SENS[localStorage.getItem(SENS_KEY)]) sens = localStorage.getItem(SENS_KEY); } catch (e) {}
  let level = 0, onsetLevel = 0;
  // 偵測細節（鼓靈感應頁顯示）：每一下聽到什麼、為什麼沒算
  const db = (x) => Math.round(20 * Math.log10(x + 1e-9));
  function dbg(o) { window.dispatchEvent(new CustomEvent("drum:mic-debug", { detail: Object.assign({ level: db(onsetLevel), floor: db(floor) }, o) })); }

  let ac = null, stream = null, an = null, timer = null, on = false;
  let td = null, fd = null, prevSpec = null, specBefore = null;
  let floor = 0.002, hist = [], lastOnset = -1, pendingAt = 0;

  const f2m = (f) => 69 + 12 * Math.log2(f / 440);

  function setState(text) {
    document.querySelectorAll(".mic-state").forEach((s) => (s.textContent = text));
  }
  // 開關可以是勾選框或按鈕（aria-pressed）；按鈕裡有 .ls-mic-t 的換字
  function setChecks(v) {
    document.querySelectorAll(".mic-toggle").forEach((c) => {
      if (c.type === "checkbox") c.checked = v;
      else c.setAttribute("aria-pressed", v ? "true" : "false");
      const t = c.querySelector(".ls-mic-t");
      if (t) t.textContent = v ? "停止感應" : "開始感應";
    });
    window.dispatchEvent(new CustomEvent("drum:mic-onoff", { detail: { on: v } }));
  }

  async function start() {
    if (on) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setChecks(false);
      setState("（這個瀏覽器不能用麥克風）");
      return;
    }
    on = true;
    setChecks(true);
    setState("（開啟中…）");
    try {
      ac = Drum.audio();
      if (ac.state === "suspended") await ac.resume();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (!on) { stream.getTracks().forEach((t) => t.stop()); return; }
      const src = ac.createMediaStreamSource(stream);
      an = ac.createAnalyser();
      an.fftSize = 8192;
      an.smoothingTimeConstant = 0;
      src.connect(an); // 不接到喇叭
      td = new Float32Array(an.fftSize);
      fd = new Float32Array(an.frequencyBinCount);
      prevSpec = null; specBefore = null; hist = []; lastOnset = -1; pendingAt = 0; floor = 0.002;
      timer = setInterval(poll, POLL);
      setState("（聽音中）");
    } catch (e) {
      stop();
      setState(e && e.name === "NotAllowedError" ? "（沒有麥克風權限）" : "（找不到麥克風）");
    }
  }

  function stop() {
    on = false;
    clearInterval(timer);
    timer = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    an = null;
    setChecks(false);
    setState("");
  }

  function spectrum() {
    an.getFloatFrequencyData(fd);
    const p = new Float32Array(fd.length);
    for (let i = 0; i < fd.length; i++) p[i] = Math.pow(10, fd[i] / 10); // dB → 功率
    return p;
  }

  function poll() {
    if (!an) return;
    const t = ac.currentTime;
    an.getFloatTimeDomainData(td);
    // 最近 16 毫秒的音量（陣列最後面是最新的）
    const n = Math.floor(ac.sampleRate * 0.016);
    let sum = 0;
    for (let i = td.length - n; i < td.length; i++) sum += td[i] * td[i];
    const e = Math.sqrt(sum / n);
    level = e;
    const S = SENS[sens];
    hist.push({ t, e });
    while (hist.length && hist[0].t < t - 0.1) hist.shift();
    let mn = Infinity;
    for (let i = 0; i < hist.length - 2; i++) mn = Math.min(mn, hist[i].e);

    const spec = spectrum();
    if (pendingAt) {
      if (t >= pendingAt) { judge(spec, pendingAt - WAIT); pendingAt = 0; }
    } else if (e > S.min && e > floor * S.over && mn < Infinity && e > mn * 1.8 && t - lastOnset > GAP) {
      lastOnset = t;
      specBefore = prevSpec;
      pendingAt = t + WAIT;
      onsetLevel = e;
    }
    // 背景音量慢慢跟（只在安靜時更新）
    if (e < floor * 2) floor = floor * 0.98 + e * 0.02;
    prevSpec = spec;
  }

  function judge(spec, tOnset) {
    if (window.Drum && Drum.siteSoundNear && Drum.siteSoundNear(tOnset)) return dbg({ why: "site" }); // 網站自己的聲音
    const sr = ac.sampleRate, N = an.fftSize;
    const bin = (f) => Math.round((f * N) / sr);
    const lo = bin(230), hi = bin(1500);
    const d = new Float32Array(spec.length);
    for (let i = 0; i < spec.length; i++) d[i] = Math.max(0, spec[i] - (specBefore ? specBefore[i] : 0));
    let best = lo;
    for (let i = lo; i <= hi; i++) if (d[i] > d[best]) best = i;
    if (d[best] <= 0) return dbg({ why: "nopitch" });
    // 音色清不清楚：峰值附近的能量佔整段的比例（手碰到、敲桌子這類雜音很低）
    let tot = 0, near = 0;
    for (let i = lo; i <= hi; i++) { tot += d[i]; if (Math.abs(i - best) <= 4) near += d[i]; }
    const clear = near / (tot + 1e-12);
    if (clear < SENS[sens].clear) return dbg({ why: "unclear", freq: Math.round(((best) * ac.sampleRate) / an.fftSize), clear: Math.round(clear * 100) });
    // 拋物線內插，頻率更準
    const a = d[best - 1], b = d[best], c = d[best + 1];
    const off = a - 2 * b + c !== 0 ? (0.5 * (a - c)) / (a - 2 * b + c) : 0;
    let f = ((best + off) * sr) / N;
    // 泛音保護：低八度（或低 12 度）那裡也有明顯能量，就是低的那個音
    for (const div of [2, 3]) {
      const j = bin(f / div);
      if (j >= bin(200)) {
        const pk = Math.max(d[j - 1], d[j], d[j + 1]);
        if (pk > b * 0.18) { f = f / div; break; }
      }
    }
    const m = f2m(f);
    let hit = null, err = Infinity;
    // 只認這顆鼓的音域（C5～C6）。原本也試低／高八度（別顆鼓），但說話聲的諧波會被誤認，2026-11-23 拿掉
    for (const k of [0]) {
      for (const tg of TARGET) {
        const x = Math.abs(m - (tg.midi + k));
        if (x < err) { err = x; hit = tg; }
      }
      if (err <= TOL) break;
    }
    if (!hit || err > TOL) return dbg({ why: "nomatch", freq: Math.round(f), key: hit && hit.key, cents: Math.round(err * 100), clear: Math.round(clear * 100) });
    dbg({ why: "ok", freq: Math.round(f), key: hit.key, cents: Math.round(err * 100), clear: Math.round(clear * 100) });
    setState("（聽到 " + NAME[hit.key] + "）");
    window.dispatchEvent(new CustomEvent("drum:mic", { detail: { key: hit.key, t: tOnset, freq: f, cents: Math.round(err * 100), clear: Math.round(clear * 100) } }));
  }

  function bind() {
    document.querySelectorAll(".mic-toggle").forEach((c) => {
      if (c.type === "checkbox") {
        c.checked = false;
        c.addEventListener("change", () => (c.checked ? start() : stop()));
      } else c.addEventListener("click", () => (on ? stop() : start()));
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.DrumMic = {
    start, stop,
    get on() { return on; },
    get level() { return on ? level : 0; }, // 最近的音量（RMS），給音量條用
    get floor() { return on ? floor : 0; }, // 背景音量（RMS）
    get sens() { return sens; },
    set sens(v) { if (SENS[v]) { sens = v; try { localStorage.setItem(SENS_KEY, v); } catch (e) {} } },
  };
})();
