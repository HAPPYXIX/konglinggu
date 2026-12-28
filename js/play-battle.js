// 綜合對戰（2026-12-04；同日從「遊戲挑戰」拉出來成為獨立頁面，按鈕放在頁首標題和分頁中間，原名「戰士對戰」）
//   對戰畫面在 battle/index.html（獨立的 16:9 舞台，配樂、音效、招式動畫都在裡面），這裡用 iframe 嵌進來。
//   第一次切到這個分頁才載入；離開這個分頁時讓對戰回到選堂次畫面（配樂也會停）。
(function () {
  const $ = (s) => document.querySelector(s);
  const frame = $("#bt-frame"), wrap = $("#bt-wrap"), view = $("#view-battle");
  if (!frame || !view) return;
  function load() { if (!frame.src) frame.src = frame.dataset.src; }
  function toMenu() { try { frame.contentWindow && frame.contentWindow.postMessage({ type: "battle:menu" }, "*"); } catch (e) {} }
  document.querySelectorAll(".tab[data-view]").forEach((t) => t.addEventListener("click", () => {
    if (t.dataset.view === "battle") load(); else toMenu();
  }));
  // 重新整理後如果停在這個分頁（remember.js 會幫忙點分頁），也要載入
  if (view.classList.contains("is-on")) load();
  $("#bt-menu").addEventListener("click", toMenu);
  // 島嶼版擂台的擂主（2026-12-10）：指定第幾堂。還沒載入就把堂次放進網址（battle/index.html 讀 ?lesson=），載入了就傳訊息過去
  // stop：從島上按「回到島上」時，島嶼版叫這裡收掉對戰、停配樂（2026-12-28）
  window.KonglingBattle = { stop: toMenu, lesson(n) {
    if (!frame.src) { frame.src = frame.dataset.src + "?lesson=" + n; return; }
    try { frame.contentWindow.postMessage({ type: "battle:lesson", lesson: n }, "*"); } catch (e) {}
  } };
  $("#bt-full").addEventListener("click", () => {
    load();
    const req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
    if (req) req.call(wrap); else window.open(frame.dataset.src, "_blank");
    setTimeout(() => { try { frame.contentWindow.focus(); } catch (e) {} }, 300);
  });
})();
