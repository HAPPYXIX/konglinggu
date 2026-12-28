// 分組對抗計分板（2026-11-10 遊戲化）：投影時老師幫各隊加減分，搭配任何活動或搶答都能用。
// 計分板放在頁面最外層，「課堂活動」「遊戲挑戰」兩個分頁各有一顆「分組計分」按鈕；其他分頁不顯示。
// 2～4 隊，隊名可以直接改；分數和隊名存在這個瀏覽器（重新整理還在），「全部歸零」才清掉。
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const KEY = "kongling-team";
  const COLORS = ["green", "blue", "orange", "purple"];
  const board = $("#team-board"), btns = $$(".team-toggle");
  const VIEWS = ["games", "play"];
  const onGameView = () => VIEWS.some((v) => $("#view-" + v).classList.contains("is-on"));

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && Array.isArray(d.teams) && d.teams.length === 4) return d;
    } catch (e) {}
    return { n: 2, open: false, teams: [1, 2, 3, 4].map((k) => ({ name: `第${k}隊`, score: 0 })) };
  }
  const st = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function draw() {
    const teams = st.teams.slice(0, st.n);
    const top = Math.max(...teams.map((t) => t.score));
    const leaders = teams.filter((t) => t.score === top).length;
    $("#team-list").innerHTML = teams.map((t, i) => `
      <div class="team t-${COLORS[i]}${top > 0 && t.score === top && leaders === 1 ? " is-lead" : ""}" data-i="${i}">
        <input class="team-name" value="${esc(t.name)}" maxlength="8" aria-label="第${i + 1}隊的隊名">
        <span class="team-lead">領先</span>
        <output class="team-score" aria-live="polite">${t.score}</output>
        <div class="team-btns">
          <button class="team-minus" aria-label="${esc(t.name)} 減 1 分">−1</button>
          <button class="team-plus" aria-label="${esc(t.name)} 加 1 分">+1</button>
        </div>
      </div>`).join("");
    $("#team-list").dataset.n = st.n;
    $("#team-count").value = String(st.n);
  }
  function bump(i, d) {
    const t = st.teams[i];
    t.score = Math.max(0, t.score + d);
    save();
    draw();
    const card = $(`#team-list .team[data-i="${i}"] .team-score`);
    if (card && d > 0) { card.classList.remove("pop"); void card.offsetWidth; card.classList.add("pop"); }
    if (d > 0) Drum.Sfx.ok();
  }
  // 顯示與否＝打開了，而且目前在課堂活動或遊戲挑戰分頁
  function sync() {
    const show = st.open && onGameView();
    board.hidden = !show;
    btns.forEach((b) => { b.setAttribute("aria-expanded", String(st.open)); b.classList.toggle("is-on", st.open); });
    document.body.classList.toggle("team-open", show); // 讓頁面底部留出空間，計分板不會蓋到按鈕
  }
  function setOpen(on) {
    st.open = on;
    save();
    sync();
  }

  $("#team-list").addEventListener("click", (e) => {
    const card = e.target.closest(".team");
    if (!card) return;
    if (e.target.closest(".team-plus")) bump(+card.dataset.i, 1);
    if (e.target.closest(".team-minus")) bump(+card.dataset.i, -1);
  });
  $("#team-list").addEventListener("change", (e) => {
    if (!e.target.classList.contains("team-name")) return;
    const i = +e.target.closest(".team").dataset.i;
    st.teams[i].name = e.target.value.trim() || `第${i + 1}隊`;
    save();
    draw();
  });
  $("#team-count").addEventListener("change", () => { st.n = +$("#team-count").value; save(); draw(); });
  $("#team-reset").addEventListener("click", () => {
    if (!confirm("要把各隊分數都歸零嗎？（隊名會保留）")) return;
    st.teams.forEach((t) => (t.score = 0));
    save();
    draw();
  });
  btns.forEach((b) => b.addEventListener("click", () => setOpen(!st.open)));
  $("#team-close").addEventListener("click", () => setOpen(false));
  // 換分頁：分頁切換完再判斷要不要顯示（app.js 先切分頁）
  $$(".tab[data-view]").forEach((t) => t.addEventListener("click", () => setTimeout(sync, 0)));

  draw();
  sync();
  window.__team = { st, bump, setOpen, draw };
})();
