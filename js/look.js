// 外觀：深淺色切換鈕、鼓面顏色（2026-11-16）
// 記在瀏覽器的 kongling-look：{ theme: "light" | "dark", drum: "ink" | "bronze" | ... }
// <head> 裡有一小段先套用，避免打開時先閃一下淺色。
// 切換鈕照情報觀測站的做法：左右滑動的開關，鈕上的像素太陽／月亮切換時粒子散開再組成另一個。
(function () {
  const KEY = "kongling-look";
  const DRUMS = [
    { id: "ink", name: "墨黑" }, { id: "bronze", name: "古銅" }, { id: "jade", name: "青綠" }, { id: "blue", name: "寶藍" },
    { id: "purple", name: "紫藤" }, { id: "rose", name: "玫瑰" }, { id: "silver", name: "銀白" },
  ];
  let look = { theme: "light", drum: "ink" };
  try { Object.assign(look, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  const root = document.documentElement;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(look)); } catch (e) {} };

  // ---------- 像素太陽／月亮（13×13 格） ----------
  const PX = (() => {
    const sun = [], moon = [];
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
      const dx = x - 6, dy = y - 6, d = Math.hypot(dx, dy);
      if (d <= 2.6) sun.push([x, y]);
      else if (d >= 4 && d <= 5.6 && (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy))) sun.push([x, y]);
      const m1 = Math.hypot(x - 5.5, y - 7), m2 = Math.hypot(x - 8.4, y - 4.6);
      if (m1 <= 4.8 && m2 > 3.9) moon.push([x, y]);
    }
    [[10, 0], [10, 1], [10, 2], [9, 1], [11, 1], [12, 4]].forEach((p) => moon.push(p)); // 月亮旁的小星星
    return { light: sun, dark: moon };
  })();
  const sw = document.getElementById("theme-switch");
  const cv = sw && sw.querySelector("canvas");
  const cx = cv && cv.getContext("2d");
  let cur = null, raf = 0;
  function draw(pts) {
    if (!cx) return;
    cx.clearRect(0, 0, 44, 44);
    cx.fillStyle = getComputedStyle(cv).color;
    pts.forEach((p) => cx.fillRect(Math.round(p[0] * 3.3 + 1.2), Math.round(p[1] * 3.3 + 1.2), 2.6, 2.6));
  }
  let target = null; // 太陽／月亮正在變成哪一個：同一個就不重來
  function morph(to) {
    if (to === target) return;
    target = to;
    const B = PX[to];
    cancelAnimationFrame(raf);
    if (!cur || matchMedia("(prefers-reduced-motion: reduce)").matches) { cur = B.slice(); draw(cur); return; }
    const A = cur, n = Math.max(A.length, B.length), pa = [], pb = [], off = [];
    for (let i = 0; i < n; i++) {
      pa.push(A[i % A.length]); pb.push(B[i % B.length]);
      const g = Math.random() * Math.PI * 2, r = 2 + Math.random() * 4;
      off.push([Math.cos(g) * r, Math.sin(g) * r]);
    }
    pb.sort(() => Math.random() - 0.5);
    const t0 = performance.now(), D = 620;
    (function step(now) {
      const t = Math.min(1, (now - t0) / D), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, k = Math.sin(Math.PI * t);
      const pts = [];
      for (let i = 0; i < n; i++) pts.push([pa[i][0] + (pb[i][0] - pa[i][0]) * e + off[i][0] * k, pa[i][1] + (pb[i][1] - pa[i][1]) * e + off[i][1] * k]);
      draw(pts);
      if (t < 1) raf = requestAnimationFrame(step); else { cur = B.slice(); draw(cur); }
    })(t0);
  }

  function applyTheme() {
    root.dataset.theme = look.theme === "dark" ? "dark" : "light";
    if (sw) sw.setAttribute("aria-checked", String(root.dataset.theme === "dark"));
    // 等顏色換好再畫（鈕上圖案的顏色跟著主題變）
    requestAnimationFrame(() => morph(root.dataset.theme));
  }
  // 切換時整個畫面的動畫：新的顏色從開關的位置像墨水一樣圓形擴散開來，蓋滿整個畫面（約 0.7 秒）
  // 瀏覽器不支援（View Transitions）或系統設定「減少動態效果」時，直接換色
  // 粒子分解動畫（2026-11-16，跟開關上的像素太陽／月亮同一套）：
  //   1. 新顏色的小方塊從開關的位置一格一格冒出來、往外擴散，蓋滿整個畫面（0.55 秒）
  //   2. 蓋滿的那一刻換色，方塊再像粒子一樣散開、縮小消失，露出新畫面（0.65 秒）
  // 換色和收尾都用計時器，不靠動畫影格：分頁在背景、畫面沒在更新時也一定會換好。
  const PAL = {
    dark: { base: ["#111814", "#15201a", "#1a261f", "#0f1612"], spark: "#7fb595" },
    light: { base: ["#f6f0e1", "#efe7d2", "#fbf7ec", "#f2ead8"], spark: "#e8b85a" },
  };
  let fx = null;
  function particleSwap(x, y, to) {
    if (fx) fx.finish();
    const W = innerWidth, H = innerHeight;
    const cell = W < 600 ? 18 : 24, cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
    const maxD = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
    const pal = PAL[to];
    const cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const cx = c * cell + cell / 2, cy = r * cell + cell / 2;
      const d = Math.hypot(cx - x, cy - y) / maxD;
      const ang = Math.atan2(cy - y, cx - x) + (Math.random() - 0.5) * 1.2;
      cells.push({
        cx, cy,
        a: d * 0.72 + Math.random() * 0.18,           // 第一段：幾時冒出來（越遠越晚）
        b: d * 0.55 + Math.random() * 0.3,            // 第二段：幾時散開
        dx: Math.cos(ang), dy: Math.sin(ang), fly: 8 + Math.random() * 26,
        col: Math.random() < 0.035 ? pal.spark : pal.base[(Math.random() * pal.base.length) | 0],
      });
    }
    const cv = document.createElement("canvas");
    cv.className = "theme-fx";
    cv.width = W; cv.height = H;
    document.body.appendChild(cv);
    const g = cv.getContext("2d");
    const IN = 550, OUT = 650, t0 = performance.now();
    let swapped = false, raf = 0, done = false;
    const swap = () => { if (swapped) return; swapped = true; root.classList.add("theme-anim"); applyTheme(); setTimeout(() => root.classList.remove("theme-anim"), 60); };
    const finish = () => { if (done) return; done = true; swap(); cancelAnimationFrame(raf); cv.remove(); fx = null; };
    const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3));
    function frame(now) {
      const t = now - t0;
      g.clearRect(0, 0, W, H);
      if (t < IN) {
        const p = t / IN;
        for (const k of cells) {
          const s = ease((p - k.a * 0.8) / 0.2); // 每格約 0.11 秒從 0 長到滿
          if (s <= 0) continue;
          const z = cell * s + 1;
          g.fillStyle = k.col;
          g.fillRect(k.cx - z / 2, k.cy - z / 2, z, z);
        }
      } else {
        swap();
        const p = (t - IN) / OUT;
        for (const k of cells) {
          const q = ease((p - k.b * 0.7) / 0.3);
          if (q >= 1) continue;
          const z = cell * (1 - q) + (q < 0.05 ? 1 : 0);
          if (z <= 0.3) continue;
          g.globalAlpha = 1 - q * 0.6;
          g.fillStyle = k.col;
          g.fillRect(k.cx + k.dx * k.fly * q - z / 2, k.cy + k.dy * k.fly * q - z / 2, z, z);
        }
        g.globalAlpha = 1;
        if (p >= 1) { finish(); return; }
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    setTimeout(swap, IN + 20);           // 保險：畫面沒在更新時也照樣換色
    setTimeout(finish, IN + OUT + 150);  // 保險：一定會收掉
    fx = { finish };
  }

  // 舊畫面碎成像素（2026-11-16 改，取代上面「先蓋一片馬賽克」的做法）：
  //   瀏覽器先把換色前的畫面拍成一張圖（View Transitions），換好色的新網站在它下面。
  //   舊畫面從開關的位置開始一格一格縮小、剝落，碎片往外飛散變淡，後面直接露出新網站（約 0.9 秒）。
  //   剝落用一張小遮罩圖每格一點控制（每一影格更新），碎片畫在最上層的畫布。
  let crumble = null;
  function crumbleSwap(x, y, from) {
    if (crumble) crumble.finish();
    const W = innerWidth, H = innerHeight;
    const cell = W < 600 ? 16 : 22, cols = Math.ceil(W / cell), rows = Math.ceil(H / cell), S = 6; // 遮罩圖每格 6px
    const maxD = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
    const pal = PAL[from];
    const cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const cx = c * cell + cell / 2, cy = r * cell + cell / 2;
      const ang = Math.atan2(cy - y, cx - x) + (Math.random() - 0.5) * 1.4;
      cells.push({ c, r, cx, cy, o: (Math.hypot(cx - x, cy - y) / maxD) * 0.72 + Math.random() * 0.2,
        dx: Math.cos(ang), dy: Math.sin(ang) + 0.35, fly: 14 + Math.random() * 40, spin: Math.random() < 0.5,
        col: Math.random() < 0.05 ? pal.spark : pal.base[(Math.random() * pal.base.length) | 0] });
    }
    const mc = document.createElement("canvas"); mc.width = cols * S; mc.height = rows * S;
    const mg = mc.getContext("2d");
    const st = document.createElement("style"); document.head.appendChild(st);
    const dv = document.createElement("canvas"); dv.className = "theme-fx"; dv.width = W; dv.height = H; document.body.appendChild(dv);
    const dg = dv.getContext("2d");
    const D = 900, LIFE = 0.22; // 每格從開始縮小到消失佔全程 22%
    let raf = 0, done = false, t0 = 0, anim = null, seq = 0, ended = false;
    const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t);
    root.classList.add("theme-anim");
    const vt = document.startViewTransition(() => applyTheme());
    const finish = () => {
      if (done) return; done = true;
      cancelAnimationFrame(raf); st.remove(); dv.remove(); root.classList.remove("theme-anim");
      if (anim) anim.cancel(); crumble = null;
    };
    function frame(now) {
      if (!t0) t0 = now;
      const p = (now - t0) / D;
      mg.clearRect(0, 0, mc.width, mc.height); mg.fillStyle = "#fff";
      dg.clearRect(0, 0, W, H);
      for (const k of cells) {
        const q = ease((p - k.o * (1 - LIFE)) / LIFE); // 0＝還在、1＝剝落完
        if (q < 1) { const z = S * (1 - q); mg.fillRect(k.c * S + (S - z) / 2, k.r * S + (S - z) / 2, z, z); }
        if (q > 0 && q < 1) { // 碎片：從原位置飛出去、變小、變淡
          const z = cell * 0.7 * (1 - q * 0.8), fx = k.cx + k.dx * k.fly * q, fy = k.cy + k.dy * k.fly * q;
          dg.globalAlpha = 1 - q; dg.fillStyle = k.col;
          if (k.spin) { dg.save(); dg.translate(fx, fy); dg.rotate(q * 2.2); dg.fillRect(-z / 2, -z / 2, z, z); dg.restore(); }
          else dg.fillRect(fx - z / 2, fy - z / 2, z, z);
        }
      }
      dg.globalAlpha = 1;
      // 遮罩圖先解碼好才套上（直接換網址的話，圖還沒好的那一格舊畫面可能整張露出來）
      const u = mc.toDataURL(), my = ++seq, img = new Image();
      img.src = u;
      img.decode().then(() => {
        if (my !== seq || ended) return; // 已經有更新的一張，或已經跑完
        st.textContent = `::view-transition-old(root){-webkit-mask-image:url(${u});mask-image:url(${u});-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}`;
      }).catch(() => {});
      if (p < 1.02) raf = requestAnimationFrame(frame); else end();
    }
    // 跑完：先把舊畫面整張藏起來，再結束動畫。
    // （原本是先拿掉遮罩再結束，結束前那一格舊畫面會整張露出來，從深色換出去時就閃一下黑）
    function end() {
      ended = true;
      dg.clearRect(0, 0, W, H);
      st.textContent = "::view-transition-old(root){opacity:0 !important}";
      if (anim) anim.cancel(); // 舊畫面那張圖沒有動畫了，換色過程就結束；收尾在 vt.finished
    }
    vt.ready.then(() => {
      // 讓舊畫面那張圖留到動畫結束（本身不動，只靠遮罩剝落）
      // 最後 5% 透明度降到 0：就算動畫比畫面先結束，也不會再露出整張舊畫面
      anim = root.animate({ opacity: [1, 1, 0] , offset: [0, 0.95, 1] }, { duration: D + 60, pseudoElement: "::view-transition-old(root)" });
      raf = requestAnimationFrame(frame);
    }).catch(finish);
    vt.finished.finally(finish);
    // 保險：畫面沒在更新時（分頁在背景）動畫不會開始，0.5 秒後還沒換色就直接換
    setTimeout(() => { if (root.dataset.theme !== (look.theme === "dark" ? "dark" : "light")) { vt.skipTransition(); applyTheme(); finish(); } }, 500);
    setTimeout(finish, D + 600);
    crumble = { finish };
  }

  function switchTheme() {
    const from = look.theme === "dark" ? "dark" : "light";
    look.theme = from === "dark" ? "light" : "dark";
    save();
    // 開關本身先動（圓鈕滑過去、太陽月亮粒子變形）
    sw.setAttribute("aria-checked", String(look.theme === "dark"));
    morph(look.theme);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !document.body) { applyTheme(); return; }
    const r = sw.querySelector(".ls-knob").getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (document.startViewTransition) crumbleSwap(x, y, from);
    else particleSwap(x, y, look.theme); // 舊瀏覽器沒有畫面快照，退回「方塊蓋過再散開」
  }
  if (sw) sw.addEventListener("click", switchTheme);

  // ---------- 鼓面顏色：曲目練習鼓面左邊的一排小圓 ----------
  // 手機、平板：平常只露出一顆「目前的顏色」，點了才往下展開 7 個顏色（.dc-toggle）；桌機一直攤開
  function applyDrum() {
    if (look.drum && look.drum !== "ink") root.dataset.drum = look.drum; else delete root.dataset.drum;
    document.querySelectorAll(".drum-colors button[data-drum]").forEach((b) => {
      const on = b.dataset.drum === (look.drum || "ink");
      b.setAttribute("aria-pressed", String(on));
      const t = document.querySelector(".dc-toggle i");
      if (on && t && b.firstChild.style.background) t.style.background = b.firstChild.style.background;
    });
  }
  const box = document.querySelector(".drum-colors");
  const setOpen = (on) => { box.classList.toggle("open", on); box.querySelector(".dc-toggle").setAttribute("aria-expanded", String(on)); };
  if (box) {
    box.insertAdjacentHTML("afterbegin", `<button type="button" class="dc-toggle" aria-expanded="false" aria-label="鼓面顏色，點開選擇"><i></i>鼓色<span class="dc-caret" aria-hidden="true"></span></button>`);
    box.insertAdjacentHTML("beforeend", `<div class="dc-list">${DRUMS.map((d) => `<button type="button" data-drum="${d.id}" aria-pressed="false" title="${d.name}" aria-label="鼓面顏色：${d.name}"><i></i></button>`).join("")}</div>`);
    box.querySelector(".dc-toggle").addEventListener("click", (e) => { e.stopPropagation(); setOpen(!box.classList.contains("open")); });
    document.addEventListener("click", (e) => { if (box.classList.contains("open") && !e.target.closest(".drum-colors")) setOpen(false); });
    // 小圓用該顏色的鼓身漸層（暫時套上 data-drum 讀變數）
    const keep = root.dataset.drum;
    box.querySelectorAll("button[data-drum]").forEach((b) => {
      if (b.dataset.drum === "ink") delete root.dataset.drum; else root.dataset.drum = b.dataset.drum;
      const cs = getComputedStyle(root);
      b.firstChild.style.background = `radial-gradient(circle at 38% 34%, ${cs.getPropertyValue("--ds0")}, ${cs.getPropertyValue("--ds1")} 55%, ${cs.getPropertyValue("--ds2")})`;
    });
    if (keep) root.dataset.drum = keep; else delete root.dataset.drum;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-drum]");
      if (!b) return;
      look.drum = b.dataset.drum; save(); applyDrum();
      if (box.classList.contains("open")) setOpen(false);
    });
  }

  applyDrum();
  applyTheme();
})();
