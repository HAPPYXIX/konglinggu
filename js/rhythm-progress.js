// 空靈達人・進度（2026-12-05 第一階段）：最佳成績、闖關解鎖、徽章，存在這台裝置的瀏覽器（localStorage）。
// key 一律用 kongling-rhythm-*，和既有的 kongling-act-best、kongling-last 分開，互不覆蓋。
//   kongling-rhythm-progress：{ v, best, sectionBest, waitDone, badges }
//   kongling-rhythm-settings：設定頁的選擇（判定檔、速度、顯示…）
//   kongling-rhythm-offset：輸入延遲補償 { pad, key }（秒）
// 無痕模式或空間滿了寫不進去時，save() 回 false，畫面要提示「這次的星星可能不會被記住」。
// 和引擎一樣不碰畫面；Node 測試時可以傳入假的 storage。
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.RhythmProgress = api;
})(this, function () {
  "use strict";

  const KEY = "kongling-rhythm-progress";
  const SETTINGS_KEY = "kongling-rhythm-settings";
  const OFFSET_KEY = "kongling-rhythm-offset";
  const DEFAULT_OFFSET = { pad: 0.04, key: 0 }; // 點擊／觸控預設補償 40 ms，鍵盤 0 ms
  const OFFSET_MIN = -0.05, OFFSET_MAX = 0.15;
  const UNLOCK_SPEEDS = [0.75, 1]; // 解鎖下一堂：非等待模式、75% 或 100% 拿到 1 星（標準、寬鬆都承認）

  const speedKey = (sp) => String(Math.round(sp * 100)); // 0.75 → "75"
  const bestKey = (songId, speed, judge) => `${songId}|${speedKey(speed)}|${judge}`;

  // key：進度存在哪個 key（2026-12-09 落下式另存 kongling-rhythm-progress-fall，星星、解鎖、徽章跟橫向分開）
  function createProgress({ storage, songs, lessons, key } = {}) {
    const PKEY = key || KEY;
    const store = storage !== undefined ? storage : (typeof localStorage !== "undefined" ? safeLS() : null);
    const SONG_LIST = songs || (typeof window !== "undefined" ? window.SONGS : []) || [];
    const LESSON_NAMES = lessons || (typeof window !== "undefined" ? window.LESSONS : {}) || {};
    let lastSaveOk = true;

    function safeLS() { try { return localStorage; } catch (e) { return null; } }
    function read(k, fallback) {
      try { const v = store && store.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
    }
    function write(k, v) {
      try {
        if (!store) throw new Error("no storage");
        store.setItem(k, JSON.stringify(v));
        lastSaveOk = true;
      } catch (e) { lastSaveOk = false; }
      return lastSaveOk;
    }
    // 這台裝置能不能存（打開遊戲時先測一次）
    function writable() {
      try {
        if (!store) return false;
        store.setItem("kongling-rhythm-test", "1");
        store.removeItem("kongling-rhythm-test");
        return true;
      } catch (e) { return false; }
    }

    function load() { return sanitizeProgress(read(PKEY, null)); }
    let data = load();
    function save() { return write(PKEY, data); }
    function reload() { data = load(); return data; }

    // ---------- 曲目分類 ----------
    const official = (id) => SONG_LIST.find((s) => s.id === id) || null;
    const isOfficialSong = (id) => { const s = official(id); return !!s && !s.drill; }; // 正式曲目（不含音階練習、我的曲目）
    const officialSongs = () => SONG_LIST.filter((s) => !s.drill);
    // 闖關的堂次（有歌曲的堂次，依序）；0 = 延伸曲目，最後才開
    function levelLessons() {
      const ls = [...new Set(officialSongs().map((s) => s.lesson).filter((l) => l > 0))].sort((a, b) => a - b);
      if (officialSongs().some((s) => s.lesson === 0)) ls.push(0);
      return ls;
    }
    const songsOfLesson = (l) => officialSongs().filter((s) => s.lesson === l);
    // 闖關順序（「下一首」用）
    function levelOrder() { return levelLessons().flatMap((l) => songsOfLesson(l)); }

    // ---------- 成績 ----------
    function best(songId, speed, judge) { return data.best[bestKey(songId, speed, judge)] || null; }
    // 這首在某些速度（不分判定檔）的最高星等
    function bestStars(songId, speeds) {
      let m = 0;
      Object.keys(data.best).forEach((k) => {
        const [id, sp] = k.split("|");
        if (id !== songId) return;
        if (speeds && !speeds.some((x) => speedKey(x) === sp)) return;
        m = Math.max(m, data.best[k].stars || 0);
      });
      return m;
    }
    function lessonCleared(l) { return songsOfLesson(l).some((s) => bestStars(s.id, UNLOCK_SPEEDS) >= 1); }
    function lessonUnlocked(l) {
      const ls = levelLessons();
      const i = ls.indexOf(l);
      if (i < 0) return true; // 不在闖關裡的（音階練習、我的曲目）不鎖
      if (i === 0) return true;
      return lessonCleared(ls[i - 1]);
    }
    function songUnlocked(songId) {
      const s = official(songId);
      if (!s || s.drill) return true;
      return lessonUnlocked(s.lesson);
    }
    // 解鎖這一堂要先過哪一堂（給提示文字）
    function unlockNeeds(l) {
      const ls = levelLessons();
      const i = ls.indexOf(l);
      return i > 0 ? ls[i - 1] : null;
    }

    // ---------- 徽章 ----------
    const BADGES = [
      { id: "first-star", name: "初試啼聲", desc: "任意一首拿到 1 星" },
      { id: "full-speed", name: "原速過關", desc: "任意一首用 100% 速度拿到 1 星" },
      { id: "perfect-song", name: "完美一曲", desc: "任意一首拿到 3 星" },
      { id: "combo-20", name: "連擊 20", desc: "一次連續敲準 20 個音" },
      { id: "combo-50", name: "連擊 50", desc: "一次連續敲準 50 個音" },
    ];
    // 第 N 堂節奏章：該堂的歌曲（不含音階練習）都至少 1 星；只列有歌曲的堂次
    function lessonBadges() {
      return levelLessons().filter((l) => l > 0).map((l) => ({
        id: "lesson-" + l, name: `第 ${l} 堂節奏章`, desc: `${(LESSON_NAMES[l] || "第" + l + "堂").split("・")[0]}的歌曲都拿到至少 1 星`, lesson: l,
      }));
    }
    function allBadges() {
      return [...BADGES, ...lessonBadges(), { id: "all-songs", name: "全曲目收集", desc: `${officialSongs().length} 首歌曲都拿到至少 1 星` }];
    }
    function checkBadges(run) {
      const got = [];
      const give = (id) => { if (!data.badges[id]) { data.badges[id] = Date.now(); got.push(id); } };
      const starred = (id) => bestStars(id) >= 1;
      const songs = officialSongs();
      if (songs.some((s) => starred(s.id))) give("first-star");
      if (songs.some((s) => bestStars(s.id, [1]) >= 1)) give("full-speed");
      if (songs.some((s) => bestStars(s.id) >= 3)) give("perfect-song");
      if (run && run.mode === "challenge" && isOfficialSong(run.songId)) {
        if (run.maxCombo >= 20) give("combo-20");
        if (run.maxCombo >= 50) give("combo-50");
      }
      lessonBadges().forEach((b) => { const ss = songsOfLesson(b.lesson); if (ss.length && ss.every((s) => starred(s.id))) give(b.id); });
      if (songs.length && songs.every((s) => starred(s.id))) give("all-songs");
      return got;
    }

    // 記一局。run：{ songId, mode, full, speed, judge, stars, pct, score, perfect, good, miss, extra, maxCombo, fromBar, toBar, complete }
    // 回傳 { saved, newBest, newBadges, unlocked: [新開的堂次] }
    function record(run) {
      if (!run || !run.songId || run.songId === "temp") return { saved: true, newBest: false, newBadges: [], unlocked: [] };
      const beforeUnlocked = levelLessons().filter(lessonUnlocked);
      let newBest = false;
      if (run.mode === "wait") {
        if (run.full && run.complete) data.waitDone[run.songId] = Date.now();
      } else if (run.full) {
        const k = bestKey(run.songId, run.speed, run.judge);
        const old = data.best[k];
        if (!old || run.stars > old.stars || run.pct > old.pct + 1e-9) {
          newBest = !!old;
          data.best[k] = {
            stars: Math.max(run.stars, old ? old.stars : 0),
            pct: Math.max(run.pct, old ? old.pct : 0),
            perfect: run.perfect, good: run.good, miss: run.miss, extra: run.extra,
            maxCombo: Math.max(run.maxCombo || 0, old ? old.maxCombo || 0 : 0), date: Date.now(),
          };
          if (old && run.pct <= old.pct + 1e-9) Object.assign(data.best[k], { perfect: old.perfect, good: old.good, miss: old.miss, extra: old.extra });
        }
      } else {
        // 分段練習：只記「這一段的最佳」，不改寫整首的星等
        const k = `${run.songId}|${run.fromBar}-${run.toBar}|${speedKey(run.speed)}|${run.judge}`;
        const old = data.sectionBest[k];
        if (!old || run.pct > old.pct) { newBest = !!old; data.sectionBest[k] = { pct: run.pct, date: Date.now() }; }
      }
      const newBadges = isOfficialSong(run.songId) || run.mode === "challenge" ? checkBadges(run) : [];
      const unlocked = levelLessons().filter((l) => lessonUnlocked(l) && !beforeUnlocked.includes(l));
      const saved = save();
      return { saved, newBest, newBadges, unlocked };
    }
    function sectionBest(songId, fromBar, toBar, speed, judge) {
      return data.sectionBest[`${songId}|${fromBar}-${toBar}|${speedKey(speed)}|${judge}`] || null;
    }

    // ---------- 設定、延遲補償 ----------
    function loadSettings() { const s = read(SETTINGS_KEY, {}); return isObj(s) ? s : {}; }
    function saveSettings(s) { return write(SETTINGS_KEY, s); }
    function loadOffset() {
      let o = read(OFFSET_KEY, {});
      if (!isObj(o)) o = {};
      const fix = (v, d) => (typeof v === "number" && isFinite(v) ? Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, v)) : d);
      return { pad: fix(o.pad, DEFAULT_OFFSET.pad), key: fix(o.key, DEFAULT_OFFSET.key), calibrated: !!o.calibrated };
    }
    function saveOffset(o) {
      const cur = loadOffset();
      const clamp = (v) => Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, v));
      const next = { pad: o.pad != null ? clamp(o.pad) : cur.pad, key: o.key != null ? clamp(o.key) : cur.key, calibrated: true };
      return write(OFFSET_KEY, next) ? next : null;
    }
    function resetOffset() { try { store && store.removeItem(OFFSET_KEY); } catch (e) {} return loadOffset(); }

    return {
      KEY, SETTINGS_KEY, OFFSET_KEY, DEFAULT_OFFSET, OFFSET_MIN, OFFSET_MAX, UNLOCK_SPEEDS,
      get data() { return data; }, get lastSaveOk() { return lastSaveOk; },
      writable, reload, save, best, bestStars, record, sectionBest,
      levelLessons, songsOfLesson, levelOrder, lessonCleared, lessonUnlocked, songUnlocked, unlockNeeds, isOfficialSong,
      allBadges, checkBadges, loadSettings, saveSettings, loadOffset, saveOffset, resetOffset,
    };
  }

  // ---------- 讀進來的資料逐欄檢查 ----------
  // localStorage 可能被舊版、別的程式或手動改壞：JSON 格式正確但型別不對時，壞掉的欄位／項目丟掉，退回空值，不讓頁面出錯。
  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  const isNum = (v) => typeof v === "number" && isFinite(v);
  // 只留下 check(值) 通過的項目，回傳新的乾淨物件（略過 "__proto__" 之類的特殊鍵）
  function cleanMap(v, check) {
    const out = {};
    if (!isObj(v)) return out;
    Object.keys(v).forEach((k) => {
      if (k === "__proto__" || k === "constructor" || k === "prototype") return;
      const x = check(v[k]);
      if (x !== undefined) out[k] = x;
    });
    return out;
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const optNum = (v, lo, hi) => (isNum(v) ? clamp(v, lo, hi) : 0);
  function cleanBest(b) {
    if (!isObj(b) || !isNum(b.stars) || !isNum(b.pct)) return undefined;
    return {
      stars: clamp(Math.round(b.stars), 0, 3), pct: clamp(b.pct, 0, 100),
      perfect: optNum(b.perfect, 0, 1e6), good: optNum(b.good, 0, 1e6), miss: optNum(b.miss, 0, 1e6), extra: optNum(b.extra, 0, 1e6),
      maxCombo: optNum(b.maxCombo, 0, 1e6), date: optNum(b.date, 0, 1e15),
    };
  }
  function cleanSectionBest(b) {
    if (!isObj(b) || !isNum(b.pct)) return undefined;
    return { pct: clamp(b.pct, 0, 100), date: optNum(b.date, 0, 1e15) };
  }
  // waitDone、badges：值是時間戳記（數字）；舊資料若是 true 也承認
  const cleanStamp = (v) => (isNum(v) && v > 0 ? v : v === true ? 1 : undefined);
  function sanitizeProgress(p) {
    if (!isObj(p)) p = {};
    return {
      v: 1,
      best: cleanMap(p.best, cleanBest),
      sectionBest: cleanMap(p.sectionBest, cleanSectionBest),
      waitDone: cleanMap(p.waitDone, cleanStamp),
      badges: cleanMap(p.badges, cleanStamp),
    };
  }

  return { createProgress, bestKey, speedKey, sanitizeProgress };
});
