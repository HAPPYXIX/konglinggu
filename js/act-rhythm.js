// 課堂活動・節奏教室（第3～6堂）：音符大家族、音符敲敲看、算算看。
// 音符顏色照 Canva 教案：全音符藍、二分綠、四分橘、八分紫、十六分粉紅；休止符黑色；附點洋紅。
// 1 拍 = 1 秒（教案「4 秒 1 下」「1 秒 2 下」的說法）。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  // ---------- 音符圖案（SVG） ----------
  const COLOR = { w: "#1e62c4", h: "#1f8a3b", q: "#ef7a12", e: "#7b45c4", s: "#e5336d", r: "#22251f", dot: "#d63cc8" };
  const BEATS = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, wr: 4, hr: 2, qr: 1, er: 0.5 };
  let mid = 0;
  // sym：w h q e s（音符）、wr hr qr er（休止符）；dots：附點數
  function svg(sym, dots = 0) {
    const rest = sym.endsWith("r");
    const c = rest ? COLOR.r : COLOR[sym];
    const W = (sym === "w" ? 62 : 60) + dots * 11;
    let body = "";
    const ell = (cx, cy, rx, ry, rot, extra = "") => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})" ${extra}/>`;
    if (sym === "w") {
      const id = "nm" + ++mid;
      body = `<mask id="${id}"><rect x="0" y="0" width="${W}" height="100" fill="#fff"/>${ell(30, 58, 8.5, 13, -32, 'fill="#000"')}</mask>` +
        ell(30, 58, 25, 16.5, 0, `fill="${c}" mask="url(#${id})"`);
    } else if (!rest) {
      const hx = 24, hy = 78;
      if (sym === "h") {
        const id = "nm" + ++mid;
        body = `<mask id="${id}"><rect x="0" y="0" width="${W}" height="100" fill="#fff"/>${ell(hx, hy, 9, 4.2, -28, 'fill="#000"')}</mask>` +
          ell(hx, hy, 12.5, 8.8, -22, `fill="${c}" mask="url(#${id})"`);
      } else body = ell(hx, hy, 12.5, 8.8, -22, `fill="${c}"`);
      body += `<line x1="35.4" y1="75" x2="35.4" y2="14" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/>`;
      const flag = (y) => `<path d="M35.4 ${y} C37 ${y + 14} 53 ${y + 17} 50 ${y + 37} C49 ${y + 27} 44 ${y + 22} 35.4 ${y + 20} Z" fill="${c}"/>`;
      if (sym === "e") body += flag(14);
      if (sym === "s") body += flag(14) + flag(28);
    } else if (sym === "wr") {
      body = `<line x1="8" y1="44" x2="48" y2="44" stroke="${c}" stroke-width="3"/><rect x="16" y="44" width="24" height="11" fill="${c}"/>`;
    } else if (sym === "hr") {
      body = `<rect x="16" y="45" width="24" height="11" fill="${c}"/><line x1="8" y1="56" x2="48" y2="56" stroke="${c}" stroke-width="3"/>`;
    } else if (sym === "qr") {
      body = `<path d="M23 18 L36 35 Q27 44 29 54 L38 66 Q25 62 27 75 Q29 82 35 86" fill="none" stroke="${c}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (sym === "er") {
      body = `<circle cx="22" cy="38" r="6.5" fill="${c}"/><path d="M22 44 Q34 48 42 36 L31 84" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    const dy = sym === "w" ? 58 : rest ? 50 : 74;
    for (let k = 0; k < dots; k++) body += `<circle cx="${(sym === "w" ? 60 : 50) + k * 11}" cy="${dy}" r="4" fill="${COLOR.dot}"/>`;
    return `<svg class="nt" viewBox="0 0 ${W} 100" aria-hidden="true">${body}</svg>`;
  }
  window.Notation = { svg, COLOR, BEATS };

  // 一小段簡譜（用網站的簡譜排版，底線、附點跟曲目練習一樣）
  function jp(text) {
    const p = JP.parse(text);
    const { ev } = JP.events(p, "");
    return `<div class="jp r-jp">${JP.render(p, ev, { hands: false })}</div>`;
  }

  // ---------- 播放：節拍器滴答＋鼓聲 ----------
  const P = { timers: [], on: false, end: null };
  function stopPlay() {
    P.timers.forEach(clearTimeout);
    P.timers = [];
    Drum.cancelAll();
    const end = P.end;
    P.on = false;
    P.end = null;
    if (end) end(true);
  }
  // items：[{ dur, rest, i }]（拍數）；bpm 預設 60（1 拍 1 秒）；count：預備拍數
  function play(items, { bpm = 60, count = 0, bar = 4, ticks = true, onItem, onBeat, onCount, onEnd } = {}) {
    stopPlay();
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    const spb = 60 / bpm;
    const start = ac.currentTime + 0.25;
    const t0 = start + count * spb;
    const later = (fn, at) => P.timers.push(setTimeout(fn, Math.max(0, (at - ac.currentTime) * 1000)));
    for (let k = 0; k < count; k++) {
      Drum.tick(start + k * spb, k === 0);
      if (onCount) later(() => onCount(k + 1), start + k * spb);
    }
    const total = items.reduce((s, x) => s + x.dur, 0);
    if (ticks) for (let b = 0; b < Math.ceil(total - 0.001); b++) {
      Drum.tick(t0 + b * spb, b % bar === 0);
      if (onBeat) later(() => onBeat(b), t0 + b * spb);
    }
    let t = 0;
    items.forEach((x, n) => {
      if (!x.rest) Drum.strike(67, 0.85, t0 + t * spb);
      if (onItem) later(() => onItem(x, n), t0 + t * spb);
      t += x.dur;
    });
    P.on = true;
    P.end = onEnd || null;
    later(() => { const e = P.end; P.on = false; P.end = null; P.timers = []; if (e) e(false); }, t0 + Math.ceil(total - 0.001) * spb + 0.15);
    return t0; // 第一拍的 AudioContext 時間（節奏回音用來對學生敲的時間）
  }
  const fill = (dur, n, rest = false) => Array.from({ length: n }, () => ({ dur, rest }));

  // ---------- 工具切換 ----------
  let tool = "family";
  function pickTool(t) {
    stopPlay();
    tool = t;
    $$(".act-card[data-rtool]").forEach((c) => { const on = c.dataset.rtool === t; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on)); });
    $$(".r-panel").forEach((p) => (p.hidden = p.dataset.rtool !== t));
  }
  $$(".act-card[data-rtool]").forEach((c) => c.addEventListener("click", () => pickTool(c.dataset.rtool)));
  document.addEventListener("act:leave", stopPlay);

  // ---------- 1. 音符大家族 ----------
  // 每拍幾秒可以調（預設 1 秒，跟教案「4 秒 1 下」的說法一樣）；卡片上的秒數跟著算。
  // time／say 是函式：s = 每拍幾秒。sec(n) 把拍數換成秒數的文字（最多兩位小數）。
  const sec = (beats, s) => String(+(beats * s).toFixed(2));
  // 音符：一下佔 L 拍。L ≥ 1 寫「X 秒 1 下」；L < 1 寫「每拍秒數 + 幾下」（例：1 秒 2 下）
  const noteTime = (L) => (s) => (L >= 1 ? `${sec(L, s)} 秒 1 下` : `${sec(1, s)} 秒 ${Math.round(1 / L)} 下`);
  const FAMILY = [
    { title: "休止符：停止", note: "第3堂 p43-47・第4堂 p10-13", items: [
      { sym: "wr", name: "全休止符", act: "停止", time: () => "停 4 拍", jp: "0 0 0 0", play: [{ dur: 4, rest: true }], say: (s) => `停 4 拍，心裡數 ${sec(4, s)} 秒` },
      { sym: "hr", name: "二分休止符", act: "停止", time: () => "停 2 拍", jp: "0 0", play: [{ dur: 2, rest: true }], say: (s) => `停 2 拍，心裡數 ${sec(2, s)} 秒` },
      { sym: "qr", name: "四分休止符", act: "停止", time: () => "停 1 拍", jp: "0", play: [{ dur: 1, rest: true }], say: (s) => `停 1 拍，心裡數 ${sec(1, s)} 秒` },
      { sym: "er", name: "八分休止符", act: "停止", time: () => "停半拍", jp: "0_", play: [{ dur: 0.5, rest: true }, { dur: 0.5 }], say: (s) => `停半拍（${sec(0.5, s)} 秒）就敲` },
    ] },
    { title: "音符：從慢走到衝刺", note: "第3堂 p48-49・第4堂 p14-15、p50-52・第5堂 p12-13", items: [
      { sym: "w", name: "全音符", act: "慢走", time: noteTime(4), jp: "1 - - -", play: [{ dur: 4 }], say: (s) => `敲 1 下，數 4 拍（${sec(4, s)} 秒）` },
      { sym: "h", name: "二分音符", act: "走路", time: noteTime(2), jp: "1 -", play: fill(2, 2), say: (s) => `${sec(2, s)} 秒敲 1 下（2 拍）` },
      { sym: "q", name: "四分音符", act: "慢跑", time: noteTime(1), jp: "1", play: fill(1, 4), say: (s) => `${sec(1, s)} 秒敲 1 下（1 拍）` },
      { sym: "e", name: "八分音符", act: "快跑", time: noteTime(0.5), jp: "1_ 1_", play: fill(0.5, 8), say: (s) => `${sec(1, s)} 秒敲 2 下（1 拍 2 下）` },
      { sym: "s", name: "十六分音符", act: "衝刺", time: noteTime(0.25), jp: "1= 1= 1= 1=", play: fill(0.25, 16), say: (s) => `${sec(1, s)} 秒敲 4 下（1 拍 4 下）` },
    ] },
    { title: "附點：邊跑邊跳（自己＋自己的一半）", note: "第5堂 p46-49", items: [
      { sym: "wr", dots: 1, name: "附點全休止符", act: "全休止＋二分休止", time: () => "停 6 拍", jp: "0 0 0 0 0 0", play: [{ dur: 6, rest: true }], say: (s) => `4 拍＋2 拍＝停 6 拍（${sec(6, s)} 秒）` },
      { sym: "h", dots: 1, name: "附點二分音符", act: "二分＋四分", time: () => "3 拍", jp: "1 - -", play: [{ dur: 3 }, { dur: 1 }], say: (s) => `2 拍＋1 拍＝敲 1 下，數 3 拍（${sec(3, s)} 秒）` },
      { sym: "q", dots: 1, name: "附點四分音符", act: "四分＋八分", time: () => "1 拍半", jp: "1. 1_", play: [{ dur: 1.5 }, { dur: 0.5 }, { dur: 1.5 }, { dur: 0.5 }], say: (s) => `1 拍＋半拍＝1 拍半（${sec(1.5, s)} 秒，後面接一個八分音符湊滿 2 拍）` },
      { sym: "e", dots: 1, name: "附點八分音符", act: "八分＋十六分", time: () => "3/4 拍", jp: "1_. 1=", play: [{ dur: 0.75 }, { dur: 0.25 }, { dur: 0.75 }, { dur: 0.25 }], say: (s) => `半拍＋1/4 拍＝3/4 拍（${sec(0.75, s)} 秒，後面接一個十六分音符湊滿 1 拍）` },
    ] },
  ];
  const fSpb = () => +$("#f-spb").value; // 每拍幾秒（0.5～2，每格 0.25）
  $("#r-family").innerHTML = FAMILY.map((g, gi) =>
    `<section class="r-fam"><h4>${g.title}<small>${g.note}</small></h4><div class="r-fam-row">` +
    g.items.map((x, i) => `<button class="r-card t-${x.sym.replace("r", "")}${x.sym.endsWith("r") ? " is-rest" : ""}" data-f="${gi}-${i}">
      <span class="r-sym">${svg(x.sym, x.dots || 0)}</span>
      <b>${x.name}</b><span class="r-act">${x.act}</span><span class="r-time"></span>${jp(x.jp)}</button>`).join("") +
    "</div></section>").join("");
  // 換速度：停掉播放，卡片上的秒數、標題的「1 拍 = ? 秒」、速度鈕一起更新
  function syncFamily() {
    const s = fSpb();
    $("#f-spb-out").value = `每拍 ${sec(1, s)} 秒`;
    $("#f-head-note").textContent = `點一張卡，聽它有多長（1 拍 = ${sec(1, s)} 秒）`;
    $$(".f-sp").forEach((c) => c.setAttribute("aria-pressed", String(+c.dataset.spb === s)));
    $$(".r-card").forEach((b) => {
      const [gi, i] = b.dataset.f.split("-").map(Number);
      b.querySelector(".r-time").textContent = FAMILY[gi].items[i].time(s);
    });
  }
  function familyStop() {
    stopPlay();
    $$(".r-card").forEach((c) => c.classList.remove("is-playing"));
    const st = $("#r-family-status");
    st.className = "act-fb";
    st.textContent = "";
  }
  $("#f-spb").addEventListener("input", () => { familyStop(); syncFamily(); });
  $$(".f-sp").forEach((c) => c.addEventListener("click", () => { familyStop(); $("#f-spb").value = c.dataset.spb; syncFamily(); }));
  syncFamily();
  $$(".r-card").forEach((b) => b.addEventListener("click", () => {
    const [gi, i] = b.dataset.f.split("-").map(Number);
    const x = FAMILY[gi].items[i];
    if (P.on && b.classList.contains("is-playing")) { stopPlay(); return; }
    $$(".r-card").forEach((c) => c.classList.remove("is-playing"));
    b.classList.add("is-playing");
    const st = $("#r-family-status");
    st.className = "act-fb ok";
    const say = x.say(fSpb());
    st.innerHTML = `<b>${x.name}</b>：${say}`;
    play(x.play, {
      bpm: 60 / fSpb(),
      onBeat: (k) => { st.innerHTML = `<b>${x.name}</b>：${say}　<span class="r-cnt">${k + 1}</span>`; },
      onItem: () => { b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit"); },
      onEnd: () => { b.classList.remove("is-playing"); },
    });
  }));

  // ---------- 2. 音符敲敲看（第6堂 p44-52） ----------
  const TYPE_NAME = { w: "全音符", h: "二分音符", q: "四分音符", e: "八分音符", s: "十六分音符" };
  const tap = { type: "q", rows: [] };
  // 一列 = 8 拍；每個音符照拍子放在對應的格子
  function rowHits(type) {
    const d = BEATS[type];
    return Array.from({ length: Math.round(8 / d) }, (_, k) => ({ t: k * d, dur: d, type }));
  }
  // 隨機組合：一行 8 拍，分成前後兩半（各 4 拍）。每半拍有機會是 1 個全音符；
  // 不然每 2 拍可能是 1 個二分音符；剩下每 1 拍隨機放四分（1 下）、八分（2 下）或十六分（4 下）。
  // 全音符只在第 1、5 拍開始，二分音符只在單數拍開始，跟教案的排法一樣好數。
  function randRow() {
    const hits = [];
    const put = (t, type) => { const d = BEATS[type]; for (let k = 0; k < Math.max(1, Math.round(1 / d)); k++) hits.push({ t: t + k * d, dur: d, type }); };
    for (let half = 0; half < 2; half++) {
      const b = half * 4;
      if (Math.random() < 0.15) { put(b, "w"); continue; }
      for (let c = 0; c < 2; c++) {
        const s = b + c * 2;
        if (Math.random() < 0.3) { put(s, "h"); continue; }
        for (let u = 0; u < 2; u++) { const r = Math.random(); put(s + u, r < 0.4 ? "q" : r < 0.75 ? "e" : "s"); }
      }
    }
    return hits;
  }
  function randRows() {
    for (;;) {
      const rows = [randRow(), randRow()];
      const kinds = new Set(rows.flat().map((h) => h.type));
      if (kinds.size >= 3) return rows.map((hits, i) => ({ type: "rand", label: `第 ${i + 1} 行`, hits })); // 至少 3 種音符才有混合的感覺
    }
  }
  function drawTap(fresh = true) {
    if (tap.type === "rand") { if (fresh || !tap.rows.length || tap.rows[0].type !== "rand") tap.rows = randRows(); }
    else {
      const types = tap.type === "mix" ? ["w", "h", "q", "e", "s"] : [tap.type];
      tap.rows = types.map((t) => ({ type: t, label: TYPE_NAME[t], hits: rowHits(t) }));
    }
    const head = `<div class="r-tap-row r-tap-head"><span class="r-tap-lbl"></span>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<span class="r-beat" data-b="${n - 1}" style="grid-column:${n + 1}">${n}</span>`).join("")}</div>`;
    $("#r-tap-board").innerHTML = head + tap.rows.map((r, ri) =>
      `<div class="r-tap-row t-${r.type}" data-r="${ri}"><span class="r-tap-lbl">${r.label}</span>` +
      r.hits.map((h, hi) => `<span class="r-hit" data-h="${hi}" style="grid-column:${2 + Math.floor(h.t)};${h.dur < 1 ? `--n:${Math.round(1 / h.dur)};--k:${Math.round((h.t % 1) / h.dur)}` : ""}">${svg(h.type)}</span>`).join("") +
      "</div>").join("");
    $("#r-tap-board").classList.toggle("is-mix", tap.type === "mix" || tap.type === "rand");
    $("#r-tap-new").hidden = tap.type !== "rand";
    $("#r-tap-step").textContent = "";
    tapStatus(tap.type === "mix" ? "綜合練習：從全音符的 8 拍開始，一路敲到十六分音符。"
      : tap.type === "rand" ? "隨機組合：各種音符混在一起，先看清楚再敲。按「換一組」重新排。"
      : `${TYPE_NAME[tap.type]}：跟著數 1～8 一起敲。${$("#r-count").checked ? "按「開始」會先數 4 下預備拍。" : ""}`);
  }
  // 這一拍是哪種音符（狀態列顯示用）
  const typeAt = (row, col) => { const h = row.hits.find((x) => x.t <= col && col < x.t + Math.max(1, x.dur)); return h ? TYPE_NAME[h.type] : ""; };
  function tapStatus(html, cls = "") { const s = $("#r-tap-status"); s.className = "act-fb " + cls; s.innerHTML = html; }
  function bpmText(v) { return `每拍 ${(60 / v).toFixed(1)} 秒`; }
  function syncSpeed() {
    const v = +$("#r-bpm").value;
    $("#r-bpm-out").value = bpmText(v);
    $$(".r-sp").forEach((c) => c.setAttribute("aria-pressed", String(+c.dataset.bpm === v)));
  }
  function tapStop() {
    $("#r-tap-play").textContent = "開始";
    $$("#r-tap-board .now, #r-tap-board .hit").forEach((e) => e.classList.remove("now", "hit"));
  }
  function tapPlay() {
    if (P.on) { stopPlay(); return; }
    const rep = +$("#r-rep").value;
    const items = [];
    for (let k = 0; k < rep; k++) tap.rows.forEach((r, ri) => r.hits.forEach((h, hi) => items.push({ dur: h.dur, ri, hi, k })));
    const beatsPerRound = tap.rows.length * 8;
    $("#r-tap-play").textContent = "停止";
    play(items, {
      bpm: +$("#r-bpm").value,
      count: $("#r-count").checked ? 4 : 0, // 「先數 4 下預備拍」可以取消（2026-11-10）
      onCount: (n) => tapStatus(`預備 <span class="r-cnt">${n}</span>`),
      onBeat: (b) => {
        const round = Math.floor(b / beatsPerRound), inRound = b % beatsPerRound, ri = Math.floor(inRound / 8), col = inRound % 8;
        $$("#r-tap-board .r-beat").forEach((e) => e.classList.toggle("now", +e.dataset.b === col));
        $$("#r-tap-board .r-tap-row[data-r]").forEach((e) => e.classList.toggle("now", +e.dataset.r === ri));
        $("#r-tap-step").textContent = rep > 1 ? `第 ${round + 1}／${rep} 遍` : "";
        tapStatus(`${typeAt(tap.rows[ri], col)}　<span class="r-cnt">${col + 1}</span>`, "ok");
      },
      onItem: (x) => {
        const el = $(`#r-tap-board .r-tap-row[data-r="${x.ri}"] .r-hit[data-h="${x.hi}"]`);
        if (el) { el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); }
      },
      onEnd: (stopped) => { tapStop(); tapStatus(stopped ? "已停止。" : "完成！再快一點試試看？", stopped ? "" : "ok"); },
    });
  }
  $$(".r-type").forEach((b) => b.addEventListener("click", () => {
    stopPlay();
    tap.type = b.dataset.type;
    $$(".r-type").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    drawTap();
  }));
  $("#r-tap-play").addEventListener("click", tapPlay);
  $("#r-tap-new").addEventListener("click", () => { stopPlay(); drawTap(true); });
  $("#r-bpm").addEventListener("input", () => { stopPlay(); syncSpeed(); });
  $$(".r-sp").forEach((c) => c.addEventListener("click", () => { stopPlay(); $("#r-bpm").value = c.dataset.bpm; syncSpeed(); }));
  drawTap();
  syncSpeed();

  // ---------- 3. 算算看（第3堂 活動1-1～1-3、第4堂 1-1～1-4、第5堂 1-1～1-5） ----------
  // terms：算式裡的音符；q／a：題目的字和公布答案時加上的字；play：聽聽看的內容（i = 第幾個音符卡亮）
  const seq = (list) => list.flatMap(([i, dur, n, rest]) => fill(dur, n, rest).map((x) => ({ ...x, i })));
  const QUIZ = {
    3: [
      { name: "活動 1-1", page: "p52-53", terms: [{ sym: "w", a: "4 秒 1 下" }, { sym: "h", a: "2 秒 1 下" }], text: "各敲 1 下，要多少秒呢？", answer: "6 秒", choices: ["4 秒", "6 秒", "8 秒"], play: seq([[0, 4, 1], [1, 2, 1]]) },
      { name: "活動 1-2", page: "p54-55", terms: [{ sym: "qr", a: "休息 1 秒" }, { sym: "wr", a: "休息 4 秒" }], text: "這樣要休息幾秒呢？", answer: "5 秒", choices: ["3 秒", "5 秒", "6 秒"], play: seq([[0, 1, 1, true], [1, 4, 1, true]]) },
      { name: "活動 1-3", page: "p56-59", terms: [{ sym: "w", q: "敲 3 下", a: "3 下 12 秒" }, { sym: "h", q: "敲 5 下", a: "5 下 10 秒" }], text: "敲完要多少秒呢？", answer: "共 22 秒", choices: ["8 秒", "16 秒", "22 秒"], play: seq([[0, 4, 3], [1, 2, 5]]) },
    ],
    4: [
      { name: "活動 1-1", page: "p55-56", terms: [{ sym: "q", a: "1 秒 1 下" }], text: "5 秒會敲幾下呢？", answer: "5 秒 5 下", choices: ["5 下", "10 下", "20 下"], play: seq([[0, 1, 5]]) },
      { name: "活動 1-2", page: "p57-58", terms: [{ sym: "e", a: "1 秒 2 下" }], text: "8 秒會敲幾下呢？", answer: "8 秒 16 下", choices: ["8 下", "16 下", "32 下"], play: seq([[0, 0.5, 16]]) },
      { name: "活動 1-3", page: "p59-60", terms: [{ sym: "s", a: "1 秒 4 下" }], text: "32 下要敲幾秒呢？", answer: "32 下 8 秒", choices: ["4 秒", "8 秒", "16 秒"], play: seq([[0, 0.25, 32]]) },
      { name: "活動 1-4", page: "p61-64", terms: [{ sym: "q", q: "4 下", a: "4 下 4 秒" }, { sym: "e", q: "8 下", a: "8 下 4 秒" }, { sym: "s", q: "16 下", a: "16 下 4 秒" }], text: "敲完要幾秒呢？", answer: "共 12 秒", choices: ["8 秒", "12 秒", "28 秒"], play: seq([[0, 1, 4], [1, 0.5, 8], [2, 0.25, 16]]) },
    ],
    5: [
      { name: "活動 1-1", page: "p51-52", terms: [{ sym: "hr", a: "2分休止符" }, { sym: "qr", a: "4分休止符" }], text: "加起來是什麼？", result: { sym: "hr", dots: 1 }, answer: "附點2分休止符", choices: ["全休止符", "附點2分休止符", "附點4分休止符"], play: seq([[0, 2, 1, true], [1, 1, 1, true]]), rplay: [{ dur: 3, rest: true }] },
      { name: "活動 1-2", page: "p53-54", terms: [{ sym: "q", a: "4分音符" }, { sym: "e", a: "8分音符" }], text: "加起來是什麼？", result: { sym: "q", dots: 1 }, answer: "附點4分音符", choices: ["2分音符", "附點4分音符", "附點8分音符"], play: seq([[0, 1, 1], [1, 0.5, 1]]), rplay: [{ dur: 1.5 }, { dur: 0.5, rest: true }] },
      { name: "活動 1-3", page: "p55-56", terms: [{ sym: "e", a: "8分音符" }, { sym: "s", a: "16分音符" }], text: "加起來是什麼？", result: { sym: "e", dots: 1 }, answer: "附點8分音符", choices: ["4分音符", "附點4分音符", "附點8分音符"], play: seq([[0, 0.5, 1], [1, 0.25, 1], [1, 0.25, 1, true]]), rplay: [{ dur: 0.75 }, { dur: 0.25, rest: true }] },
      { name: "活動 1-4（進階挑戰）", page: "p58-60", terms: [{ sym: "h", a: "2分音符" }, { sym: "q", a: "2分音符的一半" }, { sym: "e", a: "一半的一半" }], text: "加起來是什麼？", result: { sym: "h", dots: 2 }, answer: "複附點2分音符", choices: ["全音符", "附點2分音符", "複附點2分音符"], play: seq([[0, 2, 1], [1, 1, 1], [2, 0.5, 1], [2, 0.5, 1, true]]), rplay: [{ dur: 3.5 }, { dur: 0.5, rest: true }] },
      { name: "活動 1-5（進階挑戰）", page: "p61-63", terms: [{ sym: "h", a: "2分音符" }, { sym: "q", a: "2分音符的一半" }, { sym: "e", a: "一半的一半" }, { sym: "s", a: "一半的一半的一半" }], text: "加起來是什麼？", result: { sym: "h", dots: 3 }, answer: "三重附點2分音符", choices: ["複附點2分音符", "三重附點2分音符", "全音符"], play: seq([[0, 2, 1], [1, 1, 1], [2, 0.5, 1], [3, 0.25, 1], [3, 0.25, 1, true]]), rplay: [{ dur: 3.75 }, { dur: 0.25, rest: true }] },
    ],
  };
  const qz = { les: 3, i: 0, shown: false };
  // 哪個選項是對的：和答案一樣，或答案是「共 22 秒」「5 秒 5 下」這種寫法的最後一段
  const rightOf = (x) => x.choices.find((c) => c === x.answer || x.answer === "共 " + c || x.answer.endsWith(" " + c));
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  function drawQuiz() {
    stopPlay();
    const list = QUIZ[qz.les], x = list[qz.i];
    qz.shown = false;
    $("#r-qname").innerHTML = `第${qz.les}堂 ${x.name}<small>${x.page}</small>`;
    $("#r-prev").disabled = qz.i === 0;
    $("#r-next").disabled = qz.i === list.length - 1;
    const term = (t, k) => `<div class="r-term t-${t.sym.replace("r", "")}${t.sym.endsWith("r") ? " is-rest" : ""}" data-t="${k}"><span class="r-sym">${svg(t.sym)}</span><span class="r-lbl" data-q="${t.q || ""}" data-a="${t.a}">${t.q || ""}</span></div>`;
    let f = x.terms.map(term).join('<span class="r-op">＋</span>');
    if (x.result) f += `<span class="r-op">＝</span><div class="r-term r-result t-${x.result.sym.replace("r", "")}"><span class="r-sym r-unknown">？</span><span class="r-sym r-known" hidden>${svg(x.result.sym, x.result.dots)}</span><span class="r-lbl"></span></div>`;
    $("#r-formula").innerHTML = f + '<span class="r-clock" hidden></span>';
    $("#r-qtext").textContent = x.text;
    $("#r-choices").innerHTML = shuffle(x.choices).map((c) => `<button class="btn r-choice" data-c="${c}">${c}</button>`).join("");
    $$("#r-choices .r-choice").forEach((b) => b.addEventListener("click", () => choose(b)));
    const ans = $("#r-answer");
    ans.className = "act-fb";
    ans.textContent = "";
    $("#r-reveal").disabled = false;
    $("#r-listen").textContent = "聽聽看";
  }
  function reveal() {
    const x = QUIZ[qz.les][qz.i];
    qz.shown = true;
    $$("#r-formula .r-lbl[data-a]").forEach((l) => (l.textContent = l.dataset.a));
    if (x.result) {
      $("#r-formula .r-unknown").hidden = true;
      $("#r-formula .r-known").hidden = false;
      $("#r-formula .r-result .r-lbl").textContent = x.answer;
    }
    const ans = $("#r-answer");
    ans.className = "act-fb ok";
    ans.innerHTML = `答案：<b>${x.answer}</b>`;
    $$("#r-choices .r-choice").forEach((b) => b.classList.toggle("is-right", b.dataset.c === rightOf(x)));
    $("#r-reveal").disabled = true;
  }
  function choose(b) {
    const x = QUIZ[qz.les][qz.i];
    const right = b.dataset.c === rightOf(x);
    if (right) { b.classList.add("is-right"); Drum.Sfx.ok(); reveal(); return; }
    Drum.Sfx.no();
    b.classList.add("is-wrong");
    b.disabled = true;
    const ans = $("#r-answer");
    ans.className = "act-fb no";
    void ans.offsetWidth;
    ans.classList.add("shake");
    ans.innerHTML = "再想想看！可以按「聽聽看」一起數。";
  }
  function listen() {
    if (P.on) { stopPlay(); return; }
    const x = QUIZ[qz.les][qz.i];
    const items = x.play.slice();
    if (qz.shown && x.rplay) { items.push({ dur: 1, rest: true, gap: true }); x.rplay.forEach((r) => items.push({ ...r, i: "res" })); }
    const clock = $("#r-formula .r-clock");
    $("#r-listen").textContent = "停止";
    play(items, {
      ticks: true,
      onBeat: (b) => { clock.hidden = false; clock.textContent = `${b + 1} 秒`; },
      onItem: (it) => {
        $$("#r-formula .r-term").forEach((t) => t.classList.toggle("now", it.i === "res" ? t.classList.contains("r-result") : +t.dataset.t === it.i && !it.gap));
        if (it.i === "res") { const r = $("#r-formula .r-result"); r.classList.remove("hit"); void r.offsetWidth; r.classList.add("hit"); return; }
        const t = $(`#r-formula .r-term[data-t="${it.i}"]`);
        if (t && !it.rest) { t.classList.remove("hit"); void t.offsetWidth; t.classList.add("hit"); }
      },
      onEnd: () => {
        $("#r-listen").textContent = "聽聽看";
        $$("#r-formula .r-term").forEach((t) => t.classList.remove("now"));
        setTimeout(() => { if (!P.on) clock.hidden = true; }, 1500);
      },
    });
  }
  $$(".r-les").forEach((b) => b.addEventListener("click", () => {
    qz.les = +b.dataset.les;
    qz.i = 0;
    $$(".r-les").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    drawQuiz();
  }));
  $("#r-prev").addEventListener("click", () => { if (qz.i > 0) { qz.i--; drawQuiz(); } });
  $("#r-next").addEventListener("click", () => { if (qz.i < QUIZ[qz.les].length - 1) { qz.i++; drawQuiz(); } });
  $("#r-reveal").addEventListener("click", reveal);
  $("#r-listen").addEventListener("click", listen);
  drawQuiz();

  // ---------- 4. 節奏回音（2026-11-10 遊戲化；畫面在「遊戲挑戰」分頁，借用這裡的播放和音符圖案） ----------
  // 預備 4 拍 → 網站敲一段（可選 1 小節 4 拍或 2 小節 8 拍）→（預備 4 拍）→ 換學生敲一樣長（只有節拍聲）→ 比對準不準。
  // 學生敲：點「敲！」、空白鍵或鍵盤 1～8。每個該敲的音找最近的一下：誤差很小＝準、稍微差＝差一點；多敲的算多餘。
  // 評分：完美 3 分／很好 2 分／差一點 1 分／再試一次 0 分；一回合 10 題，滿分 30。「再挑戰一次」可以重敲，但分數照第一次。
  const EC = { on: false, round: 0, score: 0, pat: [], len: 4, taps: [], capture: null, scored: false, lv: 1, bars: 1, bpm: 60 };
  const E_ROUND = 10;
  // 隨機節奏，長度 bars 小節（每小節 4 拍）。第1級：四分、二分；第2級加八分（一拍 2 下）、四分休止；
  // 第3級再加十六分（一拍 4 下）、附點四分＋八分；第4級見 echoPattern4。兩拍長的只從單數拍開始，不會跨小節。
  function echoPattern(lv, bars = EC.bars) {
    if (lv >= 4) return echoPattern4(bars);
    const len = bars * 4;
    for (;;) {
      const hits = [];
      let b = 0;
      while (b < len) {
        const opts = [["q", 3]];
        if (b % 2 === 0) opts.push(["h", 2]);
        if (lv >= 2) { opts.push(["e", 3]); if (b > 0) opts.push(["qr", 1]); }
        if (lv >= 3) { opts.push(["s", 2]); if (b % 2 === 0) opts.push(["dq", 2]); }
        let r = Math.random() * opts.reduce((s, o) => s + o[1], 0), pick = opts[0][0];
        for (const [k, w] of opts) { if ((r -= w) < 0) { pick = k; break; } }
        if (pick === "q") { hits.push({ t: b, dur: 1, type: "q" }); b += 1; }
        else if (pick === "h") { hits.push({ t: b, dur: 2, type: "h" }); b += 2; }
        else if (pick === "qr") { hits.push({ t: b, dur: 1, type: "qr", rest: true }); b += 1; }
        else if (pick === "e") { hits.push({ t: b, dur: 0.5, type: "e" }, { t: b + 0.5, dur: 0.5, type: "e" }); b += 1; }
        else if (pick === "s") { for (let k = 0; k < 4; k++) hits.push({ t: b + k * 0.25, dur: 0.25, type: "s" }); b += 1; }
        else { hits.push({ t: b, dur: 1.5, type: "q", dots: 1 }, { t: b + 1.5, dur: 0.5, type: "e" }); b += 2; }
      }
      const notes = hits.filter((h) => !h.rest);
      const kinds = new Set(hits.map((h) => h.type + (h.dots || "")));
      // 第一拍要有音（學生才知道從哪裡開始）、每小節平均至少 2 個音；第2級以上至少 2 種
      if (notes.length >= 2 * bars && notes[0].t === 0 && (lv === 1 || kinds.size >= 2)) return hits;
    }
  }
  // 第4級「綜合」：所有節奏混在一起，再加更難的：
  //   附點八分＋十六分、八分休止＋八分（反拍才敲）、切分（八分—四分—八分）、八分＋兩個十六分、兩個十六分＋八分。
  // 兩拍長的節奏只從每小節第 1、3 拍開始，不會跨小節。第一拍一定有音；1 小節至少 3 個音、3 種節奏，2 小節至少 6 個音、4 種節奏。
  function echoPattern4(bars = 2) {
    const len = bars * 4;
    for (;;) {
      const hits = [];
      const add = (t, dur, type, x = {}) => hits.push({ t, dur, type, ...x });
      let b = 0;
      while (b < len) {
        const even = b % 2 === 0;
        const opts = [["q", 2], ["e", 2], ["s", 2], ["des", 3], ["ess", 2], ["sse", 2]];
        if (b > 0) opts.push(["qr", 1], ["ere", 2]);
        if (even) opts.push(["h", 1], ["dq", 2], ["syn", 3]);
        let r = Math.random() * opts.reduce((a, o) => a + o[1], 0), pick = opts[0][0];
        for (const [k, w] of opts) { if ((r -= w) < 0) { pick = k; break; } }
        if (pick === "q") { add(b, 1, "q"); b += 1; }
        else if (pick === "h") { add(b, 2, "h"); b += 2; }
        else if (pick === "qr") { add(b, 1, "qr", { rest: true }); b += 1; }
        else if (pick === "e") { add(b, 0.5, "e"); add(b + 0.5, 0.5, "e"); b += 1; }
        else if (pick === "s") { for (let k = 0; k < 4; k++) add(b + k * 0.25, 0.25, "s"); b += 1; }
        else if (pick === "des") { add(b, 0.75, "e", { dots: 1 }); add(b + 0.75, 0.25, "s"); b += 1; }
        else if (pick === "ess") { add(b, 0.5, "e"); add(b + 0.5, 0.25, "s"); add(b + 0.75, 0.25, "s"); b += 1; }
        else if (pick === "sse") { add(b, 0.25, "s"); add(b + 0.25, 0.25, "s"); add(b + 0.5, 0.5, "e"); b += 1; }
        else if (pick === "ere") { add(b, 0.5, "er", { rest: true }); add(b + 0.5, 0.5, "e"); b += 1; }
        else if (pick === "dq") { add(b, 1.5, "q", { dots: 1 }); add(b + 1.5, 0.5, "e"); b += 2; }
        else { add(b, 0.5, "e"); add(b + 0.5, 1, "q"); add(b + 1.5, 0.5, "e"); b += 2; } // 切分
      }
      const notes = hits.filter((h) => !h.rest);
      const kinds = new Set(hits.map((h) => h.type + (h.dots || "")));
      if (notes[0].t === 0 && notes.length >= 3 * bars && kinds.size >= (bars > 1 ? 4 : 3)) return hits;
    }
  }
  // 音符在格子裡的位置：一拍一格。不在拍點上、或比一拍短的音符，
  // 用 --x（在這一拍裡從哪裡開始，0～1）和 --w（佔這一拍多寬）排，例如切分的四分音符從半拍開始、佔半格。
  function hitPos(h) {
    const x = +(h.t % 1).toFixed(3);
    if (h.dur >= 1 && x === 0) return "";
    const w = +Math.min(h.dur, 1 - x).toFixed(3);
    return `--x:${x};--w:${w}`;
  }
  function echoNotes(show) {
    const bars = Math.round(EC.len / 4);
    $("#e-notes").innerHTML = `<div class="e-bars" data-bars="${bars}">` + Array.from({ length: bars }, (_, bar) =>
      `<div class="e-row">${[1, 2, 3, 4].map((n) => `<span class="r-beat" data-b="${bar * 4 + n - 1}" style="grid-column:${n}">${n}</span>`).join("")}` +
      EC.pat.map((h, i) => (Math.floor(h.t / 4) !== bar ? "" : `<span class="r-hit${show ? "" : " e-hide"}" data-h="${i}" style="grid-column:${1 + Math.floor(h.t % 4)};${hitPos(h)}">${svg(h.type, h.dots || 0)}</span>`)).join("") + "</div>").join("") + "</div>";
  }
  function eStatus(html, cls = "") { const s = $("#e-status"); s.className = "act-fb " + cls; s.innerHTML = html; }
  function eStep() { $("#e-step").innerHTML = EC.on ? `第 <b>${Math.min(EC.round + 1, E_ROUND)}</b>／${E_ROUND} 題　得分 ${EC.score}` : ""; }
  function eButtons({ again = false, next = false } = {}) {
    $("#e-again").hidden = !again;
    $("#e-next").hidden = !next;
    $("#e-next").textContent = EC.round >= E_ROUND - 1 ? "看結果" : "下一題";
    $("#e-start").classList.toggle("ghost", EC.on);
  }
  function eBestKey() { return "echo-" + EC.lv + (EC.bars > 1 ? "-2" : ""); }
  function eShowBest() {
    let b = null;
    try { b = JSON.parse(localStorage.getItem("kongling-act-best") || "{}")[eBestKey()]; } catch (e) {}
    $("#e-best").innerHTML = b ? `這台電腦的最佳紀錄（第${EC.lv}級・${EC.bars} 小節）：<b>${b.score}</b>／${E_ROUND * 3} 分` : "";
  }
  function eSaveBest() {
    let all = {};
    try { all = JSON.parse(localStorage.getItem("kongling-act-best") || "{}"); } catch (e) {}
    const old = all[eBestKey()];
    if (!old || EC.score > old.score) { all[eBestKey()] = { score: EC.score }; try { localStorage.setItem("kongling-act-best", JSON.stringify(all)); } catch (e) {} }
    return !!old && EC.score > old.score;
  }
  function eIdle() {
    stopPlay();
    EC.on = false;
    EC.capture = null;
    $("#e-tap").disabled = true;
    $("#e-tap").classList.remove("live");
    $("#e-start").textContent = "開始";
    eButtons();
    $("#e-notes").innerHTML = "";
    $("#e-line").hidden = true;
    eStatus("網站先敲一段節奏（1 小節或 2 小節，可以在上面選），再換你照樣敲回來。會先數 4 下預備拍，敲的時候節拍聲會一直響著幫你數拍子。");
    eStep();
    eShowBest();
  }
  function eStart() {
    EC.on = true; EC.round = 0; EC.score = 0;
    $("#e-start").textContent = "停止";
    eNew();
  }
  function eNew() {
    EC.pat = echoPattern(EC.lv);
    EC.len = Math.round(EC.pat.reduce((a, h) => a + h.dur, 0)); // 4 或 8 拍
    EC.scored = false;
    eRun();
  }
  // 播一次：預備 4 拍＋網站那一小節＋（勾選時）學生的預備 4 拍＋學生那一小節
  // 2026-11-10 使用者：網站敲之前有預備拍、學生敲之前沒有很怪 → 加「換你敲之前也數 4 下預備拍」（預設勾）
  function eRun() {
    EC.taps = [];
    EC.capture = null;
    eButtons();
    $("#e-line").hidden = true;
    echoNotes($("#e-show").checked);
    eStep();
    const prep = $("#e-prep").checked ? 4 : 0; // 學生的預備拍數
    const len = EC.len; // 網站那一段、學生那一段各幾拍
    const you = len + prep; // 學生從第幾拍開始（從 0 算）
    const items = EC.pat.map((h, i) => ({ dur: h.dur, rest: !!h.rest, i }));
    if (prep) items.push({ dur: prep, rest: true, prep: true });
    items.push({ dur: len, rest: true, you: true });
    const spb = 60 / EC.bpm;
    const t0 = play(items, {
      bpm: EC.bpm,
      count: $("#e-count").checked ? 4 : 0, // 「網站敲之前數 4 下預備拍」可以取消（2026-11-10）
      onCount: (n) => eStatus(`預備 <span class="r-cnt">${n}</span>`),
      onBeat: (b) => {
        const inPrep = b >= len && b < you;
        const at = b < len ? b : b - you; // 這一拍在節奏裡是第幾拍（從 0 算）
        $$("#e-notes .r-beat").forEach((e) => e.classList.toggle("now", !inPrep && +e.dataset.b === at));
        const barTxt = len > 4 ? `第 ${Math.floor(at / 4) + 1} 小節　` : "";
        if (b < len) eStatus(`仔細聽　${barTxt}<span class="r-cnt">${(at % 4) + 1}</span>`);
        else if (inPrep) eStatus(`換你了，預備　<span class="r-cnt">${b - len + 1}</span>`);
        else eStatus(`換你敲！　${barTxt}<span class="r-cnt">${(at % 4) + 1}</span>`, "ok");
        if (b === you) { $("#e-tap").classList.add("live"); }
      },
      onItem: (x) => {
        if (x.you || x.prep) return;
        const el = $(`#e-notes .r-hit[data-h="${x.i}"]`);
        if (el && !x.rest) { el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); }
      },
      onEnd: (stopped) => {
        $("#e-tap").disabled = true;
        $("#e-tap").classList.remove("live");
        $$("#e-notes .r-beat").forEach((e) => e.classList.remove("now"));
        if (!stopped && EC.on) eJudge();
      },
    });
    // 學生的小節：網站那一小節（和預備拍）之後開始；稍微提早一點點敲也算
    EC.capture = { from: t0 + you * spb - 0.35 * spb, start: t0 + you * spb, end: t0 + (you + len) * spb, spb, len };
    $("#e-tap").disabled = false;
  }
  function eTap() {
    if (!EC.capture) return;
    const ac = Drum.audio();
    const now = ac.currentTime;
    Drum.strike(67, 0.8);
    const b = $("#e-tap");
    b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit");
    if (now >= EC.capture.from && now <= EC.capture.end + 0.1) EC.taps.push(now);
  }
  function eJudge() {
    const { start, spb, len } = EC.capture;
    const exp = EC.pat.filter((h) => !h.rest).map((h) => ({ h, at: start + h.t * spb }));
    // 容許誤差：最多 0.25 秒，而且不超過兩個音距離的 45%（十六分音符很密，要更嚴格才分得出是哪一下）
    const minGap = Math.min(...exp.slice(1).map((e, i) => e.at - exp[i].at), len * spb);
    const tol = Math.min(0.25, 0.5 * minGap), good = tol * 0.55;
    const used = new Set();
    exp.forEach((e) => {
      let best = -1, bd = Infinity;
      EC.taps.forEach((t, j) => { const d = Math.abs(t - e.at); if (!used.has(j) && d < bd) { bd = d; best = j; } });
      if (best >= 0 && bd <= tol) { used.add(best); e.tap = EC.taps[best]; e.grade = bd <= good ? "ok" : "near"; } else e.grade = "miss";
    });
    const extra = EC.taps.filter((_, j) => !used.has(j));
    const okN = exp.filter((e) => e.grade === "ok").length, nearN = exp.filter((e) => e.grade === "near").length, hit = okN + nearN;
    let pts, word;
    if (hit === exp.length && extra.length === 0 && okN >= exp.length * 0.7) { pts = 3; word = "完美！"; }
    else if (hit === exp.length && extra.length <= 1) { pts = 2; word = "很好！"; }
    else if (hit >= exp.length / 2) { pts = 1; word = "差一點！"; }
    else { pts = 0; word = "再試一次！"; }
    // 時間軸：上面的圓點＝該敲的位置，下面的三角形＝你敲的位置
    const pct = (at) => Math.max(0, Math.min(100, ((at - start) / (len * spb)) * 100));
    $("#e-line").innerHTML = `<div class="e-track" style="--beats:${len}">${Array.from({ length: len }, (_, b) => `<span class="e-beat${b % 4 === 0 && b ? " bar" : ""}" style="left:${(b / len) * 100}%">${(b % 4) + 1}</span>`).join("")}` +
      exp.map((e) => `<span class="e-exp ${e.grade}" style="left:${pct(e.at)}%"></span>`).join("") +
      EC.taps.map((t, j) => `<span class="e-tap-mark ${used.has(j) ? "" : "extra"}" style="left:${pct(t)}%"></span>`).join("") + "</div>" +
      `<p class="e-legend"><span class="e-exp ok"></span>敲得準　<span class="e-exp near"></span>差一點　<span class="e-exp miss"></span>漏掉了　<span class="e-tap-mark"></span>你敲的　<span class="e-tap-mark extra"></span>多敲的</p>`;
    $("#e-line").hidden = false;
    $$("#e-notes .r-hit").forEach((e) => e.classList.remove("e-hide"));
    const detail = `該敲 ${exp.length} 下：準 ${okN}、差一點 ${nearN}、漏掉 ${exp.length - hit}${extra.length ? `、多敲 ${extra.length}` : ""}`;
    const first = !EC.scored;
    if (first) { EC.score += pts; EC.scored = true; }
    if (pts >= 2) Drum.Sfx.ok(); else Drum.Sfx.no();
    eStatus(`<b>${word}</b>　${detail}${first ? `　得 ${pts} 分` : "　（再挑戰不另外加分）"}`, pts >= 2 ? "ok" : "no");
    EC.capture = null;
    eStep();
    eButtons({ again: true, next: true });
    $("#e-next").focus();
  }
  function eNext() {
    EC.round++;
    if (EC.round < E_ROUND) return eNew();
    const newBest = eSaveBest();
    const full = E_ROUND * 3, sc = EC.score;
    EC.on = false;
    $("#e-start").textContent = "再玩一次";
    eButtons();
    $("#e-notes").innerHTML = `<p class="act-done">完成！得到 <b>${sc}</b>／${full} 分</p><p class="act-praise">${sc >= full * 0.8 ? "節奏感超好！" : sc >= full * 0.5 ? "很不錯！" : "慢慢來，先用每拍 1 秒練。"}${newBest ? "　破紀錄了！" : ""}</p>`;
    $("#e-line").hidden = true;
    eStatus("");
    eStep();
    eShowBest();
  }
  $("#e-start").addEventListener("click", () => (EC.on ? eIdle() : eStart()));
  $("#e-again").addEventListener("click", () => { if (EC.on) eRun(); });
  $("#e-next").addEventListener("click", () => { if (EC.on) eNext(); });
  $("#e-tap").addEventListener("pointerdown", (e) => { e.preventDefault(); eTap(); });
  addEventListener("keydown", (e) => {
    if (!EC.capture || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if ($(".p-panel[data-ptool=echo]").hidden || !$("#view-play").classList.contains("is-on")) return; // 節奏回音在「遊戲挑戰」分頁
    if (e.target.closest && e.target.closest("textarea, select, input:not([type=checkbox]):not([type=range])")) return;
    if (e.code === "Space" || /^[1-8]$/.test(e.key)) { e.preventDefault(); eTap(); }
  });
  $$(".e-lv").forEach((b) => b.addEventListener("click", () => {
    EC.lv = +b.dataset.lv;
    $$(".e-lv").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    eIdle();
  }));
  $$(".e-bars-sel").forEach((b) => b.addEventListener("click", () => {
    EC.bars = +b.dataset.bars;
    $$(".e-bars-sel").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    eIdle();
  }));
  $$(".e-sp").forEach((b) => b.addEventListener("click", () => {
    EC.bpm = +b.dataset.bpm;
    $$(".e-sp").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    if (EC.on && !P.on) eStatus("速度改好了，下一次播放就用新速度。");
  }));
  // 換工具／換類別時停下
  $$(".act-card[data-rtool]").forEach((c) => c.addEventListener("click", () => { if (c.dataset.rtool !== "echo" && EC.on) eIdle(); }));
  document.addEventListener("act:leave", () => { if (EC.on) eIdle(); });
  document.addEventListener("play:leave", () => { if (EC.on) eIdle(); else stopPlay(); });
  eIdle();

  window.__rhythm = { play, stopPlay, pickTool, QUIZ, qz, drawQuiz, tap, EC, echoPattern, eTap, eJudge };
})();
