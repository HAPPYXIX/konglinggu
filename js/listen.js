// 鼓靈感應分頁（2026-11-23）：麥克風聽真的鼓（js/mic.js），照順序亮起鋼片、把敲過的音排出來，可以重播。
// 點這一頁的鼓面也會記下來（沒有鼓也能試）。
(function () {
  const $ = (s) => document.querySelector(s);
  const host = $("#listen-drum");
  if (!host || !window.Drum) return;
  const drum = Drum.create(host, { onHit });
  drum.setSticks(false); // 這一頁只看亮哪一片，鼓棒收起來
  drum.svg.setAttribute("viewBox", "-60 -30 1020 990"); // 裁掉下方留給鼓棒的空間（同課堂活動）
  const NAME = { H: "高音Do" };
  const MAX = 400;          // 最多記幾個音
  const MAX_GAP = 1.6;      // 重播時兩音最多隔幾秒（停很久的地方縮短）
  let seq = [];             // { key, t }
  let replaying = false, replayTimer = null;

  const sol = (k) => NAME[k] || JP.SOLFA[+k];
  const numHtml = (k) => (k === "H" ? `1<i class="ls-dot"></i>` : k);

  function onHit(key) {
    if (replaying) return;
    const t = Drum.audio().currentTime;
    seq.push({ key, t });
    if (seq.length > MAX) seq.shift();
    $("#ls-big").innerHTML = numHtml(key);
    $("#ls-big").className = "ls-big " + (JP.HAND(key) === "L" ? "hl" : "hr");
    $("#ls-sol").textContent = sol(key);
    $("#ls-big").animate([{ transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 220, easing: "ease-out" });
    render(true);
  }

  function render(added) {
    const box = $("#ls-seq");
    $("#ls-count").textContent = seq.length ? `共 ${seq.length} 個音` : "還沒敲";
    $("#ls-play").disabled = seq.length < 1;
    $("#ls-clear").disabled = seq.length < 1;
    if (!seq.length) { box.innerHTML = `<p class="ls-empty">敲過的音會照順序排在這裡。</p>`; return; }
    if (added && box.querySelector(".ls-n")) {
      // 只加最後一個，不整排重畫
      box.querySelectorAll(".is-new").forEach((e) => e.classList.remove("is-new"));
      if (box.children.length >= MAX) box.firstElementChild.remove();
      box.appendChild(cell(seq[seq.length - 1], seq.length - 1, true));
    } else {
      box.innerHTML = "";
      seq.forEach((s, i) => box.appendChild(cell(s, i, i === seq.length - 1)));
    }
    box.scrollTop = box.scrollHeight;
  }
  function cell(s, i, isNew) {
    const d = document.createElement("span");
    d.className = "ls-n " + (JP.HAND(s.key) === "L" ? "hl" : "hr") + (isNew ? " is-new" : "");
    d.dataset.i = i;
    d.innerHTML = `<b>${numHtml(s.key)}</b><small>${sol(s.key)}</small>`;
    return d;
  }

  // 重播：照原本的快慢，用網站的鼓聲（真實鼓聲／電腦合成照開關）
  function replay() {
    if (replaying) return stopReplay();
    if (!seq.length) return;
    const ac = Drum.audio();
    if (ac.state === "suspended") ac.resume();
    replaying = true;
    $("#ls-play").textContent = "停止重播";
    let when = ac.currentTime + 0.15;
    const t0 = when;
    const cells = [...$("#ls-seq").querySelectorAll(".ls-n")];
    seq.forEach((s, i) => {
      if (i > 0) when += Math.min(MAX_GAP, Math.max(0.12, s.t - seq[i - 1].t));
      drum.hit(s.key, { when });
      const c = cells[i];
      const at = (when - t0 + 0.15) * 1000;
      if (c) setTimeout(() => { if (!replaying) return; cells.forEach((x) => x.classList.remove("is-play")); c.classList.add("is-play"); c.scrollIntoView({ block: "nearest" }); }, at);
    });
    replayTimer = setTimeout(stopReplay, (when - t0 + 1.2) * 1000);
  }
  function stopReplay() {
    clearTimeout(replayTimer);
    if (replaying) drum.cancel();
    replaying = false;
    $("#ls-play").textContent = "重播";
    document.querySelectorAll("#ls-seq .is-play").forEach((x) => x.classList.remove("is-play"));
  }

  $("#ls-play").addEventListener("click", replay);
  $("#ls-clear").addEventListener("click", () => {
    stopReplay();
    seq = [];
    $("#ls-big").textContent = "–";
    $("#ls-big").className = "ls-big";
    $("#ls-sol").textContent = "敲一下空靈鼓";
    render();
  });

  // 環境（靈敏度）
  const sensBtns = document.querySelectorAll(".ls-sens-btn");
  function showSens() { sensBtns.forEach((b) => b.setAttribute("aria-pressed", b.dataset.sens === (window.DrumMic ? DrumMic.sens : "normal") ? "true" : "false")); }
  sensBtns.forEach((b) => b.addEventListener("click", () => { if (window.DrumMic) DrumMic.sens = b.dataset.sens; showSens(); }));
  showSens();

  // 音量條＋狀態文字
  const bar = $("#ls-level"), msg = $("#ls-msg");
  function meter() {
    if (window.DrumMic && DrumMic.on && host.closest(".view.is-on")) {
      const e = DrumMic.level;
      const db = 20 * Math.log10(e + 1e-6); // 約 -60～0
      bar.style.width = Math.max(0, Math.min(100, ((db + 60) / 60) * 100)) + "%";
      if (dbgBox.open) {
        const now = performance.now();
        if (now - liveAt > 250) { liveAt = now; live.textContent = `現在音量 ${Math.round(db)} dB・背景 ${Math.round(20 * Math.log10(DrumMic.floor + 1e-9))} dB`; }
      }
      requestAnimationFrame(meter);
    } else bar.style.width = "0%";
  }
  // 偵測細節：每一下聽到什麼、為什麼沒算（給 x1x 回報用）
  const dbgBox = $(".ls-debug"), live = $("#ls-live"), dlist = $("#ls-dbg");
  let liveAt = 0, dbgN = 0;
  const WHY = { ok: "✓ 算", site: "✗ 網站自己的聲音", nopitch: "✗ 找不到音高", unclear: "✗ 聲音不夠清楚（雜音）", nomatch: "✗ 不是鼓上的音" };
  const KN = (k) => (k === "H" ? "高音1" : k);
  window.addEventListener("drum:mic-debug", (e) => {
    const d = e.detail;
    dbgN++;
    const li = document.createElement("li");
    li.className = d.why === "ok" ? "ok" : "no";
    li.textContent = `第 ${dbgN} 下：音量 ${d.level} dB（背景 ${d.floor}）` +
      (d.freq ? `・${d.freq} Hz` : "") + (d.key ? `・最近 ${KN(d.key)}（差 ${d.cents} 音分）` : "") +
      (d.clear != null ? `・清楚 ${d.clear}%` : "") + `　${WHY[d.why] || d.why}`;
    dlist.prepend(li);
    while (dlist.children.length > 12) dlist.lastElementChild.remove();
  });
  window.addEventListener("drum:mic-onoff", (e) => {
    const on = e.detail.on;
    msg.textContent = on ? "感應中：敲空靈鼓，敲到的鋼片會亮起來。" : "按「開始感應」，第一次要允許使用麥克風。";
    if (on) { stopReplay(); requestAnimationFrame(meter); }
  });
  // 開不起來時（沒權限、沒麥克風），把 mic.js 的說明顯示在這裡
  const st = document.querySelector(".mic-state");
  if (st) new MutationObserver(() => {
    const t = st.textContent;
    if (/權限|找不到|不能用/.test(t)) msg.textContent = t.replace(/[（）]/g, "") + "。請檢查瀏覽器網址列旁的麥克風設定，再按一次「開始感應」。";
  }).observe(st, { childList: true, characterData: true, subtree: true });
  // 切到這一頁時，如果已經在感應，音量條接著跑
  document.querySelectorAll('.tab[data-view="listen"]').forEach((t) => t.addEventListener("click", () => setTimeout(() => requestAnimationFrame(meter), 0)));
  document.querySelectorAll(".tab[data-view]").forEach((t) => t.addEventListener("click", () => { if (t.dataset.view !== "listen") stopReplay(); }));

  render();
  window.__listen = { seq: () => seq, drum, replay, stopReplay };
})();
