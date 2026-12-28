// 簡譜文字格式：解析、排版、轉成播放事件。
//
// 文字格式（每個符號用空白隔開，換行 = 樂譜換行）：
//   1~7  音符；0 休止符
//   5'   高八度（上加點），5,  低八度（下加點），可疊加：5''、5,,
//   #4 / b7  升降記號（8 音鼓敲不到，會標紅）
//   5_   八分音符（半拍，一條底線）；5=  十六分音符（四分之一拍，兩條底線）
//   5.   附點（加半個原本長度）：5. = 1 拍半；5_. = 3/4 拍
//   -    延長一拍（前一個音再多一拍）
//   ~5   和前一個音連起來（連結線，不重新敲）
//   |    小節線；|| 結束線
(function () {
  const SCALE = [0, 0, 2, 4, 5, 7, 9, 11]; // 1~7 對應 C 大調的半音數
  const SOLFA = ["", "Do", "Re", "Mi", "Fa", "Sol", "La", "Si"];
  const TOKEN = /^(~?)([#b]?)([0-7])([',]*)([_=]?)(\.?)$/;

  function parse(text) {
    const lines = [];
    const errors = [];
    let last = null;
    String(text || "")
      .replace(/\r/g, "")
      .split("\n")
      .forEach((raw, ln) => {
        const toks = raw.trim().split(/\s+/).filter(Boolean);
        if (!toks.length) return;
        const line = { bars: [] };
        let bar = { notes: [], end: "" };
        const closeBar = (end) => {
          if (bar.notes.length) { bar.end = end; line.bars.push(bar); }
          bar = { notes: [], end: "" };
        };
        for (const t of toks) {
          if (t === "|" || t === "||" || t === ":|" || t === "|:") { closeBar(t === "||" ? "end" : "bar"); continue; }
          if (/^-+$/.test(t)) {
            if (!last) { errors.push(`第 ${ln + 1} 行開頭不能是「-」`); continue; }
            for (let k = 0; k < t.length; k++) { last.dur += 1; last.dashes += 1; }
            bar.notes.push({ dash: true, of: last, n: t.length });
            continue;
          }
          const m = TOKEN.exec(t);
          if (!m) { errors.push(`看不懂「${t}」（第 ${ln + 1} 行）`); continue; }
          const [, tie, acc, d, marks, sub, dot] = m;
          let base = sub === "_" ? 0.5 : sub === "=" ? 0.25 : 1;
          const n = {
            deg: +d,
            oct: (marks.match(/'/g) || []).length - (marks.match(/,/g) || []).length,
            acc: acc === "#" ? 1 : acc === "b" ? -1 : 0,
            u: sub === "_" ? 1 : sub === "=" ? 2 : 0,
            dot: !!dot,
            dur: dot ? base * 1.5 : base,
            dashes: 0,
            tie: !!tie,
          };
          bar.notes.push(n);
          last = n;
        }
        closeBar("bar");
        if (line.bars.length) lines.push(line);
      });
    return { lines, errors };
  }

  // 轉成播放事件（以拍為單位）；連結線的音併入前一個事件
  function events(parsed, lyrics) {
    const ev = [];
    let t = 0;
    const syl = splitLyrics(lyrics);
    let li = 0;
    parsed.lines.forEach((line) =>
      line.bars.forEach((bar) =>
        bar.notes.forEach((n) => {
          if (n.dash) return;
          if (n.tie && n.deg && ev.length && ev[ev.length - 1].midi === midi(n)) {
            ev[ev.length - 1].dur += n.dur;
            n.ev = ev.length - 1;
          } else {
            const e = { t, dur: n.dur, deg: n.deg, oct: n.oct, acc: n.acc, key: drumKey(n), midi: midi(n) };
            if (n.deg && syl.length) e.lyric = syl[li++] || "";
            n.ev = ev.length;
            ev.push(e);
          }
          t += n.dur;
        })
      )
    );
    return { ev, total: t };
  }

  function splitLyrics(s) {
    if (!s) return [];
    // 有空白 → 用空白分（轉檔出來的歌詞，"_" 代表這個音沒有字）；沒有空白 → 一個字對一個音
    s = s.replace(/[，。、！？；：「」]/g, "").trim();
    if (/\s/.test(s)) return s.split(/\s+/).map((w) => (w === "_" ? "" : w));
    return [...s].map((c) => (c === "_" ? "" : c));
  }

  // 8 音鼓：1~7 中音 + 高音 1（代號 H）；其他音敲不到 → null
  function drumKey(n) {
    if (!n.deg || n.acc) return null;
    if (n.oct === 0) return String(n.deg);
    if (n.oct === 1 && n.deg === 1) return "H";
    return null;
  }
  function midi(n) {
    return n.deg ? 60 + SCALE[n.deg] + 12 * n.oct + n.acc : null;
  }
  function label(n) {
    const a = n.acc > 0 ? "升" : n.acc < 0 ? "降" : "";
    const o = n.oct > 0 ? "高音" : n.oct < 0 ? "低音" : "";
    return o + a + n.deg;
  }

  const HAND = (k) => (k === "1" || k === "3" || k === "5" || k === "7" ? "L" : "R");

  // 排版成 HTML。每個要敲的音帶 data-ev（事件編號），播放時用來高亮。
  function render(parsed, ev, opts = {}) {
    const html = [];
    parsed.lines.forEach((line) => {
      html.push('<div class="jp-line">');
      line.bars.forEach((bar) => {
        html.push('<div class="jp-bar">');
        bar.notes.forEach((n) => {
          if (n.dash) {
            for (let k = 0; k < n.n; k++) html.push('<span class="jp-dash"><span class="jp-d">–</span><span class="jp-ly"></span></span>');
            return;
          }
          const e = ev[n.ev];
          const key = drumKey(n);
          const cls = ["jp-n"];
          if (!n.deg) cls.push("rest");
          else if (!key) cls.push("off");
          else if (opts.hands) cls.push(HAND(key) === "L" ? "hl" : "hr");
          if (n.u) cls.push("u" + n.u);
          if (n.tie) cls.push("tie");
          const above = n.oct > 0 ? '<i class="dots up">' + "•".repeat(n.oct) + "</i>" : "";
          const below = n.oct < 0 ? '<i class="dots dn">' + "•".repeat(-n.oct) + "</i>" : "";
          const acc = n.acc ? `<sup class="acc">${n.acc > 0 ? "#" : "b"}</sup>` : "";
          const ly = !n.tie && e && e.lyric ? e.lyric : "";
          const sol = opts.solfa && n.deg && !n.tie ? `<span class="jp-sol">${SOLFA[n.deg]}</span>` : "";
          html.push(
            `<span class="${cls.join(" ")}" data-ev="${n.ev}" title="${n.deg ? label(n) + (key ? "" : "（鼓上沒有這個音）") : "休止"}">` +
              `<span class="jp-d">${acc}${above}${n.deg}${below}</span>${n.dot ? '<span class="jp-dot">•</span>' : ""}` +
              `${sol}<span class="jp-ly">${ly}</span></span>`
          );
        });
        html.push(`<span class="jp-bl ${bar.end === "end" ? "end" : ""}"></span></div>`);
      });
      html.push("</div>");
    });
    return html.join("");
  }

  // 把（拍數）切成簡譜寫得出來的長度，必要時用連結線接起來
  const UNITS = [
    [1, ""], [0.5, "_"], [0.25, "="], [0.75, "_."], [1.5, "."],
  ];
  function noteToken(deg, oct, acc, dur, tie) {
    const out = [];
    let rest = Math.round(dur * 8) / 8;
    if (rest <= 0) rest = 0.125;
    const head = (acc > 0 ? "#" : acc < 0 ? "b" : "") + deg + (oct > 0 ? "'".repeat(oct) : ",".repeat(-oct));
    let first = true;
    while (rest > 0.001) {
      let tok;
      if (deg !== 0 && rest >= 1 && Number.isInteger(rest) && rest <= 12) {
        tok = head + " " + "- ".repeat(rest - 1).trim();
        rest = 0;
      } else if (rest >= 1.5 && rest < 2) { tok = head + "."; rest -= 1.5; }
      else if (rest >= 1) { tok = head; rest -= 1; }
      else if (rest >= 0.75) { tok = head + "_."; rest -= 0.75; }
      else if (rest >= 0.5) { tok = head + "_"; rest -= 0.5; }
      else if (rest >= 0.375) { tok = head + "=."; rest -= 0.375; }
      else { tok = head + "="; rest -= Math.min(rest, 0.25); }
      if ((!first || tie) && deg !== 0) tok = "~" + tok;
      out.push(tok.trim());
      first = false;
    }
    return out.join(" ");
  }

  window.JP = { parse, events, render, drumKey, midi, label, HAND, SOLFA, SCALE, noteToken, splitLyrics };
})();
