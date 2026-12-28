// 和島嶼版合併（2026-12-10）：
// ?song=曲目id：打開時直接選好這首（app.js 讀）
// ?view=分頁名：打開時直接切到這個分頁（practice、games、play、listen、convert、help、battle、dlevels）
// ?lesson=N：搭配 view=battle，綜合對戰直接選好第 N 堂（島嶼版擂台的擂主用）
// ?embed=1：島嶼版用全螢幕面板打開練習室時用。藏掉頁首，左上角改成「← 回到島上」，不自動跳新手導覽。
// 島嶼版也可以用 postMessage 叫已經開著的練習室換分頁、換曲目，不用重新載入。
(function () {
  const q = new URLSearchParams(location.search);
  const embed = q.get("embed") === "1";

  let darenFromIsland = false; // 從島上的知識卡直接開空靈達人：按「離開」就直接回到島上
  function go(view, song, lesson) {
    // view=battle＋lesson：島嶼版擂台的擂主，先指定第幾堂再切分頁
    if (view === "battle" && lesson && window.KonglingBattle) window.KonglingBattle.lesson(+lesson);
    if (song && window.__app) {
      const sel = document.getElementById("song-select") || document.querySelector("select.song-select, #songSelect");
      if (sel && [...sel.options].some((o) => o.value === song)) { sel.value = song; sel.dispatchEvent(new Event("change", { bubbles: true })); }
      else window.__app.loadSong(song);
    }
    if (view) {
      // view=daren＋song：直接開這首的空靈達人（跟練習室原本的 ?daren=曲目id 一樣）
      if (view === "daren" && song && window.__daren) {
        const sg = (window.SONGS || []).find((x) => x.id === song);
        if (sg) { window.__daren.openGame(sg, { from: "practice" }); darenFromIsland = embed; return; }
        view = "dlevels";
      }
      const tab = document.querySelector('.tab[data-view="' + view + '"]');
      if (tab) tab.click();
    }
    scrollTo({ top: 0 });
  }
  go(q.get("view"), q.get("song"), q.get("lesson"));

  if (!embed) return;
  const back = document.createElement("button");
  back.type = "button"; back.className = "embed-back"; back.textContent = "← 回到島上";
  back.addEventListener("click", () => { try { parent.postMessage({ type: "kongling-close" }, location.origin); } catch (e) {} });
  document.body.appendChild(back);
  new MutationObserver(() => {
    if (darenFromIsland && !document.documentElement.classList.contains("rg-open")) { darenFromIsland = false; back.click(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== "kongling-go") return;
    go(e.data.view, e.data.song, e.data.lesson);
  });
})();
