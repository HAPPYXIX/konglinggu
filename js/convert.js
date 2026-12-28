// 五線譜檔（MusicXML / MXL / MIDI）→ 簡譜文字。
// 流程：讀檔 → 每個聲部的音符（起點、長度以四分音符為單位）→ 抽出主旋律（同時響的音取最高音）
//       → 依調號算出簡譜數字 → 自動挑最多音落在 8 音鼓上的八度 → 切小節、寫成簡譜文字。
(function () {
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const PC_NAME = ["C", "#C", "D", "bE", "E", "F", "#F", "G", "bA", "A", "bB", "B"];
  // 半音數 → [簡譜數字, 升降]（大調常見寫法：#1 #2 #4 #5 b7）
  const PC_DEG = [[1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0], [7, -1], [7, 0]];

  // ---------------- 讀檔 ----------------
  async function readFile(file) {
    const name = file.name.toLowerCase();
    const buf = await file.arrayBuffer();
    const head = new Uint8Array(buf.slice(0, 4));
    const sig = String.fromCharCode(...head);
    if (sig === "MThd") return parseMidi(buf, file.name);
    if (head[0] === 0x50 && head[1] === 0x4b) {
      const xml = await unzipMusicXml(buf);
      return parseMusicXml(xml, file.name);
    }
    const text = new TextDecoder("utf-8").decode(buf);
    if (/<score-partwise|<score-timewise/.test(text)) return parseMusicXml(text, file.name);
    if (/\.(pdf|png|jpe?g|gif|bmp|webp|heic)$/.test(name))
      throw new Error("這是圖片或 PDF，網站沒辦法直接辨識。請先用免費軟體 Audiveris 或 MuseScore 轉成 MusicXML（步驟見「使用說明」）。");
    throw new Error("看不懂這個檔案。請放 MusicXML（.musicxml / .xml / .mxl）或 MIDI（.mid）檔。");
  }

  // .mxl 是 zip 壓縮檔：找出裡面的樂譜 XML 解壓縮
  async function unzipMusicXml(buf) {
    const dv = new DataView(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("壓縮檔損壞（找不到目錄）。");
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = {};
    const dec = new TextDecoder();
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(buf, p + 46, nlen));
      entries[name] = { method, csize, off };
      p += 46 + nlen + xlen + clen;
    }
    async function read(name) {
      const e = entries[name];
      const lnlen = dv.getUint16(e.off + 26, true);
      const lxlen = dv.getUint16(e.off + 28, true);
      const data = new Uint8Array(buf, e.off + 30 + lnlen + lxlen, e.csize);
      if (e.method === 0) return dec.decode(data);
      if (e.method !== 8) throw new Error("不支援的壓縮方式。");
      const ds = new DecompressionStream("deflate-raw");
      const out = await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer();
      return new TextDecoder("utf-8").decode(out);
    }
    let root = null;
    if (entries["META-INF/container.xml"]) {
      const c = await read("META-INF/container.xml");
      const m = /full-path="([^"]+)"/.exec(c);
      if (m && entries[m[1]]) root = m[1];
    }
    if (!root) root = Object.keys(entries).find((n) => !n.startsWith("META-INF") && /\.(xml|musicxml)$/i.test(n));
    if (!root) throw new Error("壓縮檔裡找不到樂譜。");
    return read(root);
  }

  // ---------------- MusicXML ----------------
  function parseMusicXml(text, fileName) {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("MusicXML 檔案格式有錯，打不開。");
    const root = doc.documentElement;
    if (root.nodeName === "score-timewise") throw new Error("這是 timewise 格式的 MusicXML，請在打譜軟體改存成一般的 MusicXML。");
    const txt = (el, sel) => {
      const x = el && el.querySelector(sel);
      return x ? x.textContent.trim() : "";
    };
    const title = txt(root, "work > work-title") || txt(root, "movement-title") || txt(root, "credit > credit-words") || fileName.replace(/\.[^.]+$/, "");
    const names = {};
    root.querySelectorAll("part-list > score-part").forEach((sp) => (names[sp.getAttribute("id")] = txt(sp, "part-name") || sp.getAttribute("id")));

    const parts = [];
    let measures = null;
    let fifths = null, mode = "major", tempo = null, hasRepeat = false;
    root.querySelectorAll(":scope > part").forEach((part, pi) => {
      let divisions = 1;
      let mStart = 0;
      let beats = 4, beatType = 4;
      const ms = [];
      const notes = [];
      let voice = null;
      part.querySelectorAll(":scope > measure").forEach((meas) => {
        let pos = 0, maxPos = 0, lastStart = 0;
        for (const c of meas.children) {
          const tag = c.nodeName;
          if (tag === "attributes") {
            const d = txt(c, "divisions");
            if (d) divisions = +d;
            const f = txt(c, "key > fifths");
            if (f !== "" && fifths === null) { fifths = +f; mode = txt(c, "key > mode") || "major"; }
            const b = txt(c, "time > beats"), bt = txt(c, "time > beat-type");
            if (b && bt) { beats = +b.split("+").reduce((a, x) => a + +x, 0); beatType = +bt; }
          } else if (tag === "backup") {
            pos -= (+txt(c, "duration") || 0) / divisions;
          } else if (tag === "forward") {
            pos += (+txt(c, "duration") || 0) / divisions;
            maxPos = Math.max(maxPos, pos);
          } else if (tag === "direction" || tag === "sound") {
            const s = tag === "sound" ? c : c.querySelector("sound");
            if (s && s.getAttribute("tempo") && tempo === null) tempo = +s.getAttribute("tempo");
          } else if (tag === "barline") {
            if (c.querySelector("repeat")) hasRepeat = true;
          } else if (tag === "note") {
            if (c.querySelector("grace")) continue;
            const dur = (+txt(c, "duration") || 0) / divisions;
            const isChord = !!c.querySelector("chord");
            const start = isChord ? lastStart : pos;
            if (!isChord) { lastStart = pos; pos += dur; maxPos = Math.max(maxPos, pos); }
            if (c.querySelector("cue")) continue; // 提示音：佔時間但不收
            const v = txt(c, "voice") || "1";
            if (voice === null) voice = v;
            if (v !== voice) continue;
            let midi = null;
            if (!c.querySelector("rest") && !c.querySelector("unpitched")) {
              const step = txt(c, "pitch > step");
              const alter = Math.round(+txt(c, "pitch > alter") || 0);
              const oct = +txt(c, "pitch > octave");
              if (step in STEP) midi = (oct + 1) * 12 + STEP[step] + alter;
            }
            if (midi === null) continue; // 休止符之後依空白補
            const ties = [...c.querySelectorAll(":scope > tie")].map((t) => t.getAttribute("type"));
            const ly = c.querySelector("lyric > text");
            notes.push({
              midi,
              start: mStart + start,
              dur,
              tieStop: ties.includes("stop"),
              lyric: ly ? ly.textContent.trim() : "",
            });
          }
        }
        const nominal = (beats * 4) / beatType;
        const len = maxPos || nominal;
        ms.push({ start: mStart, len, beats, beatType });
        mStart += len;
      });
      if (!measures) measures = ms;
      parts.push({ name: names[part.getAttribute("id")] || `聲部 ${pi + 1}`, notes });
    });
    if (!parts.length || !measures) throw new Error("樂譜裡沒有任何聲部。");
    return finish({ title, parts: parts.filter((p) => p.notes.length), measures, fifths, mode, tempo, hasRepeat, source: "MusicXML" });
  }

  // ---------------- MIDI ----------------
  function parseMidi(buf, fileName) {
    const b = new Uint8Array(buf);
    const dv = new DataView(buf);
    let p = 0;
    const str = (n) => String.fromCharCode(...b.slice(p, p + n));
    if (str(4) !== "MThd") throw new Error("不是 MIDI 檔。");
    const hlen = dv.getUint32(4);
    const ntrk = dv.getUint16(10);
    const ppq = dv.getUint16(12);
    if (ppq & 0x8000) throw new Error("這個 MIDI 用的是 SMPTE 時間格式，暫不支援。");
    p = 8 + hlen;
    let tempo = null, key = null;
    const tsList = [];
    const parts = [];
    let title = "";
    for (let t = 0; t < ntrk && p < b.length; t++) {
      if (str(4) !== "MTrk") break;
      const len = dv.getUint32(p + 4);
      let q = p + 8;
      const end = q + len;
      let tick = 0, status = 0, tname = "";
      const open = {};
      const byCh = {};
      const vlq = () => {
        let v = 0, c;
        do { c = b[q++]; v = (v << 7) | (c & 0x7f); } while (c & 0x80);
        return v;
      };
      while (q < end) {
        tick += vlq();
        let s = b[q];
        if (s & 0x80) { q++; status = s; } else s = status;
        const type = s & 0xf0, ch = s & 0x0f;
        if (s === 0xff) {
          const mt = b[q++];
          const ml = vlq();
          const d = b.slice(q, q + ml);
          q += ml;
          if (mt === 0x51 && tempo === null) tempo = Math.round(60000000 / ((d[0] << 16) | (d[1] << 8) | d[2]));
          else if (mt === 0x58) tsList.push({ q: tick / ppq, beats: d[0], beatType: Math.pow(2, d[1]) });
          else if (mt === 0x59 && !key) key = { sf: (d[0] << 24) >> 24, mi: d[1] };
          else if (mt === 0x03) tname = new TextDecoder().decode(d);
        } else if (s === 0xf0 || s === 0xf7) {
          const size = vlq();
          q += size;
        } else if (type === 0x90 || type === 0x80) {
          const note = b[q++], vel = b[q++];
          const k = ch * 128 + note;
          if (type === 0x90 && vel > 0) {
            (open[k] = open[k] || []).push(tick);
          } else if (open[k] && open[k].length) {
            const st = open[k].shift();
            if (ch !== 9) (byCh[ch] = byCh[ch] || []).push({ midi: note, start: st / ppq, dur: (tick - st) / ppq, lyric: "" });
          }
        } else if (type === 0xc0 || type === 0xd0) q += 1;
        else q += 2;
      }
      for (const ch in byCh) {
        const nm = tname.trim() || `軌 ${t + 1}`;
        parts.push({ name: Object.keys(byCh).length > 1 ? `${nm}（頻道 ${+ch + 1}）` : nm, notes: byCh[ch].sort((a, c) => a.start - c.start) });
      }
      if (t === 0 && tname.trim() && !Object.keys(byCh).length) title = tname.trim();
      p = end;
    }
    if (!parts.length) throw new Error("MIDI 裡沒有旋律音符。");
    // 拍號可以中途改變：依時間順序切小節（同一時間點以最後一個為準）
    tsList.sort((a, c) => a.q - c.q);
    if (!tsList.length || tsList[0].q > 1e-6) tsList.unshift({ q: 0, beats: 4, beatType: 4 });
    const last = Math.max(...parts.flatMap((pt) => pt.notes.map((n) => n.start + n.dur)));
    const measures = [];
    let s = 0, ti = 0;
    while (s < last - 1e-6) {
      while (ti + 1 < tsList.length && tsList[ti + 1].q <= s + 1e-6) ti++;
      const ts = tsList[ti];
      let len = (ts.beats * 4) / ts.beatType;
      const nx = tsList[ti + 1];
      if (nx && nx.q < s + len - 1e-6) len = nx.q - s; // 拍號在小節中間改：這小節到改的地方為止
      measures.push({ start: s, len, beats: ts.beats, beatType: ts.beatType });
      s += len;
    }
    parts.sort((a, c) => c.notes.length - a.notes.length);
    return finish({
      title: title || fileName.replace(/\.[^.]+$/, ""),
      parts, measures,
      fifths: key ? key.sf : null, mode: key && key.mi ? "minor" : "major",
      tempo, hasRepeat: false, source: "MIDI",
    });
  }

  function finish(score) {
    if (!score.parts.length) throw new Error("樂譜裡沒有任何音符。");
    return score;
  }

  // ---------------- 主旋律 ----------------
  // 同一時間有好幾個音（和弦）→ 取最高音；音重疊 → 前一個音截到下一個音開始；連結線的音併起來
  function melody(notes, grid) {
    const q = (x) => Math.round(x / grid) * grid;
    const byStart = new Map();
    for (const n of notes) {
      const s = q(n.start);
      const e = Math.max(s + grid, q(n.start + n.dur));
      const cur = byStart.get(s);
      if (!cur || n.midi > cur.midi) byStart.set(s, { ...n, start: s, end: e });
    }
    const list = [...byStart.values()].sort((a, b) => a.start - b.start);
    const out = [];
    for (const n of list) {
      const prev = out[out.length - 1];
      if (prev && prev.end > n.start) prev.end = n.start;
      if (prev && n.tieStop && prev.midi === n.midi && Math.abs(prev.end - n.start) < 1e-6) { prev.end = n.end; continue; }
      out.push(n);
    }
    return out.filter((n) => n.end - n.start > 1e-6);
  }

  // ---------------- 調性 ----------------
  const tonicFromFifths = (f) => (((f * 7) % 12) + 12) % 12; // 小調也用關係大調的主音當 1（簡譜慣例）

  function guessTonic(mel) {
    // 沒有調號（MIDI 常見）：找讓最多音落在大調音階上的主音
    const MAJOR = [0, 2, 4, 5, 7, 9, 11];
    let best = 0, bs = -1;
    for (let t = 0; t < 12; t++) {
      let s = 0;
      for (const n of mel) if (MAJOR.includes((((n.midi - t) % 12) + 12) % 12)) s += n.end - n.start;
      if (n0(mel) && (((mel[mel.length - 1].midi - t) % 12) + 12) % 12 === 0) s += 0.5; // 結尾音是主音加分
      if (s > bs) { bs = s; best = t; }
    }
    return best;
  }
  const n0 = (a) => a.length > 0;

  function degreeOf(midi, tonic, octShift) {
    const semis = midi - (60 + tonic + 12 * octShift);
    const oct = Math.floor(semis / 12);
    const [deg, acc] = PC_DEG[semis - 12 * oct];
    return { deg, acc, oct };
  }
  const playable = (d) => !d.acc && (d.oct === 0 || (d.oct === 1 && d.deg === 1));

  function bestOctave(mel, tonic) {
    let best = 0, bs = -1, bd = 1e9;
    for (let o = -4; o <= 4; o++) {
      let s = 0, dist = 0;
      for (const n of mel) {
        const d = degreeOf(n.midi, tonic, o);
        if (playable(d)) s++;
        dist += Math.abs(d.oct);
      }
      if (s > bs || (s === bs && dist < bd)) { bs = s; best = o; bd = dist; }
    }
    return { oct: best, ok: bs };
  }

  // 每個主音（共 12 個）各算一次能敲的比例，給「建議移調」用
  function suggestions(mel) {
    const res = [];
    for (let t = 0; t < 12; t++) {
      const { oct, ok } = bestOctave(mel, t);
      res.push({ tonic: t, oct, ok, ratio: mel.length ? ok / mel.length : 0 });
    }
    return res.sort((a, b) => b.ok - a.ok);
  }

  // ---------------- 寫成簡譜 ----------------
  function build(score, opt = {}) {
    const part = score.parts[opt.part || 0];
    const m0 = score.measures[0] || { beats: 4, beatType: 4 };
    const beatQ = 4 / (m0.beatType || 4); // 一拍 = 幾個四分音符
    const grid = beatQ / 4; // 最小到四分之一拍
    const mel = melody(part.notes, grid);
    const keyTonic = score.fifths != null ? tonicFromFifths(score.fifths) : guessTonic(mel);
    const tonic = opt.tonic != null ? opt.tonic : keyTonic;
    const oct = opt.oct != null ? opt.oct : bestOctave(mel, tonic).oct;
    const perLine = opt.perLine || 4;

    const lines = [];
    const bars = [];
    const lyr = [];
    let hasLyric = false;
    const bad = {};
    let ok = 0, total = 0;
    const measures = score.measures.length ? score.measures : [{ start: 0, len: Math.max(...mel.map((n) => n.end)), beats: 4, beatType: 4 }];
    let ni = 0;
    measures.forEach((m, mi) => {
      const mEnd = m.start + m.len;
      const toks = [];
      let cursor = m.start;
      while (ni < mel.length && mel[ni].end <= m.start + 1e-6) ni++;
      for (let k = ni; k < mel.length && mel[k].start < mEnd - 1e-6; k++) {
        const n = mel[k];
        const s = Math.max(n.start, m.start), e = Math.min(n.end, mEnd);
        if (s > cursor + 1e-6) toks.push(JP.noteToken(0, 0, 0, (s - cursor) / beatQ));
        const d = degreeOf(n.midi, tonic, oct);
        const cont = n.start < m.start - 1e-6;
        toks.push(JP.noteToken(d.deg, d.oct, d.acc, (e - s) / beatQ, cont));
        if (!cont) {
          total++;
          if (playable(d)) ok++;
          else { const l = JP.label(d); bad[l] = (bad[l] || 0) + 1; }
          lyr.push(n.lyric ? n.lyric.replace(/\s+/g, "") : "_");
          if (n.lyric) hasLyric = true;
        }
        cursor = e;
      }
      // 小節後面的空白補休止符
      const empty = !toks.length;
      if (mEnd > cursor + 1e-6) toks.push(JP.noteToken(0, 0, 0, (mEnd - cursor) / beatQ));
      bars.push({ text: toks.join(" "), empty });
    });
    // 開頭、結尾整小節都是休止的去掉（以小節為單位，跟每行幾小節無關）
    while (bars.length && bars[0].empty) bars.shift();
    while (bars.length && bars[bars.length - 1].empty) bars.pop();
    for (let i = 0; i < bars.length; i += perLine) lines.push(bars.slice(i, i + perLine).map((b) => b.text).join(" | ") + " |");
    let text = lines.join("\n");
    text = text.replace(/\|\s*$/, "||");

    const bpmQ = score.tempo || 90;
    return {
      text,
      lyrics: hasLyric ? lyr.join(" ") : "",
      time: `${m0.beats}/${m0.beatType}`,
      bpm: Math.round(bpmQ / beatQ),
      tonic, keyTonic, oct,
      keyName: PC_NAME[tonic],
      origKeyName: PC_NAME[keyTonic] + (score.fifths != null && score.mode === "minor" ? "（原譜標小調，用關係大調當 1）" : score.fifths == null ? "（檔案沒寫調號，依音符推測）" : ""),
      ok, total, bad,
      sugg: suggestions(mel),
      mel,
    };
  }

  window.Convert = { readFile, build, PC_NAME, parseMusicXml, parseMidi, melody };
})();
