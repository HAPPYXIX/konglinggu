// 遊戲挑戰・聽音猜鐵片（2026-11-10）：連播兩個音，猜「哪一片鐵片比較大」或「哪個音比較高」。
// 對應第1堂 p37-39：鐵片越大，聲音越低；鐵片越小，聲音越高。公布答案時兩片鐵片照真實大小畫出來。
// 難度＝兩個音差多遠（照音高排 1 2 3 4 5 6 7 高音1）：簡單差 4 個以上、普通差 2～3 個、挑戰差 1～2 個。
// 一回合 10 題，第一次就答對才算分；答對後按「下一題」。最佳紀錄依問題類型＋難度分開。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const BEST = "kongling-act-best";
  const ROUND = 10;
  const ORDER = ["1", "2", "3", "4", "5", "6", "7", "H"]; // 由低到高
  // 鐵片大小（跟鼓面圖 drum.js 的 SIZE 一樣：1 最大、高音1 最小）
  const SIZE = { 1: 1.18, 2: 1.12, 3: 1.06, 4: 1.0, 5: 0.95, 6: 0.9, 7: 0.86, H: 0.82 };
  const SOL = { 1: "Do", 2: "Re", 3: "Mi", 4: "Fa", 5: "Sol", 6: "La", 7: "Si", H: "高音Do" };
  const midiOf = (k) => 60 + JP.SCALE[k === "H" ? 1 : +k] + (k === "H" ? 12 : 0);
  const num = (k) => (k === "H" ? '<span class="act-hi">1</span>' : k);
  const HCOL = (k) => (JP.HAND(k) === "L" ? "#2f6db5" : "#c0601a");
  const g = { on: false, type: "size", lv: 1, list: [], i: 0, tries: 0, score: 0, wait: false, timers: [] };

  const bestKey = () => `pitch-${g.type}-${g.lv}`;
  function loadBest() { try { return JSON.parse(localStorage.getItem(BEST) || "{}"); } catch (e) { return {}; } }
  function showBest() {
    const b = loadBest()[bestKey()];
    $("#pt-best").innerHTML = b ? `這台電腦的最佳紀錄（這個題型和難度）：答對 <b>${b.score}</b>／${ROUND} 題` : "";
  }
  function saveBest(score) {
    const all = loadBest(), old = all[bestKey()];
    if (!old || score > old.score) { all[bestKey()] = { score }; try { localStorage.setItem(BEST, JSON.stringify(all)); } catch (e) {} }
    return !!old && score > old.score;
  }
  function fb(html, cls = "") {
    const f = $("#pt-fb");
    f.className = "act-fb " + cls;
    if (cls === "no") { void f.offsetWidth; f.classList.add("shake"); }
    f.innerHTML = html;
  }
  function step() { $("#pt-step").innerHTML = g.on ? `第 <b>${Math.min(g.i + 1, ROUND)}</b>／${ROUND} 題　答對 ${g.score}` : ""; }
  function buttons({ replay = false, next = false } = {}) {
    $("#pt-replay").hidden = !replay;
    $("#pt-next").hidden = !next;
    $("#pt-next").textContent = g.i >= ROUND - 1 ? "看結果" : "下一題";
    $("#pt-start").classList.toggle("ghost", g.on);
  }
  function silence() { g.timers.forEach(clearTimeout); g.timers = []; Drum.cancelAll(); }

  // 一題：兩個不一樣的音，距離照難度；問題類型（混合時每題隨機）
  function makeQ() {
    const range = g.lv === 1 ? [4, 7] : g.lv === 2 ? [2, 3] : [1, 2];
    for (;;) {
      const a = Math.floor(Math.random() * 8), b = Math.floor(Math.random() * 8), d = Math.abs(a - b);
      if (d >= range[0] && d <= range[1]) return { a: ORDER[a], b: ORDER[b], type: g.type === "mix" ? (Math.random() < 0.5 ? "size" : "high") : g.type };
    }
  }
  // 兩片鐵片的圖：還沒公布時一樣大、灰色、寫 ?；公布後照真實大小、左右手顏色、寫數字
  function tongue(k, n, shown) {
    const s = shown ? SIZE[k] : 1;
    const fill = shown ? HCOL(k) : "#6f7a70";
    return `<button class="pt-card${shown ? " shown" : ""}" data-n="${n}" aria-label="再聽第 ${n} 個音">
      <span class="pt-lbl">第 ${n} 個</span>
      <svg viewBox="-130 -100 260 200" class="pt-svg" aria-hidden="true">
        <ellipse cx="0" cy="0" rx="${104 * s}" ry="${80 * s}" fill="#2d3138" stroke="${shown ? fill : "#8d929b"}" stroke-width="6"/>
        <circle cx="0" cy="0" r="38" fill="#f6f0e1" stroke="${fill}" stroke-width="6"/>
        <text x="0" y="14" text-anchor="middle" class="pt-num" fill="${shown ? fill : "#6f7a70"}">${shown ? (k === "H" ? "1" : k) : "?"}</text>
        ${shown && k === "H" ? `<circle cx="0" cy="-22" r="5" fill="${fill}"/>` : ""}
      </svg>
      <span class="pt-sol">${shown ? SOL[k] : "&nbsp;"}</span>
    </button>`;
  }
  function drawPair(shown) {
    const q = g.list[g.i];
    $("#pt-pair").innerHTML = tongue(q.a, 1, shown) + `<span class="pt-vs">與</span>` + tongue(q.b, 2, shown);
  }
  // 播兩個音：第 1 個 → 0.9 秒後第 2 個，播到哪一片就亮哪一片
  function playPair() {
    silence();
    const q = g.list[g.i];
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    const t = ac.currentTime + 0.15;
    Drum.strike(midiOf(q.a), 0.9, t);
    Drum.strike(midiOf(q.b), 0.9, t + 0.9);
    const glow = (n, ms) => g.timers.push(setTimeout(() => {
      const c = $(`#pt-pair .pt-card[data-n="${n}"]`);
      if (c) { c.classList.remove("ring"); void c.offsetWidth; c.classList.add("ring"); }
    }, ms));
    glow(1, 150); glow(2, 1050);
  }
  function playOne(n) {
    const q = g.list[g.i];
    if (!q) return;
    Drum.strike(midiOf(n === 1 ? q.a : q.b), 0.9);
    const c = $(`#pt-pair .pt-card[data-n="${n}"]`);
    if (c) { c.classList.remove("ring"); void c.offsetWidth; c.classList.add("ring"); }
  }

  function idle() {
    silence();
    g.on = false;
    g.wait = false;
    buttons();
    $("#pt-start").textContent = "開始";
    $("#pt-q").innerHTML = `<p class="act-ready">會連續播兩個音，猜猜看哪一片鐵片比較大（或哪個音比較高）。記住：<b>鐵片越大，聲音越低；鐵片越小，聲音越高。</b></p>`;
    $("#pt-pair").innerHTML = "";
    $("#pt-choices").innerHTML = "";
    fb("");
    step();
    showBest();
  }
  function start() {
    silence();
    g.list = [];
    while (g.list.length < ROUND) {
      const q = makeQ(), p = g.list[g.list.length - 1];
      if (!p || p.a !== q.a || p.b !== q.b) g.list.push(q);
    }
    g.on = true; g.i = 0; g.score = 0;
    $("#pt-start").textContent = "停止";
    ask();
  }
  function ask() {
    const q = g.list[g.i];
    g.tries = 0; g.wait = false;
    $("#pt-q").innerHTML = `<p class="s-ask">${q.type === "size" ? "哪一片<b class=\"s-big\">鐵片比較大</b>？" : "哪一個<b class=\"s-big\">音比較高</b>？"}</p>`;
    drawPair(false);
    const word = q.type === "size" ? "片比較大" : "個比較高";
    $("#pt-choices").innerHTML = `<button class="btn r-choice pt-ans" data-n="1"><kbd>←</kbd> 第 1 ${word}</button><button class="btn r-choice pt-ans" data-n="2">第 2 ${word} <kbd>→</kbd></button>`;
    $$("#pt-choices .pt-ans").forEach((b) => b.addEventListener("click", () => answer(+b.dataset.n)));
    fb("");
    buttons({ replay: true });
    step();
    playPair();
  }
  function answer(n) {
    if (!g.on || g.wait) return;
    const q = g.list[g.i];
    const ia = ORDER.indexOf(q.a), ib = ORDER.indexOf(q.b);
    // 比較大的鐵片＝比較低的音；比較高的音＝比較小的鐵片
    const right = q.type === "size" ? (ia < ib ? 1 : 2) : (ia > ib ? 1 : 2);
    const btn = $(`#pt-choices .pt-ans[data-n="${n}"]`);
    if (n === right) {
      if (g.tries === 0) g.score++;
      g.wait = true;
      btn.classList.add("is-right");
      $$("#pt-choices .pt-ans").forEach((b) => (b.disabled = true));
      drawPair(true);
      Drum.Sfx.ok();
      const big = ia < ib ? q.a : q.b, small = ia < ib ? q.b : q.a;
      fb(`答對了！<b>${num(big)}</b>（${SOL[big]}）的鐵片比較大、聲音比較低；<b>${num(small)}</b>（${SOL[small]}）的鐵片比較小、聲音比較高。`, "ok");
      buttons({ replay: true, next: true });
      step();
      $("#pt-next").focus();
    } else {
      g.tries++;
      btn.classList.add("is-wrong");
      btn.disabled = true;
      Drum.Sfx.no();
      fb(q.type === "size" ? "不對喔，再聽一次：聲音比較低的，鐵片比較大。" : "不對喔，再聽一次：哪一個聽起來比較尖、比較高？", "no");
      g.timers.push(setTimeout(playPair, 700));
    }
  }
  function next() {
    if (!g.on || !g.wait) return;
    silence();
    g.i++;
    if (g.i < ROUND) return ask();
    const newBest = saveBest(g.score);
    g.on = false;
    buttons();
    $("#pt-start").textContent = "再玩一次";
    $("#pt-q").innerHTML = `<p class="act-done">完成！${ROUND} 題答對 <b>${g.score}</b> 題</p><p class="act-praise">${g.score === ROUND ? "耳朵超靈敏！" : g.score >= 7 ? "很不錯！" : "多聽幾次就分得出來。"}${newBest ? "　破紀錄了！" : ""}</p>`;
    $("#pt-pair").innerHTML = "";
    $("#pt-choices").innerHTML = "";
    fb("");
    step();
    showBest();
  }

  $("#pt-start").addEventListener("click", () => (g.on ? idle() : start()));
  $("#pt-replay").addEventListener("click", () => { if (g.on) playPair(); });
  $("#pt-next").addEventListener("click", next);
  $("#pt-pair").addEventListener("click", (e) => { const c = e.target.closest(".pt-card"); if (c && g.on) playOne(+c.dataset.n); });
  $$(".pt-type").forEach((b) => b.addEventListener("click", () => {
    g.type = b.dataset.type;
    $$(".pt-type").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    idle();
  }));
  $$(".pt-lv").forEach((b) => b.addEventListener("click", () => {
    g.lv = +b.dataset.lv;
    $$(".pt-lv").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    idle();
  }));
  // 鍵盤 ← → 作答（只在這個遊戲畫面）
  addEventListener("keydown", (e) => {
    if (!g.on || g.wait || e.repeat || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    if (!$("#view-play").classList.contains("is-on") || $(".p-panel[data-ptool=pitch]").hidden) return;
    e.preventDefault();
    answer(e.key === "ArrowLeft" ? 1 : 2);
  });
  document.addEventListener("play:leave", () => { if (g.on) idle(); else silence(); });
  idle();
  window.__pitch = { g, start, answer, next, makeQ };
})();
