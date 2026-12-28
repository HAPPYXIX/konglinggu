// 每天練習時間（2026-11-14，照新版網站的做法）
// 鼓有發出聲音（示範播放、跟著敲、自由敲、課堂活動和遊戲裡敲鼓）才算在練習；
// 最後一聲之後 6 秒內都算，超過就停止計時。切到別的視窗不計。
// 記在瀏覽器的 kongling-new-practice（跟新版網站同一份，只留最近 60 天），格式 { "2026-11-14": 秒數 }。
(function () {
  const KEY = "kongling-new-practice";
  const GOAL = 600; // 每天 10 分鐘
  let lastActive = 0;

  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = () => dayKey(new Date());
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function save(log) { try { localStorage.setItem(KEY, JSON.stringify(log)); } catch (e) {} }

  // drum.js 每排一個音就呼叫；delayMs＝這個音還要多久才響（示範播放會先排好後面的音）
  function mark(delayMs) { lastActive = Math.max(lastActive, Date.now() + Math.max(0, delayMs || 0)); }
  // 暫停、停止時呼叫：還沒響的音取消了，就不再往後算
  function stop() { lastActive = Math.min(lastActive, Date.now()); }

  function render() {
    const box = document.getElementById("daily");
    if (!box) return;
    const log = load();
    const sec = log[today()] || 0;
    document.getElementById("daily-min").textContent = Math.floor(sec / 60);
    box.classList.toggle("done", sec >= GOAL);
    const dots = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const s = log[dayKey(d)] || 0;
      const label = `${i === 0 ? "今天" : `${d.getMonth() + 1}/${d.getDate()}`} 練了 ${Math.floor(s / 60)} 分鐘`;
      dots.push(`<i class="${s >= GOAL ? "full" : s > 0 ? "some" : ""}" title="${label}"></i>`);
    }
    document.getElementById("daily-week").innerHTML = dots.join("");
  }

  setInterval(() => {
    if (document.hidden || Date.now() - lastActive > 6000) return;
    const log = load();
    const k = today();
    log[k] = (log[k] || 0) + 1;
    const keys = Object.keys(log).sort();
    while (keys.length > 60) delete log[keys.shift()];
    save(log);
    if (log[k] % 20 === 0 || log[k] === GOAL) render(); // 每 20 秒更新一次畫面就夠
  }, 1000);

  // 過了午夜、或從別的分頁切回來時重畫
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  render();

  window.PracticeTime = { mark, stop, render };
})();
