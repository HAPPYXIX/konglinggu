// 遊戲挑戰・全班接力（2026-11-10）：一首曲子每人輪流敲一個音。
// 鼓上敲得到的音依序分給 N 個人，再從第一個人開始；鼓上沒有的音（低音等）不分配。
// 2026-11-13 使用者：號碼跟簡譜的數字容易搞混 → 預設改用字母 A、B、C…（超過 26 人接 AA、AB…），也可以選「座號」（寫成「3號」）；
// 簡譜下面的標示改成深色底白字的小圓章。
// 兩種走法：跟著節拍自動走（照曲子的節奏，可放慢），或老師按「下一個」（也可以按空白鍵、→）一個一個走。
// 畫面大大顯示「輪到誰、敲哪個音」，下面是整首簡譜，每個音下面的小圓章是負責的人。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const sel = $("#rl-song"), box = $("#rl-score");
  const SOL = { 1: "Do", 2: "Re", 3: "Mi", 4: "Fa", 5: "Sol", 6: "La", 7: "Si", H: "高音Do" };
  const r = { song: null, ev: [], turns: [], who: [], mode: "auto", mul: 0.75, lbl: "abc", on: false, k: -1, timers: [] };

  // 曲目選單：照堂次分組（含音階練習，第1、2堂的「一人敲一個音」就是用音階）
  const order = [...Object.keys(LESSONS).filter((k) => k !== "0"), "0"];
  sel.innerHTML = order.map((k) => {
    const list = SONGS.filter((s) => String(s.lesson) === k);
    return list.length ? `<optgroup label="${LESSONS[k]}">${list.map((s) => `<option value="${s.id}">${s.title}${s.extra ? "（延伸）" : ""}</option>`).join("")}</optgroup>` : "";
  }).join("");

  const people = () => Math.max(2, Math.min(40, Math.round(+$("#rl-n").value) || 10));
  // 第 w 個人（從 1 算）的名字：字母模式 A～Z、AA、AB…；座號模式就是數字
  function nameOf(w) {
    if (r.lbl === "seat") return String(w);
    let n = w, out = "";
    while (n > 0) { n--; out = String.fromCharCode(65 + (n % 26)) + out; n = Math.floor(n / 26); }
    return out;
  }
  const tagOf = (w) => (r.lbl === "seat" ? `${w}號` : nameOf(w)); // 簡譜下面的小圓章
  // 大字「輪到誰」：字母模式「輪到 C」、座號模式「第 3 號」
  const whoBig = (w) => (r.lbl === "seat" ? `第 <b>${w}</b> 號` : `輪到 <b class="rl-badge">${nameOf(w)}</b>`);
  const whoSmall = (w) => (r.lbl === "seat" ? `第 ${w} 號` : nameOf(w));
  // 載入曲子：算出每個人負責哪些音，畫簡譜並在每個音下面標小圓章
  function load() {
    const s = SONGS.find((x) => x.id === sel.value) || SONGS[0];
    r.song = s;
    const parsed = JP.parse(s.text);
    r.ev = JP.events(parsed, s.lyrics).ev;
    r.turns = r.ev.map((e, i) => i).filter((i) => r.ev[i].key); // 要有人敲的音（事件編號）
    const n = people();
    r.who = [];
    r.turns.forEach((i, k) => (r.who[i] = (k % n) + 1));
    box.innerHTML = JP.render(parsed, r.ev, { hands: true, solfa: false });
    $$("#rl-score .jp-n").forEach((el) => {
      const w = r.who[+el.dataset.ev];
      if (w) el.insertAdjacentHTML("beforeend", `<span class="rl-tag${r.lbl === "seat" ? " seat" : ""}">${tagOf(w)}</span>`);
    });
  }
  const label = (e) => (e.key === "H" ? '<span class="act-hi">1</span>' : String(e.deg));
  function showTurn(k) {
    $$("#rl-score .jp-n.now").forEach((e) => e.classList.remove("now"));
    if (k < 0) {
      $("#rl-now").innerHTML = `<p class="act-ready">選曲子、填全班人數，按「開始」。每個音會輪流分給 A、B、C……（或座號），畫面會告訴你現在輪到誰、要敲哪個音。簡譜每個音下面的小圓章就是負責的人。</p>`;
      return;
    }
    const i = r.turns[k], e = r.ev[i];
    const nk = r.turns[k + 1], ne = nk != null ? r.ev[nk] : null;
    const hand = JP.HAND(e.key) === "L" ? "L" : "R";
    $("#rl-now").innerHTML = `<div class="rl-who">${whoBig(r.who[i])}</div>
      <div class="rl-note ${hand}"><span class="rl-num">${label(e)}</span><small>${SOL[e.key]}・${hand === "L" ? "左手" : "右手"}</small></div>
      <div class="rl-next">${ne ? `下一位：${whoSmall(r.who[nk])}・敲 ${label(ne)}` : "這是最後一個音"}</div>`;
    const el = $(`#rl-score .jp-n[data-ev="${i}"]`);
    if (el) {
      el.classList.add("now");
      const sb = box.getBoundingClientRect(), rb = el.getBoundingClientRect();
      if (rb.top < sb.top || rb.bottom > sb.bottom) box.scrollTop += rb.top - sb.top - sb.height / 3;
    }
    $("#rl-step").innerHTML = `第 <b>${k + 1}</b>／${r.turns.length} 個音`;
  }
  function fb(html, cls = "") { const f = $("#rl-fb"); f.className = "act-fb " + cls; f.innerHTML = html; }
  function silence() { r.timers.forEach(clearTimeout); r.timers = []; Drum.cancelAll(); }
  function stop() {
    silence();
    r.on = false;
    r.k = -1;
    $("#rl-start").textContent = "開始";
    $("#rl-start").classList.remove("ghost");
    $("#rl-next").hidden = true;
    $("#rl-step").textContent = "";
    sel.disabled = false;
    $("#rl-n").disabled = false;
    showTurn(-1);
    fb("");
  }
  function finish() {
    r.on = false;
    $("#rl-start").textContent = "再來一次";
    $("#rl-start").classList.remove("ghost");
    $("#rl-next").hidden = true;
    sel.disabled = false;
    $("#rl-n").disabled = false;
    Drum.Sfx.ok(0.3);
    fb(`完成！全班一起敲完《${r.song.title}》了！`, "ok");
  }
  const guide = (e, when) => { if ($("#rl-guide").checked && e.midi) Drum.strike(e.midi, e.key ? 0.75 : 0.5, when); };

  function start() {
    silence();
    load();
    r.on = true;
    sel.disabled = true;
    $("#rl-n").disabled = true;
    $("#rl-start").textContent = "停止";
    $("#rl-start").classList.add("ghost");
    fb("");
    if (r.mode === "step") {
      r.k = 0;
      $("#rl-next").hidden = false;
      showTurn(0);
      guide(r.ev[r.turns[0]]);
      fb("第 1 號敲完，老師按「下一個」（或空白鍵、→）。");
      $("#rl-next").focus();
      return;
    }
    // 自動走：照曲子節奏，節拍聲一直響；先數 4 下預備拍（可取消）
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    const spb = 60 / ((r.song.bpm || 80) * r.mul);
    const count = $("#rl-count").checked ? 4 : 0;
    const t0 = ac.currentTime + 0.3 + count * spb;
    const start0 = r.ev.length ? r.ev[0].t : 0;
    const later = (fn, at) => r.timers.push(setTimeout(fn, Math.max(0, (at - ac.currentTime) * 1000)));
    for (let c = 0; c < count; c++) {
      Drum.tick(ac.currentTime + 0.3 + c * spb, c === 0);
      later(() => fb(`預備 <span class="r-cnt">${c + 1}</span>`), ac.currentTime + 0.3 + c * spb);
    }
    const last = r.ev[r.ev.length - 1];
    const total = last ? last.t + (last.dur || 1) - start0 : 0;
    const beatsPerBar = r.song.time ? +r.song.time.split("/")[0] : 4;
    for (let b = 0; b < Math.ceil(total); b++) Drum.tick(t0 + b * spb, b % beatsPerBar === 0);
    // 第一個人提早一點顯示，讓他準備好
    if (r.turns.length) showTurn(0);
    r.turns.forEach((i, k) => {
      const at = t0 + (r.ev[i].t - start0) * spb;
      later(() => { r.k = k; showTurn(k); if (k === 0) fb(""); }, at - Math.min(0.15, spb * 0.3));
    });
    r.ev.forEach((e) => { if (e.midi) guide(e, t0 + (e.t - start0) * spb); });
    later(finish, t0 + total * spb + 0.3);
  }
  function stepNext() {
    if (!r.on || r.mode !== "step") return;
    r.k++;
    if (r.k >= r.turns.length) return finish();
    showTurn(r.k);
    guide(r.ev[r.turns[r.k]]);
    fb("");
  }

  $("#rl-start").addEventListener("click", () => (r.on ? stop() : start()));
  $("#rl-next").addEventListener("click", stepNext);
  sel.addEventListener("change", () => { load(); stop(); });
  $("#rl-n").addEventListener("change", () => { $("#rl-n").value = people(); load(); });
  $$(".rl-mode").forEach((b) => b.addEventListener("click", () => {
    r.mode = b.dataset.mode;
    $$(".rl-mode").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    if (r.on) stop();
  }));
  $$(".rl-lbl").forEach((b) => b.addEventListener("click", () => {
    r.lbl = b.dataset.lbl;
    $$(".rl-lbl").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    const k = r.k;
    load();
    if (r.on && k >= 0) showTurn(k); else if (!r.on) showTurn(-1);
  }));
  $$(".rl-sp").forEach((b) => b.addEventListener("click", () => {
    r.mul = +b.dataset.mul;
    $$(".rl-sp").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    if (r.on && r.mode === "auto") stop();
  }));
  // 老師按「下一個」的模式：空白鍵、→ 也可以
  addEventListener("keydown", (e) => {
    if (!r.on || r.mode !== "step" || e.repeat) return;
    if (!$("#view-play").classList.contains("is-on") || $(".p-panel[data-ptool=relay]").hidden) return;
    if (e.target.closest && e.target.closest("textarea, select, input:not([type=checkbox]):not([type=range])")) return;
    if (e.code === "Space" || e.key === "ArrowRight") { e.preventDefault(); stepNext(); }
  });
  document.addEventListener("play:leave", () => { if (r.on) stop(); });

  load();
  stop();
  window.__relay = { r, start, stop, stepNext, load };
})();
