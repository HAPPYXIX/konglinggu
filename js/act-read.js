// 課堂活動・曲目複習：簡譜翻唱名（每堂的「簡譜練習」：先看簡譜念唱名 → 公布唱名 → 公布歌詞）＋猜猜是哪首歌（2026-11-10）。
// 曲目、歌詞都用 songs.js（網站的簡譜正本）；音階練習（drill）不列。點一個數字只翻開那個音的唱名並播放聲音。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const box = $("#rd-score");
  const sel = $("#rd-song");
  const rd = { song: null, ev: [], hands: false };

  // 選單：照堂次分組，跟曲目練習一樣
  const songs = SONGS.filter((s) => !s.drill);
  const order = [...Object.keys(LESSONS).filter((k) => k !== "0"), "0"];
  sel.innerHTML = order.map((k) => {
    const list = songs.filter((s) => String(s.lesson) === k);
    return list.length ? `<optgroup label="${LESSONS[k]}">${list.map((s) => `<option value="${s.id}">${s.title}${s.extra ? "（延伸）" : ""}</option>`).join("")}</optgroup>` : "";
  }).join("");

  function load(id) {
    const s = songs.find((x) => x.id === id) || songs[0];
    rd.song = s;
    const parsed = JP.parse(s.text);
    const r = JP.events(parsed, s.lyrics);
    rd.ev = r.ev;
    box.innerHTML = JP.render(parsed, rd.ev, { hands: rd.hands, solfa: true });
    setSol(false);
    setLy(false);
    $("#rd-ly").disabled = !s.lyrics;
    $("#rd-ly").title = s.lyrics ? "" : "這首沒有歌詞";
  }
  function setSol(on) {
    box.classList.toggle("hide-sol", !on);
    if (!on) $$("#rd-score .jp-n.show").forEach((e) => e.classList.remove("show"));
    $("#rd-sol").setAttribute("aria-pressed", String(on));
    $("#rd-sol").textContent = on ? "藏起唱名" : "公布唱名";
  }
  function setLy(on) {
    box.classList.toggle("hide-ly", !on);
    $("#rd-ly").setAttribute("aria-pressed", String(on));
    $("#rd-ly").textContent = on ? "藏起歌詞" : "公布歌詞";
  }

  box.addEventListener("click", (e) => {
    const n = e.target.closest(".jp-n");
    if (!n || n.classList.contains("rest")) return;
    const ev = rd.ev[+n.dataset.ev];
    n.classList.add("show");
    if (ev && ev.midi) Drum.strike(ev.midi, 0.85);
  });
  sel.addEventListener("change", () => load(sel.value));
  $("#rd-sol").addEventListener("click", () => setSol(box.classList.contains("hide-sol")));
  $("#rd-ly").addEventListener("click", () => setLy(box.classList.contains("hide-ly")));
  $("#rd-hands").addEventListener("click", () => {
    rd.hands = !rd.hands;
    $("#rd-hands").setAttribute("aria-pressed", String(rd.hands));
    const sol = !box.classList.contains("hide-sol"), ly = !box.classList.contains("hide-ly");
    load(rd.song.id);
    setSol(sol);
    setLy(ly);
  });
  $$(".rd-size").forEach((b) => b.addEventListener("click", () => {
    ["m", "l", "xl"].forEach((z) => box.classList.toggle("size-" + z, z === b.dataset.size));
    $$(".rd-size").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
  }));

  // ---------- 工具切換：簡譜翻唱名／猜猜是哪首歌（2026-11-10 這一類改名「曲目複習」） ----------
  function pickTool(t) {
    gsStop();
    $$(".act-card[data-dtool]").forEach((c) => { const on = c.dataset.dtool === t; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on)); });
    $$(".d-panel").forEach((p) => (p.hidden = p.dataset.dtool !== t));
  }
  $$(".act-card[data-dtool]").forEach((c) => c.addEventListener("click", () => pickTool(c.dataset.dtool)));

  // ---------- 猜猜是哪首歌（畫面在「遊戲挑戰」分頁） ----------
  // 播曲子開頭幾個音，從選項猜歌名。先聽 4 個音；按「再多聽一點」依序變 7、10、14 個音。
  // 分數：聽 4 個就猜到 3 分、7 個 2 分、10 個以上 1 分；猜錯一次扣 1 分（最少 0）。一回合 10 題，滿分 30。
  // 範圍：學到第幾堂（只出學過的曲子），或全部（含延伸曲目）。
  const GS_ROUND = 10, STEPS = [4, 7, 10, 14], PTS = [3, 2, 1, 1];
  const GS_BEST = "kongling-act-best";
  const gs = { on: false, list: [], i: 0, level: 0, wrong: 0, score: 0, timers: [], wait: false };
  $("#gs-range").innerHTML = [1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}">學到第${n}堂</option>`).join("") + '<option value="all" selected>全部（含延伸曲目）</option>';
  const gsPool = () => {
    const r = $("#gs-range").value;
    return songs.filter((s) => (r === "all" ? true : s.lesson >= 1 && s.lesson <= +r));
  };
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const lessonName = (s) => (s.lesson ? LESSONS[s.lesson].split("・")[0] : "延伸曲目");
  function gsBest() {
    try { return JSON.parse(localStorage.getItem(GS_BEST) || "{}")["guess-" + $("#gs-range").value]; } catch (e) { return null; }
  }
  function gsShowBest() {
    const b = gsBest();
    $("#gs-best").innerHTML = b ? `這台電腦的最佳紀錄（這個範圍）：<b>${b.score}</b>／${GS_ROUND * 3} 分` : "";
  }
  function gsSaveBest(score) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem(GS_BEST) || "{}"); } catch (e) {}
    const k = "guess-" + $("#gs-range").value, old = all[k];
    if (!old || score > old.score) { all[k] = { score }; try { localStorage.setItem(GS_BEST, JSON.stringify(all)); } catch (e) {} }
    return !!old && score > old.score;
  }
  function gsFb(html, cls = "") {
    const f = $("#gs-fb");
    f.className = "act-fb " + cls;
    if (cls === "no") { void f.offsetWidth; f.classList.add("shake"); }
    f.innerHTML = html;
  }
  function gsStep() {
    $("#gs-step").innerHTML = gs.on ? `第 <b>${Math.min(gs.i + 1, GS_ROUND)}</b>／${GS_ROUND} 題　得分 ${gs.score}` : "";
  }
  function gsButtons({ more = false, replay = false, next = false } = {}) {
    $("#gs-more").hidden = !more;
    $("#gs-replay").hidden = !replay;
    $("#gs-next").hidden = !next;
    $("#gs-next").textContent = gs.i >= GS_ROUND - 1 ? "看結果" : "下一題";
    $("#gs-start").classList.toggle("ghost", next || more);
  }
  // 播曲子開頭 n 個音（照原本節奏和速度；休止照樣停）
  function gsPlay(song, n) {
    gsSilence();
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    const ev = JP.events(JP.parse(song.text), "").ev;
    const notes = ev.filter((e) => e.midi);
    const last = notes[Math.min(n, notes.length) - 1];
    // 從第一個音開始算（暖暖、青花瓷開頭有休止，不要先空等）
    const spb = 60 / (song.bpm || 80), t0 = ac.currentTime + 0.25, start = notes[0].t;
    ev.forEach((e) => { if (e.midi && e.t <= last.t) Drum.strike(e.midi, e.key ? 0.85 : 0.6, t0 + (e.t - start) * spb); });
    const ear = $("#gs-q .gs-ear");
    if (ear) { ear.classList.add("playing"); gs.timers.push(setTimeout(() => ear.classList.remove("playing"), ((last.t - start) * spb + 0.8) * 1000)); }
  }
  function gsSilence() { gs.timers.forEach(clearTimeout); gs.timers = []; Drum.cancelAll(); }
  function gsStop() {
    gsSilence();
    gs.on = false;
    gsButtons();
    $("#gs-start").textContent = "開始";
    $("#gs-q").innerHTML = `<p class="act-ready">網站會播一首學過的曲子的開頭，從選項猜是哪一首。聽越少個音就猜到，分數越高；猜不出來可以按「再多聽一點」。</p>`;
    $("#gs-choices").innerHTML = "";
    gsFb("");
    gsStep();
    gsShowBest();
  }
  function gsStart() {
    gsSilence();
    const pool = gsPool();
    if (pool.length < 2) { gsFb("這個範圍的曲子太少（至少要 2 首），請選大一點的範圍。", "no"); return; }
    // 出題：不連續出同一首；曲子夠多就盡量不重複
    gs.list = [];
    let bag = [];
    while (gs.list.length < GS_ROUND) {
      if (!bag.length) bag = shuffle(pool.slice());
      const s = bag.pop();
      if (s.id === (gs.list[gs.list.length - 1] || {}).id && pool.length > 1) { bag.unshift(s); continue; }
      gs.list.push(s);
    }
    gs.on = true; gs.i = 0; gs.score = 0;
    $("#gs-start").textContent = "停止";
    gsAsk();
  }
  function gsAsk() {
    const pool = gsPool(), s = gs.list[gs.i];
    gs.level = 0; gs.wrong = 0; gs.wait = false;
    const others = shuffle(pool.filter((x) => x.id !== s.id)).slice(0, 3);
    $("#gs-choices").innerHTML = shuffle([s, ...others]).map((x) => `<button class="btn r-choice gs-choice" data-id="${x.id}">${x.title}</button>`).join("");
    $$("#gs-choices .gs-choice").forEach((b) => b.addEventListener("click", () => gsAnswer(b)));
    gsDraw();
    gsFb("");
    gsButtons({ more: true, replay: true });
    gsStep();
    gsPlay(s, STEPS[0]);
  }
  function gsDraw() {
    const n = STEPS[gs.level];
    $("#gs-q").innerHTML = `<div class="gs-ear" aria-hidden="true">♪</div><p class="s-ask">聽前 <b class="s-big">${n}</b> 個音，猜是哪一首？</p><p class="gs-pts">現在猜對得 ${PTS[gs.level]} 分</p>`;
    $("#gs-more").disabled = gs.level >= STEPS.length - 1;
  }
  function gsAnswer(b) {
    if (!gs.on || gs.wait) return;
    const s = gs.list[gs.i];
    if (b.dataset.id === s.id) {
      const pts = Math.max(0, PTS[gs.level] - gs.wrong);
      gs.score += pts;
      gs.wait = true;
      b.classList.add("is-right");
      $$("#gs-choices .gs-choice").forEach((x) => (x.disabled = true));
      Drum.Sfx.ok();
      gsFb(`答對了！是《<b>${s.title}</b>》（${lessonName(s)}）　得 ${pts} 分`, "ok");
      gsButtons({ replay: true, next: true });
      gsStep();
      $("#gs-next").focus();
    } else {
      gs.wrong++;
      b.classList.add("is-wrong");
      b.disabled = true;
      Drum.Sfx.no();
      gsFb("不是這首喔，再聽聽看！", "no");
    }
  }
  function gsNext() {
    gsSilence();
    gs.i++;
    if (gs.i < GS_ROUND) return gsAsk();
    const newBest = gsSaveBest(gs.score);
    gs.on = false;
    gsButtons();
    $("#gs-start").textContent = "再玩一次";
    const full = GS_ROUND * 3;
    $("#gs-q").innerHTML = `<p class="act-done">完成！得到 <b>${gs.score}</b>／${full} 分</p><p class="act-praise">${gs.score >= full * 0.8 ? "耳朵超厲害！" : gs.score >= full * 0.5 ? "很不錯！" : "多聽幾次曲子就認得了。"}${newBest ? "　破紀錄了！" : ""}</p>`;
    $("#gs-choices").innerHTML = "";
    gsFb("");
    gsStep();
    gsShowBest();
  }
  $("#gs-start").addEventListener("click", () => (gs.on ? gsStop() : gsStart()));
  $("#gs-more").addEventListener("click", () => {
    if (!gs.on || gs.wait || gs.level >= STEPS.length - 1) return;
    gs.level++;
    gsDraw();
    gsPlay(gs.list[gs.i], STEPS[gs.level]);
  });
  $("#gs-replay").addEventListener("click", () => { if (gs.on) gsPlay(gs.list[gs.i], gs.wait ? STEPS[STEPS.length - 1] : STEPS[gs.level]); });
  $("#gs-next").addEventListener("click", gsNext);
  $("#gs-range").addEventListener("change", () => { if (gs.on) gsStop(); else gsShowBest(); });
  document.addEventListener("act:leave", () => { if (gs.on) gsStop(); else gsSilence(); });
  document.addEventListener("play:leave", () => { if (gs.on) gsStop(); else gsSilence(); });
  gsStop();

  load(songs[0].id);
  window.__read = { rd, load, gs, pickTool, gsStart, gsAnswer, gsNext };
})();
