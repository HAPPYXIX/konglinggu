// 課堂活動：第1、2堂教案的音位與左右手活動做成小遊戲。
//   num  看數字找音位（第1堂 p40、p58）     sol  看唱名找音位（第1堂 p57）
//   ear  聽聲音找音位（第1堂 p38-39）       run  音階來回計時（第1堂 p58、第2堂 p51-53）
//   hand 左右手快問快答（第2堂 p52）
// 每回合 10 題（run 是 1→高音1→1 共 15 下）；只算第一次就答對的題目。最佳紀錄存在這個瀏覽器。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const BEST = "kongling-act-best";
  const ROUND = 10;
  const KEYS = Drum.KEYS; // "1"～"7"、"H"（高音 1）
  const RUN = ["1", "2", "3", "4", "5", "6", "7", "H", "7", "6", "5", "4", "3", "2", "1"];
  const GAMES = {
    num: { name: "看數字找音位", ready: "畫面會出現一個數字，在鼓面上點出它的位置（鍵盤 1～8 也可以）。" },
    sol: { name: "看唱名找音位", ready: "畫面會出現唱名（Do、Re、Mi…），點出它在鼓面上的位置。鼓面上的唱名會先藏起來。" },
    ear: { name: "聽聲音找音位", ready: "會播一個音，聽聽看是鼓上哪一片。大片聲音低、小片聲音高。" },
    run: { name: "音階來回計時", ready: "從 1 敲到高音 1，再敲回 1，共 15 下。第一下敲下去就開始計時。" },
    hand: { name: "左右手快問快答", ready: "畫面會亮出一個音，回答要用左手還是右手（按鈕或鍵盤 ← →）。" },
  };

  const drum = Drum.create($("#act-drum"), { onHit });
  drum.setSticks(false);
  // 這裡不用鼓棒，鼓面下方留給鼓棒的空間裁掉（viewBox 原本高 1220）
  drum.svg.setAttribute("viewBox", "-60 -30 1020 990");
  const host = $("#act-drum");

  // 左右手題：每題把鼓面轉向上、下、左、右其中一邊。鋼片位置跟著轉，數字、唱名留在原地方向不變（不會倒過來）。
  // 不轉的話 1 3 5 7 都在左半邊、2 4 6 高音1 都在右半邊，看位置就猜得到左右手。
  const spin = document.createElementNS("http://www.w3.org/2000/svg", "g");
  spin.setAttribute("class", "act-spin");
  const tongues = [...drum.svg.querySelectorAll(":scope > .tongue")];
  drum.svg.insertBefore(spin, tongues[0]);
  [...drum.svg.querySelectorAll(":scope > circle"), ...tongues].forEach((el) => spin.appendChild(el));
  const labels = tongues.map((t) => {
    const badge = [...t.children].find((c) => c.tagName === "circle" && c.getAttribute("r") === "42");
    const lbl = document.createElementNS("http://www.w3.org/2000/svg", "g");
    lbl.setAttribute("class", "act-lbl");
    lbl.style.transformOrigin = `${badge.getAttribute("cx")}px ${badge.getAttribute("cy")}px`;
    t.insertBefore(lbl, badge);
    let el = badge;
    while (el) { const nx = el.nextSibling; lbl.appendChild(el); el = nx; }
    return lbl;
  });
  let angle = 0;
  function turnTo(a) {
    angle = a;
    spin.style.transform = `rotate(${a}deg)`;
    labels.forEach((l) => (l.style.transform = `rotate(${-a}deg)`));
  }
  // 每題換一個方向（一定和上一題不同）；累加角度，轉的動畫才不會倒著繞一大圈
  function turnRandom() { turnTo(angle + 90 * (1 + Math.floor(Math.random() * 3))); }
  function turnHome() { turnTo(Math.round(angle / 360) * 360); }

  const g = { game: "num", on: false, list: [], i: 0, target: null, tries: 0, score: 0, wrong: 0, t0: 0, timer: null, wait: null };

  const label = (k) => (k === "H" ? '<span class="act-hi">1</span>' : k);
  const solOf = (k) => (k === "H" ? "高音Do" : JP.SOLFA[+k]);
  const midiOf = (k) => 60 + JP.SCALE[k === "H" ? 1 : +k] + (k === "H" ? 12 : 0);
  const handName = (k) => (JP.HAND(k) === "L" ? "左手" : "右手");
  const fmt = (ms) => (ms / 1000).toFixed(1);

  function loadBest() { try { return JSON.parse(localStorage.getItem(BEST) || "{}"); } catch (e) { return {}; } }
  function bestKey() { return g.game + ($("#act-hide").checked ? "-hide" : ""); }
  function showBest() {
    const b = loadBest()[bestKey()];
    $("#act-best").innerHTML = !b ? "" : g.game === "run"
      ? `這台電腦的最佳紀錄：<b>${fmt(b.ms)}</b> 秒${b.wrong ? `（錯 ${b.wrong} 次）` : "（全對）"}`
      : `這台電腦的最佳紀錄：答對 <b>${b.score}</b>／${ROUND} 題，${fmt(b.ms)} 秒`;
  }
  function saveBest(rec) {
    const all = loadBest();
    const old = all[bestKey()];
    const better = !old || (g.game === "run"
      ? rec.wrong < old.wrong || (rec.wrong === old.wrong && rec.ms < old.ms)
      : rec.score > old.score || (rec.score === old.score && rec.ms < old.ms));
    if (better) { all[bestKey()] = rec; try { localStorage.setItem(BEST, JSON.stringify(all)); } catch (e) {} }
    return better && !!old;
  }

  // 鼓面顯示：唱名題藏唱名；勾「不顯示數字」就連數字、唱名都藏；左右手題不顯示左右手顏色
  function applyDrumLook() {
    const hide = $("#act-hide").checked;
    host.classList.toggle("hide-num", hide);
    host.classList.toggle("no-solfa", hide || g.game === "sol" || g.game === "ear");
    drum.setHands(g.game !== "hand");
    $("#act-spin-opt").hidden = g.game !== "hand";
    $("#act-hint-opt").hidden = g.game === "hand"; // 左右手題不用敲鼓，提示選項用不到
  }

  function pick(game) {
    reset();
    turnHome();
    g.game = game;
    $$(".act-card[data-game]").forEach((c) => { const on = c.dataset.game === game; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on)); });
    $("#act-name").textContent = GAMES[game].name;
    applyDrumLook();
    idleScreen();
  }
  function idleScreen() {
    $("#act-q").innerHTML = `<p class="act-ready">${GAMES[g.game].ready}</p>`;
    $("#act-fb").textContent = "";
    $("#act-fb").className = "act-fb";
    $("#act-step").textContent = "";
    $("#act-start").textContent = "開始";
    $(".act-hands").hidden = true;
    $("#act-replay").hidden = true;
    showBest();
  }

  // 隨機出題：不連續出同一個音
  function makeList() {
    if (g.game === "run") return RUN.slice();
    const out = [];
    while (out.length < ROUND) {
      const k = KEYS[Math.floor(Math.random() * KEYS.length)];
      if (k !== out[out.length - 1]) out.push(k);
    }
    return out;
  }

  function start() {
    reset();
    Drum.audio();
    g.on = true;
    g.list = makeList();
    g.i = 0; g.score = 0; g.wrong = 0;
    g.t0 = g.game === "run" ? 0 : performance.now();
    $("#act-start").textContent = "停止";
    $(".act-hands").hidden = g.game !== "hand";
    $("#act-replay").hidden = g.game !== "ear";
    g.timer = setInterval(updateStep, 100);
    ask();
  }
  function reset() {
    g.on = false;
    clearInterval(g.timer);
    clearTimeout(g.wait);
    g.wait = null; // 停在等待中途時也要清掉，不然下一回合敲鼓會沒反應
    drum.cancel({ keepSticks: true }); // 記憶接龍示範到一半按停止：還沒響的音一起取消
    drum.showNext(null);
  }

  function elapsed() { return g.t0 ? performance.now() - g.t0 : 0; }
  function updateStep() {
    if (!g.on) return;
    const n = g.list.length;
    $("#act-step").innerHTML = g.game === "run"
      ? `第 <b>${Math.min(g.i + 1, n)}</b>／${n} 下　${fmt(elapsed())} 秒`
      : `第 <b>${Math.min(g.i + 1, n)}</b>／${n} 題　答對 ${g.score}　${fmt(elapsed())} 秒`;
  }

  function ask() {
    g.target = g.list[g.i];
    g.tries = 0;
    const k = g.target;
    const fb = $("#act-fb");
    fb.className = "act-fb";
    fb.textContent = "";
    if (g.game === "num") $("#act-q").innerHTML = `<span class="act-big">${label(k)}</span>`;
    if (g.game === "sol") $("#act-q").innerHTML = `<span class="act-big act-sol">${solOf(k)}</span>`;
    if (g.game === "ear") { $("#act-q").innerHTML = `<span class="act-big act-ear" aria-label="聽聲音">♪</span>`; playTarget(); }
    if (g.game === "hand") { $("#act-q").innerHTML = `<span class="act-big">${label(k)}</span>`; drum.showNext(k); if ($("#act-spin").checked) turnRandom(); }
    if (g.game === "run") {
      $("#act-q").innerHTML = `<ol class="act-run">${g.list.map((x, j) => `<li class="${j < g.i ? "done" : j === g.i ? "now" : ""} ${JP.HAND(x)}">${label(x)}</li>`).join("")}</ol>`;
      if ($("#act-hint").checked) drum.showNext(k);
    }
    updateStep();
  }
  function playTarget() { Drum.strike(midiOf(g.target), 0.9); }


  // 答對／答錯：文字＋音效（答對的叮咚晚一點響，先讓剛敲的鼓聲出來）
  function good(text) {
    const fb = $("#act-fb");
    fb.className = "act-fb ok";
    fb.innerHTML = text;
    Drum.Sfx.ok(0.12);
  }
  function bad(text) {
    Drum.Sfx.no(0.05);
    const fb = $("#act-fb");
    fb.className = "act-fb no";
    void fb.offsetWidth;
    fb.classList.add("shake");
    fb.innerHTML = text;
  }

  // 鼓面被敲（點鋼片或鍵盤 1～8）
  function onHit(key) {
    if (!g.on || g.wait || g.game === "hand") return;
    const k = g.target;
    if (g.game === "run") {
      if (!g.t0) g.t0 = performance.now();
      if (key === k) { g.i++; if (g.i >= g.list.length) return finish(); ask(); }
      else { g.wrong++; drum.wrong(key); bad(`要敲 <b>${label(k)}</b>　錯 ${g.wrong} 次`); }
      return;
    }
    if (key === k) {
      if (g.tries === 0) g.score++;
      drum.showNext(null);
      good(g.tries === 0 ? `答對了！<b>${label(k)}</b> 是 ${solOf(k)}` : `找到了！<b>${label(k)}</b> 是 ${solOf(k)}`);
      next();
    } else {
      g.tries++;
      g.wrong++;
      drum.wrong(key);
      const hint = $("#act-hint").checked && (g.game !== "ear" || g.tries >= 2);
      if (hint) drum.showNext(k);
      if (g.game === "ear") {
        bad(`這是 ${label(key)}（${solOf(key)}），${midiOf(key) > midiOf(k) ? "要找的比較低" : "要找的比較高"}，再聽一次${hint ? "，看黃色虛線" : ""}`);
        g.wait = setTimeout(() => { g.wait = null; playTarget(); }, 900);
      } else {
        bad(`這是 ${label(key)}，再找找看${hint ? "：看黃色虛線" : ""}`);
      }
    }
  }

  // 左右手題
  function answerHand(h) {
    if (!g.on || g.wait || g.game !== "hand") return;
    const k = g.target;
    const right = JP.HAND(k) === h;
    if (right) {
      if (g.tries === 0) g.score++;
      drum.hit(k, { user: true });
      good(`答對了！<b>${label(k)}</b> 用${handName(k)}`);
      next();
    } else {
      g.tries++;
      g.wrong++;
      bad(`不對喔，<b>${label(k)}</b> 是${handName(k)}。1 3 5 7 左手，2 4 6 高音1 右手`);
    }
  }
  $$(".act-hand").forEach((b) => b.addEventListener("click", () => answerHand(b.dataset.hand)));
  addEventListener("keydown", (e) => {
    if (!$("#view-games").classList.contains("is-on") || e.repeat) return;
    if (e.target.closest && e.target.closest("textarea, select, input:not([type=checkbox]):not([type=range])")) return;
    if (g.game === "hand" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); answerHand(e.key === "ArrowLeft" ? "L" : "R"); }
  });

  function next() {
    g.wait = setTimeout(() => {
      g.wait = null;
      g.i++;
      if (g.i >= g.list.length) finish();
      else ask();
    }, 700);
  }

  function finish() {
    const ms = elapsed();
    if (g.game === "run") Drum.Sfx.ok(0.12); // 音階來回敲完最後一下
    reset();
    turnHome();
    drum.showNext(null);
    $(".act-hands").hidden = true;
    $("#act-replay").hidden = true;
    $("#act-start").textContent = "再玩一次";
    const rec = g.game === "run" ? { ms, wrong: g.wrong } : { score: g.score, ms };
    const newBest = saveBest(rec);
    let msg;
    if (g.game === "run") msg = `完成！用了 <b>${fmt(ms)}</b> 秒${g.wrong ? `，敲錯 ${g.wrong} 次` : "，全部敲對"}`;
    else msg = `完成！${ROUND} 題答對 <b>${g.score}</b> 題，用了 ${fmt(ms)} 秒`;
    const praise = g.game === "run" ? (g.wrong === 0 ? "太厲害了！" : "再練一次會更順。") : (g.score === ROUND ? "全部答對，太厲害了！" : g.score >= 7 ? "很不錯！" : "多玩幾次就記住了。");
    $("#act-q").innerHTML = `<p class="act-done">${msg}</p><p class="act-praise">${praise}${newBest ? "　破紀錄了！" : ""}</p>`;
    $("#act-step").textContent = "";
    $("#act-fb").className = "act-fb";
    $("#act-fb").textContent = "";
    showBest();
  }

  $$(".act-card[data-game]").forEach((c) => c.addEventListener("click", () => pick(c.dataset.game)));
  // 遊戲中按鈕是「停止」：停下來回到說明畫面，等按「開始」才重新出題、從 0 秒計時
  $("#act-start").addEventListener("click", () => {
    if (g.on) { reset(); turnHome(); idleScreen(); }
    else start();
  });
  $("#act-replay").addEventListener("click", () => { if (g.on && g.game === "ear") playTarget(); });
  $("#act-hide").addEventListener("change", () => { applyDrumLook(); showBest(); });
  // 答對答錯音效開關（整個課堂活動分頁共用，記在這個瀏覽器）；打開時先響一聲讓老師知道音量
  // 課堂活動、遊戲挑戰兩個分頁各有一個開關（.sfx-toggle），互相同步
  $$(".sfx-toggle").forEach((c) => {
    c.checked = Drum.Sfx.on;
    c.addEventListener("change", () => {
      Drum.Sfx.on = c.checked;
      $$(".sfx-toggle").forEach((x) => (x.checked = c.checked));
      if (c.checked) Drum.Sfx.ok();
    });
  });
  $("#act-spin").addEventListener("change", () => { if (!$("#act-spin").checked) turnHome(); else if (g.on && g.game === "hand") turnRandom(); });
  $("#act-hint").addEventListener("change", () => { if (g.on && g.game === "run") ask(); });
  // 活動類別（音位・左右手／節奏教室／五線譜／簡譜翻唱名）切換。
  // 換類別或換到其他分頁時發出 act:leave，各類別自己停下播放和計時。
  function leave() {
    if (g.on) { reset(); turnHome(); idleScreen(); }
    Drum.cancelAll();
    document.dispatchEvent(new CustomEvent("act:leave"));
  }
  $$(".act-group-btn").forEach((b) => b.addEventListener("click", () => {
    const grp = b.dataset.group;
    if (b.classList.contains("is-on")) return;
    leave();
    $$(".act-group-btn").forEach((x) => { const on = x === b; x.classList.toggle("is-on", on); x.setAttribute("aria-selected", String(on)); });
    $$(".act-group").forEach((p) => { const on = p.id === "grp-" + grp; p.classList.toggle("is-on", on); p.hidden = !on; });
    document.dispatchEvent(new CustomEvent("act:show", { detail: grp }));
  }));
  $$(".tab[data-view]").forEach((t) => t.addEventListener("click", () => { if (t.dataset.view !== "games") leave(); }));

  pick("num");
  window.__act = { g, drum, pick, start, onHit, answerHand };
})();
