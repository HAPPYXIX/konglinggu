// 空靈達人（2026-12-05 第一階段，不含麥克風）：空靈鼓網站的節奏遊戲畫面與流程。
// 判定、計分、分段都在 js/rhythm-engine.js（純邏輯）；進度存檔在 js/rhythm-progress.js。
// 這個檔只負責：設定頁、跑譜（canvas）、空靈鼓轉接器（Drum.create）、倒數／節拍器、暫停、結算、闖關選關頁、延遲校正。
//
// 入口：曲目練習「空靈達人」按鈕（帶入目前曲目）、頁首「空靈達人」按鈕（闖關選單，2026-12-05 從遊戲挑戰拉出來）。
// 測試用網址：?daren=<曲目id> 直接開設定頁；再加 &autostart=1 直接開始（略過倒數）。
// 主時鐘是 AudioContext.currentTime（瀏覽器還沒允許出聲時，暫時用 performance.now 代替，一允許就無縫接回音訊時鐘）。
(function () {
  if (!window.RhythmEngine || !window.RhythmProgress || !window.Drum || !window.JP) return;
  const RE = window.RhythmEngine;
  // 兩種畫面（2026-12-09）：flow＝橫向（音符由右往左流過來，原本的版本）、fall＝落下（音符從上往下掉）。
  // 名稱先暫定，改這裡就好。星星、解鎖、徽章兩種畫面各存各的。
  const STYLES = {
    flow: { name: "行雲", how: "橫向", line: "音符從右邊流過來，碰到左邊的線時敲" },
    fall: { name: "落星", how: "落下", line: "音符從上面掉下來，碰到下面的線時敲" },
  };
  const PROG = {
    flow: RhythmProgress.createProgress(),
    fall: RhythmProgress.createProgress({ key: "kongling-rhythm-progress-fall" }),
  };
  let P = PROG.flow;
  const FALL_LEVELS = { normal: "一般", hand: "同手隨機", all: "全部隨機" };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const LEAD = 2.0; // 預見秒數：音符從右邊出現到判定線約 2 秒（不隨速度縮短）
  const POPUP_LIFE = 750; // 判定字樣停留毫秒
  const SPEED_NAMES = { 0.5: "50%", 0.75: "75%", 1: "100%" };

  // ---------- 音位色：依唱名（Do～Si）定色，八度用深淺區分（卡林巴之後也能共用） ----------
  const PITCH = { 1: "#2f8fe0", 2: "#13a398", 3: "#4fae3b", 4: "#e2b007", 5: "#f07f1a", 6: "#ea5a6a", 7: "#9b62d6" };
  const HAND_COLOR = { L: "#2f6db5", R: "#c0601a" }; // 珠的外框：左右手教學色
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)));
    return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  function colorOf(deg, oct) {
    const base = PITCH[deg] || "#888888";
    return oct > 0 ? shade(base, 0.4) : oct < 0 ? shade(base, -0.35) : base;
  }
  function inkOn(hex) {
    const n = parseInt(hex.slice(1), 16);
    const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return l > 0.62 ? "#1b1d22" : "#ffffff";
  }

  // ---------- 空靈鼓轉接器（規格 9.3）：引擎不認識鼓，只透過這裡 ----------
  const host = document.createElement("div");
  host.id = "rg-drum";
  host.className = "drum-host rg-drum";
  const drum = Drum.create(host, { onHit });
  drum.setSticks(false);
  drum.svg.setAttribute("viewBox", "-60 -30 1020 990"); // 不用鼓棒，裁掉下方
  const KEY_DEG = { 1: [1, 0], 2: [2, 0], 3: [3, 0], 4: [4, 0], 5: [5, 0], 6: [6, 0], 7: [7, 0], H: [1, 1] };
  const adapter = {
    keys: Drum.KEYS.slice(),
    color: (key) => colorOf(...KEY_DEG[key]),
    hand: (key) => JP.HAND(key),
    wrong: (key) => drum.wrong(key),
    highlight: (key) => drum.showNext(key),
    tick: (when, strong) => Drum.tick(when, strong),
  };
  // 鋼片中心數字圈、下一音提示改用音位色（只影響遊戲裡這面鼓；曲目練習的鼓面維持左右手藍橘）
  const tongueCss = document.createElement("style");
  tongueCss.textContent = adapter.keys.map((k) => `#rg-drum .tongue[data-key="${k}"] > circle:not(.ddot){stroke:${adapter.color(k)}} #rg-drum .tongue[data-key="${k}"] .next{stroke:${adapter.color(k)}}`).join("\n");
  document.head.appendChild(tongueCss);

  // 珠上的字：簡譜數字或唱名；up／down = 上下加點，acc = 升降
  function noteText(n, mode) {
    const main = mode === "sol" ? JP.SOLFA[n.deg] : String(n.deg);
    return { main, up: Math.max(0, n.oct), down: Math.max(0, -n.oct), acc: n.acc > 0 ? "#" : n.acc < 0 ? "b" : "" };
  }
  const keyName = (k) => (k === "H" ? "高音 1（高音Do）" : `${k}（${JP.SOLFA[+k]}）`);

  // ---------- 狀態 ----------
  const saved = P.loadSettings();
  const set = {
    mode: "challenge", // challenge 闖關／wait 等待模式
    speed: [0.5, 0.75, 1].includes(saved.speed) ? saved.speed : 0.75,
    judge: saved.judge === "loose" ? "loose" : "standard",
    label: saved.label === "sol" ? "sol" : "num",
    outline: saved.outline !== false,
    metro: saved.metro !== false,
    count: saved.count !== false,
    from: 1, to: 1, repeats: 1,
    style: saved.style === "fall" ? "fall" : "flow", // 畫面：橫向／落下
    fallLevel: FALL_LEVELS[saved.fallLevel] ? saved.fallLevel : "normal", // 落下式難度：一般／同手隨機／全部隨機
    hint: saved.hint !== false, // 鼓面圈出下一個要敲的音位
  };
  if (saved.mode === "wait") set.mode = "wait";
  P = PROG[set.style];
  function saveSettings() {
    P.saveSettings({ mode: set.mode, speed: set.speed, judge: set.judge, label: set.label, outline: set.outline, metro: set.metro, count: set.count, style: set.style, fallLevel: set.fallLevel, hint: set.hint });
  }
  function setStyle(st) {
    set.style = st === "fall" ? "fall" : "flow";
    P = PROG[set.style];
    if (root) root.classList.toggle("is-fall", set.style === "fall");
    saveSettings();
  }
  let root = null;
  const g = {
    phase: "idle", // idle／setup／play／paused／result／calib
    song: null, chart: null, from: "practice", prevView: null, prevScroll: 0,
    sess: null, t0: 0, st: 0, pausedSt: 0, nextBeat: 0, countStart: 0, countEnd: 0, bpb: 4,
    laps: [], news: { newBest: false, badges: [], unlocked: [], saveFailed: false },
    popups: [], bursts: [], flash: null, holding: false, lastNext: undefined,
    offset: P.loadOffset(), raf: 0, calib: null, autostart: false,
    reps: RE.createRepeatMemory({ full: 1, part: 4 }), // 重複次數：全曲／分段各記各的
    countEndT: 0, // 倒數結束（＝開始或接續）的樂曲時間（秒）
    advOpen: false, // 設定頁「進階設定」這次有沒有展開（不存檔，每次進遊戲都收合）
  };
  const lag = () => Math.max(g.offset.pad, g.offset.key, 0) + 0.03; // 判錯過時多等一下，讓延遲補償後的敲擊還趕得上

  // ---------- 時鐘 ----------
  const clk = { mode: null, off: 0 };
  function clockNow() {
    const ac = Drum.audio();
    const perf = performance.now() / 1000;
    if (ac.state === "running") {
      if (clk.mode === "perf") {
        // 從替代時鐘接回音訊時鐘：把起點平移，樂曲時間不跳
        const shift = ac.currentTime - (perf + clk.off);
        g.t0 += shift;
        if (g.calib) g.calib.t0 += shift;
      }
      clk.mode = "audio";
      return ac.currentTime;
    }
    if (clk.mode !== "perf") { clk.off = (clk.mode === "audio" ? ac.currentTime : 0) - perf; clk.mode = "perf"; }
    return perf + clk.off;
  }
  const audioOk = () => clk.mode === "audio";

  // ---------- 畫面骨架 ----------
  const view = $("#view-daren");
  if (!view) return;
  view.innerHTML = `
  <div class="rg" id="rg">
    <div class="rg-screen rg-setup" data-screen="setup" hidden></div>
    <div class="rg-screen rg-play" data-screen="play" hidden>
      <div class="rg-hud">
        <div class="rg-hud-title"><b class="rg-h-title"></b><span class="rg-h-sub"></span></div>
        <div class="rg-hud-stats">
          <span class="rg-h-combo">連擊 <b>0</b></span>
          <span class="rg-h-bar">第 1 小節</span>
          <span class="rg-h-lap" hidden></span>
          <span class="rg-h-wrong" hidden></span>
        </div>
        <div class="rg-hud-btns">
          <button type="button" class="rg-hbtn rg-h-label" title="切換珠上的字：簡譜數字／唱名"></button>
          <button type="button" class="rg-hbtn rg-h-hint" aria-pressed="true" title="提示開關：鼓面圈出下一個要敲的音">提示</button>
          <button type="button" class="rg-hbtn rg-h-metro" aria-pressed="true" title="節拍器開關">節拍器</button>
          <button type="button" class="rg-hbtn rg-h-done" hidden>練好了</button>
          <button type="button" class="rg-hbtn rg-h-pause primary" title="暫停（Esc 或空白鍵）">❚❚ 暫停</button>
        </div>
        <div class="rg-progress" aria-hidden="true"><i></i></div>
      </div>
      <div class="rg-track-wrap">
        <canvas class="rg-track" aria-label="跑譜：音符由右往左跑到判定線時敲"></canvas>
        <div class="rg-track-tip" aria-live="polite"></div>
      </div>
      <div class="rg-drum-wrap"><p class="rg-kb">鍵盤 <kbd>1</kbd>～<kbd>7</kbd>　<kbd>8</kbd> = 高音 1</p></div>
      <div class="rg-overlay rg-pause-menu" hidden>
        <div class="rg-dialog">
          <h3>暫停中</h3>
          <p class="rg-pause-why"></p>
          <div class="rg-dialog-btns">
            <button type="button" class="btn primary" data-act="resume">繼續</button>
            <button type="button" class="btn" data-act="restart">重來</button>
            <button type="button" class="btn" data-act="finish-laps" hidden>練好了，看統計</button>
            <button type="button" class="btn" data-act="to-setup">改設定</button>
            <button type="button" class="btn ghost" data-act="exit">離開</button>
          </div>
        </div>
      </div>
      <div class="rg-overlay rg-tap-start" hidden>
        <button type="button" class="btn primary rg-tap-btn">點一下，打開聲音</button>
      </div>
    </div>
    <div class="rg-screen rg-result" data-screen="result" hidden></div>
  </div>`;
  root = $("#rg", view);
  root.classList.toggle("is-fall", set.style === "fall");
  const scr =(name) => $(`[data-screen="${name}"]`, root);
  $(".rg-drum-wrap", root).prepend(host);
  const cv = $(".rg-track", root);
  const c2 = cv.getContext("2d");
  let cvW = 0, cvH = 0, dpr = 1;

  function showScreen(name) {
    $$(".rg-screen", root).forEach((s) => (s.hidden = s.dataset.screen !== name));
    if (name === "play") requestAnimationFrame(resizeCanvas);
  }

  // ---------- 進入／離開遊戲 ----------
  function allSongs() {
    let mine = [];
    try { mine = JSON.parse(localStorage.getItem("kongling-my-songs") || "[]").map((s) => ({ ...s, mine: true })); } catch (e) {}
    const temp = window.__app && __app.st.temp ? [__app.st.temp] : [];
    return [...SONGS, ...mine, ...temp];
  }
  function openGame(song, { from = "practice" } = {}) {
    if (!song) return;
    if (g.phase !== "idle") stopRun();
    else {
      const cur = $(".view.is-on");
      g.prevView = cur ? cur.id : "view-practice";
      g.prevScroll = scrollY;
    }
    g.from = from;
    if (window.__app && __app.st.mode !== "idle") __app.stop(); // 曲目練習正在播放／跟著敲 → 停下
    Drum.cancelAll();
    document.dispatchEvent(new CustomEvent("play:leave")); // 其他遊戲停下
    if (window.DrumMic && DrumMic.on) DrumMic.stop(); // 第一階段不用麥克風：進遊戲就關掉，免得學生不知道還在被聽
    loadSong(song);
    g.advOpen = false; // 每次進來，進階設定都先收合
    $$(".view").forEach((v) => v.classList.toggle("is-on", v === view));
    document.documentElement.classList.add("rg-open");
    g.phase = "setup";
    showScreen("setup");
    renderSetup();
    startLoop();
  }
  function loadSong(song) {
    g.song = song;
    g.chart = RE.compile(song, { JP, keyOf: (e) => e.key || null });
    g.bpb = g.chart.beatsPerBar;
    set.from = 1;
    set.to = g.chart.bars.length;
    g.reps.reset();
    set.repeats = g.reps.get(true);
  }
  function exitGame() {
    stopRun();
    g.phase = "idle";
    cancelAnimationFrame(g.raf);
    g.raf = 0;
    document.documentElement.classList.remove("rg-open");
    const prev = document.getElementById(g.prevView || "view-practice") || $("#view-practice");
    $$(".view").forEach((v) => v.classList.toggle("is-on", v === prev));
    scrollTo(0, g.prevScroll || 0);
    if (prev.id === "view-dlevels") renderLevels();
    document.dispatchEvent(new CustomEvent("daren:leave"));
  }
  // 停掉這一局的聲音與計時（不離開畫面）
  function stopRun() {
    Drum.cancelAll();
    drum.cancel({ keepSticks: true });
    drum.showNext(null);
    g.lastNext = undefined;
    g.sess = null;
    g.calib = null;
    $(".rg-pause-menu", root).hidden = true;
    $(".rg-tap-start", root).hidden = true;
    root.classList.remove("is-calib");
  }
  // 分頁按鈕被按到（例如重新整理後還原畫面）：一樣當成離開
  $$(".tab[data-view]").forEach((t) => t.addEventListener("click", () => {
    if (g.phase === "idle") return;
    stopRun();
    g.phase = "idle";
    document.documentElement.classList.remove("rg-open");
    view.classList.remove("is-on");
  }));

  // ---------- 設定頁 ----------
  function chips(name, items, cur) {
    return `<div class="rg-chips" role="group">${items.map(([v, txt]) => `<button type="button" class="chip" data-set="${name}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${txt}</button>`).join("")}</div>`;
  }
  const starHtml = (n) => `<span class="rg-stars-txt" aria-label="${n} 顆星">${"★".repeat(n)}<span class="off">${"☆".repeat(3 - n)}</span></span>`;
  function skipSummary(chart) {
    const m = {};
    chart.notes.filter((n) => n.kind === "skip").forEach((n) => { const l = JP.label(n); m[l] = (m[l] || 0) + 1; });
    return Object.entries(m).map(([k, v]) => `${k} ×${v}`).join("、");
  }
  // 設定頁（2026-12-05 晚間改版）：一屏就能開始。預設只看到曲名、一行說明、最佳成績和「開始」；
  // 玩法、速度、判定、顯示、分段、節拍器、倒數、延遲校正都收在「進階設定」裡（每次進遊戲都先收合，不記住展開狀態）。
  function renderSetup() {
    const c = g.chart, s = g.song;
    const nb = c.bars.length;
    const bpmAt = (sp) => Math.round(c.bpm * sp);
    const body0 = $(".rg-setup-body", root);
    const keepScroll = body0 ? body0.scrollTop : 0;
    const skip = c.skipCount ? `<p class="rg-skip">有 <b>${c.skipCount}</b> 個音鼓上沒有（${esc(skipSummary(c))}），會變成<span class="rg-gray">灰色小珠</span>自動略過，不用敲。</p>` : "";
    const free = c.rhythmFree ? `<p class="rg-skip">這首的簡譜沒有標節奏，每個音先當 1 拍。</p>` : "";
    const sectionChips = [`<button type="button" class="chip" data-sec="all" aria-pressed="${set.from === 1 && set.to === nb}">全曲</button>`]
      .concat(c.sections.length > 1 ? c.sections.map((x) => `<button type="button" class="chip" data-sec="${x.fromBar}-${x.toBar}" aria-pressed="${set.from === x.fromBar && set.to === x.toBar && !(set.from === 1 && set.to === nb)}">${esc(x.name)}（${x.fromBar}～${x.toBar}）</button>`) : [])
      .join("");
    const barOpts = (cur) => c.bars.map((b) => `<option value="${b.index}" ${b.index === cur ? "selected" : ""}>${b.index}</option>`).join("");
    const official = P.isOfficialSong(s.id);
    const lessonTxt = s.mine ? "我的曲目（自由練習）" : s.temp ? "剛轉好的曲子（自由練習）" : s.drill ? "音階練習（自由練習）" : (LESSONS[s.lesson] || "");
    const offTxt = `點鼓面 ${Math.round(g.offset.pad * 1000)} ms・鍵盤 ${Math.round(g.offset.key * 1000)} ms${g.offset.calibrated ? "（已校正）" : "（預設）"}`;
    const best = bestLine();
    // 收合時也看得到目前的選擇（設定會記住上次的，免得不知道自己還在等待模式或 50%）
    const sum = [set.mode === "wait" ? "等待模式" : "闖關", `速度 ${SPEED_NAMES[set.speed]}`, RE.JUDGE[set.judge].name + "判定"]
      .concat(set.hint ? [] : ["提示關"])
      .concat(isFullRange() ? [] : [`第 ${set.from}～${set.to} 小節`]).join("・");
    const fall = set.style === "fall";
    // 畫面（橫向／落下）和落下式難度放在外面就看得到，不用打開進階設定
    const styleRow = `<div class="rg-opt rg-opt-main"><span class="rg-opt-name">畫面</span>${chips("style", Object.entries(STYLES).map(([id, x]) => [id, `${x.name}<small>${x.how}</small>`]), set.style)}</div>`;
    const levelRow = fall ? `<div class="rg-opt rg-opt-main"><span class="rg-opt-name">難度</span>${chips("fallLevel", Object.entries(FALL_LEVELS), set.fallLevel)}
            <p class="rg-help">${set.fallLevel === "normal" ? "每個數字掉在自己的軌道（軌道照鼓面：左手 1 5 3 7、右手 6 2 高音1 4）。" : set.fallLevel === "hand" ? "挑戰：數字會在同一隻手那一邊隨機掉，要看數字找音位。" : "挑戰：數字在 8 條軌道隨機掉，只能看數字找音位。"}</p></div>` : "";
    scr("setup").innerHTML = `
      <div class="rg-setup-inner">
        <div class="rg-setup-body">
        <header class="rg-head">
          <div class="rg-head-txt">
            <p class="rg-kicker">空靈達人・${STYLES[set.style].name}${lessonTxt ? "・" + esc(lessonTxt) : ""}</p>
            <h2>${esc(s.title)}</h2>
            <p class="rg-meta">要敲 <b>${c.hitCount}</b> 個音・${nb} 小節。${fall ? "音符掉到下面的線時" : "音符跑到左邊的線時"}，點鼓面或按鍵盤 1～8。</p>
            ${skip}${free}
          </div>
          <div class="rg-head-btns">
            <button type="button" class="btn ghost small" data-act="levels">${g.from === "play" ? "換一首" : "闖關選單"}</button>
            <button type="button" class="btn ghost small" data-act="exit">離開</button>
          </div>
        </header>
        <div class="rg-main-opts">${styleRow}${levelRow}</div>
        ${best ? `<div class="rg-best">${best}</div>` : ""}
        ${P.writable() ? "" : '<p class="rg-store-warn">這個瀏覽器現在不能存資料（可能是無痕模式）。可以照常玩，但星星可能不會被記住。</p>'}
        <details class="rg-adv"${g.advOpen ? " open" : ""}>
        <summary><span class="rg-adv-name">進階設定</span><span class="rg-adv-sum">${esc(sum)}</span></summary>
        <div class="rg-opts">
          <div class="rg-opt"><span class="rg-opt-name">玩法</span>${chips("mode", [["challenge", "闖關"], ["wait", "等待模式（慢慢練）"]], set.mode)}
            <p class="rg-help">${set.mode === "wait" ? "音符會停在線上等你，敲對才往下走，不會失敗。想拿星星請選「闖關」。" : "音符跑到線上時敲，看你敲得準不準，結束後拿星星。"}</p></div>
          <div class="rg-opt"><span class="rg-opt-name">速度</span>${chips("speed", [[0.5, `50%<small>${bpmAt(0.5)} BPM</small>`], [0.75, `75%<small>${bpmAt(0.75)} BPM</small>`], [1, `100%<small>${bpmAt(1)} BPM</small>`]], set.speed)}
            ${official && !s.drill ? `<p class="rg-help">用 75% 或 100% 拿到 1 顆星，就能打開下一堂。</p>` : ""}</div>
          <div class="rg-opt"><span class="rg-opt-name">判定</span>${chips("judge", [["standard", "標準"], ["loose", "寬鬆（比較好過）"]], set.judge)}
            <p class="rg-help">${set.judge === "loose" ? "寬鬆：差 0.1 秒內算完美、0.2 秒內算不錯。" : "標準：差 0.07 秒內算完美、0.14 秒內算不錯。"}音很密的地方要更準。</p></div>
          <div class="rg-opt"><span class="rg-opt-name">珠上的字</span>${chips("label", [["num", "簡譜數字"], ["sol", "唱名"]], set.label)}
            <label class="rg-check"><input type="checkbox" data-set="outline" ${set.outline ? "checked" : ""}> 外框顯示左右手（藍＝左手、橘＝右手）</label>
            <label class="rg-check"><input type="checkbox" data-set="hint" ${set.hint ? "checked" : ""}> 提示：鼓面圈出下一個要敲的音</label></div>
          <div class="rg-opt"><span class="rg-opt-name">聲音</span>
            <label class="rg-check"><input type="checkbox" data-set="metro" ${set.metro ? "checked" : ""}> 節拍器</label>
            <label class="rg-check"><input type="checkbox" data-set="count" ${set.count ? "checked" : ""}> 開始前倒數 ${c.beatsPerBar} 拍</label>
            <p class="rg-help">網站不會幫你敲示範，你敲到才有鼓聲。</p></div>
          <div class="rg-opt rg-opt-sec"><span class="rg-opt-name">分段</span>
            <div class="rg-chips" role="group">${sectionChips}</div>
            <div class="rg-range">從第 <select data-set="from" aria-label="從第幾小節">${barOpts(set.from)}</select> 小節　到第 <select data-set="to" aria-label="到第幾小節">${barOpts(set.to)}</select> 小節
              <label>重複 <select data-set="repeats" aria-label="重複次數">${[[1, "不重複"], [2, "2 次"], [4, "4 次"], [0, "一直重複"]].map(([v, t]) => `<option value="${v}" ${(set.repeats === Infinity ? 0 : set.repeats) === v ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
            <p class="rg-help">只練一小段時，每一圈中間會先倒數 1 小節。分段練習會記這一段的最佳，不算整首的星星。</p></div>
          <div class="rg-opt"><span class="rg-opt-name">延遲</span>
            <span class="rg-off-txt">${offTxt}</span>
            <div class="rg-chips"><button type="button" class="chip" data-act="calib">校正延遲</button>${g.offset.calibrated ? '<button type="button" class="chip" data-act="calib-reset">恢復預設</button>' : ""}</div>
            <p class="rg-help">如果常覺得「明明敲準了卻顯示太晚」，按「校正延遲」，跟著閃光敲 8 下。</p></div>
          <p class="rg-mic-note">之後會加上「用真的空靈鼓玩」（麥克風聽音）。現在請點畫面上的鼓面，或用鍵盤 1～8。</p>
        </div>
        </details>
        <p class="rg-setup-msg" role="status"></p>
        </div>
        <div class="rg-start-row"><button type="button" class="btn primary rg-start" data-act="start">開始</button></div>
      </div>`;
    const body = $(".rg-setup-body", root);
    if (body && keepScroll) body.scrollTop = keepScroll;
  }
  // 記住「這次」進階設定開著沒（只為了點選項重畫時不要自己收起來；不存檔，下次進遊戲一律收合）
  scr("setup").addEventListener("toggle", (e) => {
    if (e.target.classList && e.target.classList.contains("rg-adv")) g.advOpen = e.target.open;
  }, true);
  function bestLine() {
    const s = g.song, c = g.chart;
    const sp = SPEED_NAMES[set.speed], jn = RE.JUDGE[set.judge].name;
    const partial = !(set.from === 1 && set.to === c.bars.length);
    if (partial) {
      const b = P.sectionBest(s.id, set.from, set.to, set.speed, set.judge);
      return b ? `第 ${set.from}～${set.to} 小節（${sp}・${jn}）的最佳：<b>${Math.round(b.pct)}%</b>` : "";
    }
    // 設定頁只在有紀錄時顯示這一行（還沒玩過就不佔位置）
    const b = P.best(s.id, set.speed, set.judge);
    const wait = P.data.waitDone[s.id] ? "已用等待模式練完 ✓" : "";
    return [b ? `${sp}・${jn}的最佳：${starHtml(b.stars)} <b>${Math.round(b.pct)}%</b>` : "", wait].filter(Boolean).join("　");
  }
  scr("setup").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.set) {
      let v = b.dataset.v;
      if (b.dataset.set === "speed") v = +v;
      if (b.dataset.set === "style") setStyle(v); // 換畫面：星星和最佳成績也換成那一種的
      else set[b.dataset.set] = v;
      saveSettings();
      renderSetup();
      return;
    }
    if (b.dataset.sec) {
      const nb = g.chart.bars.length;
      if (b.dataset.sec === "all") { set.from = 1; set.to = nb; }
      else { const [f, t] = b.dataset.sec.split("-").map(Number); set.from = f; set.to = t; }
      autoRepeats();
      renderSetup();
      return;
    }
    const act = b.dataset.act;
    if (act === "start") startGame();
    else if (act === "exit") exitGame();
    else if (act === "levels") toLevels();
    else if (act === "calib") startCalib();
    else if (act === "calib-reset") { g.offset = P.resetOffset(); renderSetup(); }
  });
  scr("setup").addEventListener("change", (e) => {
    const k = e.target.dataset.set;
    if (!k) return;
    if (e.target.type === "checkbox") { set[k] = e.target.checked; saveSettings(); return; }
    if (k === "repeats") { set.repeats = +e.target.value || Infinity; g.reps.choose(isFullRange(), set.repeats); return; }
    set[k] = +e.target.value;
    if (set.from > set.to) { if (k === "from") set.to = set.from; else set.from = set.to; }
    autoRepeats();
    renderSetup();
  });
  const isFullRange = () => set.from === 1 && set.to === g.chart.bars.length;
  // 重複次數：全曲預設不重複、分段預設 4 次；學生自己選過的，全曲／分段各自記住，切回來時還原
  function autoRepeats() {
    set.repeats = g.reps.get(isFullRange());
  }
  function toLevels() {
    exitGame();
    const tab = $('.tab[data-view="dlevels"]'); // 頁首「空靈達人」按鈕（2026-12-05 從遊戲挑戰拉出來）
    if (tab && !tab.classList.contains("is-on")) tab.click();
    g.lvView = "list"; // 回到「這一種畫面」的關卡列表，不是兩種畫面的選擇頁
    renderLevels();
  }

  // ---------- 開始一局 ----------
  function newSession() {
    const s = RE.createSession(g.chart, { speed: set.speed, judge: set.judge, fromBar: set.from, toBar: set.to, wait: set.mode === "wait" });
    // 落下式：每個音掉在哪一條軌道（隨機難度每一圈都重新分配）
    const lanes = RE.assignLanes(s.hits, { mode: set.style === "fall" ? set.fallLevel : "normal" });
    s.hits.forEach((n, i) => (n.lane = lanes[i]));
    return s;
  }
  function startGame({ skipCount = false } = {}) {
    stopRun();
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    g.offset = P.loadOffset();
    g.laps = [];
    g.news = { newBest: false, badges: [], unlocked: [], saveFailed: false };
    g.popups = [];
    g.bursts = [];
    g.sess = newSession();
    g.phase = "play";
    showScreen("play");
    hudStatic();
    const now = clockNow();
    const spb = g.sess.spb;
    if (set.count && !skipCount) {
      g.countStart = -g.bpb;
      g.countEnd = 0;
      g.t0 = now + 0.4 + g.bpb * spb;
      g.nextBeat = -g.bpb;
    } else {
      g.countStart = g.countEnd = 0;
      g.t0 = now + 1.5;
      g.nextBeat = 0;
    }
    g.countEndT = 0;
    g.st = now - g.t0;
    // 瀏覽器還沒允許出聲（例如網址直接開始）：先用替代時鐘跑，畫面提示點一下
    setTimeout(() => { if (g.phase === "play" && !audioOk()) $(".rg-tap-start", root).hidden = false; }, 400);
    startLoop();
  }
  $(".rg-tap-btn", root).addEventListener("click", () => {
    Drum.audio().resume();
    $(".rg-tap-start", root).hidden = true;
  });
  const moreLaps = () => set.repeats === Infinity || g.laps.length + 1 < set.repeats;

  // ---------- 每一幀 ----------
  function startLoop() {
    if (!g.raf) g.raf = requestAnimationFrame(frame);
  }
  function frame() {
    g.raf = 0;
    if (g.phase !== "play" && g.phase !== "paused" && g.phase !== "calib") return; // 設定頁、結算頁不用每幀重畫
    const now = clockNow();
    if (g.phase === "play") step(now);
    else if (g.phase === "calib") calibStep(now);
    if (g.phase === "play" || g.phase === "paused" || g.phase === "calib") draw(now);
    g.raf = requestAnimationFrame(frame);
  }
  function step(now) {
    const s = g.sess;
    let st = now - g.t0;
    // 等待模式：走到還沒敲對的音就停住（把起點往後推，時間軸不動）
    const hold = s.holdAt();
    if (hold != null && st > hold) { g.t0 = now - hold; st = hold; g.holding = true; }
    else g.holding = false;
    g.st = st;
    s.update(st - lag());
    handleEvents();
    schedule(now);
    // 下一個要敲的鋼片：音位色虛線圈
    const nx = s.nextPending();
    const want = set.hint && nx && nx.time - st < LEAD ? nx.key : null; // 提示關掉就不圈
    if (want !== g.lastNext) { adapter.highlight(want); g.lastNext = want; }
    hud(st);
    if (st >= s.duration - 0.001 && (s.allResolved() || st >= s.duration + 0.25)) lapEnd();
  }
  // 節拍器、倒數：用音訊時間提前 0.12 秒排好（不用 setTimeout 當節拍）
  function schedule(now) {
    if (!audioOk()) return;
    const s = g.sess, spb = s.spb, bpb = g.bpb;
    const hold = s.holdAt();
    for (let guard = 0; guard < 64; guard++) {
      const b = g.nextBeat, bt = b * spb, at = g.t0 + bt;
      if (at > now + 0.12) break;
      if (hold != null && bt >= hold - 1e-4) break; // 等待中：節拍器跟著停
      g.nextBeat++;
      if (at < now - 0.03) continue;
      const inCount = b >= g.countStart && b < g.countEnd;
      const inSong = !inCount && bt >= -1e-6 && bt < s.duration - 1e-6;
      const inGap = bt >= s.duration - 1e-6 && moreLaps();
      const strong = ((b % bpb) + bpb) % bpb === 0;
      if ((inCount && set.count) || (inSong && set.metro) || (inGap && (set.count || set.metro))) adapter.tick(at, strong);
    }
  }
  // 一圈結束：記成績；還要重複就接著倒數 1 小節再來
  function lapEnd() {
    const s = g.sess;
    s.forceEnd();
    handleEvents();
    const more = moreLaps();
    const res = s.result();
    g.laps.push({ res, sess: s });
    recordRun(res);
    if (!more) return finish();
    const durBeats = Math.round(s.duration / s.spb);
    g.t0 = g.t0 + s.duration + g.bpb * s.spb;
    g.nextBeat = g.nextBeat - durBeats - g.bpb;
    g.countStart = -g.bpb;
    g.countEnd = 0;
    g.countEndT = 0;
    g.sess = newSession();
    popup(`第 ${g.laps.length + 1} 圈`, "#f2d27a");
    hudStatic();
  }
  function recordRun(res) {
    const r = P.record({ ...res, songId: g.song.temp ? "temp" : g.song.id });
    if (!r.saved) g.news.saveFailed = true;
    if (r.newBest) g.news.newBest = true;
    g.news.badges.push(...r.newBadges);
    g.news.unlocked.push(...r.unlocked);
  }

  // ---------- 輸入 ----------
  // 分辨這一下是點鼓面還是鍵盤（兩者延遲補償不同）；鼓面的 onHit 之前先記下來源與時間
  let pendSrc = null;
  host.style.touchAction = "none";
  host.addEventListener("pointerdown", (e) => {
    const at = clockNow();
    if (!e.target.closest(".tongue")) {
      // 點在鋼片旁邊一點點也算（點擊範圍比看到的鋼片略大）
      const k = nearestKey(e);
      e.preventDefault();
      if (k) { pendSrc = { kind: "pad", at }; drum.hit(k, { user: true }); }
      return;
    }
    e.preventDefault(); // 直接點在鋼片上也阻止預設手勢（選取、捲動、長按選單）
    pendSrc = { kind: "pad", at };
  }, true);
  function nearestKey(e) {
    const svg = drum.svg;
    const m = svg.getScreenCTM();
    if (!m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    let best = null, bd = Infinity;
    $$(".tongue", svg).forEach((t) => {
      const el = t.querySelector("ellipse");
      const d = Math.hypot(p.x - +el.getAttribute("cx"), p.y - +el.getAttribute("cy"));
      if (d < bd) { bd = d; best = t.dataset.key; }
    });
    return bd < 150 ? best : null;
  }
  addEventListener("keydown", (e) => {
    if (g.phase === "idle" || !view.classList.contains("is-on")) return;
    if (e.target.closest && e.target.closest("textarea, select, input:not([type=checkbox])")) return;
    if (/^[1-8]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // 遊戲畫面開著時，1～8 只給遊戲自己的鼓：設定頁、結算頁直接擋掉（藏在後面的曲目練習鼓等都收不到）
      if (RE.numberKeyRoute(g.phase) === "block") { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (!e.repeat) pendSrc = { kind: "key", at: clockNow() };
      return;
    }
    if (e.key === "Escape" || e.code === "Space") {
      if (g.phase === "play") { e.preventDefault(); pause(); }
      else if (g.phase === "paused" && e.code === "Space") { e.preventDefault(); resume(); }
      else if (g.phase === "paused" && e.key === "Escape") { e.preventDefault(); resume(); }
    }
  }, true);
  function onHit(key) {
    const src = pendSrc;
    pendSrc = null;
    if (!src || clockNow() - src.at > 0.3) return; // 麥克風等其他來源：第一階段不當作遊戲輸入
    if (g.phase === "calib") { g.calib.hits.push(src); return; }
    if (g.phase !== "play" || !g.sess) return;
    const t = src.at - (g.offset[src.kind] || 0) - g.t0;
    const inCount = t < g.countEndT - 0.3;
    const r = g.sess.hit(key, t, { countExtra: !inCount });
    if ((r.type === "miss" && r.reason === "wrong") || r.type === "wrong") adapter.wrong(key);
    handleEvents();
  }
  // 引擎發出的判定 → 畫面回饋
  function handleEvents() {
    if (!g.sess) return;
    g.sess.drain().forEach((e) => {
      const col = e.note ? colorOf(e.note.deg, e.note.oct) : "#9aa0a8";
      if (e.type === "perfect") { popup("完美", "#ffe27a"); burst(col, e.note); }
      else if (e.type === "good") { popup("不錯", "#9fe3b0"); burst(col, e.note); }
      else if (e.type === "ok") { popup("對了", "#9fe3b0"); burst(col, e.note); }
      else if (e.type === "miss") popup(e.reason === "wrong" ? "錯過・敲錯音" : "錯過", "#ff9b9b");
      else if (e.type === "wrong") popup(`再試試：要敲 ${e.note.key === "H" ? "高音1" : e.note.key}`, "#ff9b9b");
      else if (e.type === "extra") popup("多敲", "#c9ccd2", true);
    });
  }
  function popup(text, color, small) { g.popups.push({ text, color, small, at: performance.now() }); if (g.popups.length > 8) g.popups.shift(); }
  function burst(color, note) { const lane = note ? note.lane : null; g.bursts.push({ color, lane, at: performance.now() }); g.flash = { color, lane, at: performance.now() }; }

  // ---------- 遊玩畫面上方資訊 ----------
  function hudStatic() {
    const s = g.sess;
    $(".rg-h-title", root).textContent = g.song.title;
    const part = s.full ? "" : `・第 ${s.fromBar}～${s.toBar} 小節`;
    $(".rg-h-sub", root).textContent = `${STYLES[set.style].name}${set.style === "fall" && set.fallLevel !== "normal" ? "（" + FALL_LEVELS[set.fallLevel] + "）" : ""}・${set.mode === "wait" ? "等待模式" : "闖關"}・${SPEED_NAMES[set.speed]}（${Math.round(g.chart.bpm * set.speed)} BPM）・${RE.JUDGE[set.judge].name}${part}`;
    const loops = set.repeats !== 1;
    $(".rg-h-lap", root).hidden = !loops;
    $(".rg-h-lap", root).textContent = loops ? `第 ${g.laps.length + 1} 圈${set.repeats === Infinity ? "" : "／共 " + set.repeats + " 圈"}` : "";
    $(".rg-h-done", root).hidden = !loops;
    $(".rg-h-wrong", root).hidden = set.mode !== "wait";
    $(".rg-h-label", root).textContent = set.label === "sol" ? "唱名" : "簡譜";
    $(".rg-h-metro", root).setAttribute("aria-pressed", String(set.metro));
    $(".rg-h-hint", root).setAttribute("aria-pressed", String(set.hint));
    hudCache = {};
  }
  let hudCache = {};
  function hud(st) {
    const s = g.sess, c = s.counts;
    const put = (k, sel, html) => { if (hudCache[k] !== html) { hudCache[k] = html; $(sel, root).innerHTML = html; } };
    put("combo", ".rg-h-combo", `連擊 <b>${c.combo}</b>`);
    put("bar", ".rg-h-bar", `第 ${s.barAt(Math.max(0, st))} 小節`);
    if (set.mode === "wait") put("wrong", ".rg-h-wrong", `敲錯 ${c.wrong} 次`);
    const pct = Math.max(0, Math.min(100, (st / s.duration) * 100));
    const pr = Math.round(pct * 2) / 2;
    if (hudCache.pr !== pr) { hudCache.pr = pr; $(".rg-progress i", root).style.width = pr + "%"; }
    // 等待模式停住時的提示
    const nx = s.nextPending();
    const tip = g.holding && nx ? (set.hint ? `停下來等你：敲 <b>${keyName(nx.key)}</b>` : "停下來等你：看數字找音位") : "";
    put("tip", ".rg-track-tip", tip);
  }
  $(".rg-h-pause", root).addEventListener("click", () => pause());
  $(".rg-h-done", root).addEventListener("click", () => finishLaps());
  $(".rg-h-label", root).addEventListener("click", (e) => {
    set.label = set.label === "sol" ? "num" : "sol"; // 場上的珠立刻改字（每一幀重畫）
    e.currentTarget.textContent = set.label === "sol" ? "唱名" : "簡譜";
    saveSettings();
  });
  $(".rg-h-hint", root).addEventListener("click", (e) => {
    set.hint = !set.hint;
    e.currentTarget.setAttribute("aria-pressed", String(set.hint));
    if (!set.hint) { adapter.highlight(null); g.lastNext = null; } // 立刻收掉虛線圈
    hudCache = {};
    saveSettings();
  });
  $(".rg-h-metro", root).addEventListener("click", (e) => {
    set.metro = !set.metro;
    e.currentTarget.setAttribute("aria-pressed", String(set.metro));
    if (!set.metro) Drum.cancelAll(); // 已排好的幾下取消
    saveSettings();
  });

  // ---------- 暫停 ----------
  function pause(why = "") {
    if (g.phase !== "play") return;
    const now = clockNow();
    const hold = g.sess.holdAt();
    g.pausedSt = Math.min(now - g.t0, hold != null ? hold : Infinity);
    g.st = g.pausedSt;
    g.phase = "paused";
    Drum.cancelAll();
    $(".rg-pause-why", root).textContent = why;
    $('[data-act="finish-laps"]', root).hidden = !g.laps.length;
    $(".rg-pause-menu", root).hidden = false;
    $('.rg-pause-menu [data-act="resume"]', root).focus();
  }
  function resume() {
    if (g.phase !== "paused") return;
    const s = g.sess;
    const now = clockNow();
    // 從精確的暫停位置接下去（不取整到整拍）：時間軸倒退一小節、倒數 1 小節，
    // 倒數結束那一刻，珠的位置和暫停時一樣；倒數的拍子落在樂曲原本的拍點上（細節見 RE.resumePlan）
    const plan = RE.resumePlan({ pausedSt: g.pausedSt, spb: s.spb, bpb: g.bpb, duration: s.duration, count: set.count });
    g.countStart = plan.countStart;
    g.countEnd = plan.countEnd;
    g.countEndT = plan.countEndT;
    g.nextBeat = plan.nextBeat;
    g.t0 = now - plan.startSt;
    g.st = plan.startSt;
    $(".rg-pause-menu", root).hidden = true;
    g.phase = "play";
    hudCache = {};
  }
  $(".rg-pause-menu", root).addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const a = b.dataset.act;
    if (a === "resume") resume();
    else if (a === "restart") startGame();
    else if (a === "finish-laps") finishLaps();
    else if (a === "to-setup") { stopRun(); g.phase = "setup"; showScreen("setup"); renderSetup(); }
    else if (a === "exit") exitGame();
  });
  // 切到別的 App、旋轉裝置 → 自動暫停（以音訊時鐘重畫，珠不會錯位）
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause("剛剛離開了這個畫面，先幫你暫停。"); });
  const portrait = matchMedia("(orientation: portrait)");
  const onRotate = () => { pause("裝置轉向了，先幫你暫停。"); requestAnimationFrame(resizeCanvas); };
  if (portrait.addEventListener) portrait.addEventListener("change", onRotate); else if (portrait.addListener) portrait.addListener(onRotate);
  addEventListener("resize", () => { if (g.phase !== "idle") resizeCanvas(); });

  // 重複練習按「練好了」：已經完成的圈數拿來結算；一圈都還沒完成就回設定頁
  function finishLaps() {
    if (!g.laps.length) { stopRun(); g.phase = "setup"; showScreen("setup"); renderSetup(); return; }
    finish();
  }

  // ---------- 跑譜繪製 ----------
  function resizeCanvas() {
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(3, devicePixelRatio || 1);
    cvW = r.width;
    cvH = r.height;
    cv.width = Math.round(cvW * dpr);
    cv.height = Math.round(cvH * dpr);
  }
  function rr(x, y, w, h, r) {
    c2.beginPath();
    c2.moveTo(x + r, y);
    c2.arcTo(x + w, y, x + w, y + h, r);
    c2.arcTo(x + w, y + h, x, y + h, r);
    c2.arcTo(x, y + h, x, y, r);
    c2.arcTo(x, y, x + w, y, r);
    c2.closePath();
  }
  function geo() {
    const lineX = Math.round(Math.max(52, Math.min(cvW * 0.17, 180)));
    const R = Math.max(13, Math.min(34, cvH * 0.25, cvW * 0.045));
    return { lineX, R, cy: cvH * 0.56, pps: (cvW - lineX - 12) / LEAD, top: cvH * 0.16, bot: cvH * 0.94 };
  }
  function drawText(n, x, y, R, ink, mode) {
    const t = noteText(n, mode);
    const sol = mode === "sol";
    const fs = sol ? R * (t.main.length > 2 ? 0.62 : 0.72) : R * 1.05;
    c2.fillStyle = ink;
    c2.font = `700 ${fs}px "Noto Serif TC", "Times New Roman", serif`;
    c2.textAlign = "center";
    c2.textBaseline = "middle";
    c2.fillText(t.main, x + (t.acc ? R * 0.12 : 0), y + fs * 0.04);
    if (t.acc) { c2.font = `700 ${fs * 0.5}px serif`; c2.fillText(t.acc, x - fs * 0.42, y - fs * 0.28); }
    const dot = Math.max(1.8, R * 0.1);
    for (let k = 0; k < t.up; k++) { c2.beginPath(); c2.arc(x, y - fs * 0.55 - dot - k * dot * 2.6, dot, 0, 7); c2.fill(); }
    for (let k = 0; k < t.down; k++) { c2.beginPath(); c2.arc(x, y + fs * 0.55 + dot + k * dot * 2.6, dot, 0, 7); c2.fill(); }
  }
  function draw(now) {
    if (!cvW) resizeCanvas();
    if (!cvW) return;
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2.clearRect(0, 0, cvW, cvH);
    const G = geo();
    // 軌道
    rr(0, 0, cvW, cvH, 14);
    c2.fillStyle = "#1b2130";
    c2.fill();
    if (set.style === "fall" && g.phase !== "calib") return drawFall();
    c2.fillStyle = "#242c3d";
    c2.fillRect(0, G.top, cvW, G.bot - G.top);
    if (g.phase === "calib") return drawCalib(now, G);
    const s = g.sess;
    if (!s) return;
    const st = g.phase === "paused" ? g.pausedSt : g.st;
    const xOf = (tm) => G.lineX + (tm - st) * G.pps;
    // 小節線與拍點
    c2.textAlign = "left";
    c2.textBaseline = "top";
    c2.font = `${Math.max(10, cvH * 0.09)}px sans-serif`;
    for (let k = s.fromBar; k <= s.toBar + 1; k++) {
      const beat = k <= s.toBar ? g.chart.bars[k - 1].start : s.endBeat;
      const x = xOf((beat - s.startBeat) * s.spb);
      if (x < G.lineX - 30 || x > cvW + 2) continue;
      c2.fillStyle = k <= s.toBar ? "rgba(255,255,255,0.2)" : "rgba(242,210,122,0.6)";
      c2.fillRect(x - 1, G.top, 2, G.bot - G.top);
      if (k <= s.toBar) { c2.fillStyle = "rgba(255,255,255,0.45)"; c2.fillText(String(k), x + 4, 3); }
    }
    const b0 = Math.ceil((st - 0.3) / s.spb), b1 = Math.floor((st + LEAD) / s.spb);
    c2.fillStyle = "rgba(255,255,255,0.22)";
    for (let b = Math.max(0, b0); b <= b1; b++) {
      if (b * s.spb >= s.duration) break;
      c2.beginPath(); c2.arc(xOf(b * s.spb), G.bot - 6, 2, 0, 7); c2.fill();
    }
    // 音符（後面的先畫，前面的疊在上面）
    const hold = s.holdAt();
    for (let j = s.list.length - 1; j >= 0; j--) {
      const n = s.list[j];
      if (n.kind === "rest") continue;
      const x = xOf(n.time);
      const tailW = n.len * G.pps;
      if (x - G.R > cvW || x + tailW < -G.R) continue;
      if (n.kind === "skip") {
        const r = G.R * 0.62;
        c2.globalAlpha = 0.8;
        c2.fillStyle = "#7c828d";
        c2.beginPath(); c2.arc(x, G.cy, r, 0, 7); c2.fill();
        drawText(n, x, G.cy, r, "#eef0f3", "num");
        c2.globalAlpha = 1;
        c2.fillStyle = "rgba(220,224,230,0.75)";
        c2.font = `${Math.max(9, r * 0.55)}px sans-serif`;
        c2.textAlign = "center"; c2.textBaseline = "top";
        c2.fillText("略過", x, G.cy + r + 3);
        continue;
      }
      if (n.state === "done" && n.grade !== "miss") continue; // 敲到的珠收掉
      const missed = n.grade === "miss";
      const col = colorOf(n.deg, n.oct);
      let R = G.R;
      if (hold != null && n.time === hold && g.holding) R *= 1 + 0.08 * Math.sin(performance.now() / 160);
      c2.globalAlpha = missed ? 0.3 : 1;
      if (tailW > R * 1.2) {
        c2.fillStyle = col + "55";
        rr(x, G.cy - R * 0.2, tailW - R * 0.4, R * 0.4, R * 0.2);
        c2.fill();
      }
      c2.fillStyle = missed ? "#6b707a" : col;
      c2.beginPath(); c2.arc(x, G.cy, R, 0, 7); c2.fill();
      if (set.outline) {
        c2.lineWidth = Math.max(3, R * 0.17);
        c2.strokeStyle = HAND_COLOR[adapter.hand(n.key)];
        c2.beginPath(); c2.arc(x, G.cy, R - c2.lineWidth / 2, 0, 7); c2.stroke();
        c2.lineWidth = 1.5;
        c2.strokeStyle = "rgba(255,255,255,0.85)";
        c2.beginPath(); c2.arc(x, G.cy, R - Math.max(3, R * 0.17) - 0.5, 0, 7); c2.stroke();
      }
      drawText(n, x, G.cy, R * (set.outline ? 0.86 : 1), missed ? "#d5d8dd" : inkOn(col), set.label);
      c2.globalAlpha = 1;
    }
    // 判定線
    const fl = g.flash && performance.now() - g.flash.at < 220 ? g.flash : null;
    c2.fillStyle = fl ? fl.color : "rgba(255,255,255,0.75)";
    c2.fillRect(G.lineX - 2, G.top - 4, 4, G.bot - G.top + 8);
    c2.lineWidth = 3;
    c2.strokeStyle = fl ? fl.color : "rgba(255,255,255,0.8)";
    c2.beginPath(); c2.arc(G.lineX, G.cy, G.R + 5, 0, 7); c2.stroke();
    const pnow = performance.now();
    if (!reduceMotion) {
      g.bursts = g.bursts.filter((b) => pnow - b.at < 380);
      g.bursts.forEach((b) => {
        const k = (pnow - b.at) / 380;
        c2.globalAlpha = 1 - k;
        c2.lineWidth = 5 * (1 - k) + 1;
        c2.strokeStyle = b.color;
        c2.beginPath(); c2.arc(G.lineX, G.cy, G.R + 5 + k * G.R * 0.9, 0, 7); c2.stroke();
      });
      c2.globalAlpha = 1;
    }
    // 判定字樣：最新的在原位，舊的往上推一行、變淡（最多 3 個），連續出現也不會疊在一起
    g.popups = g.popups.filter((p) => pnow - p.at < POPUP_LIFE);
    const lineH = Math.max(15, G.R * 0.78);
    const baseY = G.cy - G.R * 0.4;
    RE.popupStack(g.popups, pnow, { life: POPUP_LIFE, max: 3 }).forEach(({ p, rank, k, alpha }) => {
      // 被推上去時用一點點動畫滑上去（減少動態時直接跳到位置）
      const target = rank * lineH;
      if (p.y == null || reduceMotion) p.y = target;
      else p.y += (target - p.y) * 0.35;
      const y = baseY - p.y - (reduceMotion ? 0 : k * 8);
      if (y < 4) return; // 軌道太矮放不下就不畫
      c2.globalAlpha = alpha;
      c2.fillStyle = p.color;
      c2.font = `700 ${p.small || rank > 0 ? Math.max(11, G.R * 0.5) : Math.max(13, G.R * 0.7)}px sans-serif`;
      c2.textAlign = "left";
      c2.textBaseline = "bottom";
      c2.fillText(p.text, G.lineX + G.R + 10, y);
    });
    c2.globalAlpha = 1;
    // 倒數
    let cn = null;
    if (st < g.countEndT - 1e-6 && st >= g.countStart * s.spb - 1e-6) cn = Math.floor(st / s.spb + 1e-6) - g.countStart + 1;
    else if (st >= s.duration && moreLaps() && g.phase === "play") cn = Math.floor((st - s.duration) / s.spb + 1e-6) + 1;
    if (cn != null && cn >= 1 && cn <= g.bpb) {
      c2.fillStyle = "rgba(242,210,122,0.95)";
      c2.font = `700 ${Math.min(cvH * 0.55, 90)}px "Noto Serif TC", serif`;
      c2.textAlign = "center";
      c2.textBaseline = "middle";
      c2.fillText(String(cn), cvW * 0.6, cvH * 0.52);
      c2.font = `${Math.max(12, cvH * 0.11)}px sans-serif`;
      c2.fillText("預備", cvW * 0.6, G.top + Math.max(8, cvH * 0.06));
    }
  }

  // ---------- 落下式繪製（2026-12-09）----------
  // 8 條直的軌道，由左到右照教案鼓面由上到下：左手 1 5 3 7｜右手 6 2 高音1 4，中間虛線分左右手。
  // 珠從上往下掉，碰到下面的判定線時敲。隨機難度時軌道只是位置，要看珠上的數字。
  function drawFall() {
    const s = g.sess;
    const n8 = RE.FALL_LANES.length;
    const laneW = cvW / n8;
    const R = Math.max(11, Math.min(24, laneW * 0.38));
    const labelH = set.fallLevel === "normal" ? Math.max(16, R * 0.9) : 6;
    const lineY = cvH - labelH - R * 0.6;
    const top = 4;
    const pps = (lineY - top) / LEAD;
    const laneX = (i) => (i + 0.5) * laneW;
    // 軌道底色：左手偏藍、右手偏橘
    c2.fillStyle = "rgba(47,109,181,0.08)";
    c2.fillRect(0, 0, cvW / 2, cvH);
    c2.fillStyle = "rgba(192,96,26,0.08)";
    c2.fillRect(cvW / 2, 0, cvW / 2, cvH);
    c2.fillStyle = "rgba(255,255,255,0.06)";
    for (let i = 1; i < n8; i++) if (i !== n8 / 2) c2.fillRect(Math.round(i * laneW), 0, 1, cvH);
    // 中線（分左右手）
    c2.save();
    c2.strokeStyle = "rgba(64,224,208,0.55)";
    c2.lineWidth = 2;
    c2.setLineDash([8, 6]);
    c2.beginPath(); c2.moveTo(cvW / 2, 0); c2.lineTo(cvW / 2, cvH); c2.stroke();
    c2.restore();
    c2.font = `${Math.max(10, Math.min(13, cvW * 0.03))}px sans-serif`;
    c2.textBaseline = "top";
    c2.textAlign = "left"; c2.fillStyle = "rgba(143,180,230,0.8)"; c2.fillText("左手", 6, 4);
    c2.textAlign = "right"; c2.fillStyle = "rgba(240,164,107,0.8)"; c2.fillText("右手", cvW - 6, 4);
    if (!s) return;
    const st = g.phase === "paused" ? g.pausedSt : g.st;
    const yOf = (tm) => lineY - (tm - st) * pps;
    // 小節線
    c2.textAlign = "left";
    c2.textBaseline = "bottom";
    c2.font = `${Math.max(10, Math.min(12, cvW * 0.028))}px sans-serif`;
    for (let k = s.fromBar; k <= s.toBar + 1; k++) {
      const beat = k <= s.toBar ? g.chart.bars[k - 1].start : s.endBeat;
      const y = yOf((beat - s.startBeat) * s.spb);
      if (y < -2 || y > lineY + 30) continue;
      c2.fillStyle = k <= s.toBar ? "rgba(255,255,255,0.18)" : "rgba(242,210,122,0.6)";
      c2.fillRect(0, y - 1, cvW, 2);
      if (k <= s.toBar && y > 16) { c2.fillStyle = "rgba(255,255,255,0.4)"; c2.fillText(String(k), 3, y - 2); }
    }
    // 判定線（敲到時那一條軌道亮一下）
    const fl = g.flash && performance.now() - g.flash.at < 220 ? g.flash : null;
    if (fl && fl.lane != null) {
      const gr = c2.createLinearGradient(0, lineY - 90, 0, lineY);
      gr.addColorStop(0, "rgba(0,0,0,0)");
      gr.addColorStop(1, fl.color + "88");
      c2.fillStyle = gr;
      c2.fillRect(fl.lane * laneW + 1, lineY - 90, laneW - 2, 90);
    }
    c2.fillStyle = fl ? fl.color : "#f2d27a";
    c2.fillRect(0, lineY - 2, cvW, 4);
    // 一般難度：判定線下面標每條軌道的數字
    if (set.fallLevel === "normal") {
      RE.FALL_LANES.forEach((k, i) => {
        const [deg, oct] = KEY_DEG[k];
        c2.fillStyle = colorOf(deg, oct);
        c2.font = `700 ${Math.max(11, Math.min(15, laneW * 0.32))}px "Noto Serif TC", serif`;
        c2.textAlign = "center"; c2.textBaseline = "top";
        c2.fillText(k === "H" ? "1" : k, laneX(i), lineY + R * 0.6 - 2);
        if (k === "H") { c2.beginPath(); c2.arc(laneX(i), lineY + R * 0.6 - 5, 1.8, 0, 7); c2.fill(); }
      });
    }
    // 音符（後面的先畫）
    const hold = s.holdAt();
    for (let j = s.list.length - 1; j >= 0; j--) {
      const n = s.list[j];
      if (n.kind === "rest") continue;
      const y = yOf(n.time);
      const tailH = n.len * pps;
      if (y - tailH > cvH + R || y < -R) continue;
      if (n.kind === "skip") {
        // 鼓上沒有的音：灰色小珠掉在中線上，不用敲
        const r = R * 0.62;
        c2.globalAlpha = 0.8;
        c2.fillStyle = "#7c828d";
        c2.beginPath(); c2.arc(cvW / 2, y, r, 0, 7); c2.fill();
        drawText(n, cvW / 2, y, r, "#eef0f3", "num");
        c2.globalAlpha = 1;
        continue;
      }
      if (n.state === "done" && n.grade !== "miss") continue;
      const missed = n.grade === "miss";
      const col = colorOf(n.deg, n.oct);
      const x = laneX(n.lane != null ? n.lane : RE.FALL_LANES.indexOf(n.key));
      let r = R;
      if (hold != null && n.time === hold && g.holding) r *= 1 + 0.08 * Math.sin(performance.now() / 160);
      c2.globalAlpha = missed ? 0.3 : 1;
      // 落下式不畫長音尾巴：直的軌道比較高，一拍就拉很長，畫面會很亂（空靈鼓敲一下就好，不用按住）
      c2.fillStyle = missed ? "#6b707a" : col;
      c2.beginPath(); c2.arc(x, y, r, 0, 7); c2.fill();
      if (set.outline) {
        const lw = Math.max(2.5, r * 0.17);
        c2.lineWidth = lw;
        c2.strokeStyle = HAND_COLOR[adapter.hand(n.key)];
        c2.beginPath(); c2.arc(x, y, r - lw / 2, 0, 7); c2.stroke();
        c2.lineWidth = 1.5;
        c2.strokeStyle = "rgba(255,255,255,0.85)";
        c2.beginPath(); c2.arc(x, y, r - lw - 0.5, 0, 7); c2.stroke();
      }
      drawText(n, x, y, r * (set.outline ? 0.86 : 1), missed ? "#d5d8dd" : inkOn(col), set.label);
      c2.globalAlpha = 1;
    }
    const pnow = performance.now();
    if (!reduceMotion) {
      g.bursts = g.bursts.filter((b) => pnow - b.at < 380);
      g.bursts.forEach((b) => {
        if (b.lane == null) return;
        const k = (pnow - b.at) / 380;
        c2.globalAlpha = 1 - k;
        c2.lineWidth = 4 * (1 - k) + 1;
        c2.strokeStyle = b.color;
        c2.beginPath(); c2.arc(laneX(b.lane), lineY, R + 4 + k * R * 0.9, 0, 7); c2.stroke();
      });
      c2.globalAlpha = 1;
    }
    // 判定字樣：判定線上方中間，舊的往上推
    g.popups = g.popups.filter((p) => pnow - p.at < POPUP_LIFE);
    const lineH = Math.max(16, R * 0.85);
    RE.popupStack(g.popups, pnow, { life: POPUP_LIFE, max: 3 }).forEach(({ p, rank, k, alpha }) => {
      const target = rank * lineH;
      if (p.y == null || reduceMotion) p.y = target;
      else p.y += (target - p.y) * 0.35;
      const y = lineY - R - 10 - p.y - (reduceMotion ? 0 : k * 8);
      if (y < 14) return;
      c2.globalAlpha = alpha;
      c2.fillStyle = p.color;
      c2.font = `700 ${p.small || rank > 0 ? Math.max(12, R * 0.6) : Math.max(15, R * 0.85)}px sans-serif`;
      c2.textAlign = "center";
      c2.textBaseline = "bottom";
      c2.lineWidth = 3;
      c2.strokeStyle = "rgba(0,0,0,0.55)";
      c2.strokeText(p.text, cvW / 2, y);
      c2.fillText(p.text, cvW / 2, y);
    });
    c2.globalAlpha = 1;
    // 倒數
    let cn = null;
    if (st < g.countEndT - 1e-6 && st >= g.countStart * s.spb - 1e-6) cn = Math.floor(st / s.spb + 1e-6) - g.countStart + 1;
    else if (st >= s.duration && moreLaps() && g.phase === "play") cn = Math.floor((st - s.duration) / s.spb + 1e-6) + 1;
    if (cn != null && cn >= 1 && cn <= g.bpb) {
      c2.fillStyle = "rgba(242,210,122,0.95)";
      c2.font = `700 ${Math.min(cvH * 0.3, 90)}px "Noto Serif TC", serif`;
      c2.textAlign = "center";
      c2.textBaseline = "middle";
      c2.fillText(String(cn), cvW / 2, cvH * 0.42);
      c2.font = `${Math.max(12, Math.min(18, cvH * 0.06))}px sans-serif`;
      c2.fillText("預備", cvW / 2, cvH * 0.42 - Math.min(cvH * 0.3, 90) * 0.75);
    }
  }

  // ---------- 延遲校正（選用）：跟著閃光／節拍聲敲 8 下，取中位數 ----------
  function startCalib() {
    stopRun();
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    g.phase = "calib";
    root.classList.add("is-calib");
    showScreen("play");
    $(".rg-h-title", root).textContent = "校正延遲";
    $(".rg-h-sub", root).textContent = "看到閃光、聽到「嗶」的同時，點任一片鋼片（或按 1～8）";
    $$(".rg-h-lap, .rg-h-done, .rg-h-wrong", root).forEach((e) => (e.hidden = true));
    const now = clockNow();
    g.calib = { t0: now + 0.6, iv: 0.8, lead: 4, n: 8, hits: [], next: 0 };
    startLoop();
  }
  function calibStep(now) {
    const c = g.calib;
    if (!c) return;
    // 嗶聲一樣用音訊時間提前排好（聲音晚一點才打開時，也不會整段沒聲音）
    while (audioOk() && c.next < c.lead + c.n && c.t0 + c.next * c.iv < now + 0.12) {
      const at = c.t0 + c.next * c.iv;
      if (at >= now - 0.03) adapter.tick(at, c.next < c.lead ? c.next === 0 : true);
      c.next++;
    }
    if (now > c.t0 + (c.lead + c.n) * c.iv + 0.5) finishCalib();
  }
  function drawCalib(now, G) {
    const c = g.calib;
    if (!c) return;
    const k = Math.floor((now - c.t0) / c.iv + 1e-6);
    const since = now - (c.t0 + k * c.iv);
    const lit = k >= 0 && k < c.lead + c.n && since < 0.15;
    c2.fillStyle = lit ? (k < c.lead ? "#f2d27a" : "#7fd6ff") : "rgba(255,255,255,0.15)";
    c2.beginPath(); c2.arc(cvW / 2, G.cy, G.R * 1.3, 0, 7); c2.fill();
    c2.fillStyle = "#eef0f3";
    c2.font = `700 ${Math.max(13, cvH * 0.13)}px sans-serif`;
    c2.textAlign = "center";
    c2.textBaseline = "top";
    const msg = k < 0 ? "準備……" : k < c.lead ? `先聽 ${k + 1}／${c.lead}` : k < c.lead + c.n ? `跟著敲 ${k - c.lead + 1}／${c.n}` : "計算中…";
    c2.fillText(msg, cvW / 2, G.top / 2 - 4 < 0 ? 2 : 4);
  }
  function finishCalib() {
    const c = g.calib;
    const beats = Array.from({ length: c.n }, (_, i) => c.t0 + (c.lead + i) * c.iv);
    const out = {}, msg = [];
    ["pad", "key"].forEach((kind) => {
      const ds = c.hits.filter((h) => h.kind === kind).map((h) => {
        let bd = Infinity;
        beats.forEach((b) => { if (Math.abs(h.at - b) < Math.abs(bd)) bd = h.at - b; });
        return bd;
      }).filter((d) => Math.abs(d) < 0.35).sort((a, b) => a - b);
      if (ds.length >= 3) {
        const med = ds.length % 2 ? ds[(ds.length - 1) / 2] : (ds[ds.length / 2 - 1] + ds[ds.length / 2]) / 2;
        out[kind] = med;
        msg.push(`${kind === "pad" ? "點鼓面" : "鍵盤"} ${Math.round(Math.max(P.OFFSET_MIN, Math.min(P.OFFSET_MAX, med)) * 1000)} ms`);
      }
    });
    g.calib = null;
    root.classList.remove("is-calib");
    let text;
    if (msg.length) {
      const r = P.saveOffset(out);
      if (r) g.offset = r; else g.offset = { ...g.offset, ...out };
      text = `校正好了：${msg.join("、")}。${r ? "" : "（這個瀏覽器不能存，只在這次有效）"}`;
    } else text = "敲的次數不夠，沒有改變設定。請跟著閃光敲 8 下再試一次。";
    g.phase = "setup";
    g.advOpen = true; // 校正是從進階設定按的，回來時保持打開
    showScreen("setup");
    renderSetup();
    $(".rg-setup-msg", root).textContent = text;
  }

  // ---------- 結算 ----------
  function finish() {
    Drum.cancelAll();
    drum.showNext(null);
    g.lastNext = undefined;
    g.phase = "result";
    $(".rg-pause-menu", root).hidden = true;
    $(".rg-tap-start", root).hidden = true;
    showScreen("result");
    renderResult();
  }
  function bestLap() {
    const laps = g.laps;
    if (laps[0].res.mode === "wait") return laps[laps.length - 1];
    return laps.reduce((a, b) => (b.res.pct > a.res.pct ? b : a));
  }
  function nextSong() {
    if (!P.isOfficialSong(g.song.id)) return null;
    const order = P.levelOrder();
    const i = order.findIndex((s) => s.id === g.song.id);
    const n = i >= 0 ? order[i + 1] : null;
    return n && P.songUnlocked(n.id) ? n : null;
  }
  function renderResult() {
    const lap = bestLap(), r = lap.res;
    const wait = r.mode === "wait";
    const sec = !r.full;
    const showStars = !wait && !sec;
    const badges = P.allBadges();
    const badgeName = (id) => (badges.find((b) => b.id === id) || { name: id }).name;
    const news = [];
    if (g.news.newBest) news.push("新紀錄！");
    [...new Set(g.news.unlocked)].forEach((l) => news.push(l === 0 ? "打開了「延伸曲目」關卡！" : `打開了${(LESSONS[l] || "第" + l + "堂").split("・")[0]}的關卡！`));
    [...new Set(g.news.badges)].forEach((id) => news.push(`獲得徽章「${badgeName(id)}」`));
    const nx = nextSong();
    const lapsLine = g.laps.length > 1 ? `<p class="rg-laps">每一圈：${g.laps.map((l, i) => `第 ${i + 1} 圈 ${l.res.mode === "wait" ? l.res.wrong + " 次敲錯" : Math.round(l.res.pct) + "%"}`).join("・")}${wait ? "" : "（下面是最好的一圈）"}</p>` : "";
    const body = wait
      ? `<p class="rg-res-big">練完了！</p>
         <ul class="rg-counts"><li class="ok">敲對 <b>${r.ok}</b>／${r.n}</li><li class="miss">中途敲錯 <b>${r.wrong}</b> 次</li><li>一次就敲對 <b>${Math.round(r.firstTryPct)}%</b></li><li>最高連擊 <b>${r.maxCombo}</b></li></ul>
         <p class="rg-help">這是練習，星星請用「闖關」模式挑戰。${r.wrongNotes.length ? `最常敲錯：第 ${[...new Set(r.wrongNotes.sort((a, b) => b.wrongs - a.wrongs).slice(0, 3).map((x) => x.bar))].join("、")} 小節。` : ""}</p>`
      : `${showStars ? `<div class="rg-stars">${starHtml(r.stars)}</div>` : `<p class="rg-help">分段練習不算星星，這一段的最佳會另外記下來。</p>`}
         <p class="rg-res-big"><b>${Math.round(r.pct)}%</b>　<span>${r.score}／${r.max} 分${r.penalty ? `，多敲扣 ${r.penalty}%` : ""}</span></p>
         <ul class="rg-counts"><li class="p">完美 <b>${r.perfect}</b></li><li class="g">不錯 <b>${r.good}</b></li><li class="miss">錯過 <b>${r.miss}</b></li><li class="x">多敲 <b>${r.extra}</b></li><li>最高連擊 <b>${r.maxCombo}</b></li></ul>
         ${showStars ? `<p class="rg-help">${r.stars ? "過關了！" : "還差一點，50% 以上就有 1 顆星。"}${r.stars === 3 ? "" : `星星：50% 一顆、70% 兩顆、90% 而且錯過很少三顆。`}</p>` : ""}`;
    scr("result").innerHTML = `
      <div class="rg-result-inner">
        <p class="rg-kicker">空靈達人・${STYLES[set.style].name}・結算</p>
        <h2>${esc(g.song.title)}</h2>
        <p class="rg-res-sub">${modeText(r)}</p>
        ${body}
        ${lapsLine}
        ${news.length ? `<p class="rg-news">${news.map(esc).join("　")}</p>` : ""}
        ${g.news.saveFailed ? '<p class="rg-store-warn">這個瀏覽器現在不能存資料（可能是無痕模式），這次的星星可能不會被記住。</p>' : ""}
        <div class="rg-res-btns">
          <button type="button" class="btn primary" data-act="again">再玩一次</button>
          <button type="button" class="btn" data-act="section">分段再練</button>
          <button type="button" class="btn" data-act="setup">回到設定</button>
          ${nx ? `<button type="button" class="btn" data-act="next">下一首：${esc(nx.title)}</button>` : ""}
          <button type="button" class="btn" data-act="copy">複製成績摘要</button>
          <button type="button" class="btn ghost" data-act="exit">離開</button>
        </div>
        <p class="rg-copy-msg" role="status"></p>
        <textarea class="rg-copy-box" readonly hidden rows="9" aria-label="成績摘要（可全選複製）"></textarea>
      </div>`;
    const first = $(".rg-res-btns .btn", root);
    if (first) first.focus({ preventScroll: true });
  }
  function modeText(r) {
    const part = r.full ? "全曲" : `第 ${r.fromBar}～${r.toBar} 小節`;
    return `${r.mode === "wait" ? "等待模式（練習）" : "闖關"}・${part}・速度 ${SPEED_NAMES[r.speed]}（${Math.round(g.chart.bpm * r.speed)} BPM）・判定${RE.JUDGE[r.judge].name}`;
  }
  function summaryText() {
    const r = bestLap().res;
    const d = new Date();
    const p2 = (v) => String(v).padStart(2, "0");
    const lines = [
      "【空靈達人成績】",
      `曲目：${g.song.title}`,
      `畫面：${STYLES[set.style].name}（${STYLES[set.style].how}）${set.style === "fall" ? "・難度 " + FALL_LEVELS[set.fallLevel] : ""}${set.hint ? "" : "・提示關"}`,
      `日期：${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`,
      `模式：${r.mode === "wait" ? "等待模式（練習）" : "闖關"}（${r.full ? "全曲" : `第 ${r.fromBar}～${r.toBar} 小節`}${g.laps.length > 1 ? `，練了 ${g.laps.length} 圈` : ""}）`,
      `速度：${SPEED_NAMES[r.speed]}（${Math.round(g.chart.bpm * r.speed)} BPM）`,
      `判定：${RE.JUDGE[r.judge].name}`,
    ];
    if (r.mode === "wait") {
      lines.push(`敲對：${r.ok}／${r.n}　中途敲錯：${r.wrong} 次　一次就敲對：${Math.round(r.firstTryPct)}%`);
    } else {
      lines.push(`分數：${r.score}／${r.max}（${Math.round(r.pct)}%${r.penalty ? `，多敲扣 ${r.penalty}%` : ""}）`);
      if (r.full) lines.push(`星等：${"★".repeat(r.stars)}${"☆".repeat(3 - r.stars)}（${r.stars} 星）`);
      lines.push(`完美 ${r.perfect}・不錯 ${r.good}・錯過 ${r.miss}・多敲 ${r.extra}`);
    }
    lines.push(`最高連擊：${r.maxCombo}`);
    return lines.join("\n");
  }
  scr("result").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const a = b.dataset.act;
    if (a === "again") startGame();
    else if (a === "setup") { g.phase = "setup"; showScreen("setup"); renderSetup(); }
    else if (a === "section") {
      const sec = RE.weakestSection(g.chart, bestLap().sess);
      if (sec) { set.from = sec.fromBar; set.to = sec.toBar; }
      autoRepeats();
      g.advOpen = true; // 分段在進階設定裡：直接打開給他看
      g.phase = "setup";
      showScreen("setup");
      renderSetup();
      $(".rg-setup-msg", root).textContent = sec ? `幫你選了比較需要練的第 ${sec.fromBar}～${sec.toBar} 小節，也可以自己改。` : "";
      const o = $(".rg-opt-sec", root);
      if (o) o.scrollIntoView({ block: "center" });
    } else if (a === "next") {
      const n = nextSong();
      if (n) { loadSong(n); g.phase = "setup"; showScreen("setup"); renderSetup(); }
    } else if (a === "copy") copySummary();
    else if (a === "exit") exitGame();
  });
  function copySummary() {
    const text = summaryText();
    const msg = $(".rg-copy-msg", root), box = $(".rg-copy-box", root);
    const fallback = () => {
      box.value = text;
      box.hidden = false;
      box.focus();
      box.select();
      msg.textContent = "請全選下面的文字，自己複製（Ctrl＋C 或長按複製）。";
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => { msg.textContent = "已複製成績摘要，可以貼給老師了！"; }, fallback);
    } else fallback();
  }

  // ---------- 闖關選關頁（頁首「空靈達人」按鈕，#view-dlevels；2026-12-05 從遊戲挑戰拉出來） ----------
  const lv = $("#rg-levels");
  // 先選畫面（2026-12-09）：行雲（橫向）或落星（落下），各有自己的關卡、星星和徽章
  const STYLE_ART = {
    flow: '<svg viewBox="0 0 120 64" aria-hidden="true"><rect x="2" y="14" width="116" height="36" rx="8" fill="#1b2130"/><rect x="22" y="18" width="3" height="28" fill="#f2d27a"/><circle cx="23" cy="32" r="10" fill="none" stroke="#f2d27a" stroke-width="2"/><circle cx="52" cy="32" r="9" fill="#4fae3b"/><circle cx="78" cy="32" r="9" fill="#e2b007"/><circle cx="104" cy="32" r="9" fill="#13a398"/><path d="M96 56h-30m0 0 5-4m-5 4 5 4" stroke="#c3ccc0" stroke-width="2" fill="none"/></svg>',
    fall: '<svg viewBox="0 0 120 64" aria-hidden="true"><rect x="10" y="2" width="100" height="60" rx="8" fill="#1b2130"/><path d="M60 4v56" stroke="#40e0d0" stroke-width="1.5" stroke-dasharray="4 3"/><rect x="10" y="50" width="100" height="3" fill="#f2d27a"/><circle cx="23" cy="40" r="7" fill="#2f8fe0"/><circle cx="48" cy="22" r="7" fill="#4fae3b"/><circle cx="73" cy="32" r="7" fill="#13a398"/><circle cx="97" cy="12" r="7" fill="#e2b007"/></svg>',
  };
  function renderHub() {
    const cnt = (st) => { const p = PROG[st]; p.reload(); return p.levelOrder().filter((x) => p.bestStars(x.id) >= 1).length; };
    const total = PROG.flow.levelOrder().length;
    lv.innerHTML = `
      <div class="act-head"><h3>空靈達人</h3><span>看著簡譜去敲，看準不準</span></div>
      <p class="rg-lv-intro">選一種畫面開始。兩種畫面的關卡、星星和徽章分開算。</p>
      <div class="rg-styles">${Object.entries(STYLES).map(([id, x]) => `
        <button type="button" class="rg-style-card" data-style="${id}">
          ${STYLE_ART[id]}
          <b>${x.name}<small>${x.how}</small></b>
          <span>${x.line}${id === "fall" ? "。有「同手隨機」「全部隨機」挑戰難度。" : "。"}</span>
          <small>已過關 ${cnt(id)}／${total} 首</small>
        </button>`).join("")}
      </div>`;
  }
  function renderLevels() {
    if (!lv) return;
    if (g.lvView !== "list") return renderHub();
    P.reload();
    const speedsTxt = (id) => [0.5, 0.75, 1].map((sp) => { const n = P.bestStars(id, [sp]); return `${SPEED_NAMES[sp]} ${n ? "★" + n : "—"}`; }).join("・");
    const songBtn = (s, locked) => {
      const st = P.bestStars(s.id);
      return `<button type="button" class="rg-song${locked ? " is-locked" : ""}" data-song="${esc(s.id)}" ${locked ? 'aria-disabled="true"' : ""}>
        <b>${esc(s.title)}${s.extra ? "<small>（延伸）</small>" : ""}</b>${locked ? '<span class="rg-lock" aria-label="還沒打開">🔒</span>' : starHtml(st)}
        <small>${locked ? "還沒打開" : speedsTxt(s.id)}${P.data.waitDone[s.id] ? "・等待模式練完 ✓" : ""}</small></button>`;
    };
    const lessons = P.levelLessons().map((l) => {
      const open = P.lessonUnlocked(l);
      const need = P.unlockNeeds(l);
      const name = l === 0 ? "延伸關卡・" + LESSONS[0] : LESSONS[l] || `第${l}堂`;
      const tip = open ? (P.lessonCleared(l) ? '<span class="rg-cleared">已過關</span>' : "") : `<span class="rg-need">先在${(LESSONS[need] || "").split("・")[0]}用 75% 或 100% 拿到 1 星</span>`;
      return `<section class="rg-lesson${open ? "" : " is-locked"}"><h4>${esc(name)} ${tip}</h4><div class="rg-songs">${P.songsOfLesson(l).map((s) => songBtn(s, !open)).join("")}</div></section>`;
    }).join("");
    let mine = [];
    try { mine = JSON.parse(localStorage.getItem("kongling-my-songs") || "[]"); } catch (e) {}
    const drills = SONGS.filter((s) => s.drill);
    const freeBtns = [...drills, ...mine].map((s) => `<button type="button" class="rg-song" data-song="${esc(s.id)}"><b>${esc(s.title)}</b><small>${s.drill ? "音階練習" : "我的曲目"}</small></button>`).join("");
    const got = P.data.badges;
    const badges = P.allBadges().map((b) => `<li class="${got[b.id] ? "is-got" : ""}" title="${esc(b.desc)}"><span class="rg-badge-ic" aria-hidden="true">${got[b.id] ? "★" : "☆"}</span><b>${esc(b.name)}</b><small>${esc(b.desc)}</small></li>`).join("");
    const nGot = P.allBadges().filter((b) => got[b.id]).length;
    lv.innerHTML = `
      <div class="act-head"><h3>空靈達人・${STYLES[set.style].name}<small>（${STYLES[set.style].how}）</small></h3><button type="button" class="btn ghost small" data-act="hub">換畫面</button></div>
      <p class="rg-lv-intro">選一首開始挑戰。${STYLES[set.style].line}鼓面（或按鍵盤 1～8）。在 75% 或 100% 速度拿到 1 顆星，就會打開下一堂。每一首也都能從「曲目練習」的「空靈達人」按鈕自由練習。</p>
      ${P.writable() ? "" : '<p class="rg-store-warn">這個瀏覽器現在不能存資料（可能是無痕模式）。可以照常玩，但星星和過關紀錄可能不會被記住。</p>'}
      <p class="rg-lv-msg" role="status"></p>
      <div class="rg-lessons">${lessons}</div>
      ${freeBtns ? `<section class="rg-lesson rg-free"><h4>自由練習（不算闖關）</h4><div class="rg-songs">${freeBtns}</div></section>` : ""}
      <section class="rg-badges"><h4>徽章收集冊 <small>${nGot}／${P.allBadges().length}</small></h4><ul>${badges}</ul></section>`;
  }
  if (lv) {
    lv.addEventListener("click", (e) => {
      const sc = e.target.closest(".rg-style-card");
      if (sc) { setStyle(sc.dataset.style); g.lvView = "list"; renderLevels(); scrollTo(0, 0); return; }
      if (e.target.closest('[data-act="hub"]')) { g.lvView = "hub"; renderLevels(); return; }
      const b = e.target.closest(".rg-song");
      if (!b) return;
      const s = allSongs().find((x) => x.id === b.dataset.song);
      if (!s) return;
      if (b.classList.contains("is-locked")) {
        const need = P.unlockNeeds(s.lesson);
        $(".rg-lv-msg", lv).textContent = `《${s.title}》還沒打開：先在${(LESSONS[need] || "").split("・")[0]}任一首用 75% 或 100% 速度拿到 1 顆星。想先練的話，可以到「曲目練習」選這首，按「空靈達人」自由練習。`;
        return;
      }
      openGame(s, { from: "play" });
    });
    const tab = $('.tab[data-view="dlevels"]');
    if (tab) tab.addEventListener("click", () => { g.lvView = "hub"; renderLevels(); }); // 點頁首按鈕：先選畫面
    renderLevels();
  }

  // ---------- 曲目練習的「空靈達人」按鈕：帶入目前選好的曲目 ----------
  const pbtn = $("#btn-daren");
  if (pbtn) pbtn.addEventListener("click", () => {
    const s = window.__app && __app.st.song;
    if (s) openGame(s, { from: "practice" });
  });

  // ---------- 網址參數（方便截圖測試）：?daren=<曲目id>[&autostart=1] ----------
  function fromUrl() {
    let q;
    try { q = new URLSearchParams(location.search); } catch (e) { return; }
    // &style=fall（落下式）、&level=hand／all（難度）、&hint=0（提示關）：測試截圖用
    if (q.get("style")) setStyle(q.get("style"));
    if (FALL_LEVELS[q.get("level")]) set.fallLevel = q.get("level");
    if (q.get("hint") === "0") set.hint = false;
    if (q.get("hub") === "1") { const tab = $('.tab[data-view="dlevels"]'); if (tab) tab.click(); return; }
    if (q.get("lv") === "1") { const tab = $('.tab[data-view="dlevels"]'); if (tab) tab.click(); g.lvView = "list"; renderLevels(); return; }
    const id = q.get("daren");
    if (!id) return;
    const s = allSongs().find((x) => x.id === id);
    if (!s) return;
    openGame(s, { from: "practice" });
    if (q.get("autostart") === "1") startGame({ skipCount: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fromUrl);
  else setTimeout(fromUrl, 0);

  window.__daren = { g, set, get P() { return P; }, PROG, setStyle, RE, openGame, startGame, pause, resume, exitGame, renderLevels, adapter, colorOf, drum };
})();
