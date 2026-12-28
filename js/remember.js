// 重新整理後回到原本的畫面：記住目前的分頁、課堂活動的類別和各類別選到的遊戲。
// 用 sessionStorage（只在這個瀏覽器分頁有效）：按重新整理會回到原處；關掉分頁再開則從「曲目練習」開始。
(function () {
  const KEY = "kongling-where";
  const CARD_ATTRS = ["game", "rtool", "sgame", "dtool", "ptool"]; // ptool：遊戲挑戰分頁（2026-11-10） // 各類別的遊戲卡片：data-game、data-rtool…

  function snapshot() {
    const view = document.querySelector(".view.is-on");
    const group = document.querySelector(".act-group-btn.is-on");
    const cards = {};
    CARD_ATTRS.forEach((a) => {
      const c = document.querySelector(`.act-card.is-on[data-${a}]`);
      if (c) cards[a] = c.dataset[a];
    });
    return { view: view ? view.id.replace(/^view-/, "") : "practice", group: group ? group.dataset.group : null, cards };
  }
  function save() {
    try { sessionStorage.setItem(KEY, JSON.stringify(snapshot())); } catch (e) {}
  }
  addEventListener("pagehide", save);
  addEventListener("beforeunload", save);

  let s = null;
  try { s = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) {}
  if (!s) return;
  const click = (el) => { if (el && !el.classList.contains("is-on")) el.click(); };
  // 先選好課堂活動裡的類別和遊戲，最後才切到那個分頁
  if (s.group) click(document.querySelector(`.act-group-btn[data-group="${s.group}"]`));
  CARD_ATTRS.forEach((a) => { if (s.cards && s.cards[a]) click(document.querySelector(`.act-card[data-${a}="${s.cards[a]}"]`)); });
  if (s.view && s.view !== "practice") click(document.querySelector(`.tab[data-view="${s.view}"]`));
})();
