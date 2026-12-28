// 手機版曲目練習：「設定」按鈕打開／收起速度和顯示選項（2026-11-16）
(function () {
  const bar = document.querySelector(".practice-controls");
  const btn = document.getElementById("btn-more");
  if (!bar || !btn) return;
  function open(on) {
    bar.classList.toggle("more-open", on);
    btn.setAttribute("aria-expanded", String(on));
  }
  btn.addEventListener("click", (e) => { e.stopPropagation(); open(!bar.classList.contains("more-open")); });
  bar.querySelector(".more-close").addEventListener("click", (e) => { e.stopPropagation(); open(false); btn.focus(); });
  // 點面板外面、按 Esc、或開始播放就收起來
  document.addEventListener("click", (e) => { if (bar.classList.contains("more-open") && !e.target.closest(".more-sheet")) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bar.classList.contains("more-open")) { open(false); btn.focus(); } });
  ["btn-play", "btn-follow"].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener("click", () => open(false)); });
})();
