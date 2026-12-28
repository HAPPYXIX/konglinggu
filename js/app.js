// 畫面操作：分頁、曲目練習（示範播放／跟著敲）、五線譜轉簡譜、我的曲目。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const STORE = "kongling-my-songs";

  // 頁首高度給 CSS 用（桌機版鼓面＋簡譜剛好塞滿一個畫面）
  const setTopH = () => document.documentElement.style.setProperty("--top-h", ($(".top")?.offsetHeight || 90) + "px");
  setTopH();
  addEventListener("resize", setTopH);
  // 按播放／跟著敲時，桌機版若鼓面或簡譜沒完整露出，就捲到整區剛好都看得到
  function showStage() {
    const stage = $(".stage");
    if (!stage || innerWidth <= 900) return;
    const top = $(".top")?.offsetHeight || 0;
    const r = stage.getBoundingClientRect();
    if (r.top >= top - 1 && r.bottom <= innerHeight + 1) return;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollTo({ top: scrollY + r.top - top - 14, behavior: smooth ? "smooth" : "auto" });
  }

  // ---------- 分頁 ----------
  function showView(v) {
    $$(".tab").forEach((t) => {
      const active = t.dataset.view === v;
      t.classList.toggle("is-on", active);
      if (active) t.setAttribute("aria-current", "page");
      else t.removeAttribute("aria-current");
    });
    $$(".view").forEach((s) => s.classList.toggle("is-on", s.id === "view-" + v));
    if (v !== "practice") stop();
  }
  $$(".tab[data-view]").forEach((t) => t.addEventListener("click", () => showView(t.dataset.view)));
  // 點頁首標題「空靈鼓互動練習室」或「空靈」印章：回到曲目練習（2026-12-04）。
  // 用「點曲目練習分頁」的方式切過去，各頁離開時要做的事（停遊戲、停對戰配樂）都會照常發生。
  $$(".home-link").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    const tab = $('.tab[data-view="practice"]');
    if (tab) tab.click();
    scrollTo({ top: 0 });
  }));

  // ---------- 我的曲目（存在這個瀏覽器） ----------
  function loadMine() {
    try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch (e) { return []; }
  }
  function saveMine(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list)); return true; } catch (e) { alert("這個瀏覽器不能存資料（可能是無痕模式）。請改用「下載簡譜文字」保存。"); return false; }
  }

  // ---------- 鼓 ----------
  const drum = Drum.create($("#drum"), { onHit: onUserHit });

  // ---------- 曲目練習 ----------
  const st = { song: null, parsed: null, ev: [], total: 0, mode: "idle", idx: 0, start: 0, timers: [], wrong: 0, temp: null };
  const sel = $("#song-select");

  function allSongs() {
    const mine = loadMine().map((s) => ({ ...s, mine: true }));
    const temp = st.temp ? [st.temp] : [];
    return [...SONGS, ...mine, ...temp];
  }
  function fillSelect(selectId) {
    const songs = allSongs();
    sel.innerHTML = "";
    const groups = {};
    songs.forEach((s) => {
      const g = s.temp ? "剛轉好的（還沒存）" : s.mine ? "我的曲目" : LESSONS[s.lesson];
      (groups[g] = groups[g] || []).push(s);
    });
    const order = [...Object.keys(LESSONS).filter((k) => k !== "0").map((k) => LESSONS[k]), LESSONS[0], "我的曲目", "剛轉好的（還沒存）"];
    order.forEach((g) => {
      if (!groups[g]) return;
      const og = document.createElement("optgroup");
      og.label = g;
      groups[g].forEach((s) => {
        const o = document.createElement("option");
        o.value = s.id;
        o.textContent = s.title + (s.extra ? "（延伸）" : "") + (s.rhythm === false ? "・節奏未標" : "");
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    if (selectId) sel.value = selectId;
  }

  function loadSong(id) {
    stop();
    const s = allSongs().find((x) => x.id === id) || SONGS[0];
    st.song = s;
    st.parsed = JP.parse(s.text);
    const r = JP.events(st.parsed, s.lyrics);
    st.ev = r.ev;
    st.total = r.total;
    st.start = 0;
    $("#bpm").value = s.bpm || 80;
    $("#bpm-out").value = s.bpm || 80;
    syncTempoPresets();
    applyOneHand(!!s.oneHand);
    renderScore();
    const off = st.ev.filter((e) => e.deg && !e.key).length;
    const meta = [];
    if (s.lesson && !s.mine && !s.temp) meta.push(`<span class="tag">${LESSONS[s.lesson].split("・")[0]}</span>`);
    if (s.mine) meta.push('<span class="tag">我的曲目</span>');
    if (s.rhythm === false) meta.push('<span class="tag warn">節奏未標</span>');
    if (s.time) meta.push(`拍號 ${s.time}`);
    meta.push(`共 ${st.ev.filter((e) => e.deg).length} 個音`);
    if (off) meta.push(`<span style="color:var(--red)">${off} 個音鼓上沒有</span>`);
    let html = meta.join("　");
    if (s.rhythm === false) html += '<span class="note">這首只有音高、沒有節奏：播放時每個音一拍，建議用「跟著敲」練。</span>';
    if (s.note && (s.mine || s.temp)) html += `<span class="note">${esc(s.note)}</span>`;
    if (s.drill) html += `<span class="drill-note">音階練習：Do 敲到高音 Do 再敲回來。原速每 1.5 秒一下，按「慢速」每 2 秒一下。${s.oneHand ? "先用右手（左手放背後），再換左手。" : "1 3 5 7 左手、2 4 6 高音1 右手。"}</span>`;
    $("#song-meta").innerHTML = html;
    $("#btn-del").hidden = !s.mine;
    $("#btn-edit").hidden = !(s.mine || s.temp);
    try { localStorage.setItem("kongling-last", s.id); } catch (e) {}
  }

  // 單手練習曲（songs.js 的 oneHand）：暫時關掉左右手顏色和鼓棒，換回其他曲目時恢復原本的設定
  let savedOpts = null;
  function applyOneHand(on) {
    const h = $("#opt-hands"), k = $("#opt-sticks");
    if (on && !savedOpts) { savedOpts = { hands: h.checked, sticks: k.checked }; h.checked = false; k.checked = false; }
    else if (!on && savedOpts) { h.checked = savedOpts.hands; k.checked = savedOpts.sticks; savedOpts = null; }
    drum.setHands(h.checked);
    drum.setSticks(k.checked);
  }
  // 狀態列的「（左手）」「（右手）」；單手練習曲不顯示
  const handTxt = (key) => (st.song && st.song.oneHand ? "" : `（${JP.HAND(key) === "L" ? "左手" : "右手"}）`);

  function renderScore() {
    const box = $("#score");
    box.innerHTML = JP.render(st.parsed, st.ev, { hands: $("#opt-hands").checked, solfa: true });
    box.classList.toggle("free", st.song.rhythm === false);
    box.classList.toggle("no-solfa", !$("#opt-solfa").checked);
    $("#drum").classList.toggle("no-solfa", !$("#opt-solfa").checked); // 鼓面唱名跟著開關
    markNow(st.start, false);
  }

  function noteEls(i) { return $$(`#score [data-ev="${i}"]`); }
  let nowI = -1;
  function markNow(i, scroll = true) {
    $$("#score .now").forEach((e) => e.classList.remove("now"));
    nowI = i;
    const els = noteEls(i);
    els.forEach((e) => e.classList.add("now"));
    if (scroll && els[0]) {
      const box = $("#score");
      const r = els[0].getBoundingClientRect(), b = box.getBoundingClientRect();
      if (r.top < b.top + 10 || r.bottom > b.bottom - 10) box.scrollTop += r.top - b.top - b.height / 3;
    }
  }

  // 點簡譜上的音：
  //   播放中 → 直接跳到那個音繼續播；跟著敲中 → 從那個音開始練；
  //   閒置或暫停 → 把起點移到那裡，順便敲一下，等按「播放」或「跟著敲」
  $("#score").addEventListener("click", (e) => {
    const n = e.target.closest(".jp-n");
    if (!n) return;
    const i = +n.dataset.ev;
    if (st.mode === "demo") {
      clearTimers();
      drum.cancel({ keepSticks: true }); // 跳轉接著播：鼓棒留在原處
      st.start = i;
      setMode("idle");
      demo({ resume: true });
      return;
    }
    if (st.mode === "follow") {
      $$("#score .done").forEach((el) => el.classList.remove("done"));
      for (let k = 0; k < i; k++) noteEls(k).forEach((el) => el.classList.add("done"));
      st.idx = i;
      advanceFollow();
      return;
    }
    st.start = i;
    markNow(i, false);
    const ev = st.ev[i];
    if (ev.key) drum.hit(ev.key, { user: true });
    else if (ev.midi) Drum.strike(ev.midi, 0.7);
    st.paused = null;
    setMode("idle");
    status(`從第 ${i + 1} 個音開始。按「播放」或「跟著敲」。`);
  });

  function status(html) { $("#status").innerHTML = html; }
  // 模式：idle（閒置）、demo（播放中）、paused（播放暫停）、follow（跟著敲中）
  function setMode(m) {
    st.mode = m;
    const playing = m === "demo";
    $("#btn-play").innerHTML = playing ? '<span class="ic">❚❚</span>暫停' : '<span class="ic">▶</span>播放';
    $("#btn-play").classList.toggle("is-active", playing);
    $("#btn-follow").classList.toggle("is-active", m === "follow");
    $("#btn-follow").setAttribute("aria-pressed", String(m === "follow"));
    sel.disabled = m === "demo" || m === "follow";
  }
  function clearTimers() { st.timers.forEach(clearTimeout); st.timers = []; clearInterval(st.loop); }
  function later(fn, ms) { st.timers.push(setTimeout(fn, ms)); }

  // 回到開頭：停下來回到第一個音，等使用者自己再按播放或跟著敲
  function stop() {
    clearTimers();
    drum.cancel();
    drum.showNext(null);
    $$("#score .done").forEach((e) => e.classList.remove("done"));
    st.paused = null;
    st.start = 0;
    setMode("idle");
    if (st.ev.length) markNow(0, false);
  }
  function goHome() {
    stop();
    $("#score").scrollTop = 0;
    status("已回到開頭。按「播放」或「跟著敲」開始。");
  }

  // 播放鍵：閒置 → 播放；播放中 → 暫停；暫停 → 從停下的音接著播；跟著敲中 → 從目前的音改成播放
  function playPause() {
    if (st.mode === "demo") return pause();
    if (st.mode === "paused") return resume();
    if (st.mode === "follow") { const s = st.idx; stop(); st.start = s; }
    showStage();
    demo();
  }

  // 暫停：記住停在哪個音，再按「播放」從那裡接著
  function pause() {
    if (st.mode !== "demo") return;
    const now = Drum.audio().currentTime;
    const at = (b) => st.clock.t + (b - st.clock.b) * st.clock.spb;
    let i = st.ev.findIndex((e) => at(e.t) > now + 0.01);
    if (i < 0) i = st.ev.length - 1;
    clearTimers();
    drum.cancel();
    st.start = i;
    st.paused = "demo";
    markNow(i, true);
    setMode("paused");
    status(`已暫停在第 ${st.start + 1} 個音。按「播放」接著播，或按「跟著敲」從這裡練。`);
  }
  function resume() {
    if (st.mode !== "paused") return;
    st.paused = null;
    setMode("idle");
    showStage();
    demo({ resume: true });
  }

  // ----- 示範播放：用 AudioContext 時間排程，鼓棒提前出發、聲音準時 -----
  function demo(opt = {}) {
    if (st.mode === "paused" && st.paused === "demo") return resume();
    if (st.mode === "paused") { st.paused = null; drum.showNext(null); setMode("idle"); }
    if (st.mode !== "idle") { const s = st.start; stop(); st.start = s; }
    if (!st.ev.length) return;
    if (!opt.resume) $$("#score .done").forEach((e) => e.classList.remove("done"));
    setMode("demo");
    st.lastMode = "demo";
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    const spb = 60 / +$("#bpm").value;
    const beatsPerBar = st.song.time ? +st.song.time.split("/")[0] : 4;
    const countIn = $("#opt-count").checked && !opt.resume ? Math.min(Math.max(beatsPerBar, 2), 4) : 0;
    const t0 = ac.currentTime + 0.3 + countIn * spb;
    const off = st.ev[st.start].t;
    for (let k = 0; k < countIn; k++) {
      Drum.tick(ac.currentTime + 0.3 + k * spb, k === 0);
      later(() => status(`預備 <b>${k + 1}</b>`), (0.3 + k * spb) * 1000);
    }
    let i = st.start;
    // 拍子時鐘：在 clock.t 這個時間點，樂曲走到第 clock.b 拍。中途改速度時重新定錨，之後的音就照新速度排。
    st.clock = { t: t0, b: off, spb };
    const at = (beat) => st.clock.t + (beat - st.clock.b) * st.clock.spb;
    status(countIn ? "預備——" : "示範播放中");
    st.loop = setInterval(() => {
      if (i >= st.ev.length) {
        if (ac.currentTime > at(st.total) + 0.3) {
          clearInterval(st.loop);
          if ($("#opt-loop").checked) { st.start = 0; setMode("idle"); demo(); }
          else { drum.parkSticks(); setMode("idle"); st.start = 0; status("播完了。按「播放」再聽一次，或試試「跟著敲」！"); }
        }
        return;
      }
      while (i < st.ev.length && at(st.ev[i].t) < ac.currentTime + 0.35) {
        const e = st.ev[i], idx = i, when = at(e.t);
        if (e.key) drum.hit(e.key, { when, midi: e.midi }); // 鼓棒何時出發由 drum.js 依同一隻手的間隔決定
        else if (e.midi) Drum.strike(e.midi, 0.55, when);
        later(() => {
          markNow(idx);
          status(e.deg ? `示範播放中：<b>${JP.label(e)}</b>${e.key ? handTxt(e.key) : "　鼓上沒有這個音"}` : "示範播放中：休止");
        }, Math.max(0, (when - ac.currentTime) * 1000));
        i++;
      }
    }, 30);
  }

  // 播放中拉速度：從「現在走到的拍」開始改用新速度
  function changeTempo() {
    if (st.mode !== "demo" || !st.clock) return;
    const ac = Drum.audio();
    const now = ac.currentTime;
    const c = st.clock;
    const beatNow = now > c.t ? c.b + (now - c.t) / c.spb : c.b;
    st.clock = { t: Math.max(now, c.t), b: beatNow, spb: 60 / +$("#bpm").value };
  }

  // ----- 跟著敲：亮出下一個音，敲對才往下 -----
  function follow() {
    if (st.mode === "paused") { st.paused = null; setMode("idle"); } // 播放暫停中 → 從暫停的音開始跟著敲
    if (st.mode !== "idle") { const s = st.start; stop(); st.start = s; }
    $$("#score .done").forEach((e) => e.classList.remove("done"));
    showStage();
    setMode("follow");
    st.lastMode = "follow";
    Drum.audio();
    st.idx = st.start;
    st.wrong = 0;
    advanceFollow();
  }
  function advanceFollow() {
    while (st.idx < st.ev.length && !st.ev[st.idx].key) {
      noteEls(st.idx).forEach((e) => e.classList.add("done"));
      st.idx++;
    }
    if (st.idx >= st.ev.length) {
      drum.showNext(null);
      const w = st.wrong;
      setMode("idle");
      st.start = 0;
      status(w === 0 ? "完成！<b>全部敲對</b>，太厲害了！" : `完成！敲錯 <b>${w}</b> 次，再練一次會更好。`);
      later(() => $$("#score .done").forEach((e) => e.classList.remove("done")), 2500);
      return;
    }
    const e = st.ev[st.idx];
    markNow(st.idx);
    drum.showNext(e.key);
    const left = st.ev.slice(st.idx).filter((x) => x.key).length;
    status(`下一個：<b>${JP.label(e)}</b>${handTxt(e.key)}　還剩 ${left} 個音${st.wrong ? `　錯 ${st.wrong} 次` : ""}`);
  }
  function onUserHit(key) {
    if (st.mode !== "follow") return;
    const e = st.ev[st.idx];
    if (!e) return;
    if (key === e.key) {
      noteEls(st.idx).forEach((el) => { el.classList.remove("now"); el.classList.add("done"); });
      st.idx++;
      advanceFollow();
    } else {
      st.wrong++;
      drum.wrong(key);
      noteEls(st.idx).forEach((el) => { el.classList.remove("bad"); void el.offsetWidth; el.classList.add("bad"); });
      status(`不對喔，要敲 <b>${JP.label(e)}</b>${handTxt(e.key)}　錯 ${st.wrong} 次`);
    }
  }

  $("#btn-play").addEventListener("click", playPause);
  $("#btn-follow").addEventListener("click", follow);
  $("#btn-home").addEventListener("click", goHome);
  // 空白鍵 = 播放／暫停
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.target.closest("input, textarea, select, button")) return;
    if (!$("#view-practice").classList.contains("is-on")) return;
    e.preventDefault();
    playPause();
  });
  sel.addEventListener("change", () => loadSong(sel.value));
  function syncTempoPresets() {
    $$(".presets .chip").forEach((c) => {
      const target = Math.round(((st.song && st.song.bpm) || 80) * +c.dataset.mul / 2) * 2;
      c.setAttribute("aria-pressed", String(+$("#bpm").value === Math.max(30, Math.min(160, target))));
    });
  }
  $("#bpm").addEventListener("input", () => { $("#bpm-out").value = $("#bpm").value; syncTempoPresets(); changeTempo(); });
  $$(".presets .chip").forEach((c) =>
    c.addEventListener("click", () => {
      const v = Math.round(((st.song && st.song.bpm) || 80) * +c.dataset.mul / 2) * 2;
      $("#bpm").value = v;
      $("#bpm-out").value = $("#bpm").value;
      syncTempoPresets();
      changeTempo();
    })
  );
  $("#opt-solfa").addEventListener("change", () => {
    const off = !$("#opt-solfa").checked;
    $("#score").classList.toggle("no-solfa", off);
    $("#drum").classList.toggle("no-solfa", off); // 鼓面唱名一起開關
  });
  // 鼓面數字開關（2026-11-16）：取消就藏起鼓面上的數字，練背音位；簡譜上的數字不受影響
  $("#opt-nums").addEventListener("change", () => $("#drum").classList.toggle("hide-num", !$("#opt-nums").checked));
  $("#opt-hands").addEventListener("change", () => { drum.setHands($("#opt-hands").checked); renderScore(); });
  $("#opt-sticks").addEventListener("change", () => drum.setSticks($("#opt-sticks").checked));
  $("#btn-del").addEventListener("click", () => {
    if (!st.song || !st.song.mine) return;
    if (!confirm(`確定要從「我的曲目」刪除《${st.song.title}》嗎？刪了就找不回來（除非有匯出備份）。`)) return;
    saveMine(loadMine().filter((s) => s.id !== st.song.id));
    fillSelect(SONGS[0].id);
    loadSong(SONGS[0].id);
    updateCount();
  });
  $("#btn-edit").addEventListener("click", () => {
    const s = st.song;
    openEditor({ title: s.title, text: s.text, lyrics: s.lyrics || "", time: s.time || "", bpm: s.bpm || 80, editId: s.mine ? s.id : null });
    showView("convert");
  });

  // ---------- 五線譜轉簡譜 ----------
  const cv = { score: null, res: null, editId: null };
  const drop = $("#drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });
  $("#file").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) handleFile(f); e.target.value = ""; });
  // 整頁都可以丟檔（在轉換頁時）
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    if (!$("#view-convert").classList.contains("is-on")) return;
    if (e.target.closest && e.target.closest("#drop")) return;
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  });

  async function handleFile(f) {
    $("#conv-err").hidden = true;
    try {
      cv.score = await Convert.readFile(f);
      cv.editId = null;
      const parts = cv.score.parts;
      $("#c-part").innerHTML = parts.map((p, i) => `<option value="${i}">${esc(p.name)}（${p.notes.length} 個音）</option>`).join("");
      $("#c-part-row").hidden = parts.length < 2;
      $("#c-title").value = cv.score.title;
      $("#c-src").textContent = `${cv.score.source}・${f.name}`;
      runConvert({});
      $("#conv-result").hidden = false;
      $("#conv-result").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      console.error(err);
      $("#conv-err").textContent = err.message || String(err);
      $("#conv-err").hidden = false;
      $("#conv-result").hidden = true;
    }
  }

  function runConvert(opt) {
    const part = +$("#c-part").value || 0;
    const res = Convert.build(cv.score, { part, ...opt });
    cv.res = res;
    $("#c-key").textContent = `1 = ${res.origKeyName}`;
    $("#c-time").textContent = res.time;
    $("#c-bpm").textContent = cv.score.tempo ? `♩ = ${cv.score.tempo}` : "檔案沒寫（預設 90）";
    $("#c-time-in").value = res.time;
    $("#c-bpm-in").value = res.bpm;
    // 「1 =」選單：各調能敲的比例
    const byT = {};
    res.sugg.forEach((s) => (byT[s.tonic] = s));
    $("#c-tonic").innerHTML = Convert.PC_NAME.map((n, t) => {
      const s = byT[t];
      const tag = t === res.keyTonic ? "・原調" : "";
      return `<option value="${t}">${n}${tag}（可敲 ${Math.round(s.ratio * 100)}%）</option>`;
    }).join("");
    $("#c-tonic").value = res.tonic;
    $("#c-text").value = res.text;
    $("#c-lyrics").value = res.lyrics;
    const best = res.sugg[0];
    const cur = byT[res.tonic];
    let sug = "";
    if (best.ok > cur.ok) sug = `<div class="sug">建議：改成 <b>1 = ${Convert.PC_NAME[best.tonic]}</b>，可以敲到 ${Math.round(best.ratio * 100)}% 的音。<button class="btn small" id="c-apply">套用</button></div>`;
    if (cv.score.hasRepeat) sug += '<div class="sug hint">原譜有反覆記號，轉出來的簡譜沒有展開反覆，請自己留意。</div>';
    cv.sugHtml = sug;
    refreshPreview();
    const ap = $("#c-apply");
    if (ap) ap.addEventListener("click", () => runConvert({ tonic: best.tonic }));
  }

  $("#c-part").addEventListener("change", () => runConvert({}));
  $("#c-tonic").addEventListener("change", () => runConvert({ tonic: +$("#c-tonic").value }));
  $("#c-text").addEventListener("input", refreshPreview);
  $("#c-lyrics").addEventListener("input", refreshPreview);

  function refreshPreview() {
    const parsed = JP.parse($("#c-text").value);
    const { ev } = JP.events(parsed, $("#c-lyrics").value);
    $("#c-score").innerHTML = JP.render(parsed, ev, { hands: true, solfa: false });
    const pe = $("#c-parse-err");
    pe.hidden = !parsed.errors.length;
    pe.textContent = parsed.errors.slice(0, 3).join("；");
    const notes = ev.filter((e) => e.deg);
    const bad = {};
    notes.filter((e) => !e.key).forEach((e) => (bad[JP.label(e)] = (bad[JP.label(e)] || 0) + 1));
    const ok = notes.length - Object.values(bad).reduce((a, b) => a + b, 0);
    const badList = Object.entries(bad).map(([k, v]) => `${k} ×${v}`).join("、");
    $("#c-stat").innerHTML =
      `共 ${notes.length} 個音，<span class="good">8 音鼓能敲 ${ok} 個</span>` +
      (badList ? `，<span class="badn">敲不到：${badList}</span>` : "，全部都能敲！") +
      (cv.sugHtml || "");
    const ap = $("#c-apply");
    if (ap && cv.res) ap.onclick = () => runConvert({ tonic: cv.res.sugg[0].tonic });
  }

  function currentDraft() {
    const text = $("#c-text").value.trim();
    const parsed = JP.parse(text);
    if (!parsed.lines.length) { alert("簡譜是空的。"); return null; }
    const time = $("#c-time-in").value.trim();
    return {
      title: $("#c-title").value.trim() || "未命名曲目",
      text,
      lyrics: $("#c-lyrics").value.trim(),
      time: /^\d+\/\d+$/.test(time) ? time : "",
      bpm: Math.min(200, Math.max(30, +$("#c-bpm-in").value || 80)),
      rhythm: true,
    };
  }

  $("#c-try").addEventListener("click", () => {
    const d = currentDraft();
    if (!d) return;
    st.temp = { ...d, id: "temp", temp: true, lesson: 0 };
    fillSelect("temp");
    showView("practice");
    loadSong("temp");
  });
  $("#c-save").addEventListener("click", () => {
    const d = currentDraft();
    if (!d) return;
    const list = loadMine();
    let id = cv.editId;
    if (id && list.some((s) => s.id === id)) {
      if (!confirm(`要覆蓋「我的曲目」裡原本的《${list.find((s) => s.id === id).title}》嗎？`)) return;
      list.splice(list.findIndex((s) => s.id === id), 1, { ...d, id, lesson: 0 });
    } else {
      id = "my-" + Date.now().toString(36);
      list.push({ ...d, id, lesson: 0 });
    }
    if (!saveMine(list)) return;
    cv.editId = id;
    st.temp = null;
    fillSelect(st.song ? st.song.id : null);
    updateCount();
    alert(`已存到「我的曲目」：《${d.title}》。在「曲目練習」的選單最下面。`);
  });
  $("#c-dl").addEventListener("click", () => {
    const d = currentDraft();
    if (!d) return;
    const body = `《${d.title}》\n拍號：${d.time || "—"}　速度：${d.bpm}\n\n${d.text}\n${d.lyrics ? "\n歌詞：" + d.lyrics + "\n" : ""}\n（簡譜文字格式：1' 高音、5, 低音、5_ 半拍、5= 四分之一拍、5. 附點、- 延長一拍、~ 連結線）\n`;
    download(`${d.title}_簡譜.txt`, "﻿" + body, "text/plain;charset=utf-8");
  });
  $("#c-print").addEventListener("click", () => {
    const d = currentDraft();
    if (!d) return;
    const parsed = JP.parse(d.text);
    const { ev } = JP.events(parsed, d.lyrics);
    $("#print-area").innerHTML = `<h1>${esc(d.title)}</h1><div class="pmeta">${d.time ? "拍號 " + d.time + "　" : ""}8 音空靈鼓簡譜</div><div class="score jp no-solfa">${JP.render(parsed, ev, { hands: false })}</div>`;
    window.print();
  });

  $("#btn-blank").addEventListener("click", () => {
    openEditor({ title: "", text: "1 2 3 4 | 5 6 7 1' |", lyrics: "", time: "4/4", bpm: 80, editId: null });
  });

  function openEditor(d) {
    cv.score = null;
    cv.res = null;
    cv.sugHtml = "";
    cv.editId = d.editId || null;
    $("#conv-err").hidden = true;
    $("#c-title").value = d.title;
    $("#c-src").textContent = d.editId ? "我的曲目（編輯中）" : "手動輸入";
    $("#c-key").textContent = "—";
    $("#c-time").textContent = d.time || "—";
    $("#c-bpm").textContent = d.bpm;
    $("#c-part-row").hidden = true;
    $("#c-tonic").innerHTML = '<option>（手動輸入不用選）</option>';
    $("#c-text").value = d.text;
    $("#c-lyrics").value = d.lyrics;
    $("#c-time-in").value = d.time;
    $("#c-bpm-in").value = d.bpm;
    $("#conv-result").hidden = false;
    refreshPreview();
  }

  // ---------- 備份 ----------
  function updateCount() { $("#b-count").textContent = `目前有 ${loadMine().length} 首`; }
  $("#b-export").addEventListener("click", () => {
    const list = loadMine();
    if (!list.length) { alert("「我的曲目」還是空的。"); return; }
    const d = new Date();
    download(`空靈鼓我的曲目_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.json`, JSON.stringify(list, null, 1), "application/json");
  });
  $("#b-import").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data) || !data.every((s) => s && s.title && s.text)) throw new Error();
      const list = loadMine();
      let added = 0;
      data.forEach((s) => { if (!list.some((x) => x.id === s.id)) { list.push({ ...s, lesson: 0 }); added++; } });
      if (saveMine(list)) { fillSelect(st.song && st.song.id); updateCount(); alert(`匯入 ${added} 首（重複的略過）。`); }
    } catch (err) {
      alert("這不是「我的曲目」的備份檔。");
    }
  });

  function download(name, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name.replace(/[\\/:*?"<>|]/g, "_");
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  // ---------- 開始 ----------
  let last = null;
  try { last = localStorage.getItem("kongling-last"); } catch (e) {}
  // ?song=曲目id：打開時直接選好這首（2026-12-10，島嶼版的知識卡會用）
  try { const qs = new URLSearchParams(location.search).get("song"); if (qs) last = qs; } catch (e) {}
  const first = allSongs().some((s) => s.id === last) ? last : SONGS[0].id;
  fillSelect(first);
  loadSong(first);
  updateCount();
  window.__app = { st, cv, drum, loadSong, demo, follow, stop, handleFile };
})();
