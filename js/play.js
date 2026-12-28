// 遊戲挑戰分頁（2026-11-10 遊戲化；跟教案的「課堂活動」分開）：
//   simon 音位記憶接龍（這個檔）   echo 節奏回音（act-rhythm.js）   guess 猜猜是哪首歌（act-read.js）
// 換遊戲或離開這個分頁時發出 play:leave，各遊戲自己停下。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const BEST = "kongling-act-best";
  const KEYS = Drum.KEYS;

  // ---------- 工具切換 ----------
  function leave() { Drum.cancelAll(); document.dispatchEvent(new CustomEvent("play:leave")); }
  function pickTool(t) {
    leave();
    $$(".act-card[data-ptool]").forEach((c) => { const on = c.dataset.ptool === t; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on)); });
    $$(".p-panel").forEach((p) => (p.hidden = p.dataset.ptool !== t));
  }
  $$(".act-card[data-ptool]").forEach((c) => c.addEventListener("click", () => { if (!c.classList.contains("is-on")) pickTool(c.dataset.ptool); }));
  $$(".tab[data-view]").forEach((t) => t.addEventListener("click", () => { if (t.dataset.view !== "play") leave(); }));

  // ---------- 音位記憶接龍 ----------
  // 網站依序敲出 seq（鼓面亮＋聲音），學生照順序敲回來。全對 → 加 1 個音進下一回合；
  // 順序錯了 → 這回合可以再聽一次；同一回合錯第二次 → 結束。音越多，示範敲得越快一點（最快 0.42 秒一個）。
  const host = $("#play-drum");
  const drum = Drum.create(host, { onHit });
  drum.setSticks(false);
  drum.svg.setAttribute("viewBox", "-60 -30 1020 990"); // 不用鼓棒，裁掉下方留給鼓棒的空間
  const g = { on: false, seq: [], i: 0, round: 1, tries: 0, score: 0, wait: null };
  const label = (k) => (k === "H" ? '<span class="act-hi">1</span>' : k);
  const randKey = (not) => { for (;;) { const k = KEYS[Math.floor(Math.random() * KEYS.length)]; if (k !== not) return k; } };
  const bestKey = () => "simon" + ($("#sm-hide").checked ? "-hide" : "");

  function loadBest() { try { return JSON.parse(localStorage.getItem(BEST) || "{}"); } catch (e) { return {}; } }
  function showBest() {
    const b = loadBest()[bestKey()];
    $("#sm-best").innerHTML = b ? `這台電腦的最佳紀錄：記住 <b>${b.score}</b> 個音` : "";
  }
  function saveBest(score) {
    const all = loadBest(), old = all[bestKey()];
    if (!old || score > old.score) { all[bestKey()] = { score }; try { localStorage.setItem(BEST, JSON.stringify(all)); } catch (e) {} }
    return !!old && score > old.score;
  }
  function fb(html, cls = "") {
    const f = $("#sm-fb");
    f.className = "act-fb " + cls;
    if (cls === "no") { void f.offsetWidth; f.classList.add("shake"); }
    f.innerHTML = html;
  }
  function step() { $("#sm-step").innerHTML = g.on ? `第 <b>${g.round}</b> 回合　要記 ${g.seq.length} 個音　已記住 ${g.score} 個` : ""; }
  function dots() { return `<ol class="sim-dots">${g.seq.map((_, j) => `<li class="${j < g.i ? "done" : ""}"></li>`).join("")}</ol>`; }
  function applyLook() {
    const hide = $("#sm-hide").checked;
    host.classList.toggle("hide-num", hide);
    host.classList.toggle("no-solfa", hide);
  }

  function reset() {
    g.on = false;
    clearTimeout(g.wait);
    g.wait = null;
    drum.cancel({ keepSticks: true }); // 示範到一半按停止：還沒響的音一起取消
  }
  function idle() {
    reset();
    $("#sm-q").innerHTML = `<p class="act-ready">網站會敲出幾個音（鼓面會亮），記住順序後照著敲回來。全部敲對就再多一個音，看你能記住幾個！順序錯了可以再聽一次，錯第二次就結束。</p>`;
    fb("");
    $("#sm-start").textContent = "開始";
    step();
    showBest();
  }
  function start() {
    reset();
    Drum.audio();
    g.on = true;
    g.seq = [];
    for (let n = 0; n < 3; n++) g.seq.push(randKey(g.seq[g.seq.length - 1]));
    g.round = 1; g.tries = 0; g.score = 0;
    $("#sm-start").textContent = "停止";
    show();
  }
  function show() {
    g.i = 0;
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    const gap = Math.max(0.42, 0.75 - 0.03 * (g.seq.length - 3));
    const t0 = ac.currentTime + 0.6;
    $("#sm-q").innerHTML = `<p class="sim-say">仔細聽、仔細看……</p>${dots()}`;
    fb(`第 ${g.round} 回合：記住 ${g.seq.length} 個音`);
    g.seq.forEach((k, j) => drum.hit(k, { when: t0 + j * gap }));
    step();
    g.wait = setTimeout(() => {
      g.wait = null;
      $("#sm-q").innerHTML = `<p class="sim-say sim-go">換你敲！</p>${dots()}`;
      fb("照剛剛的順序敲回來（鍵盤 1～8 也可以）");
    }, (0.6 + g.seq.length * gap) * 1000);
  }
  function onHit(key) {
    if (!g.on || g.wait) return;
    const k = g.seq[g.i];
    if (key === k) {
      g.i++;
      $("#sm-q .sim-dots").outerHTML = dots();
      if (g.i < g.seq.length) return;
      g.score = g.seq.length;
      Drum.Sfx.ok(0.12);
      fb(`答對了！記住了 <b>${g.seq.length}</b> 個音`, "ok");
      g.seq.push(randKey(g.seq[g.seq.length - 1]));
      g.round++;
      g.tries = 0;
      step();
      g.wait = setTimeout(show, 1300);
      return;
    }
    drum.wrong(key);
    Drum.Sfx.no(0.05);
    g.tries++;
    if (g.tries === 1) {
      fb(`順序不對（這裡要敲 <b>${label(k)}</b>），再聽一次！`, "no");
      g.wait = setTimeout(show, 1500);
    } else {
      fb(`這裡要敲 <b>${label(k)}</b>，這回合結束囉。`, "no");
      g.wait = setTimeout(finish, 1200);
    }
  }
  function finish() {
    const n = g.score;
    reset();
    const newBest = saveBest(n);
    $("#sm-q").innerHTML = `<p class="act-done">記住了 <b>${n}</b> 個音！</p><p class="act-praise">${n >= 8 ? "記憶力超強！" : n >= 5 ? "很不錯！" : "多玩幾次會記得更多。"}${newBest ? "　破紀錄了！" : ""}</p>`;
    $("#sm-start").textContent = "再玩一次";
    step();
    showBest();
  }

  $("#sm-start").addEventListener("click", () => (g.on ? idle() : start()));
  $("#sm-hide").addEventListener("change", () => { applyLook(); showBest(); });
  document.addEventListener("play:leave", () => { if (g.on) idle(); });
  applyLook();
  idle();
  window.__play = { g, drum, pickTool, start, onHit };
})();
