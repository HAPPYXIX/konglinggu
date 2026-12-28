// 空靈達人・節奏遊戲引擎（純邏輯，2026-12-05 第一階段）
// 不碰畫面（DOM）、不呼叫 Drum，也不認識「8 音鼓」或「H」：樂器上的鍵由轉接器的 keyOf() 決定，
// 之後卡林巴琴網站可以直接共用這一份。Node 也能 require（tools/check-rhythm-engine.js 用來測試）。
//
// 時間單位：
//   拍（beat）：簡譜事件的 t、dur（JP.events 產生）
//   秒：一局（Session）裡的「樂曲時間」，0 = 這一段第一拍；實際秒數 = 拍 × 60 ÷（原速 × 速度倍率）
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.RhythmEngine = api;
})(this, function () {
  "use strict";

  // 判定時間窗（秒，絕對時間，不隨速度改變）。「寬鬆」給低年級。
  const JUDGE = {
    standard: { id: "standard", name: "標準", perfect: 0.07, good: 0.14 },
    loose: { id: "loose", name: "寬鬆", perfect: 0.1, good: 0.2 },
  };
  const SPEEDS = [0.5, 0.75, 1];
  const POINTS = { perfect: 100, good: 60, miss: 0 };
  const DENSE_RATIO = 0.4; // 密音：Good 窗外緣不超過「和相鄰應敲音距離」的 40%
  const PERFECT_RATIO = 0.5; // Perfect 窗不超過 Good 窗的 50%
  const EXTRA_PENALTY = 2; // 每下多敲扣 2 個百分點
  const EXTRA_PENALTY_MAX = 10; // 最多扣 10 個百分點
  const EPS = 1e-6; // 浮點誤差（1 微秒），讓「剛好 70 ms」算在窗內

  function beatsPerBarOf(time) {
    const m = /^(\d+)\s*\/\s*(\d+)$/.exec(String(time || ""));
    return m ? Math.max(1, +m[1]) : 4;
  }
  // 拍 → 秒
  function timeOf(beat, bpm, speed = 1) {
    return (beat * 60) / (bpm * speed);
  }

  // ---------- 編譯譜面 ----------
  // song：songs.js 的一首；opts.JP：簡譜模組（瀏覽器預設 window.JP）；opts.keyOf(ev)：樂器上的鍵，敲不到回 null
  function compile(song, opts = {}) {
    const jp = opts.JP || (typeof window !== "undefined" ? window.JP : null);
    if (!jp) throw new Error("缺少簡譜模組 JP");
    const keyOf = opts.keyOf || ((e) => e.key || null);
    const parsed = jp.parse(song.text);
    const { ev, total } = jp.events(parsed, song.lyrics);
    const beatsPerBar = beatsPerBarOf(song.time);

    // 小節：照簡譜的小節線切（不假設每小節剛好 4 拍）。
    // 「-」延長記號加在前一個音的 dur 上，所以原本長度 = dur - dashes，延長的拍數算在「-」所在的小節。
    const bars = [];
    let t = 0;
    parsed.lines.forEach((line) =>
      line.bars.forEach((bar) => {
        let len = 0;
        bar.notes.forEach((n) => { len += n.dash ? n.n : n.dur - n.dashes; });
        bars.push({ index: bars.length + 1, start: t, len });
        t += len;
      })
    );
    if (!bars.length) bars.push({ index: 1, start: 0, len: Math.max(total, beatsPerBar) });
    const barAtBeat = (beat) => {
      let b = bars[0];
      for (const x of bars) { if (x.start <= beat + 1e-9) b = x; else break; }
      return b;
    };

    const notes = ev.map((e, i) => {
      const key = e.deg ? keyOf(e) : null;
      const kind = !e.deg ? "rest" : key ? "hit" : "skip";
      const bar = barAtBeat(e.t);
      return {
        i, t: e.t, dur: e.dur, deg: e.deg, oct: e.oct, acc: e.acc, midi: e.midi,
        lyric: e.lyric || "", key, kind, bar: bar.index, beatInBar: e.t - bar.start,
      };
    });

    // 分段：曲子有 sections 就用，沒有就每 4 小節一段
    let sections = [];
    if (Array.isArray(song.sections) && song.sections.length) {
      sections = song.sections
        .filter((s) => s && s.fromBar >= 1 && s.toBar >= s.fromBar && s.fromBar <= bars.length)
        .map((s, k) => ({ id: s.id || "s" + (k + 1), name: s.name || `第 ${k + 1} 段`, fromBar: s.fromBar, toBar: Math.min(s.toBar, bars.length) }));
    }
    if (!sections.length) {
      for (let b = 1, k = 1; b <= bars.length; b += 4, k++) {
        sections.push({ id: "s" + k, name: `第 ${k} 段`, fromBar: b, toBar: Math.min(bars.length, b + 3) });
      }
    }

    const hitNotes = notes.filter((n) => n.kind === "hit");
    const skipNotes = notes.filter((n) => n.kind === "skip");
    return {
      id: song.id, title: song.title, bpm: song.bpm || 80, time: song.time || "4/4", beatsPerBar,
      rhythmFree: song.rhythm === false, totalBeats: total, bars, notes, sections,
      hitCount: hitNotes.length, skipCount: skipNotes.length,
      restCount: notes.filter((n) => n.kind === "rest").length,
      parseErrors: parsed.errors || [],
    };
  }

  // ---------- 單一判定 ----------
  // d：誤差秒數（負＝太早、正＝太晚）；win：{ perfect, good }
  function judgeOffset(d, win) {
    const a = Math.abs(d);
    if (a <= win.perfect + EPS) return "perfect";
    if (a <= win.good + EPS) return "good";
    return "miss";
  }

  // 每個應敲音的時間窗：基本窗，遇到密音時縮小（兩個相鄰音的窗不會重疊，也就不會搶同一下）
  function windowsFor(times, base) {
    return times.map((tm, j) => {
      let gap = Infinity;
      if (j > 0) gap = Math.min(gap, tm - times[j - 1]);
      if (j < times.length - 1) gap = Math.min(gap, times[j + 1] - tm);
      const good = Math.min(base.good, DENSE_RATIO * gap);
      const perfect = Math.min(base.perfect, PERFECT_RATIO * good);
      return { good, perfect, dense: good < base.good - EPS };
    });
  }

  // ---------- 星等 ----------
  // pct：扣掉多敲後的百分比；miss：錯過數；n：應敲音數
  function missAllowed(n) { return Math.max(2, Math.floor(n * 0.05)); }
  function starsFor(pct, miss, n) {
    const p = Math.round(pct * 1e6) / 1e6;
    if (!n) return 0;
    if (p >= 90 && miss <= missAllowed(n)) return 3;
    if (p >= 70) return 2;
    if (p >= 50) return 1;
    return 0;
  }
  // 計分（也給測試直接用）
  function scoreOf({ perfect = 0, good = 0, miss = 0, extra = 0, n }) {
    const N = n != null ? n : perfect + good + miss;
    const score = perfect * POINTS.perfect + good * POINTS.good;
    const max = N * POINTS.perfect;
    const rawPct = max ? (score / max) * 100 : 0;
    const penalty = Math.min(EXTRA_PENALTY_MAX, extra * EXTRA_PENALTY);
    const pct = Math.max(0, rawPct - penalty);
    return { score, max, rawPct, penalty, pct, stars: starsFor(pct, miss, N) };
  }

  // ---------- 一局 ----------
  // opts：speed（0.5／0.75／1）、judge（"standard"／"loose"）、fromBar、toBar、wait（等待模式）
  function createSession(chart, opts = {}) {
    const speed = opts.speed || 1;
    const spb = 60 / (chart.bpm * speed);
    const nb = chart.bars.length;
    let fromBar = Math.max(1, Math.min(nb, Math.round(opts.fromBar || 1)));
    let toBar = Math.max(1, Math.min(nb, Math.round(opts.toBar || nb)));
    if (toBar < fromBar) [fromBar, toBar] = [toBar, fromBar];
    const startBeat = chart.bars[fromBar - 1].start;
    const endBeat = chart.bars[toBar - 1].start + chart.bars[toBar - 1].len;
    const base = JUDGE[opts.judge] || JUDGE.standard;
    const wait = !!opts.wait;
    const full = fromBar === 1 && toBar === nb;

    const list = chart.notes
      .filter((n) => n.t >= startBeat - 1e-9 && n.t < endBeat - 1e-9)
      .map((n) => ({ ...n, time: (n.t - startBeat) * spb, len: n.dur * spb, state: n.kind === "hit" ? "pending" : "none", grade: null, d: null, wrongs: 0, reason: null }));
    const hits = list.filter((n) => n.kind === "hit");
    windowsFor(hits.map((n) => n.time), base).forEach((w, j) => (hits[j].win = w));

    const c = { perfect: 0, good: 0, miss: 0, extra: 0, ok: 0, wrong: 0, early: 0, combo: 0, maxCombo: 0 };
    let queue = [];
    let cursor = 0; // 第一個還沒判定的應敲音（hits 照時間排好）

    function emit(e) { queue.push(e); return e; }
    function advance() { while (cursor < hits.length && hits[cursor].state !== "pending") cursor++; }
    function resolve(n, grade, d, reason) {
      n.state = "done";
      n.grade = grade;
      n.d = d;
      n.reason = reason || null;
      if (grade === "miss") { c.miss++; c.combo = 0; }
      else {
        c[grade]++;
        c.combo++;
        if (c.combo > c.maxCombo) c.maxCombo = c.combo;
      }
      advance();
      return emit({ type: grade, note: n, d, reason: reason || null, combo: c.combo });
    }

    // 時間走到 t：Good 窗已經過去還沒敲的音 → 錯過（等待模式不會錯過）
    function update(t) {
      if (wait) return;
      for (let j = cursor; j < hits.length; j++) {
        const n = hits[j];
        if (n.state !== "pending") continue;
        if (t - n.time > n.win.good + EPS) resolve(n, "miss", null, "late");
        else break;
      }
    }

    // 敲一下：key 樂器鍵，t 樂曲時間（已扣掉輸入延遲）；countExtra = false 時窗外的敲擊不算多敲（倒數中）
    function hit(key, t, { countExtra = true } = {}) {
      if (wait) return waitHit(key, t);
      update(t);
      let cand = null;
      for (let j = cursor; j < hits.length; j++) {
        const n = hits[j];
        if (n.state !== "pending") continue;
        if (n.time - t > n.win.good + EPS) break; // 後面的音都還太遠
        if (Math.abs(t - n.time) <= n.win.good + EPS) { cand = n; break; }
      }
      if (!cand) {
        if (!countExtra) return { type: "ignored" };
        c.extra++;
        c.combo = 0;
        return emit({ type: "extra", key, t });
      }
      const d = t - cand.time;
      // 音位錯誤且落在這個音的 Good 窗內 → 這個音錯過，這一下也不留給後面的音
      if (cand.key !== key) return resolve(cand, "miss", d, "wrong");
      return resolve(cand, judgeOffset(d, cand.win), d);
    }

    // 等待模式：音停在判定線上，敲對才往下；敲錯只記次數、不算錯過
    function waitHit(key, t) {
      const n = hits[cursor];
      if (!n) return { type: "ignored" };
      if (t < n.time - n.win.good - EPS) { c.early++; return emit({ type: "early", key, t, note: n }); }
      if (key === n.key) {
        n.state = "done";
        n.grade = "ok";
        n.d = t - n.time;
        c.ok++;
        c.combo++;
        if (c.combo > c.maxCombo) c.maxCombo = c.combo;
        advance();
        return emit({ type: "ok", note: n, combo: c.combo });
      }
      n.wrongs++;
      c.wrong++;
      c.combo = 0;
      return emit({ type: "wrong", note: n, key });
    }

    // 等待模式：時間軸要停在哪裡（下一個還沒敲對的音的時間），沒有就回 null
    function holdAt() { return wait && hits[cursor] ? hits[cursor].time : null; }
    function nextPending() { return hits[cursor] || null; }
    function allResolved() { return cursor >= hits.length; }
    function forceEnd() { update(Infinity); }
    function drain() { const q = queue; queue = []; return q; }

    // 樂曲時間 t 在第幾小節（給畫面顯示）
    function barAt(t) {
      const beat = startBeat + t / spb;
      let b = fromBar;
      for (let k = fromBar; k <= toBar; k++) if (chart.bars[k - 1].start <= beat + 1e-9) b = k;
      return b;
    }

    function result() {
      const N = hits.length;
      if (wait) {
        const firstTry = hits.filter((n) => n.state === "done" && n.wrongs === 0).length;
        return {
          mode: "wait", n: N, ok: c.ok, wrong: c.wrong, maxCombo: c.maxCombo,
          firstTry, firstTryPct: N ? (firstTry / N) * 100 : 0,
          complete: c.ok === N, full, fromBar, toBar, speed, judge: base.id, stars: 0,
          wrongNotes: hits.filter((n) => n.wrongs > 0).map((n) => ({ bar: n.bar, key: n.key, wrongs: n.wrongs })),
        };
      }
      const s = scoreOf({ perfect: c.perfect, good: c.good, miss: c.miss, extra: c.extra, n: N });
      const missBars = {};
      hits.forEach((n) => { if (n.grade === "miss") missBars[n.bar] = (missBars[n.bar] || 0) + 1; });
      return {
        mode: "challenge", n: N, perfect: c.perfect, good: c.good, miss: c.miss, extra: c.extra,
        maxCombo: c.maxCombo, ...s, full, fromBar, toBar, speed, judge: base.id, missBars,
      };
    }

    return {
      chart, list, hits, speed, spb, judge: base, wait, full, fromBar, toBar, startBeat, endBeat,
      beatsPerBar: chart.beatsPerBar,
      duration: (endBeat - startBeat) * spb,
      counts: c,
      update, hit, holdAt, nextPending, allResolved, forceEnd, drain, barAt, result,
    };
  }

  // 依「錯過＋不錯」找出最該重練的那一段（結算頁「分段再練」用）
  function weakestSection(chart, session) {
    if (!session || !chart.sections.length) return chart.sections[0] || null;
    let best = chart.sections[0], bestScore = -1;
    chart.sections.forEach((sec) => {
      let s = 0;
      session.hits.forEach((n) => {
        if (n.bar < sec.fromBar || n.bar > sec.toBar) return;
        if (n.grade === "miss") s += 2;
        else if (n.grade === "good") s += 1;
        s += n.wrongs || 0;
      });
      if (s > bestScore) { bestScore = s; best = sec; }
    });
    return best;
  }

  // ---------- 畫面流程用的純邏輯（不碰 DOM，放這裡方便測試，卡林巴也能共用） ----------

  // 暫停後繼續：從「精確的暫停位置」接下去（不取整到整拍）。
  // 有倒數時，時間軸倒退一小節再跑回暫停位置；倒數的節拍落在樂曲原本的拍點上（整數拍），
  // 剛好 beatsPerBar 下，全部早於暫停位置；倒數結束那一刻，畫面和暫停時完全一樣。
  // 輸入：pausedSt 暫停時的樂曲時間（秒，可能是負的＝開頭倒數中）、spb 每拍秒數、bpb 每小節拍數、
  //       duration 這一段長度、count 要不要倒數、pre 倒數第一拍前的準備秒數。
  // 回傳：resumeAt 接續位置（秒）、countStart／countEnd 倒數的拍號範圍 [countStart, countEnd)、
  //       countEndT 倒數結束的樂曲時間（= resumeAt）、startSt 按下繼續那一刻的樂曲時間、nextBeat 節拍器從哪一拍排起。
  function resumePlan({ pausedSt, spb, bpb, duration, count = true, pre = 0.35, noCountPre = 0.6 }) {
    let r = Number.isFinite(pausedSt) ? pausedSt : 0;
    r = Math.max(0, Math.min(r, duration)); // 開頭倒數中暫停 → 從第一拍前重新倒數
    const firstBeat = Math.ceil(r / spb - 1e-6); // 暫停位置之後（含）的第一個整拍
    if (count) {
      const countStart = firstBeat - bpb;
      return { resumeAt: r, countStart, countEnd: firstBeat, countEndT: r, startSt: countStart * spb - pre, nextBeat: countStart };
    }
    return { resumeAt: r, countStart: firstBeat, countEnd: firstBeat, countEndT: r, startSt: r - noCountPre, nextBeat: firstBeat };
  }

  // 重複次數：全曲、分段各記各的。沒動過時全曲 1 次、分段 4 次；學生自己選過的就記住，換回來時還原。
  function createRepeatMemory(defaults = { full: 1, part: 4 }) {
    let mem = { full: null, part: null };
    const slot = (full) => (full ? "full" : "part");
    return {
      get: (full) => (mem[slot(full)] != null ? mem[slot(full)] : defaults[slot(full)]),
      choose: (full, v) => { mem[slot(full)] = v; },
      touched: (full) => mem[slot(full)] != null,
      reset: () => { mem = { full: null, part: null }; },
    };
  }

  // 判定字樣排版：最新的在原位，舊的依序往上推一行（不重疊）；最多顯示 max 個，太舊的直接收掉。
  // popups：[{ at }]（依時間先後），回傳 [{ p, rank, k, alpha }]，rank 0 = 最新。
  function popupStack(popups, now, { life = 750, max = 3 } = {}) {
    const alive = popups.filter((p) => now - p.at < life && now >= p.at - 1);
    const shown = alive.slice(-max);
    return shown.map((p, i) => {
      const rank = shown.length - 1 - i;
      const k = Math.max(0, Math.min(1, (now - p.at) / life));
      const alpha = (1 - k * k) * (rank === 0 ? 1 : rank === 1 ? 0.7 : 0.45);
      return { p, rank, k, alpha };
    });
  }

  // 鍵盤 1～8 在遊戲畫面開著時給誰：play／paused／calib → 給遊戲自己的鼓；
  // setup／result 等其他畫面 → 擋下來，不讓藏在後面的鼓（曲目練習等）被敲到。idle（遊戲沒開）→ 不管。
  function numberKeyRoute(phase) {
    if (phase === "idle") return "pass";
    return phase === "play" || phase === "paused" || phase === "calib" ? "game" : "block";
  }

  // ---------- 落下式（2026-12-09）：每個應敲音掉在哪一條軌道 ----------
  // 軌道由左到右照教案第2堂「分工合作」鼓面由上到下：左手 1 5 3 7｜右手 6 2 高音1 4。
  // mode：normal＝每個音固定在自己的軌道；hand＝在同一隻手那一邊（左 4 條或右 4 條）隨機；all＝8 條都可能。
  // 隨機時，跟前一個音時間很近（minGap 秒內）就不放同一條，免得兩顆珠疊在一起。rand 可換成固定亂數（測試用）。
  // notes：[{ key, time }]（照時間排好）；回傳同樣長度的軌道編號陣列（0 起算；樂器上沒有的音回 null）。
  const FALL_LANES = ["1", "5", "3", "7", "6", "2", "H", "4"];
  function assignLanes(notes, { mode = "normal", laneKeys = FALL_LANES, rand = Math.random, minGap = 0.35 } = {}) {
    const half = laneKeys.length / 2;
    let prev = null; // { lane, time }
    return notes.map((n) => {
      const own = laneKeys.indexOf(n.key);
      if (own < 0) return null;
      let lane = own;
      if (mode === "hand" || mode === "all") {
        let cand = laneKeys.map((_, i) => i);
        if (mode === "hand") cand = cand.filter((i) => (i < half) === (own < half));
        if (prev && n.time - prev.time < minGap && cand.length > 1) cand = cand.filter((i) => i !== prev.lane);
        lane = cand[Math.min(cand.length - 1, Math.floor(rand() * cand.length))];
      }
      prev = { lane, time: n.time };
      return lane;
    });
  }

  return {
    JUDGE, SPEEDS, POINTS, compile, createSession, judgeOffset, windowsFor, starsFor, scoreOf,
    missAllowed, timeOf, beatsPerBarOf, weakestSection,
    resumePlan, createRepeatMemory, popupStack, numberKeyRoute,
    FALL_LANES, assignLanes,
  };
});
