// 新手導覽（2026-11-24）：第一次打開網站時，一步一步把重點亮出來說明。
// 看完或按「略過」就記在 localStorage 的 kongling-tour-done，下次不再自動出現；
// 使用說明最上面有「重新看新手導覽」按鈕（[data-tour-start]）可以再看一次。
// 每一步指向一個畫面上的東西；那個東西在這個螢幕寬度看不到（例如手機收起來的設定），就換另一個或跳過。
(function () {
  const KEY = "kongling-tour-done";
  const STEPS = [
    { center: true, title: "歡迎來到空靈鼓互動練習室", text: "花 1 分鐘看一下怎麼用。可以按「下一步」一步步看，也可以直接按「略過」。" },
    { sel: ["#song-select"], title: "選一首曲目", text: "曲目照課程堂次排好，選了簡譜和鼓面就會換成這首。" },
    { sel: ["#drum"], title: "鼓面", text: "點鋼片就會發出聲音，電腦也可以按鍵盤 1～8。藍色是左手、橘色是右手。" },
    { sel: [".dc-toggle"], title: "換鼓的顏色", text: "點這裡往下展開，可以換成古銅、青綠、寶藍等顏色。" },
    { sel: ["#btn-play"], title: "播放示範", text: "鼓棒會敲給你看，簡譜跟著亮到正在敲的音。再按一次暫停。" },
    { sel: ["#btn-follow"], title: "跟著敲", text: "鼓面用黃色虛線圈出下一個要敲的音，敲對了才往下走，最後告訴你錯幾次。" },
    { sel: ["#score"], title: "簡譜", text: "點簡譜上任何一個數字，就從那個音開始播放或練習。" },
    { sel: [".practice-controls .speed", "#btn-more"], title: "速度和顯示", text: "可以調快慢（慢速、中速、原速），也可以開關唱名、左右手顏色、鼓棒、預備拍。", mobileText: "速度、唱名、鼓棒這些設定收在「設定」裡，點了才會彈出來。" },
    { sel: [".tabs"], title: "其他分頁", text: "課堂活動、遊戲挑戰可以帶全班一起玩；鼓靈感應可以聽你敲的空靈鼓；不會的地方看「使用說明」。" },
    { sel: [".hero-btns .daren-btn"], title: "空靈達人", text: "節奏闖關遊戲：音符跑過來時敲，看準不準。拿到星星就能打開下一堂的關卡。" },
    { sel: [".battle-btn"], title: "綜合對戰", text: "兩個人同時答題，答對就出招，連續答對還會放必殺技。用學過的內容比賽，最後一堂的範圍最廣。" },
    { sel: [".daily"], title: "每天練習 10 分鐘", text: "有敲鼓或播放示範時會自動計時。7 個小圓點是最近 7 天，練滿 10 分鐘會變金色。" },
    { sel: ["#theme-switch"], title: "淺色／深色", text: "教室比較暗或晚上練習，可以切成深色畫面。" },
    { center: true, title: "準備好了，開始敲吧！", text: "想再看一次導覽，到「使用說明」最上面按「重新看新手導覽」。" },
  ];

  let i = 0, box = null, hole = null, card = null, prevFocus = null;
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const targetOf = (s) => (s.sel || []).map((q) => document.querySelector(q)).find(vis) || null;
  const usable = (s) => s.center || !!targetOf(s);

  function build() {
    box = document.createElement("div");
    box.className = "tour";
    box.innerHTML = `<div class="tour-hole"></div>
      <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title">
        <div class="tour-step"></div>
        <h3 id="tour-title"></h3>
        <p class="tour-text"></p>
        <div class="tour-btns">
          <button type="button" class="tour-skip">略過</button>
          <span class="tour-gap"></span>
          <button type="button" class="tour-prev">上一步</button>
          <button type="button" class="tour-next">下一步</button>
        </div>
      </div>`;
    document.body.appendChild(box);
    hole = box.querySelector(".tour-hole");
    card = box.querySelector(".tour-card");
    box.querySelector(".tour-skip").addEventListener("click", () => close());
    box.querySelector(".tour-prev").addEventListener("click", () => go(-1));
    box.querySelector(".tour-next").addEventListener("click", () => go(1));
    box.addEventListener("click", (e) => { if (e.target === box || e.target === hole) e.stopPropagation(); });
  }

  function go(d) {
    let n = i + d;
    while (n >= 0 && n < STEPS.length && !usable(STEPS[n])) n += d;
    if (n >= STEPS.length) return close();
    if (n < 0) return;
    i = n;
    show();
  }

  function show() {
    const s = STEPS[i];
    const list = STEPS.filter(usable), pos = list.indexOf(s) + 1;
    card.querySelector(".tour-step").textContent = s.center && pos === 1 ? "新手導覽" : `${pos} / ${list.length}`;
    card.querySelector("h3").textContent = s.title;
    const t = targetOf(s);
    const mobile = t && t.id === "btn-more";
    card.querySelector(".tour-text").textContent = mobile && s.mobileText ? s.mobileText : s.text;
    box.querySelector(".tour-prev").hidden = pos <= 1;
    const last = pos === list.length;
    box.querySelector(".tour-next").textContent = last ? "開始使用" : pos === 1 ? "開始導覽" : "下一步";
    box.querySelector(".tour-skip").hidden = last;
    if (t) t.scrollIntoView({ block: "nearest", inline: "nearest" });
    place();
    box.querySelector(".tour-next").focus({ preventScroll: true });
  }

  function place() {
    if (!box) return;
    const s = STEPS[i], t = s.center ? null : targetOf(s);
    box.classList.toggle("is-center", !t);
    const W = innerWidth, H = innerHeight, pad = 8, gap = 14;
    if (!t) {
      hole.style.cssText = `left:${W / 2}px;top:${H / 2}px;width:0;height:0`;
      card.style.left = Math.max(12, (W - card.offsetWidth) / 2) + "px";
      card.style.top = Math.max(12, (H - card.offsetHeight) / 2) + "px";
      return;
    }
    const r = t.getBoundingClientRect();
    // 太大的東西（鼓面、簡譜）亮框不超出畫面
    const L = Math.max(4, r.left - pad), T = Math.max(4, r.top - pad);
    const R = Math.min(W - 4, r.right + pad), B = Math.min(H - 4, r.bottom + pad);
    hole.style.cssText = `left:${L}px;top:${T}px;width:${R - L}px;height:${B - T}px`;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let top, left;
    if (H - B >= ch + gap) top = B + gap;                 // 下面放得下
    else if (T >= ch + gap) top = T - ch - gap;           // 上面放得下
    else if (W - R >= cw + gap) { left = R + gap; top = Math.min(Math.max(12, T), H - ch - 12); } // 右邊
    else if (L >= cw + gap) { left = L - cw - gap; top = Math.min(Math.max(12, T), H - ch - 12); } // 左邊
    else top = H - ch - 12;                               // 都放不下：放畫面最下面
    if (left === undefined) left = Math.min(Math.max(12, (L + R) / 2 - cw / 2), W - cw - 12);
    card.style.left = left + "px";
    card.style.top = top + "px";
  }

  function open() {
    if (box) return;
    // 導覽講的都是「曲目練習」那一頁
    const tab = document.querySelector('.tab[data-view="practice"]');
    if (tab && !document.getElementById("view-practice").classList.contains("is-on")) tab.click();
    prevFocus = document.activeElement;
    build();
    i = 0;
    requestAnimationFrame(() => box && box.classList.add("is-on"));
    show();
  }

  function close() {
    if (!box) return;
    try { localStorage.setItem(KEY, "1"); } catch (e) {}
    box.remove();
    box = hole = card = null;
    if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
  }

  addEventListener("resize", () => place());
  addEventListener("scroll", () => place(), true);
  document.addEventListener("keydown", (e) => {
    if (!box) return;
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); go(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); go(-1); }
    else if (e.key === " " || /^[1-8]$/.test(e.key)) { e.stopPropagation(); } // 導覽中空白鍵、數字鍵不要敲鼓
  }, true);

  document.querySelectorAll("[data-tour-start]").forEach((b) => b.addEventListener("click", () => open()));

  // 第一次來才自動出現（等版面、字體排好）
  let done = false;
  try { done = localStorage.getItem(KEY) === "1"; } catch (e) {}
  // 島嶼版的全螢幕面板（?embed=1）裡不自動跳出，島上有自己的教學（2026-12-10）
  if (!done && !document.documentElement.classList.contains("embed")) setTimeout(open, 700);

  window.KonglingTour = { open, close };
})();
