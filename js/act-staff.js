// 課堂活動・五線譜（第7、8堂）：看位置說唱名、音符放哪裡、符號大考驗。
// 音的位置照第7堂 p33-35：Do 在五線譜下面再加一條線，Re 第一線下面，Mi 第一線……高音 Do 第三間。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const BEST = "kongling-act-best";
  const ROUND = 10;
  const NS = "http://www.w3.org/2000/svg";
  // 譜號用系統的音樂符號字（Windows：Segoe UI Symbol；手機、Mac 有各自的）。用單引號，因為會放進 style="…" 裡
  const CLEF_FONT = `'Segoe UI Symbol', 'Noto Music', 'Apple Symbols', 'Bravura', serif`;

  // 8 個音：鼓的鍵、唱名、簡譜、音名、在五線譜的位置說法
  const KEYS = ["1", "2", "3", "4", "5", "6", "7", "H"];
  const SOL = { 1: "Do", 2: "Re", 3: "Mi", 4: "Fa", 5: "Sol", 6: "La", 7: "Si", H: "高音Do" };
  const LETTER = { 1: "C", 2: "D", 3: "E", 4: "F", 5: "G", 6: "A", 7: "B", H: "C" };
  const WHERE = { 1: "下加一線（五線譜下面再畫一條線）", 2: "第一線下面", 3: "第一線", 4: "第一間", 5: "第二線", 6: "第二間", 7: "第三線", H: "第三間" };
  const STEP = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, H: 7 };
  const LINE_Y = [50, 74, 98, 122, 146]; // 第五線 → 第一線
  const yOf = (step) => 170 - step * 12;
  const midiOf = (k) => 60 + JP.SCALE[k === "H" ? 1 : +k] + (k === "H" ? 12 : 0);
  const num = (k) => (k === "H" ? '<span class="act-hi">1</span>' : k);
  const HCOL = (k) => (JP.HAND(k) === "L" ? "#2f6db5" : "#c0601a");

  // ---------- 畫五線譜 ----------
  function staff({ w = 420, clef = true, extra = "" } = {}) {
    let s = `<svg class="s-svg" viewBox="0 0 ${w} 210" xmlns="${NS}">`;
    LINE_Y.forEach((y) => (s += `<line x1="10" y1="${y}" x2="${w - 10}" y2="${y}" class="s-line"/>`));
    if (clef) s += `<text x="16" y="160" class="s-clef" style="font-family:${CLEF_FONT}">𝄞</text>`;
    return s + extra + "</svg>";
  }
  function head(x, step, cls = "", fill = "") {
    const y = yOf(step);
    let s = "";
    if (step <= 0) s += `<line x1="${x - 24}" y1="170" x2="${x + 24}" y2="170" class="s-line s-ledger ${cls}"/>`;
    s += `<ellipse cx="${x}" cy="${y}" rx="15" ry="11" transform="rotate(-20 ${x} ${y})" class="s-head ${cls}" ${fill ? `style="fill:${fill}"` : ""}/>`;
    return s;
  }

  // ---------- 符號大考驗的題目（第7堂 p26-32、第8堂 p25-59） ----------
  const T = (x, y, txt, cls = "s-sign") => `<text x="${x}" y="${y}" class="${cls}">${txt}</text>`;
  const SIGNS = [
    { id: "treble", name: "高音譜記號", draw: () => staff({ clef: false, extra: `<text x="150" y="160" class="s-clef s-target" style="font-family:${CLEF_FONT}">𝄞</text>` }), tell: "空靈鼓用的就是高音譜記號。常見樂器：小提琴、長笛。" },
    { id: "alto", name: "中音譜記號", draw: () => staff({ clef: false, extra: `<text x="150" y="146" class="s-clef s-target s-clef-c" style="font-family:${CLEF_FONT}">𝄡</text>` }), tell: "常見樂器：中提琴。" },
    { id: "bass", name: "低音譜記號", draw: () => staff({ clef: false, extra: `<text x="150" y="130" class="s-clef s-target s-clef-f" style="font-family:${CLEF_FONT}">𝄢</text>` }), tell: "常見樂器：貝斯、低音號。" },
    { id: "bar", name: "小節線", draw: () => staff({ extra: head(130, 2) + head(180, 4) + `<line x1="225" y1="50" x2="225" y2="146" class="s-target s-bar"/>` + head(275, 3) + head(325, 5) }), tell: "小節線像結界防護罩，把音樂這個大世界切成一個個小區域（小節）。" },
    { id: "end", name: "終止線", draw: () => staff({ w: 420, extra: head(150, 4) + head(220, 2) + `<line x1="384" y1="50" x2="384" y2="146" class="s-target s-bar"/><rect x="392" y="50" width="9" height="96" class="s-target s-fill"/>` }), tell: "終止線是世界盡頭：看到一細一粗兩條線，樂曲就結束了，不可以超出去。" },
    { id: "repeat", name: "反覆記號", draw: () => staff({ extra: head(150, 4) + head(220, 2) + `<circle cx="352" cy="86" r="5.5" class="s-target s-fill"/><circle cx="352" cy="110" r="5.5" class="s-target s-fill"/><line x1="366" y1="50" x2="366" y2="146" class="s-target s-bar"/><rect x="374" y="50" width="9" height="96" class="s-target s-fill"/>` }), tell: "反覆記號是傳送門：演奏到這裡，傳送回前面反方向的記號再演奏一次；前面沒有，就回到開頭。" },
    { id: "tie", name: "連音線", draw: () => staff({ extra: head(170, 4) + head(260, 4) + `<path d="M176 108 Q215 76 254 108" class="s-target s-tie"/>` }), tell: "連音線像一座橋：上橋要敲一下，下橋不用，所以兩個一樣的音只敲 1 下。" },
    { id: "time", name: "拍號", draw: () => staff({ extra: T(112, 96, "4", "s-target s-time") + T(112, 144, "4", "s-target s-time") }), tell: "拍號是每個小節的限制器：上面的數字是每小節幾拍，下面的數字是什麼音符算 1 拍。" },
  ];
  const NAMES = SIGNS.map((x) => x.name);
  const MEANING = [
    { top: 4, bot: 4, text: "每小節 4 拍，4 分音符為 1 拍" },
    { top: 3, bot: 4, text: "每小節 3 拍，4 分音符為 1 拍" },
    { top: 6, bot: 8, text: "每小節 6 拍，8 分音符為 1 拍" },
    { top: 2, bot: 4, text: "每小節 2 拍，4 分音符為 1 拍" },
  ];
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  function signQuestions() {
    const qs = SIGNS.map((x) => ({ kind: "name", x, answer: x.name, choices: shuffle([x.name, ...shuffle(NAMES.filter((n) => n !== x.name)).slice(0, 3)]) }));
    // 拍號是什麼意思（第8堂 p49、p58-59）
    // 只考教案教過的 4/4、3/4、6/8；2/4 只當錯誤選項
    shuffle(MEANING.slice(0, 3)).slice(0, 2).forEach((m) => qs.push({ kind: "meaning", x: { draw: () => staff({ extra: T(112, 96, m.top, "s-target s-time") + T(112, 144, m.bot, "s-target s-time") }), tell: "上面的數字 = 每小節幾拍，下面的數字 = 什麼音符算 1 拍。" }, text: "這個拍號是什麼意思？", answer: m.text, choices: shuffle([m.text, ...shuffle(MEANING.filter((z) => z !== m)).slice(0, 2).map((z) => z.text)]) }));
    // 連音線要敲幾下（第8堂 活動1-1）
    qs.push({ kind: "count", x: SIGNS.find((s) => s.id === "tie"), text: "看到連音線，要敲幾下呢？", answer: "1 下", choices: ["1 下", "2 下", "3 下"] });
    return shuffle(qs).slice(0, ROUND);
  }

  // ---------- 遊戲 ----------
  const GAMES = {
    name: { name: "看位置說唱名", ready: "五線譜上會出現一個音，選出它的唱名。答對會聽到它在空靈鼓上的聲音。" },
    place: { name: "音符放哪裡", ready: "畫面會出現一個唱名，在五線譜上點出它的位置（線上或間裡）。" },
    sign: { name: "符號大考驗", ready: "五線譜上會亮出一個符號（橘色），選出它的名字或意思。" },
  };
  const g = { game: "name", on: false, list: [], i: 0, tries: 0, score: 0, t0: 0, timer: null, wait: null, ghost: null };

  function loadBest() { try { return JSON.parse(localStorage.getItem(BEST) || "{}"); } catch (e) { return {}; } }
  function showBest() {
    const b = loadBest()["staff-" + g.game];
    $("#s-best").innerHTML = b ? `這台電腦的最佳紀錄：答對 <b>${b.score}</b>／${ROUND} 題，${(b.ms / 1000).toFixed(1)} 秒` : "";
  }
  function saveBest(rec) {
    const all = loadBest(), k = "staff-" + g.game, old = all[k];
    const better = !old || rec.score > old.score || (rec.score === old.score && rec.ms < old.ms);
    if (better) { all[k] = rec; try { localStorage.setItem(BEST, JSON.stringify(all)); } catch (e) {} }
    return better && !!old;
  }
  // cls = "ok"（答對）／"no"（答錯）時一起出音效；答對的叮咚晚一點，先讓那個音的鼓聲出來
  function fb(html, cls = "") {
    if (cls === "ok") Drum.Sfx.ok(0.15);
    if (cls === "no") Drum.Sfx.no(0.05);
    const f = $("#s-fb");
    f.className = "act-fb " + cls;
    if (cls === "no") { void f.offsetWidth; f.classList.add("shake"); }
    f.innerHTML = html;
  }
  function step() {
    if (!g.on) return;
    $("#s-step").innerHTML = `第 <b>${Math.min(g.i + 1, ROUND)}</b>／${ROUND} 題　答對 ${g.score}　${(((g.pauseAt || performance.now()) - g.t0) / 1000).toFixed(1)} 秒`;
  }

  function pick(game) {
    reset();
    g.game = game;
    $$(".act-card[data-sgame]").forEach((c) => { const on = c.dataset.sgame === game; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on)); });
    $("#s-name").textContent = GAMES[game].name;
    idle();
  }
  function idle() {
    $("#s-q").innerHTML = `<p class="act-ready">${GAMES[g.game].ready}</p>`;
    $("#s-staff").innerHTML = g.game === "sign" ? "" : staff();
    $("#s-staff").classList.remove("is-click");
    $("#s-choices").innerHTML = "";
    $("#s-step").textContent = "";
    $("#s-start").textContent = "開始";
    fb("");
    showBest();
  }
  function reset() {
    g.on = false;
    clearInterval(g.timer);
    clearTimeout(g.wait);
    g.wait = null;
    g.pauseAt = 0;
    showNextBtn(false);
  }
  // 符號大考驗：答對後不自動換題，出現「下一題」讓老師講解完再按（最後一題是「看結果」）。
  // 等待時 g.wait = "btn"，擋住再點選項。
  function showNextBtn(on) {
    const b = $("#s-next");
    b.hidden = !on;
    b.textContent = g.i >= ROUND - 1 ? "看結果" : "下一題";
    $("#s-start").classList.toggle("ghost", on);
    if (on) b.focus();
  }
  function goNext() {
    if (g.wait !== "btn") return;
    g.wait = null;
    if (g.pauseAt) { g.t0 += performance.now() - g.pauseAt; g.pauseAt = 0; } // 看說明的時間不算進作答時間
    showNextBtn(false);
    g.i++;
    if (g.i >= ROUND) finish();
    else ask();
  }
  function start() {
    reset();
    Drum.audio();
    g.on = true;
    g.i = 0; g.score = 0;
    g.t0 = performance.now();
    if (g.game === "sign") g.list = signQuestions();
    else { g.list = []; while (g.list.length < ROUND) { const k = KEYS[Math.floor(Math.random() * 8)]; if (k !== g.list[g.list.length - 1]) g.list.push(k); } }
    $("#s-start").textContent = "停止";
    g.timer = setInterval(step, 100);
    ask();
  }

  function ask() {
    g.tries = 0;
    fb("");
    const q = g.list[g.i];
    if (g.game === "name") {
      $("#s-q").innerHTML = `<p class="s-ask">這個音是什麼？</p>`;
      $("#s-staff").innerHTML = staff({ extra: head(250, STEP[q]) });
      $("#s-staff").classList.remove("is-click");
      $("#s-choices").innerHTML = KEYS.map((k) => `<button class="btn r-choice s-sol" data-k="${k}">${SOL[k]}</button>`).join("");
      $$("#s-choices .r-choice").forEach((b) => b.addEventListener("click", () => answerName(b)));
    } else if (g.game === "place") {
      $("#s-q").innerHTML = `<p class="s-ask">把 <b class="s-big">${SOL[q]}</b> 放到五線譜上</p>`;
      // 下加一線的位置畫一條淡淡的虛線，Do 才有距離可以參考（放上 Do 後會畫成實線）
      $("#s-staff").innerHTML = staff({ extra: `<line x1="222" y1="170" x2="278" y2="170" class="s-guide"/><g class="s-ghost" hidden>${head(250, 0, "ghost")}</g><g class="s-marks"></g><rect class="s-hit" x="120" y="30" width="290" height="160" fill="transparent"/>` });
      $("#s-staff").classList.add("is-click");
      $("#s-choices").innerHTML = "";
      bindPlace();
    } else {
      $("#s-q").innerHTML = `<p class="s-ask">${q.text || "這個橘色的符號叫什麼？"}</p>`;
      $("#s-staff").innerHTML = q.x.draw();
      $("#s-staff").classList.remove("is-click");
      $("#s-choices").innerHTML = q.choices.map((c) => `<button class="btn r-choice" data-c="${c}">${c}</button>`).join("");
      $$("#s-choices .r-choice").forEach((b) => b.addEventListener("click", () => answerSign(b)));
    }
    step();
  }

  function answerName(b) {
    if (!g.on || g.wait) return;
    const k = g.list[g.i];
    if (b.dataset.k === k) {
      if (g.tries === 0) g.score++;
      b.classList.add("is-right");
      Drum.strike(midiOf(k), 0.9);
      fb(`答對了！<b>${SOL[k]}</b> 在${WHERE[k]}　簡譜 <b>${num(k)}</b>・音名 <b>${LETTER[k]}</b>`, "ok");
      next();
    } else {
      g.tries++;
      b.classList.add("is-wrong");
      b.disabled = true;
      fb(`不是 ${SOL[b.dataset.k]} 喔。${SOL[b.dataset.k]} 在${WHERE[b.dataset.k]}，再看看這個音在哪裡。`, "no");
    }
  }

  // 音符放哪裡：滑鼠／手指的位置換成五線譜上最近的線或間
  function stepAt(ev) {
    const svg = $("#s-staff svg");
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return Math.max(0, Math.min(7, Math.round((170 - p.y) / 12)));
  }
  const keyOfStep = (s) => KEYS.find((k) => STEP[k] === s);
  function bindPlace() {
    const hit = $("#s-staff .s-hit");
    const ghost = $("#s-staff .s-ghost");
    const showGhost = (s) => { ghost.hidden = false; ghost.innerHTML = head(250, s, "ghost"); };
    hit.addEventListener("pointermove", (ev) => { if (ev.pointerType === "mouse") showGhost(stepAt(ev)); });
    hit.addEventListener("pointerleave", () => (ghost.hidden = true));
    hit.addEventListener("pointerdown", (ev) => { ev.preventDefault(); answerPlace(stepAt(ev)); });
  }
  function answerPlace(s) {
    if (!g.on || g.wait) return;
    const k = g.list[g.i], got = keyOfStep(s);
    const marks = $("#s-staff .s-marks");
    if (got === k) {
      if (g.tries === 0) g.score++;
      marks.innerHTML = head(250, s, "right");
      Drum.strike(midiOf(k), 0.9);
      fb(`答對了！<b>${SOL[k]}</b> 在${WHERE[k]}　簡譜 <b>${num(k)}</b>・音名 <b>${LETTER[k]}</b>`, "ok");
      next();
    } else {
      g.tries++;
      marks.innerHTML = head(250, s, "wrong") + (g.tries >= 2 ? head(250, STEP[k], "hint") : "");
      Drum.strike(midiOf(got), 0.6);
      const dir = STEP[k] > s ? "上面" : "下面";
      fb(`這裡是 ${SOL[got]}（${WHERE[got]}），${SOL[k]} 在它${dir}${g.tries >= 2 ? "，看虛線的位置" : ""}。`, "no");
    }
  }

  function answerSign(b) {
    if (!g.on || g.wait) return;
    const q = g.list[g.i];
    if (b.dataset.c === q.answer) {
      if (g.tries === 0) g.score++;
      b.classList.add("is-right");
      fb(`答對了！<b>${q.answer}</b>　${q.x.tell}`, "ok");
      // 不自動換題：停住計時，等按「下一題」
      g.wait = "btn";
      g.pauseAt = performance.now();
      $$("#s-choices .r-choice").forEach((x) => (x.disabled = true));
      showNextBtn(true);
    } else {
      g.tries++;
      b.classList.add("is-wrong");
      b.disabled = true;
      fb("再想想看！", "no");
    }
  }

  function next(ms = 1100) {
    g.wait = setTimeout(() => {
      g.wait = null;
      g.i++;
      if (g.i >= ROUND) finish();
      else ask();
    }, ms);
  }
  function finish() {
    const ms = performance.now() - g.t0;
    reset();
    const newBest = saveBest({ score: g.score, ms });
    $("#s-q").innerHTML = `<p class="act-done">完成！${ROUND} 題答對 <b>${g.score}</b> 題，用了 ${(ms / 1000).toFixed(1)} 秒</p><p class="act-praise">${g.score === ROUND ? "全部答對，太厲害了！" : g.score >= 7 ? "很不錯！" : "多玩幾次就記住了。"}${newBest ? "　破紀錄了！" : ""}</p>`;
    $("#s-staff").innerHTML = g.game === "sign" ? "" : staff();
    $("#s-staff").classList.remove("is-click");
    $("#s-choices").innerHTML = "";
    $("#s-step").textContent = "";
    $("#s-start").textContent = "再玩一次";
    fb("");
    showBest();
  }

  $$(".act-card[data-sgame]").forEach((c) => c.addEventListener("click", () => pick(c.dataset.sgame)));
  // 遊戲中按鈕是「停止」：停下來回到說明畫面，等按「開始」才重新出題、從 0 秒計時
  $("#s-next").addEventListener("click", goNext);
  $("#s-start").addEventListener("click", () => {
    if (g.on) { reset(); idle(); }
    else start();
  });
  document.addEventListener("act:leave", () => { if (g.on) { reset(); idle(); } });
  pick("name");
  window.__staff = { g, pick, start, answerPlace, SIGNS };
})();
