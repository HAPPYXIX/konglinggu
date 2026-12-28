// 使用說明・手機卡片式（2026-11-26，照 Claude Design 設計稿）
// 手機（600px 以下）：先看「卡片總覽」，每個主題一張卡；點一張才打開那一則，上面有「‹ 使用說明」回總覽，下面有上一張／下一張。
// 電腦版：總覽和上下張都藏起來，全部文章照原本攤開（樣式在 css/mobile.css）。
(function () {
  const help = document.querySelector("#view-help .help");
  if (!help) return;
  const arts = [...help.querySelectorAll(":scope > article.help-card")];
  if (!arts.length) return;

  // 每一則的卡片內容（照文章順序）；之後多一則文章、沒寫在這裡的，自動用標題第一個字當圖示
  const META = [
    { mark: "8", tag: "先看", line: "鼓面每個音的位置、左右手", c: "b" },
    { mark: "▶", tag: "每堂", line: "播放、跟著敲、點簡譜跳轉", c: "g" },
    { mark: "音", tag: "第1、2堂", line: "音階來回・單手和雙手", c: "o" },
    { mark: "位", tag: "第1、2堂", line: "看數字、聽聲音找音位", c: "b" },
    { mark: "♪", tag: "第3～6堂", line: "音符大家族、敲敲看、算算看", c: "y" },
    { mark: "譜", tag: "第7、8堂", line: "看位置說唱名、符號考驗", c: "g" },
    { mark: "唱", tag: "每一堂", line: "先念唱名，再公布答案", c: "o" },
    { mark: "戲", tag: "每堂", line: "接龍、回音、猜歌、接力", c: "o" },
    { mark: "轉", tag: "工具", line: "樂譜檔從哪裡來", c: "y" },
    { mark: "規", tag: "工具", line: "轉出來的簡譜怎麼決定", c: "g" },
  ];
  const shortTitle = (t) => t.replace(/^課堂活動：/, "").replace(/^五線譜轉簡譜：/, "").replace(/（[^）]*）/g, "").trim();
  const titles = arts.map((a) => { const h = a.querySelector("h2"); return h ? shortTitle(h.textContent) : "說明"; });

  // 總覽
  const idx = document.createElement("div");
  idx.className = "hc-index";
  idx.innerHTML = `<div class="hc-head"><h2>使用說明</h2><p>點一張卡片看細節，不用從頭讀到尾。</p></div><div class="hc-grid"></div>`;
  const grid = idx.querySelector(".hc-grid");
  arts.forEach((a, i) => {
    const m = META[i] || { mark: titles[i].slice(0, 1), tag: "", line: "", c: "g" };
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hc-card hc-" + m.c;
    b.innerHTML = `<span class="hc-top"><span class="hc-mark"></span><span class="hc-tag"></span></span><b></b><span class="hc-line"></span>`;
    b.querySelector(".hc-mark").textContent = m.mark;
    b.querySelector(".hc-tag").textContent = m.tag;
    if (!m.tag) b.querySelector(".hc-tag").remove();
    b.querySelector("b").textContent = titles[i];
    b.querySelector(".hc-line").textContent = m.line;
    b.addEventListener("click", () => open(i));
    grid.appendChild(b);
  });
  const tour = help.querySelector(".help-tour");
  if (tour) tour.after(idx); else help.prepend(idx);

  // 打開一則時的上方列和下方上一張／下一張
  const bar = document.createElement("div");
  bar.className = "hc-bar";
  bar.innerHTML = `<button type="button" class="hc-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>使用說明</button><span class="hc-pos"></span>`;
  const pager = document.createElement("div");
  pager.className = "hc-pager";
  pager.innerHTML = `<button type="button" class="hc-prev"><span>‹ 上一張</span><b></b></button><button type="button" class="hc-next"><span>下一張 ›</span><b></b></button>`;
  help.prepend(bar);
  help.appendChild(pager);

  let cur = -1;
  function open(i) {
    cur = i;
    help.classList.add("hc-open");
    arts.forEach((a, k) => a.classList.toggle("hc-on", k === i));
    bar.querySelector(".hc-pos").textContent = `${i + 1} / ${arts.length}`;
    const prev = pager.querySelector(".hc-prev"), next = pager.querySelector(".hc-next");
    prev.hidden = i === 0; next.hidden = i === arts.length - 1;
    if (i > 0) prev.querySelector("b").textContent = titles[i - 1];
    if (i < arts.length - 1) next.querySelector("b").textContent = titles[i + 1];
    help.scrollIntoView({ block: "start" });
    scrollTo(0, Math.max(0, help.getBoundingClientRect().top + scrollY - 8));
  }
  function back() {
    const was = cur;
    cur = -1;
    help.classList.remove("hc-open");
    arts.forEach((a) => a.classList.remove("hc-on"));
    const card = grid.children[was];
    if (card) { card.scrollIntoView({ block: "center" }); card.focus({ preventScroll: true }); }
  }
  bar.querySelector(".hc-back").addEventListener("click", back);
  pager.querySelector(".hc-prev").addEventListener("click", () => cur > 0 && open(cur - 1));
  pager.querySelector(".hc-next").addEventListener("click", () => cur < arts.length - 1 && open(cur + 1));
  // 切到別的分頁再回來，回到總覽
  document.querySelectorAll('.tab[data-view="help"]').forEach((t) => t.addEventListener("click", () => { if (cur >= 0) back(); }));
})();
