/* 空靈島・新生物（2026-12-15）
   空島：仙鶴群（三群，在課程島之間飛，靠近會鳴出音階）、雲鯨（大鯨＋小鯨，在雲海下慢慢游，浮上來時發出低沉長音）、
         靈狐（主島草地，三尾白狐，帶你繞一圈、一段一段唱出《小星星》）
   地下洞窟：發光靈芝小徑、靈蝶、石壁古譜、守洞靈龜、蝙蝠群、洞窟金蟾、滴水石合奏（聽泉石）、靈鼠（礦石琴，示範從 1 跑到高音1）
   給畫風 D（淡墨線）：空島生物都在 scene 裡名叫 'life-sky' 的群組；洞窟生物在洞窟群組裡名叫 'life-cave' 的群組
   這個檔案自己不碰 island.js 裡的變數：island.js 在最後呼叫 ISLAND_LIFE.init(api)、每一格呼叫 tick、蓋好洞窟時呼叫 cave(g)（見 合併說明.md）
   關掉：網址加 ?nolife，或 localStorage 'kongling-island-life' 設成 'off'；?low 或低階手機自動減少數量 */
(function () {
  'use strict';
  var L = window.ISLAND_LIFE = { on: false, stats: {} };
  var OFF = false;
  try { OFF = /[?&]nolife\b/.test(location.search) || localStorage.getItem('kongling-island-life') === 'off'; } catch (e) { OFF = false; }
  var A = null, THREE = null, sky = null, cave = null;

  // ---------- 小工具 ----------
  var seed = 20261215;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function rr(a, b) { return a + rnd() * (b - a); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sm(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function angDiff(a, b) { var d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
  var NOTE_MIDI = { '1': 60, '2': 62, '3': 64, '4': 65, '5': 67, '6': 69, '7': 71, 'H': 72 };
  function noteName(k) { return k === 'H' ? '高音1' : k; }
  var SOLFEGE = { '1': 'Do', '2': 'Re', '3': 'Mi', '4': 'Fa', '5': 'Sol', '6': 'La', '7': 'Si', 'H': 'Do' };

  // 把幾個零件合成一個 geometry，每個零件一個顏色（或依頂點位置算顏色），可另外帶 aGlow（發光程度 0～1）
  function mergeParts(parts) {
    var P = [], N = [], Cc = [], G = [], col = new THREE.Color(), v = new THREE.Vector3();
    parts.forEach(function (p) {
      var g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
      if (p.m) g.applyMatrix4(p.m);
      if (!g.attributes.normal) g.computeVertexNormals();
      var pa = g.attributes.position, na = g.attributes.normal, n = pa.count;
      for (var i = 0; i < n; i++) {
        v.set(pa.getX(i), pa.getY(i), pa.getZ(i));
        P.push(v.x, v.y, v.z); N.push(na.getX(i), na.getY(i), na.getZ(i));
        if (typeof p.c === 'function') p.c(v, col, i); else col.set(p.c);
        Cc.push(col.r, col.g, col.b);
        G.push(typeof p.glow === 'function' ? p.glow(v, i) : (p.glow || 0));
      }
      g.dispose();
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    out.setAttribute('aGlow', new THREE.Float32BufferAttribute(G, 1));
    out.computeBoundingSphere();
    return out;
  }
  function M4(x, y, z, rx, ry, rz, sx, sy, sz) {
    var o = new THREE.Object3D(); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0);
    o.scale.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz); o.updateMatrix(); return o.matrix.clone();
  }
  // 頂點顏色材質：emissive 另外加「頂點顏色 × uEm」＋「aGlow × uGlowCol × uGlow」（不加真的燈）
  function vcolMat(opt) {
    opt = opt || {};
    var U = { uEm: { value: opt.em || 0 }, uGlow: { value: opt.glow || 0 }, uGlowCol: { value: new THREE.Color(opt.glowCol || '#7fe7ff') } };
    var m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: opt.rough == null ? 0.8 : opt.rough, metalness: opt.metal || 0, side: opt.side || THREE.FrontSide, flatShading: !!opt.flat });
    m.onBeforeCompile = function (s) {
      s.uniforms.uEm = U.uEm; s.uniforms.uGlow = U.uGlow; s.uniforms.uGlowCol = U.uGlowCol;
      s.vertexShader = 'attribute float aGlow;\nvarying float vGlow;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
      s.fragmentShader = 'uniform float uEm;\nuniform float uGlow;\nuniform vec3 uGlowCol;\nvarying float vGlow;\n' +
        s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor * uEm + uGlowCol * vGlow * uGlow;');
      if (opt.vert) opt.vert(s);
    };
    m.customProgramCacheKey = function () { return 'life-vcol-' + (opt.key || ''); };
    m.userData.U = U; return m;
  }
  // 每個複本一個發光顏色（instanceColor 就是發光；本體顏色固定）：靈芝、金蟾的喉囊等
  function instGlowMat(base, opt) {
    opt = opt || {};
    var m = new THREE.MeshStandardMaterial({ color: new THREE.Color(base), roughness: opt.rough == null ? 0.45 : opt.rough, vertexColors: !!opt.vcol, side: opt.side || THREE.FrontSide });
    m.onBeforeCompile = function (s) {
      // 本體顏色固定（不乘 vColor）；vColor（每個複本的顏色，若有頂點顏色再乘上它）全部拿來發光
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor;');
    };
    m.customProgramCacheKey = function () { return 'life-inst-' + (opt.vcol ? 1 : 0); };
    return m;
  }
  function glowPoints(n, size, opt) {
    opt = opt || {};
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    var m = new THREE.PointsMaterial({ size: size, map: A.glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: opt.fog !== false });
    var p = new THREE.Points(g, m); p.frustumCulled = false; p.userData.noCull = true; return p;
  }
  function instMesh(geo, mat, n) {
    var im = new THREE.InstancedMesh(geo, mat, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.userData.noCull = true; return im;
  }
  function noCull(root) { root.traverse(function (o) { o.userData.noCull = true; }); }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
  }
  function tris(n) { L.stats.tris = (L.stats.tris || 0) + n; }

  // ---------- 聲音：沿用 island.js 的空靈鼓取樣（SND），可以升降八度；沒取樣時用合成聲 ----------
  // kind：undefined＝一般、'short'＝短促（蝙蝠）、'croak'＝往下滑的短音（金蟾）、'deep'＝悶一點的低音（靈龜、雲鯨）
  function tone(k, oct, vol, delay, kind) {
    var S = A.SND; if (!S || !S.ac || S.ac.state !== 'running' || vol < 0.01) return;
    var ac = S.ac, t0 = ac.currentTime + 0.01 + (delay || 0), g = ac.createGain(), mul = Math.pow(2, oct || 0), dur = 2.4;
    g.gain.setValueAtTime(vol, t0);
    if (kind === 'short') { g.gain.setValueAtTime(vol, t0 + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28); dur = 0.32; }
    if (kind === 'croak') { g.gain.setValueAtTime(vol, t0 + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5); dur = 0.55; }
    if (kind === 'deep' || kind === 'croak') { var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'deep' ? 900 : 1400; lp.Q.value = 0.5; g.connect(lp); lp.connect(S.out); }
    else g.connect(S.out);
    var b = S.bufs && S.bufs[k];
    if (b) {
      var src = ac.createBufferSource(); src.buffer = b.buf; src.playbackRate.setValueAtTime(b.rate * mul, t0);
      if (kind === 'croak') src.playbackRate.linearRampToValueAtTime(b.rate * mul * 0.88, t0 + 0.3);
      src.connect(g); src.start(t0, b.off); src.stop(t0 + dur + (oct < 0 ? 3 : 0.5)); return;
    }
    var fq = 440 * Math.pow(2, (NOTE_MIDI[k] + 12 - 69) / 12) * mul;
    [[1, 0.5], [2, 0.16], [3, 0.05]].forEach(function (h) {
      var o = ac.createOscillator(), og = ac.createGain(); o.frequency.setValueAtTime(fq * h[0], t0);
      if (kind === 'croak') o.frequency.linearRampToValueAtTime(fq * h[0] * 0.88, t0 + 0.3);
      og.gain.setValueAtTime(0.0001, t0); og.gain.exponentialRampToValueAtTime(h[1], t0 + 0.01); og.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(dur, 1.8 / h[0]));
      o.connect(og); og.connect(g); o.start(t0); o.stop(t0 + dur + 0.1);
    });
  }
  // 很低、很長的哼聲（雲鯨）：正弦波慢慢漲上來、微微往上滑，再慢慢消失
  function hum(k, oct, vol, delay, len) {
    var S = A.SND; if (!S || !S.ac || S.ac.state !== 'running' || vol < 0.01) return;
    var ac = S.ac, t0 = ac.currentTime + 0.01 + (delay || 0), fq = 440 * Math.pow(2, (NOTE_MIDI[k] + 12 - 69) / 12) * Math.pow(2, oct);
    var g = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; g.connect(lp); lp.connect(S.out);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.9); g.gain.setValueAtTime(vol, t0 + len - 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    [[1, 1, 'sine'], [2, 0.25, 'triangle'], [0.5, 0.35, 'sine']].forEach(function (h) {
      var o = ac.createOscillator(), og = ac.createGain(); o.type = h[2]; og.gain.value = h[1];
      o.frequency.setValueAtTime(fq * h[0] * 0.95, t0); o.frequency.linearRampToValueAtTime(fq * h[0], t0 + 1.0); o.frequency.setValueAtTime(fq * h[0], t0 + len - 1.0); o.frequency.linearRampToValueAtTime(fq * h[0] * 0.97, t0 + len);
      var lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 4.5; lg.gain.value = fq * h[0] * 0.006; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t0); lfo.stop(t0 + len + 0.1);
      o.connect(og); og.connect(g); o.start(t0); o.stop(t0 + len + 0.1);
    });
  }
  function distVol(d, near, far, v) { return v * (1 - sm(near, far, d)); }
  function pdist(x, y, z) { return Math.hypot(A.player.x - x, A.heroY() + 0.9 - y, A.player.z - z); }

  // =================================================================================
  // 空島：仙鶴群
  // =================================================================================
  function buildCranes(root) {
    var S = 1.5, parts = [];
    var black = '#1d1d22', white = '#f3f2ec';
    parts.push({ g: new THREE.SphereGeometry(1, 10, 7), m: M4(0, 0, 0, 0, 0, 0, 0.28, 0.26, 0.62), c: function (v, c) { c.set(v.z < -0.42 ? black : white); } });
    parts.push({ g: new THREE.CylinderGeometry(0.045, 0.07, 0.95, 6), m: M4(0, 0.1, 0.95, Math.PI / 2 - 0.12), c: function (v, c) { c.set(v.z > 0.95 ? black : white); } });
    parts.push({ g: new THREE.SphereGeometry(0.095, 8, 6), m: M4(0, 0.17, 1.45, 0, 0, 0, 1, 0.9, 1.25), c: function (v, c) { c.set(v.y > 0.2 && v.z > 1.42 && v.z < 1.52 ? '#d42a2a' : v.y < 0.15 ? white : black); } });
    parts.push({ g: new THREE.ConeGeometry(0.028, 0.3, 5), m: M4(0, 0.15, 1.68, Math.PI / 2), c: '#bfa77a' });
    parts.push({ g: new THREE.ConeGeometry(0.16, 0.42, 6), m: M4(0, 0.04, -0.72, -Math.PI / 2 - 0.1), c: black });
    [-1, 1].forEach(function (sd) { parts.push({ g: new THREE.CylinderGeometry(0.018, 0.014, 1.05, 4), m: M4(sd * 0.07, -0.12, -0.95, Math.PI / 2 + 0.08), c: '#3a3a40' }); });
    var bodyG = mergeParts(parts); bodyG.scale(S, S, S);
    // 翅膀：從肩膀往外 5 段、前後 2 段；外側的初級飛羽、後緣的次級飛羽是黑色
    var span = 1.85, P = [], Cc = [], wc = new THREE.Color();
    function edge(u) { return { x: u * span, zl: 0.34 + 0.12 * Math.sin(u * Math.PI * 0.9) - 0.3 * u * u, zt: -0.3 + 0.05 * u + 0.25 * u * u * u }; }
    for (var i = 0; i < 6; i++) {
      var u0 = i / 6, u1 = (i + 1) / 6, e0 = edge(u0), e1 = edge(u1);
      for (var j = 0; j < 2; j++) {
        var v0 = j / 2, v1 = (j + 1) / 2;
        var q = [[e0.x, e0.zl + (e0.zt - e0.zl) * v0], [e1.x, e1.zl + (e1.zt - e1.zl) * v0], [e1.x, e1.zl + (e1.zt - e1.zl) * v1], [e0.x, e0.zl + (e0.zt - e0.zl) * v1]];
        var lift = function (x) { return 0.06 * Math.sin(x / span * Math.PI); };
        var blk = u1 > 0.7 || (j === 1 && u0 > 0.15);
        wc.set(blk ? black : white);
        [[0, 1, 2], [0, 2, 3]].forEach(function (t) { t.forEach(function (k) { P.push(q[k][0], lift(q[k][0]), q[k][1]); Cc.push(wc.r, wc.g, wc.b); }); });
      }
    }
    var wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wingG.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    wingG.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3), 1)); wingG.computeVertexNormals(); wingG.scale(S, S, S);
    var mat = vcolMat({ side: THREE.DoubleSide, rough: 0.85, key: 'crane' });
    // 飛行路線（都比島上的樹和山高）：A 繞八座課程島一大圈、B 繞主島（在島上走路也聽得到）、C 繞星雲台
    var ROUTES = [
      { pts: [[-74, 18, 8], [-60, 34, -48], [0, 38, -84], [78, 40, -80], [93, 28, 8], [60, 32, 50], [8, 20, 82], [-38, 28, 112], [-82, 34, 66]], sp: 7.5, n: 6, call: '123' },
      { pts: [[44, 18, 4], [34, 20, -28], [2, 32, -50], [-32, 24, -32], [-48, 18, 2], [-32, 18, 34], [0, 16, 48], [32, 17, 32]], sp: 6, n: 5, call: '356' },
      { pts: [[20, 32, -60], [32, 36, -90], [0, 41, -112], [-32, 36, -90], [-20, 32, -60], [0, 30, -48]], sp: 6.5, n: 5, call: '56H' }
    ];
    var flocks = [], total = 0;
    ROUTES.forEach(function (R, fi) {
      var n = A.low ? Math.max(3, R.n - 2) : R.n;
      var curve = new THREE.CatmullRomCurve3(R.pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }), true, 'centripetal');
      var len = curve.getLength(), mem = [];
      for (var k = 0; k < n; k++) { var row = Math.ceil(k / 2), side = k === 0 ? 0 : (k % 2 ? -1 : 1); mem.push({ side: side * row * 2.6, back: row * 2.4, up: rr(-0.4, 0.4), ph: rr(0, 6.28), glide: rr(0, 10) }); }
      flocks.push({ curve: curve, len: len, u: fi * 0.33, sp: R.sp, mem: mem, base: total, call: R.call, cool: 6 + fi * 4, id: fi });
      total += n;
    });
    var body = instMesh(bodyG, mat, total), wl = instMesh(wingG, mat, total), wr = instMesh(wingG, mat, total);
    root.add(body); root.add(wl); root.add(wr);
    tris(bodyG.attributes.position.count / 3 * total + wingG.attributes.position.count / 3 * total * 2);
    var dmy = new THREE.Object3D(), mb = new THREE.Matrix4(), mw = new THREE.Matrix4(), mt = new THREE.Matrix4(), mrot = new THREE.Matrix4(), mflip = new THREE.Matrix4().makeScale(-1, 1, 1);
    var p0 = new THREE.Vector3(), tan = new THREE.Vector3(), tan2 = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3();
    return {
      mat: mat, n: total,
      tick: function (dt, t) {
        mat.userData.U.uEm.value = 0.06 + 0.3 * A.SKYW.n;
        flocks.forEach(function (F) {
          F.u = (F.u + dt * F.sp / F.len) % 1;
          F.cool -= dt;
          F.curve.getPointAt(F.u, p0); F.curve.getTangentAt(F.u, tan); F.curve.getTangentAt((F.u + 0.01) % 1, tan2);
          var turn = clamp(Math.atan2(tan.x * tan2.z - tan.z * tan2.x, tan.x * tan2.x + tan.z * tan2.z) * 12, -0.6, 0.6);
          side.crossVectors(up, tan).normalize();
          var near = 1e9;
          F.mem.forEach(function (m, k) {
            var i = F.base + k;
            pos.copy(p0).addScaledVector(side, m.side).addScaledVector(tan, -m.back); pos.y += m.up + Math.sin(t * 0.7 + m.ph) * 0.3;
            dmy.position.copy(pos); dmy.lookAt(pos.x + tan.x, pos.y + tan.y, pos.z + tan.z); dmy.rotateZ(-turn); dmy.updateMatrix(); mb.copy(dmy.matrix);
            body.setMatrixAt(i, mb);
            // 拍翅：大部分時間拍，偶爾滑翔（翅膀平伸、微微往上）
            var gl = Math.sin(t * 0.35 + m.glide) > 0.55, fl = gl ? 0.12 + 0.04 * Math.sin(t * 2 + m.ph) : Math.sin(t * 3.6 + m.ph) * 0.55 + 0.1;
            mt.makeTranslation(0.16 * S, 0.06 * S, 0.05 * S); mrot.makeRotationZ(fl); mw.multiplyMatrices(mb, mt).multiply(mrot); wl.setMatrixAt(i, mw);
            mt.makeTranslation(-0.16 * S, 0.06 * S, 0.05 * S); mrot.makeRotationZ(-fl); mw.multiplyMatrices(mb, mt).multiply(mrot).multiply(mflip); wr.setMatrixAt(i, mw);
            near = Math.min(near, pdist(pos.x, pos.y, pos.z));
          });
          // 靠近時鶴鳴：一群一段音階（A：1 2 3、B：3 5 6、C：5 6 高音1）
          if (near < 20 && F.cool <= 0) {
            F.cool = 14;
            var v = distVol(near, 6, 20, 0.7);
            F.call.split('').forEach(function (k, j) { tone(k, 0, v, j * 0.32); tone(k, 1, v * 0.18, j * 0.32 + 0.05, 'short'); });
            A.zoneHint('crane' + F.id, '聽！仙鶴飛過時鳴了三個音：' + F.call.split('').map(noteName).join(' ') + '（' + F.call.split('').map(function (k) { return SOLFEGE[k]; }).join('、') + '）');
          }
        });
        body.instanceMatrix.needsUpdate = true; wl.instanceMatrix.needsUpdate = true; wr.instanceMatrix.needsUpdate = true;
      }
    };
  }

  // =================================================================================
  // 空島：雲鯨（大鯨＋小鯨）：在雲海裡慢慢游一大圈，身體上下擺動，偶爾浮上來噴一口雲霧、唱一個很低很長的音
  // =================================================================================
  function buildWhales(root) {
    var Lh = 13, prof = [[-13, 0.02], [-12.6, 0.42], [-11.5, 0.75], [-9.5, 1.45], [-7, 2.3], [-4, 3.2], [0, 3.85], [4, 4.1], [7.5, 3.9], [10, 3.3], [11.6, 2.5], [12.5, 1.5], [12.9, 0.6], [13, 0.02]];
    var lathe = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[1], p[0]); }), 24);
    lathe.rotateX(Math.PI / 2); lathe.scale(1, 0.82, 1);
    var top = new THREE.Color('#8ea2c2'), belly = new THREE.Color('#eef3fa'), groove = new THREE.Color('#c3cfe0'), cloudW = new THREE.Color('#f7f9ff');
    var parts = [{ g: lathe, c: function (v, c) {
      var k = sm(-1.2, 1.6, v.y); c.copy(belly).lerp(top, k);
      if (v.y < -1.2 && v.z > -2 && v.z < 11 && Math.sin(Math.atan2(v.x, -v.y) * 26) > 0.55) c.lerp(groove, 0.8);
      var cl = Math.sin(v.z * 0.9 + Math.sin(v.x * 1.3) * 2) * Math.sin(v.x * 1.7 + v.z * 0.3); if (v.y > 0.8 && cl > 0.55) c.lerp(cloudW, 0.55);   // 背上淡淡的雲紋
    }, glow: function (v) { var s = Math.abs(v.x) > 2.2 && v.y > -0.6 && v.y < 1.6 && v.z > -6 && v.z < 9 && Math.sin(v.z * 1.6) > 0.82 ? 1 : 0; return s; } }];
    // 尾鰭（水平）：兩片
    var fl = new THREE.Shape(); fl.moveTo(0, -12.2); fl.bezierCurveTo(1.6, -12.6, 3.6, -13.8, 5.2, -15.6); fl.bezierCurveTo(4.2, -15.7, 2.6, -15.2, 0.6, -14.3); fl.lineTo(0, -14.0);
    var flG = new THREE.ShapeGeometry(fl, 6); flG.rotateX(Math.PI / 2);
    parts.push({ g: flG, c: '#8b9fbf' }, { g: flG.clone().scale(-1, 1, 1), c: '#8b9fbf' });
    // 胸鰭（長長的，像座頭鯨）
    var pf = new THREE.Shape(); pf.moveTo(0, 0); pf.bezierCurveTo(1.2, 0.5, 4, -0.8, 7.2, -3.4); pf.bezierCurveTo(6.4, -3.6, 3.5, -2.2, 0.2, -1.6); pf.lineTo(0, 0);
    var pfG = new THREE.ShapeGeometry(pf, 6); pfG.rotateX(Math.PI / 2);
    parts.push({ g: pfG, m: M4(2.9, -1.4, 6.5, 0, 0, -0.45), c: '#e3eaf5' }, { g: pfG.clone().scale(-1, 1, 1), m: M4(-2.9, -1.4, 6.5, 0, 0, 0.45), c: '#e3eaf5' });
    // 背鰭（小小的）
    parts.push({ g: new THREE.ConeGeometry(0.5, 1.2, 5), m: M4(0, 2.9, -5.5, -0.7, 0, 0, 0.5, 1, 1.4), c: '#8ea2c2' });
    var geo = mergeParts(parts); geo.boundingSphere.radius = 20;
    var U = { uT: { value: 0 }, uAmp: { value: 1.1 } };
    function bend(s) {
      s.uniforms.uT = U.uT; s.uniforms.uAmp = U.uAmp;
      s.vertexShader = 'uniform float uT;\nuniform float uAmp;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nfloat bs = clamp((7.0 - transformed.z) / 22.0, 0.0, 1.0);\ntransformed.y += sin(uT - transformed.z * 0.2) * uAmp * bs * bs;');
    }
    var mat = vcolMat({ side: THREE.DoubleSide, rough: 0.9, glowCol: '#bfe9ff', key: 'whale', vert: bend });
    var big = new THREE.Mesh(geo, mat); big.frustumCulled = false; big.rotation.order = 'YXZ'; root.add(big);
    var calf = A.low ? null : new THREE.Mesh(geo, mat); if (calf) { calf.frustumCulled = false; calf.scale.setScalar(0.42); root.add(calf); }
    tris(geo.attributes.position.count / 3 * (calf ? 2 : 1));
    // 噴氣：幾團雲霧，浮上來時從頭頂噴出來
    var puff = [];
    for (var i = 0; i < 6; i++) { var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.glowTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); sp.visible = false; root.add(sp); puff.push(sp); }
    var W = { a: 0.6, rx: 135, rz: 128, sp: 3.6, y: -15, rise: 0, sang: false, cool: 8 }, prev = new THREE.Vector3(), cur = new THREE.Vector3(), q = new THREE.Vector3(), spT = -1;
    function place(m, a, side, back, phase, scale) {
      var x = Math.cos(a) * W.rx, z = Math.sin(a) * W.rz, tx = -Math.sin(a) * W.rx, tz = Math.cos(a) * W.rz, tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
      var sx = tz, sz = -tx; x += sx * side - tx * back; z += sz * side - tz * back;
      return { x: x, z: z, yaw: Math.atan2(tx, tz) };
    }
    return {
      mat: mat,
      tick: function (dt, t) {
        W.a += dt * W.sp / ((W.rx + W.rz) / 2);
        // 浮上來：大約每 50 秒一次，背露出上層雲海
        var cyc = (t % 50) / 50, rise = Math.pow(Math.max(0, Math.sin(cyc * Math.PI * 2 - 0.3)), 6);
        U.uT.value = t * 0.9; mat.userData.U.uGlow.value = 0.25 + 0.9 * A.SKYW.n + 0.6 * rise; mat.userData.U.uEm.value = 0.04 + 0.12 * A.SKYW.n;
        var P1 = place(big, W.a, 0, 0); big.position.set(P1.x, W.y + rise * 6.5 + Math.sin(t * 0.3) * 0.6, P1.z); big.rotation.set(-0.08 * Math.cos(cyc * Math.PI * 2 - 0.3) * (rise > 0.05 ? 1 : 0.3), P1.yaw, 0);
        if (calf) { var P2 = place(calf, W.a, 7.5, 5.5); calf.position.set(P2.x, W.y + 1.5 + rise * 5.5 + Math.sin(t * 0.45 + 1) * 0.8, P2.z); calf.rotation.set(0, P2.yaw + 0.05, 0); }
        // 噴氣
        if (rise > 0.6 && spT < 0 && W.cool <= 0) spT = 0;
        if (spT >= 0) {
          spT += dt;
          q.set(0, 3.4, 8.5).applyEuler(big.rotation).add(big.position);
          puff.forEach(function (s, j) {
            var u = spT - j * 0.12; if (u < 0 || u > 2.4) { s.visible = false; return; }
            s.visible = true; s.position.set(q.x + Math.sin(j * 2.1) * u * 0.8, q.y + u * 4.2, q.z + Math.cos(j * 1.7) * u * 0.8);
            var sc = 2 + u * 3.5; s.scale.set(sc, sc, 1); s.material.opacity = 0.55 * (1 - u / 2.4);
          });
          if (spT > 3) { spT = -1; W.cool = 30; }
        }
        W.cool -= dt;
        // 唱歌：浮到最高的時候唱一次（離越遠越小聲；飛過去會聽得很清楚）
        var d = pdist(big.position.x, big.position.y, big.position.z);
        if (rise > 0.85 && !W.sang && d < 190) {
          W.sang = true; var v = distVol(d, 40, 190, 0.75);
          hum('1', -2, v * 0.55, 0, 5.5); tone('1', -2, v, 0, 'deep'); tone('5', -2, v * 0.7, 2.2, 'deep');
          if (calf) { hum('5', -1, v * 0.25, 2.6, 3.2); }
          A.zoneHint('whale', '聽！雲海下面的雲鯨浮上來唱了一個很低、很長的音。身體越大、震動越慢，聲音就越低（跟空靈鼓的大舌片一樣）');
        }
        if (rise < 0.2) W.sang = false;
      }
    };
  }

  // =================================================================================
  // 空島：靈狐（三尾白狐，尾巴尖發金光）：在主島草地上等你。走近時牠唱一小段，然後跑到下一個地方等你；
  // 跟著牠走完一圈，四段連起來就是《小星星》：1 1 5 5 6 6 5，4 4 3 3 2 2 1
  // =================================================================================
  function buildFox(root) {
    var WP = [[16, 38], [-14, 30], [-28, 8], [-13, -6], [16, -2], [40, 6]];
    var SONG = [['1', '1', '5', '5'], ['6', '6', '5'], ['4', '4', '3', '3'], ['2', '2', '1']];
    var white = '#f5f3ee', shade = '#dcd8e4', inner = '#f2b9c6', dark = '#23222a';
    var bodyG = mergeParts([
      { g: new THREE.SphereGeometry(0.3, 12, 8), m: M4(0, 0.55, 0, 0, 0, 0, 0.8, 0.78, 1.45), c: function (v, c) { c.set(v.y < 0.45 ? white : shade); } },
      { g: new THREE.SphereGeometry(0.22, 10, 7), m: M4(0, 0.66, 0.36, -0.4, 0, 0, 1, 1.1, 1), c: white },
      { g: new THREE.SphereGeometry(0.17, 10, 7), m: M4(0, 0.86, 0.55, 0, 0, 0, 1.05, 0.95, 1.05), c: function (v, c) { c.set(v.y < 0.8 ? white : shade); } },
      { g: new THREE.ConeGeometry(0.085, 0.24, 7), m: M4(0, 0.82, 0.76, Math.PI / 2), c: white },
      { g: new THREE.SphereGeometry(0.025, 5, 4), m: M4(0, 0.82, 0.88), c: dark },
      { g: new THREE.ConeGeometry(0.075, 0.22, 4), m: M4(0.09, 1.04, 0.5, -0.15, 0, -0.25), c: function (v, c) { c.set(v.y > 1.1 ? '#c9a24a' : white); } },
      { g: new THREE.ConeGeometry(0.075, 0.22, 4), m: M4(-0.09, 1.04, 0.5, -0.15, 0, 0.25), c: function (v, c) { c.set(v.y > 1.1 ? '#c9a24a' : white); } },
      { g: new THREE.ConeGeometry(0.045, 0.14, 4), m: M4(0.09, 1.02, 0.53, -0.15, 0, -0.25), c: inner },
      { g: new THREE.ConeGeometry(0.045, 0.14, 4), m: M4(-0.09, 1.02, 0.53, -0.15, 0, 0.25), c: inner },
      { g: new THREE.SphereGeometry(0.028, 6, 4), m: M4(0.07, 0.9, 0.68, 0, 0, 0, 1, 0.6, 1), c: dark, glow: 0.4 },
      { g: new THREE.SphereGeometry(0.028, 6, 4), m: M4(-0.07, 0.9, 0.68, 0, 0, 0, 1, 0.6, 1), c: dark, glow: 0.4 },
      { g: new THREE.CircleGeometry(0.03, 6), m: M4(0, 1.0, 0.715, -0.3), c: '#e5534b', glow: 1 }   // 額頭的小紅印
    ]);
    var legG = mergeParts([{ g: new THREE.CylinderGeometry(0.045, 0.035, 0.42, 6), m: M4(0, -0.21, 0), c: white }, { g: new THREE.SphereGeometry(0.05, 6, 4), m: M4(0, -0.42, 0.02, 0, 0, 0, 1, 0.6, 1.3), c: '#3a3640' }]);
    // 尾巴：根部細、中間蓬、尾尖發光
    var tailG = new THREE.SphereGeometry(1, 10, 8); tailG.translate(0, 0, 1); tailG.scale(0.13, 0.13, 0.48);
    (function (p) { for (var i = 0; i < p.count; i++) { var z = p.getZ(i), k = Math.sin(clamp(z / 0.96, 0, 1) * Math.PI * 0.85 + 0.25); p.setX(i, p.getX(i) * k * 1.4); p.setY(i, p.getY(i) * k * 1.4 + z * z * 0.25); } })(tailG.attributes.position);
    tailG.computeVertexNormals();
    tailG = mergeParts([{ g: tailG, c: function (v, c) { c.set(v.z > 0.75 ? '#fff6d8' : white); }, glow: function (v) { return v.z > 0.72 ? 1 : 0; } }]);
    var mat = vcolMat({ rough: 0.75, em: 0.05, glow: 0.5, glowCol: '#ffd77a', key: 'fox' });
    var F = new THREE.Group(); F.rotation.order = 'YXZ'; root.add(F);
    var body = new THREE.Mesh(bodyG, mat); F.add(body);
    var legs = [[0.12, 0.42, 0.22], [-0.12, 0.42, 0.22], [0.12, 0.42, -0.26], [-0.12, 0.42, -0.26]].map(function (l) { var m = new THREE.Mesh(legG, mat); m.position.set(l[0], l[1], l[2]); F.add(m); return m; });
    var tails = [-0.45, 0, 0.45].map(function (sp) { var m = new THREE.Mesh(tailG, mat); m.position.set(0, 0.6, -0.36); m.rotation.order = 'YXZ'; m.userData.sp = sp; F.add(m); return m; });
    var tip = glowPoints(3, 0.9); root.add(tip);
    tris(bodyG.attributes.position.count / 3 + legG.attributes.position.count / 3 * 4 + tailG.attributes.position.count / 3 * 3);
    F.scale.setScalar(1.25);
    function gy(x, z) { return A.heightAt(x, z); }
    var S = { i: 0, st: 'wait', x: WP[0][0], z: WP[0][1], fx: 0, fz: 0, tx: 0, tz: 0, t: 0, yaw: Math.PI * 0.8, cool: 0, sung: 0, idle: 0 }, v = new THREE.Vector3();
    function sing(notes, vol) { notes.forEach(function (k, j) { tone(k, 0, vol, j * 0.36); tone(k, 1, vol * 0.12, j * 0.36 + 0.03, 'short'); }); }
    return {
      mat: mat,
      tick: function (dt, t) {
        mat.userData.U.uGlow.value = 0.45 + 0.9 * A.SKYW.n + 0.15 * Math.sin(t * 2); mat.userData.U.uEm.value = 0.04 + 0.12 * A.SKYW.n;
        var dx = A.player.x - S.x, dz = A.player.z - S.z, d = Math.hypot(dx, dz), low = A.heroY() < gy(S.x, S.z) + 4;
        S.cool -= dt;
        if (d < 16 && low) A.zoneHint('foxSee', '草地上有一隻三條尾巴的白色靈狐在等你。走過去看看');
        if (S.st === 'wait') {
          // 看著你、尾巴慢慢搖；你走近（4.5 公尺內）就唱下一段，然後跑走
          if (d < 12) S.yaw += angDiff(Math.atan2(dx, dz), S.yaw) * Math.min(1, dt * 2);
          if (d < 4.5 && low && S.cool <= 0) {
            var part = S.i % SONG.length; sing(SONG[part], 0.55);
            S.sung = part + 1;
            if (part === SONG.length - 1) {
              '11556654433221'.split('').forEach(function (k, j) { tone(k, 0, 0.45, 1.8 + j * 0.36 + (j >= 7 ? 0.36 : 0) + (j === 6 || j === 13 ? 0.1 : 0)); });   // 停一下，再把整首唱一次
              A.toast('你跟著靈狐走完一圈！牠四段連起來唱的是《小星星》：1 1 5 5 6 6 5，4 4 3 3 2 2 1');
            } else A.zoneHint('foxSong', '靈狐唱了一小段就跑走了。追上去，牠會接著唱下一段；四段連起來是一首你聽過的歌');
            S.st = 'go'; S.t = -0.9; S.fx = S.x; S.fz = S.z;
            var nx = WP[(S.i + 1) % WP.length]; S.tx = nx[0]; S.tz = nx[1];
          }
        } else {
          // 跑到下一個點：一跳一跳的，後面留下金色光點
          S.t += dt; if (S.t < 0) { S.yaw += angDiff(Math.atan2(S.tx - S.x, S.tz - S.z), S.yaw) * Math.min(1, dt * 6); }
          else {
            var L = Math.hypot(S.tx - S.fx, S.tz - S.fz), u = Math.min(1, S.t * 8.5 / L);
            S.x = S.fx + (S.tx - S.fx) * u; S.z = S.fz + (S.tz - S.fz) * u; S.yaw = Math.atan2(S.tx - S.fx, S.tz - S.fz);
            if (Math.random() < dt * 8) A.spawnTrail(S.x, gy(S.x, S.z) + 0.5, S.z, 'roll');
            if (u >= 1) { S.st = 'wait'; S.i = (S.i + 1) % WP.length; S.cool = 1.5; if (S.i === 0) S.cool = 30; }
          }
        }
        var running = S.st === 'go' && S.t >= 0, y = gy(S.x, S.z);
        F.position.set(S.x, y + (running ? Math.abs(Math.sin(t * 11)) * 0.25 : 0), S.z);
        F.rotation.set(running ? Math.sin(t * 11) * 0.08 : 0, S.yaw, 0);
        legs.forEach(function (l, j) { l.rotation.x = running ? Math.sin(t * 11 + (j % 2 ? Math.PI : 0) + (j > 1 ? Math.PI / 2 : 0)) * 0.8 : (S.st === 'wait' && j > 1 ? -0.9 : 0); l.position.y = S.st === 'wait' && j > 1 ? 0.3 : 0.42; });
        body.rotation.x = S.st === 'wait' ? -0.25 : 0; body.position.y = S.st === 'wait' ? -0.1 : 0;   // 等人時坐下來
        tails.forEach(function (m, j) {
          m.rotation.set(running ? -0.15 : -0.5 + 0.1 * Math.sin(t * 1.2 + j), Math.PI + m.userData.sp * (running ? 0.5 : 1) + Math.sin(t * (running ? 6 : 1.4) + j * 1.3) * 0.18, 0);
          v.set(0, 0.25, 0.95).applyMatrix4(m.matrixWorld); tip.geometry.attributes.position.setXYZ(j, v.x, v.y, v.z);
          var g = 0.6 + 0.4 * A.SKYW.n; tip.geometry.attributes.color.setXYZ(j, 1.0 * g, 0.84 * g, 0.48 * g);
        });
        F.updateMatrixWorld(true);
        tip.geometry.attributes.position.needsUpdate = tip.geometry.attributes.color.needsUpdate = true;
      }
    };
  }

  // =================================================================================
  // 地下洞窟
  // =================================================================================
  function buildCaveLife(g0) {
    var K = A.CAVE, root = new THREE.Group(); root.name = 'life-cave'; g0.add(root);
    var fy = function (x, z) { return A.caveFloor(x, z); };
    var parts = {};
    function solid(x, z, r, top, o) { var s = { x: K.x + x, z: K.z + z, r: r, top: top, zone: 'cave' }; for (var k in o) s[k] = o[k]; A.SOLIDS.push(s); return s; }
    function local() { return [A.player.x - K.x, A.player.z - K.z]; }
    var plane = new THREE.PlaneGeometry(1, 1); plane.rotateX(-Math.PI / 2);
    var poolMat = new THREE.MeshBasicMaterial({ map: A.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    var col = new THREE.Color(), dmy = new THREE.Object3D(); dmy.rotation.order = 'YXZ';

    // ---------------- 1. 發光靈芝小徑：從出生點往西北，一路通到守洞靈龜；碰一下亮起來、響一聲，亮著的靈芝把路照亮 ----------------
    (function lingzhi() {
      var PTS = [[10, -9], [5.5, -12], [0.5, -13.5], [-4.5, -13.2], [-9, -12.4], [-13, -13.2], [-16, -14.6], [-18.4, -16.6]];
      var KEYS = '12356531'.split('');
      // 菌蓋：扇形、中間微微鼓起，頂點顏色畫一圈一圈的環紋，邊緣比較淺
      var P = [], Cc = [], segs = 12, rings = 4, a0 = -1.9, a1 = 1.9;
      function capV(r, a) { return [Math.cos(a) * r * 0.5, 0.07 * (1 - r * r), Math.sin(a) * r * 0.5 * 0.85 + 0.22]; }
      function capC(r) { var b = r > 0.9 ? 1.0 : (Math.sin(r * 14) > 0.2 ? 0.75 : 0.45); return [b, b * 0.92, b * 0.85]; }
      for (var i = 0; i < rings; i++) for (var j = 0; j < segs; j++) {
        var r0 = i / rings, r1 = (i + 1) / rings, b0 = a0 + (a1 - a0) * j / segs, b1 = a0 + (a1 - a0) * (j + 1) / segs;
        var q = [[r0, b0], [r1, b0], [r1, b1], [r0, b1]];
        [[0, 2, 1], [0, 3, 2]].forEach(function (t) { t.forEach(function (k) { var v = capV(q[k][0], q[k][1]); P.push(v[0], v[1], v[2]); var c = capC(q[k][0]); Cc.push(c[0], c[1], c[2]); }); });
      }
      var capG = new THREE.BufferGeometry(); capG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); capG.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); capG.computeVertexNormals();
      var stumpG = new THREE.CylinderGeometry(0.26, 0.42, 0.8, 7); stumpG.translate(0, 0.4, 0);
      (function (p) { for (var i = 0; i < p.count; i++) { var y = p.getY(i); if (y > 0.7) p.setY(i, y + Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 3 + 1) * 0.1 * Math.min(1, Math.hypot(p.getX(i), p.getZ(i)) / 0.26)); } })(stumpG.attributes.position); stumpG.computeVertexNormals();
      var stumpM = new THREE.MeshStandardMaterial({ color: '#4d3b30', emissive: '#120c0a', roughness: 0.95, flatShading: true });
      var capM = instGlowMat('#5a2418', { vcol: true, rough: 0.35, side: THREE.DoubleSide });
      var nCap = PTS.length * 3, stumps = instMesh(stumpG, stumpM, PTS.length), caps = instMesh(capG, capM, nCap), pools = instMesh(plane, poolMat, PTS.length), halo = glowPoints(PTS.length, 2.4);
      var list = [];
      PTS.forEach(function (p, k) {
        var y = fy(p[0], p[1]), h = 0.75 + (k % 3) * 0.18, ry = k * 1.7;
        dmy.position.set(p[0], y - 0.05, p[1]); dmy.rotation.set(0, ry, 0); dmy.scale.set(1, h / 0.8, 1); dmy.updateMatrix(); stumps.setMatrixAt(k, dmy.matrix);
        var cs = [];
        [[0, h + 0.02, 0, 0, 1.25, 0.02], [0.22, h * 0.55, 0, 0, 0.8, 0.12], [-0.25, h * 0.32, 1, Math.PI, 0.65, -0.1]].forEach(function (c, j) {
          // 菌蓋從樹樁邊長出來，朝外
          var a = ry + (j === 0 ? 0.6 : j === 1 ? 0 : Math.PI * 0.9), rad = j === 0 ? 0.05 : 0.33;
          dmy.position.set(p[0] + Math.sin(a) * rad, y + c[1], p[1] + Math.cos(a) * rad); dmy.rotation.set(c[5], a, 0); dmy.scale.setScalar(c[4]); dmy.updateMatrix(); caps.setMatrixAt(k * 3 + j, dmy.matrix);
          cs.push(k * 3 + j);
        });
        dmy.position.set(p[0], y + 0.06, p[1]); dmy.rotation.set(0, 0, 0); dmy.scale.set(3.4, 1, 3.4); dmy.updateMatrix(); pools.setMatrixAt(k, dmy.matrix);
        halo.geometry.attributes.position.setXYZ(k, p[0], y + h + 0.25, p[1]);
        solid(p[0], p[1], 0.42, y + h, { noStand: true });
        list.push({ x: p[0], z: p[1], y: y, h: h, k: KEYS[k], lit: 0, hit: 0, caps: cs, col: new THREE.Color(A.NOTE_COLORS[KEYS[k]]), near: false });
      });
      list.forEach(function (it) { it.caps.forEach(function (ci) { caps.setColorAt(ci, col.copy(it.col).multiplyScalar(0.1)); }); pools.setColorAt(list.indexOf(it), col.setScalar(0)); });
      root.add(stumps); root.add(caps); root.add(pools); root.add(halo);
      stumps.userData.noInk = caps.userData.noInk = true;   // 淡墨線：發光靈芝不描
      tris(stumpG.index.count / 3 * PTS.length + capG.attributes.position.count / 3 * nCap + 2 * PTS.length);
      var allT = 0;
      parts.lingzhi = {
        list: list,
        tick: function (dt, t) {
          var pl = local(), walk = A.walking(), hy = A.heroY(), nLit = 0;
          list.forEach(function (it, k) {
            var d = Math.hypot(pl[0] - it.x, pl[1] - it.z);
            if (d < 1.35 && !it.near && hy < it.y + it.h + 1.6) {
              it.near = true; it.hit = 1;
              if (it.lit < 0.5) {
                tone(it.k, 0, 0.7); tone(it.k, 0, 0.22, 0.45, 'deep');
                for (var q = 0; q < 4; q++) A.spawnTrail(K.x + it.x + rr(-0.3, 0.3), it.y + it.h + q * 0.25, K.z + it.z + rr(-0.3, 0.3), 'roll');
              } else tone(it.k, 0, 0.35);
              it.lit = 1; it.timer = 90;
            }
            if (d > 2.2) it.near = false;
            if (it.timer > 0) { it.timer -= dt; if (it.timer <= 0) it.fade = true; }
            if (it.fade) { it.lit = Math.max(0, it.lit - dt * 0.25); if (!it.lit) it.fade = false; }
            it.hit = Math.max(0, it.hit - dt * 1.5);
            if (it.lit > 0.5) nLit++;
            var e = 0.1 + 0.9 * it.lit * (0.9 + 0.1 * Math.sin(t * 2 + k)) + 1.2 * it.hit;
            it.caps.forEach(function (ci) { caps.setColorAt(ci, col.copy(it.col).multiplyScalar(e)); });
            pools.setColorAt(k, col.copy(it.col).multiplyScalar(0.55 * it.lit + 0.4 * it.hit));
            col.copy(it.col).multiplyScalar(0.12 + 0.55 * it.lit + 0.6 * it.hit); halo.geometry.attributes.color.setXYZ(k, col.r, col.g, col.b);
          });
          caps.instanceColor.needsUpdate = true; pools.instanceColor.needsUpdate = true; halo.geometry.attributes.color.needsUpdate = true;
          if (Math.hypot(pl[0] - 10, pl[1] + 9) < 3) A.zoneHint('lzPath', '發光靈芝：碰一下會亮、會響。從這裡一路往西北點亮，可以照亮去洞窟深處的路');
          if (nLit === list.length && allT <= 0) {
            allT = 100;
            ['1', '3', '5', 'H'].forEach(function (k, j) { tone(k, 0, 0.5, 0.3 + j * 0.16); });
            list.forEach(function (it, j) { it.hit = 1; it.timer = Math.max(it.timer, 60); });
            A.zoneHint('lzAll', '靈芝小徑全部點亮了！這段路唱的是 1 2 3 5 6 5 3 1，只用了五個音。順著光走，守洞靈龜就在盡頭');
          }
          if (allT > 0 && nLit < list.length) allT -= dt;
        }
      };
    })();

    // ---------------- 2. 靈蝶：兩群發光的小蝴蝶，一群在靈芝小徑中段、一群在回音湖上；靠近會散開，過一會兒再聚回來 ----------------
    (function butterflies() {
      var HOMES = [{ x: -5, z: -13.5, y: 1.6, r: 2.6 }, { x: 2, z: 19, y: 1.4, r: 3.6 }];
      var per = A.low ? 6 : 10, n = per * HOMES.length;
      var wtex = canvasTex(64, 64, function (c) {
        var gr = c.createRadialGradient(20, 26, 2, 24, 30, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = gr; c.beginPath(); c.ellipse(30, 22, 27, 18, -0.25, 0, 7); c.fill(); c.beginPath(); c.ellipse(26, 47, 18, 13, 0.35, 0, 7); c.fill();
        c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(2, 32); c.lineTo(50, 14); c.moveTo(2, 34); c.lineTo(38, 52); c.stroke();
      });
      var wg = new THREE.PlaneGeometry(0.36, 0.32); wg.rotateX(-Math.PI / 2); wg.translate(0.18, 0, 0);
      var wm = new THREE.MeshBasicMaterial({ map: wtex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      var WL = instMesh(wg, wm, n), WR = instMesh(wg, wm, n), dots = glowPoints(n, 0.55);
      var COLS = ['#9fe8ff', '#c9a6ff', '#a6ffd8', '#ffe7a6'], bs = [];
      HOMES.forEach(function (H, hi) {
        for (var i = 0; i < per; i++) {
          var c = new THREE.Color(COLS[(i + hi) % 4]);
          WL.setColorAt(bs.length, c); WR.setColorAt(bs.length, c);
          bs.push({ H: H, c: c, ph: rr(0, 6.28), rad: rr(0.6, 1) * H.r, sp: rr(0.25, 0.5) * (i % 2 ? 1 : -1), yy: rr(-0.5, 0.9), pos: new THREE.Vector3(H.x, fy(H.x, H.z) + H.y, H.z), vel: new THREE.Vector3(), sc: 0, yaw: 0 });
        }
      });
      root.add(WL); root.add(WR); root.add(dots); tris(n * 4);
      var tgt = new THREE.Vector3(), mb = new THREE.Matrix4(), mr = new THREE.Matrix4(), mw = new THREE.Matrix4(), mf = new THREE.Matrix4().makeScale(-1, 1, 1), cool = 0;
      parts.butterflies = {
        tick: function (dt, t) {
          var pl = local(), hy = A.heroY(), far = true;
          cool -= dt;
          bs.forEach(function (b, i) {
            var gy = fy(b.H.x, b.H.z);
            var dx = b.pos.x - pl[0], dz = b.pos.z - pl[1], dy = b.pos.y - (hy + 1), d = Math.hypot(dx, dz, dy);
            if (d < 25) far = false;
            if (d < 2.4 && b.sc <= 0) {
              b.sc = rr(2.6, 3.6); var l = Math.max(0.3, Math.hypot(dx, dz)); b.vel.set(dx / l * 4.5, rr(1.8, 3.2), dz / l * 4.5);
              if (cool <= 0) { cool = 4; ['H', '6', '5'].forEach(function (k, j) { tone(k, 1, 0.08, j * 0.07, 'short'); }); A.zoneHint('lingDie', '靈蝶被你嚇到，散開了。站著別動，等一下牠們就會飛回來'); }
            }
            var a = t * b.sp + b.ph;
            tgt.set(b.H.x + Math.cos(a) * b.rad + Math.sin(a * 2.3) * 0.4, gy + b.H.y + b.yy + Math.sin(a * 3.1) * 0.35, b.H.z + Math.sin(a) * b.rad * 0.8);
            if (b.sc > 0) { b.sc -= dt; b.pos.addScaledVector(b.vel, dt); b.vel.multiplyScalar(Math.max(0, 1 - dt * 0.9)); b.vel.y -= dt * 0.6; b.pos.y = Math.max(b.pos.y, gy + 0.5); }
            else { var k2 = Math.min(1, dt * 1.6); var ox = b.pos.x, oz = b.pos.z; b.pos.lerp(tgt, k2); b.vel.set((b.pos.x - ox) / Math.max(dt, 1e-3), 0, (b.pos.z - oz) / Math.max(dt, 1e-3)); }
            if (b.vel.x * b.vel.x + b.vel.z * b.vel.z > 0.01) b.yaw += angDiff(Math.atan2(b.vel.x, b.vel.z), b.yaw) * Math.min(1, dt * 6);
            var f = Math.sin(t * 16 + b.ph * 3) * 0.95 + 0.25;
            dmy.position.copy(b.pos); dmy.rotation.set(0, b.yaw, 0); dmy.scale.setScalar(1); dmy.updateMatrix(); mb.copy(dmy.matrix);
            mr.makeRotationZ(f); mw.multiplyMatrices(mb, mr); WL.setMatrixAt(i, mw);
            mr.makeRotationZ(-f); mw.multiplyMatrices(mb, mr).multiply(mf); WR.setMatrixAt(i, mw);
            dots.geometry.attributes.position.setXYZ(i, b.pos.x, b.pos.y, b.pos.z);
            var gl = 0.55 + 0.25 * Math.sin(t * 3 + b.ph); dots.geometry.attributes.color.setXYZ(i, b.c.r * gl, b.c.g * gl, b.c.b * gl);
          });
          if (far) return;
          WL.instanceMatrix.needsUpdate = WR.instanceMatrix.needsUpdate = true; dots.geometry.attributes.position.needsUpdate = dots.geometry.attributes.color.needsUpdate = true;
        }
      };
    })();

    // ---------------- 3. 石壁古譜：西北牆邊一塊大石壁，刻著 1 到高音1 的音階；走近時一個一個亮起來、唱一遍，提示去礦石琴 ----------------
    (function scoreWall() {
      var an = -2.62, rr0 = 37.2, x = Math.cos(an) * rr0, z = Math.sin(an) * rr0, face = Math.atan2(-x, -z);   // 正面朝洞窟中間（守洞靈龜在牠右前方）
      var y = Math.min(fy(x, z), fy(x + Math.cos(face) * 3, z - Math.sin(face) * 3), fy(x - Math.cos(face) * 3, z + Math.sin(face) * 3));   // 站在小坡上時，取最低的地面，免得浮起來
      var W = 6.4, H = 3.6, D = 0.8;
      var glyphX = [], keys = '1234567H';
      for (var i = 0; i < 8; i++) glyphX.push(-2.55 + i * 0.73);
      var FONT = '"LXGW WenKai","Kaiti TC","KaiTi","STKaiti","BiauKai",serif';
      function u(xx) { return (xx + W / 2) / W * 1024; }
      function v(yy) { return (H / 2 - yy) / H * 576; }
      function carve(c, txt, px, py, size, alpha) { c.font = 'bold ' + size + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(205,198,225,' + (alpha * 0.55) + ')'; c.fillText(txt, px + 2, py + 2); c.fillStyle = 'rgba(38,33,52,' + alpha + ')'; c.fillText(txt, px, py); }
      var mapT = canvasTex(1024, 576, function (c, w, h) {
        c.fillStyle = '#787190'; c.fillRect(0, 0, w, h);
        for (var s = 0; s < 1800; s++) { c.fillStyle = s % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(25,20,40,0.07)'; var r = 2 + rnd() * 16; c.beginPath(); c.ellipse(rnd() * w, rnd() * h, r, r * 0.7, rnd() * 3, 0, 7); c.fill(); }
        c.strokeStyle = 'rgba(38,33,52,0.55)'; c.lineWidth = 7; c.strokeRect(34, 30, w - 68, h - 60); c.strokeStyle = 'rgba(205,198,225,0.25)'; c.lineWidth = 2; c.strokeRect(40, 36, w - 80, h - 72);
        carve(c, '古　譜', w / 2, 92, 66, 0.9);
        keys.split('').forEach(function (k, i) {
          var px = u(glyphX[i]), py = v(0.15);
          c.fillStyle = A.NOTE_COLORS[k]; c.globalAlpha = 0.28; c.beginPath(); c.arc(px, py, 50, 0, 7); c.fill(); c.globalAlpha = 1;   // 褪色的顏料
          c.strokeStyle = 'rgba(38,33,52,0.8)'; c.lineWidth = 5; c.beginPath(); c.arc(px, py, 50, 0, 7); c.stroke();
          carve(c, k === 'H' ? '1' : k, px, py + 4, 62, 0.95);
          if (k === 'H') { c.fillStyle = 'rgba(38,33,52,.95)'; c.beginPath(); c.arc(px, py - 40, 7, 0, 7); c.fill(); }
          carve(c, SOLFEGE[k], px, py + 86, 30, 0.8);
        });
        carve(c, '照此音階　敲響礦石琴', w / 2, 488, 44, 0.85);
      });
      var emT = canvasTex(1024, 576, function (c, w, h) {
        c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.strokeStyle = '#fff';
        keys.split('').forEach(function (k, i) { var px = u(glyphX[i]), py = v(0.15); c.lineWidth = 4; c.beginPath(); c.arc(px, py, 50, 0, 7); c.stroke(); c.font = 'bold 62px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k === 'H' ? '1' : k, px, py + 4); if (k === 'H') { c.beginPath(); c.arc(px, py - 40, 7, 0, 7); c.fill(); } });
        c.font = 'bold 66px ' + FONT; c.fillText('古　譜', w / 2, 92);
      });
      var box = new THREE.BoxGeometry(W, H, D, 16, 9, 2), bp = box.attributes.position;
      for (var i2 = 0; i2 < bp.count; i2++) {
        var bx = bp.getX(i2), by = bp.getY(i2), bz = bp.getZ(i2), front = bz > D / 2 - 0.01 && Math.abs(bx) < W / 2 - 0.01 && Math.abs(by) < H / 2 - 0.01;
        var n = Math.sin(bx * 3.1 + by * 1.7) * 0.5 + Math.sin(bx * 7.3 - by * 4.1) * 0.25 + Math.sin(by * 5.9 + bz * 3) * 0.25;
        if (!front) { bp.setZ(i2, bz + n * 0.12 * Math.sign(bz || 1)); bp.setX(i2, bx + n * 0.08 * Math.sign(bx || 1)); }
        if (by > H / 2 - 0.01) bp.setY(i2, by + 0.25 * Math.sin(bx * 1.9 + 1) + 0.15 * Math.sin(bx * 4.7));
      }
      box.computeVertexNormals();
      var rockM = new THREE.MeshStandardMaterial({ color: '#6d6488', emissive: '#1a1726', roughness: 0.95, flatShading: true });
      var faceM = new THREE.MeshStandardMaterial({ map: mapT, emissiveMap: emT, emissive: new THREE.Color('#8fe3ff'), emissiveIntensity: 0.25, roughness: 0.92 });
      var slab = new THREE.Mesh(box, [rockM, rockM, rockM, rockM, faceM, rockM]);
      var wall = new THREE.Group(); wall.position.set(x, y + H / 2 - 0.25, z); wall.rotation.y = face; wall.add(slab); root.add(wall); wall.userData.inkCat = 'rock'; tris(box.index.count / 3);
      // 底座碎石
      var base = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.0, 0.5, 9), rockM); base.scale.set(1, 1, 0.38); base.position.set(0, -H / 2 + 0.1, 0.1); wall.add(base);
      // 每個音一個光點（貼在字上，演示時一個一個亮）
      var gq = new THREE.PlaneGeometry(1.3, 1.3), gm = new THREE.MeshBasicMaterial({ map: A.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      var gl = instMesh(gq, gm, 8); keys.split('').forEach(function (k, i) { dmy.position.set(glyphX[i], 0.15, D / 2 + 0.03); dmy.rotation.set(0, 0, 0); dmy.scale.setScalar(1); dmy.updateMatrix(); gl.setMatrixAt(i, dmy.matrix); gl.setColorAt(i, col.setScalar(0)); });
      wall.add(gl);
      var pool = instMesh(plane, poolMat, 1); dmy.position.set(x + Math.sin(face) * 2.2, fy(x, z) + 0.07, z + Math.cos(face) * 2.2); dmy.scale.set(8, 1, 5); dmy.rotation.set(0, face, 0); dmy.updateMatrix(); pool.setMatrixAt(0, dmy.matrix); pool.setColorAt(0, col.set('#8fe3ff').multiplyScalar(0.25)); root.add(pool);
      // 擋住角色：一塊轉了方向的長方形
      solid(x, z, 0, y + H, { box: true, hw: W / 2, hd: D / 2 + 0.2, rot: face, noStand: true });
      var demo = -1, cool = 0, armed = true, lv = [0, 0, 0, 0, 0, 0, 0, 0], fx = x + Math.sin(face) * 3, fz = z + Math.cos(face) * 3;
      parts.score = {
        x: x, z: z, face: face,
        tick: function (dt, t) {
          var pl = local(), d = Math.hypot(pl[0] - fx, pl[1] - fz);
          cool -= dt;
          if (d > 7) armed = true;
          if (d < 3.5 && armed && demo < 0 && cool <= 0) {
            demo = 0; cool = 25; armed = false;
            A.zoneHint('score', '石壁古譜：上面刻著 1 到高音1 的音階（Do Re Mi Fa Sol La Si Do）。照著古譜，到南邊的礦石琴從 1 敲到高音1');
          }
          if (demo >= 0) {
            var before = demo; demo += dt;
            for (var i = 0; i < 8; i++) { var at = 0.6 + i * 0.42; if (before < at && demo >= at) { lv[i] = 1; tone(keys[i], 0, 0.55); tone(keys[i], 0, 0.15, 0.4, 'deep'); } }
            if (demo > 0.6 + 8 * 0.42 + 1.5) demo = -1;
          }
          var tot = 0;
          for (var j = 0; j < 8; j++) { lv[j] = Math.max(demo >= 0 ? 0.35 * (lv[j] > 0 ? 1 : 0) : 0, lv[j] - dt * 0.9); tot += lv[j]; gl.setColorAt(j, col.set(A.NOTE_COLORS[keys[j]]).multiplyScalar(lv[j] * 1.2)); }
          gl.instanceColor.needsUpdate = true;
          faceM.emissiveIntensity = 0.22 + 0.06 * Math.sin(t * 1.3) + tot * 0.08;
        }
      };
    })();

    // ---------------- 4. 守洞靈龜：洞窟西北角睡著一隻背著小仙山的大烏龜；走近會醒來打招呼，離開後又睡回去。龜殼可以站上去 ----------------
    (function turtle() {
      var tx = -23.5, tz = -20.5, ty = fy(tx, tz), yaw = Math.atan2(-tx, -tz);   // 頭朝洞窟中間
      // 龜殼上的甲片：用 Voronoi 找邊界，邊界是深色的縫，醒來時縫會發光
      var seeds = [[0, 0]]; for (var i = 0; i < 6; i++) seeds.push([Math.cos(i / 6 * Math.PI * 2) * 0.52, Math.sin(i / 6 * Math.PI * 2) * 0.52]);
      for (i = 0; i < 11; i++) seeds.push([Math.cos(i / 11 * Math.PI * 2 + 0.3) * 0.9, Math.sin(i / 11 * Math.PI * 2 + 0.3) * 0.9]);
      function cell(v) { var nx = v.x / 2.1, nz = v.z / 2.6, d1 = 9, d2 = 9; seeds.forEach(function (s) { var d = Math.hypot(nx - s[0], nz - s[1]); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }); return d2 - d1; }
      var scute = new THREE.Color('#71805c'), seam = new THREE.Color('#2f3a2c'), moss = new THREE.Color('#4f7d4a'), belly = '#b9a97a', skin = '#77806c';
      var P = [];
      P.push({ g: new THREE.SphereGeometry(1, 30, 12, 0, Math.PI * 2, 0, Math.PI / 2), m: M4(0, 0.55, 0, 0, 0, 0, 2.1, 1.2, 2.6),
        c: function (v, c) { var e = cell(v); c.copy(e < 0.05 ? seam : scute); c.offsetHSL(0, 0, (Math.sin(v.x * 5.1) * Math.sin(v.z * 4.3)) * 0.03); if (v.y > 1.45 && Math.sin(v.x * 3.3 + v.z * 2.1) + Math.sin(v.z * 5.7) > 0.4) c.lerp(moss, 0.7); },
        glow: function (v) { return cell(v) < 0.05 ? 1 : 0; } });
      var rim = new THREE.TorusGeometry(1, 0.13, 6, 32); rim.rotateX(Math.PI / 2);
      P.push({ g: rim, m: M4(0, 0.56, 0, 0, 0, 0, 2.1, 1, 2.6), c: '#4e5a43' });
      P.push({ g: new THREE.SphereGeometry(1, 18, 8), m: M4(0, 0.55, 0, 0, 0, 0, 1.85, 0.42, 2.35), c: belly });
      [[1.55, 1.3], [-1.55, 1.3], [1.45, -1.45], [-1.45, -1.45]].forEach(function (l) { P.push({ g: new THREE.CylinderGeometry(0.42, 0.55, 0.75, 9), m: M4(l[0], 0.32, l[1], 0, 0, l[0] > 0 ? -0.25 : 0.25), c: skin }); });
      P.push({ g: new THREE.ConeGeometry(0.22, 0.7, 7), m: M4(0, 0.45, -2.75, -Math.PI / 2), c: skin });
      // 背上的小仙山：一塊尖石、一棵小松樹、一顆發光的靈石
      P.push({ g: new THREE.ConeGeometry(0.55, 1.2, 6), m: M4(-0.15, 2.1, -0.35, 0.08, 0.4, 0.05), c: '#7b7889' });
      P.push({ g: new THREE.ConeGeometry(0.32, 0.7, 6), m: M4(0.45, 1.95, -0.6, -0.1, 0.2, -0.1), c: '#6c6a7c' });
      P.push({ g: new THREE.CylinderGeometry(0.04, 0.06, 0.5, 5), m: M4(0.35, 2.05, 0.15), c: '#4a3a2c' });
      [[0.5, 2.22], [0.38, 2.45], [0.26, 2.65]].forEach(function (p) { P.push({ g: new THREE.ConeGeometry(p[0], 0.32, 7), m: M4(0.35, p[1], 0.15), c: '#3f6e46' }); });
      P.push({ g: new THREE.OctahedronGeometry(0.2, 0), m: M4(-0.55, 1.95, 0.35, 0.3, 0.5, 0, 1, 1.8, 1), c: '#9ff2ff', glow: 1 });
      for (i = 0; i < 7; i++) { var ma = i * 0.9, mr = 0.55 + (i % 3) * 0.3; P.push({ g: new THREE.SphereGeometry(0.22, 6, 4), m: M4(Math.cos(ma) * mr, 1.7 - mr * 0.18, Math.sin(ma) * mr * 0.9 + 0.2, 0, 0, 0, 1, 0.45, 1), c: '#4f8a52' }); }
      var bodyG = mergeParts(P);
      var mat = vcolMat({ rough: 0.85, glowCol: '#7fe7ff', glow: 0.25, key: 'turtle' });
      var T = new THREE.Group(); T.position.set(tx, ty, tz); T.rotation.y = yaw; root.add(T);
      var body = new THREE.Mesh(bodyG, mat); T.add(body); tris(bodyG.attributes.position.count / 3);
      // 頭：脖子＋頭＋白眉毛＋白鬍子；眼睛另外一個物件（睜眼、閉眼）
      var HP = [];
      HP.push({ g: new THREE.CylinderGeometry(0.42, 0.52, 1.4, 10), m: M4(0, 0, 0.55, Math.PI / 2), c: skin });
      HP.push({ g: new THREE.SphereGeometry(0.6, 14, 10), m: M4(0, 0.18, 1.45, 0, 0, 0, 0.85, 0.72, 1.12), c: function (v, c) { c.set(v.y < 0.02 && v.z > 1.7 ? '#a7a982' : skin); } });
      [-1, 1].forEach(function (sd) {
        HP.push({ g: new THREE.ConeGeometry(0.07, 0.55, 5), m: M4(sd * 0.36, 0.5, 1.72, 0, 0, sd * (Math.PI / 2 + 0.35)), c: '#f1efe6' });   // 長長的白眉毛
      });
      HP.push({ g: new THREE.ConeGeometry(0.14, 0.75, 6), m: M4(0, -0.35, 1.75, Math.PI - 0.5), c: '#f1efe6' });   // 白鬍子
      var headG = mergeParts(HP);
      var head = new THREE.Group(); head.position.set(0, 0.72, 1.95); T.add(head);
      var headM = new THREE.Mesh(headG, mat); head.add(headM); tris(headG.attributes.position.count / 3);
      var eyeG = new THREE.SphereGeometry(0.1, 8, 6), eyes = new THREE.Group(); eyes.position.set(0, 0.34, 1.86); head.add(eyes);
      var eyeM = new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.2, emissive: '#000000' });
      [-1, 1].forEach(function (sd) { var e = new THREE.Mesh(eyeG, eyeM); e.position.x = sd * 0.33; eyes.add(e); });
      // Zzz
      var zTex = canvasTex(64, 64, function (c) { c.font = 'bold 50px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(230,240,255,.95)'; c.fillText('Z', 32, 34); });
      var zz = []; for (i = 0; i < 3; i++) { var zs = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false, opacity: 0 })); root.add(zs); zz.push(zs); }
      var pool = instMesh(plane, poolMat, 1); dmy.position.set(tx, ty + 0.06, tz); dmy.scale.set(9, 1, 9); dmy.rotation.set(0, 0, 0); dmy.updateMatrix(); pool.setMatrixAt(0, dmy.matrix); pool.setColorAt(0, col.set('#7fe7ff').multiplyScalar(0.12)); root.add(pool);
      var shellTop = ty + 1.72;
      solid(tx, tz, 2.25, shellTop);
      var LINES = [
        '守洞靈龜慢慢睜開眼：「小修士，你好。我老了，聲音也很低……低音震動得慢，可以傳得很遠。」',
        '守洞靈龜：「旁邊石壁上的古譜，從 1 唱到高音1，你看懂了嗎？」',
        '守洞靈龜：「靈芝小徑都點亮了嗎？一路點過來，就不怕洞裡黑了。」',
        '守洞靈龜：「爬到我背上看看吧，我睡得很熟，不會怪你的。」'
      ];
      var S = { awake: 0, want: 0, line: 0, sleepT: 0, greetCool: 0, wp: new THREE.Vector3() };
      parts.turtle = {
        x: tx, z: tz,
        tick: function (dt, t) {
          var pl = local(), d = Math.hypot(pl[0] - tx, pl[1] - tz), onShell = d < 2.3 && A.heroY() > shellTop - 0.3;
          S.greetCool -= dt;
          if (d < 7.5 && !onShell) { S.want = 1; S.sleepT = 3; } else if ((S.sleepT -= dt) <= 0) S.want = 0;
          var was = S.awake;
          S.awake += (S.want - S.awake) * Math.min(1, dt * (S.want ? 1.4 : 0.6));
          if (d > 7.5) S.met = false;
          if (d < 4.1 && !onShell && !S.met && S.awake >= 0.5 && S.greetCool <= 0) {
            S.greetCool = 20; S.met = true;
            tone('1', -1, 0.6, 0, 'deep'); tone('5', -1, 0.5, 0.7, 'deep'); tone('1', -1, 0.55, 1.4, 'deep');
            while (S.line < LINES.length && !A.zoneHint('turtle' + S.line, LINES[S.line++])) {}
          }
          if (onShell) A.zoneHint('turtleTop', '你站在守洞靈龜的背上了！牠睡得很熟，只是呼吸時背會輕輕起伏');
          // 呼吸、伸頭、睜眼、轉頭看你
          var aw = S.awake;
          body.scale.set(1, 1 + 0.018 * Math.sin(t * (0.8 + aw * 0.6)), 1);
          head.position.z = 1.05 + aw * 1.05; head.position.y = 0.6 + aw * 0.2;
          var look = 0; if (aw > 0.2) { var a = Math.atan2(pl[0] - tx, pl[1] - tz); look = clamp(angDiff(a, yaw), -0.75, 0.75); }
          head.rotation.set(0.28 - aw * 0.42 + (aw > 0.9 ? Math.sin(t * 1.7) * 0.05 : 0), look * aw, 0);
          eyes.scale.set(1, 0.12 + aw * 0.88, 1);
          mat.userData.U.uGlow.value = 0.18 + aw * 0.75 + 0.06 * Math.sin(t * 1.5);
          eyeM.emissive.setRGB(0.05 * aw, 0.12 * aw, 0.14 * aw);
          // Zzz：睡著時從頭上冒出來
          head.getWorldPosition(S.wp); S.wp.x -= K.x; S.wp.z -= K.z;
          zz.forEach(function (s, j) { var u = ((t * 0.35 + j / 3) % 1); s.visible = aw < 0.3 && d < 30; s.position.set(S.wp.x + u * 0.8, S.wp.y + 0.6 + u * 2.2, S.wp.z + u * 0.3); var sc = 0.35 + u * 0.5; s.scale.set(sc, sc, 1); s.material.opacity = (1 - aw / 0.3) * Math.sin(u * Math.PI) * 0.9; });
        }
      };
    })();

    // ---------------- 5. 蝙蝠群：東北邊一根從洞頂垂下來的大石柱，底下倒掛著一群蝙蝠；走近會被吵醒，繞著你飛、發出很高的叫聲，再飛回去 ----------------
    (function bats() {
      var RX = 13, RZ = -16, gy = fy(RX, RZ), hangY = gy + 8.2;
      function domeY(x, z) { var r = Math.hypot(x, z); return 21.5 + 0.35 * Math.sqrt(Math.max(0, (K.R + 2.6) * (K.R + 2.6) - r * r)); }
      // 倒掛的大石柱（幾根錐體合在一起，頂點抖一抖比較像岩石）
      var cones = [[0, 0, 2.2, 1.5, hangY], [2.6, 1.2, 1.0, 0.25, hangY + 3.2], [-2.2, 1.6, 0.9, 0.2, hangY + 4.5], [1.2, -2.4, 1.1, 0.3, hangY + 2.4], [-1.6, -1.8, 0.8, 0.15, hangY + 5.5]];
      var CP = [];
      cones.forEach(function (c, j) {
        var top = domeY(RX + c[0], RZ + c[1]) + 0.5, len = top - c[4], g = new THREE.CylinderGeometry(c[2], c[3], len, 9, 6), p = g.attributes.position;
        for (var i = 0; i < p.count; i++) { var y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.12 * Math.sin(a * 5 + y * 0.7 + j) + 0.06 * Math.sin(a * 11 - y * 1.3); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
        CP.push({ g: g, m: M4(RX + c[0], c[4] + len / 2, RZ + c[1]), c: function (v, cc) { cc.set('#5e5676').lerp(new THREE.Color('#857ca2'), clamp(0.5 + 0.5 * Math.sin(v.y * 0.9 + v.x), 0, 1) * 0.5); } });
      });
      var rockG = mergeParts(CP), rockM = vcolMat({ rough: 0.95, flat: true, em: 0.18, key: 'batrock' });
      var batRock = new THREE.Mesh(rockG, rockM); batRock.userData.inkCat = 'rock'; root.add(batRock); tris(rockG.attributes.position.count / 3);
      // 蝙蝠
      var bodyG = mergeParts([
        { g: new THREE.SphereGeometry(0.1, 7, 5), m: M4(0, 0, 0, 0, 0, 0, 0.9, 0.85, 1.45), c: '#2b2432' },
        { g: new THREE.SphereGeometry(0.07, 6, 5), m: M4(0, 0.02, 0.15), c: '#352d3d' },
        { g: new THREE.ConeGeometry(0.03, 0.09, 4), m: M4(0.035, 0.08, 0.15, -0.2), c: '#352d3d' },
        { g: new THREE.ConeGeometry(0.03, 0.09, 4), m: M4(-0.035, 0.08, 0.15, -0.2), c: '#352d3d' }
      ]);
      var sh = new THREE.Shape(); [[0, 0.07], [0.18, 0.09], [0.34, 0.03], [0.44, -0.07], [0.34, -0.05], [0.29, -0.14], [0.19, -0.07], [0.11, -0.13], [0, -0.06]].forEach(function (p, i) { if (i) sh.lineTo(p[0], p[1]); else sh.moveTo(p[0], p[1]); });
      var wingG = new THREE.ShapeGeometry(sh); wingG.rotateX(Math.PI / 2);
      var n = A.low ? 14 : 26, S = 1.35; bodyG.scale(S, S, S); wingG.scale(S, S, S);
      var wingM = new THREE.MeshStandardMaterial({ color: '#3a3044', roughness: 0.9, side: THREE.DoubleSide, emissive: '#0d0a10' });
      var bodyM = vcolMat({ rough: 0.9, em: 0.06, key: 'bat' });
      var B = instMesh(bodyG, bodyM, n), WL = instMesh(wingG, wingM, n), WR = instMesh(wingG, wingM, n), eyes = glowPoints(n, 0.22);
      root.add(B); root.add(WL); root.add(WR); root.add(eyes); tris(n * (bodyG.attributes.position.count / 3 + wingG.index.count / 3 * 2));
      // 回聲定位的波紋：一圈淡淡的光環，從叫的那隻蝙蝠往外擴散
      var ringT = canvasTex(128, 128, function (c) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 56, 0, 7); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 44, 0, 7); c.stroke(); });
      var sonar = []; for (var si = 0; si < 3; si++) { var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringT, color: '#b8a6ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); sp.visible = false; sp.userData.t = 1; root.add(sp); sonar.push(sp); }
      var list = [];
      for (var i = 0; i < n; i++) {
        var a = i * 2.399, r = 0.35 + Math.sqrt(i / n) * 1.25, ax = RX + Math.cos(a) * r, az = RZ + Math.sin(a) * r;
        list.push({ anchor: new THREE.Vector3(ax, hangY - 0.22, az), pos: new THREE.Vector3(ax, hangY - 0.22, az), vel: new THREE.Vector3(), st: 'hang', ph: rr(0, 6.28), orb: rr(1.4, 3.6), osp: rr(1.6, 2.6) * (i % 2 ? 1 : -1), oy: rr(-1, 1.4), yaw: rr(0, 6.28), dl: rr(0, 0.9), sway: rr(0, 6.28) });
      }
      var W = { mode: 'rest', t: 0, cool: 0, sq: 0, cx: 0, cz: 0 };
      var tgt = new THREE.Vector3(), mb = new THREE.Matrix4(), mr = new THREE.Matrix4(), mw = new THREE.Matrix4(), mt = new THREE.Matrix4(), mf = new THREE.Matrix4().makeScale(-1, 1, 1), mfold = new THREE.Matrix4();
      function squeak(b, v) {
        tone(['H', '6', 'H', '5'][Math.floor(rnd() * 4)], 1, v, 0, 'short');
        var s = sonar.filter(function (q) { return q.userData.t >= 1; })[0]; if (s) { s.userData.t = 0; s.position.copy(b.pos); s.visible = true; }
      }
      parts.bats = {
        tick: function (dt, t) {
          var pl = local(), hy = A.heroY(), dH = Math.hypot(pl[0] - RX, pl[1] - RZ);
          W.cool -= dt;
          if (W.mode === 'rest' && dH < 4 && W.cool <= 0) {
            W.mode = 'fly'; W.t = 0; W.cx = pl[0]; W.cz = pl[1];
            list.forEach(function (b) { b.st = 'wake'; b.wt = b.dl; });
            ['H', '6', 'H', '5', '6', 'H'].forEach(function (k, j) { tone(k, 1, 0.13, j * 0.07, 'short'); });
            A.zoneHint('batWake', '蝙蝠被吵醒了！牠們叫得很高很短，再聽回音，就知道前面有沒有石頭，這叫「回聲定位」。跟回音湖聽到的回音是同一個道理');
          }
          if (dH < 5.5) A.zoneHint('batSee', '抬頭看！東北邊那根大石柱底下，倒掛著一群蝙蝠');
          if (W.mode === 'fly') {
            W.t += dt; W.cx += (pl[0] - W.cx) * Math.min(1, dt * 0.8); W.cz += (pl[1] - W.cz) * Math.min(1, dt * 0.8);
            W.sq -= dt; if (W.sq <= 0) { W.sq = rr(0.35, 0.8); squeak(list[Math.floor(rnd() * n)], 0.06); }
            if (W.t > 9 || dH > 9) { W.mode = 'home'; list.forEach(function (b) { if (b.st !== 'hang') b.st = 'home'; }); }
          }
          if (W.mode === 'home' && list.every(function (b) { return b.st === 'hang'; })) { W.mode = 'rest'; W.cool = 12; }
          var cgy = fy(W.cx, W.cz);
          list.forEach(function (b, i) {
            var flying = b.st !== 'hang';
            if (b.st === 'wake') { b.wt -= dt; if (b.wt <= 0) { b.st = 'fly'; b.vel.set(rr(-1, 1), -3.5, rr(-1, 1)); } }
            if (b.st === 'fly') {
              var a = t * b.osp + b.ph;
              tgt.set(W.cx + Math.cos(a) * b.orb, cgy + 3.2 + b.oy + Math.sin(t * 1.9 + b.ph) * 0.8, W.cz + Math.sin(a) * b.orb);
            } else if (b.st === 'home') {
              tgt.copy(b.anchor); if (b.pos.distanceTo(b.anchor) < 0.25) { b.st = 'hang'; b.pos.copy(b.anchor); b.vel.set(0, 0, 0); }
            }
            if (b.st === 'fly' || b.st === 'home') {
              tgt.sub(b.pos); var acc = b.st === 'home' ? 9 : 7; b.vel.addScaledVector(tgt, Math.min(1, dt * 2.2) * acc * 0.3);
              var spd = b.vel.length(), mx = b.st === 'home' ? 6 : 7.5; if (spd > mx) b.vel.multiplyScalar(mx / spd);
              b.vel.multiplyScalar(Math.max(0, 1 - dt * 0.6)); b.pos.addScaledVector(b.vel, dt);
              b.pos.y = clamp(b.pos.y, fy(b.pos.x, b.pos.z) + 1.0, 16);
              if (b.vel.x * b.vel.x + b.vel.z * b.vel.z > 0.05) b.yaw += angDiff(Math.atan2(b.vel.x, b.vel.z), b.yaw) * Math.min(1, dt * 8);
            }
            if (!flying) {
              // 倒掛：頭朝下、翅膀收起來，偶爾抖一下
              dmy.position.copy(b.pos); dmy.rotation.set(Math.PI / 2, b.yaw, 0, 'YXZ'); dmy.scale.setScalar(1); dmy.updateMatrix(); mb.copy(dmy.matrix);
              var wig = Math.max(0, Math.sin(t * 0.7 + b.sway * 3)) > 0.97 ? Math.sin(t * 20) * 0.3 : 0;
              mfold.makeScale(0.45, 1, 0.8); mr.makeRotationZ(1.35 + wig); mw.multiplyMatrices(mb, mr).multiply(mfold); WL.setMatrixAt(i, mw);
              mr.makeRotationZ(-1.35 - wig); mw.multiplyMatrices(mb, mr).multiply(mfold).multiply(mf); WR.setMatrixAt(i, mw);
            } else {
              var pitch = clamp(-b.vel.y * 0.12, -0.6, 0.6);
              dmy.position.copy(b.pos); dmy.rotation.set(pitch, b.yaw, 0, 'YXZ'); dmy.scale.setScalar(1); dmy.updateMatrix(); mb.copy(dmy.matrix);
              var f = Math.sin(t * 19 + b.ph * 4) * 0.85;
              mt.makeTranslation(0.05 * S, 0.02 * S, 0); mr.makeRotationZ(f); mw.multiplyMatrices(mb, mt).multiply(mr); WL.setMatrixAt(i, mw);
              mt.makeTranslation(-0.05 * S, 0.02 * S, 0); mr.makeRotationZ(-f); mw.multiplyMatrices(mb, mt).multiply(mr).multiply(mf); WR.setMatrixAt(i, mw);
            }
            B.setMatrixAt(i, mb);
            tgt.set(0, 0.04 * S, 0.24 * S).applyMatrix4(mb); eyes.geometry.attributes.position.setXYZ(i, tgt.x, tgt.y, tgt.z);
            var eg = flying ? 0.9 : 0.35 + 0.2 * Math.sin(t * 0.5 + b.ph); eyes.geometry.attributes.color.setXYZ(i, 1.0 * eg, 0.62 * eg, 0.25 * eg);
          });
          sonar.forEach(function (s) { if (s.userData.t >= 1) return; s.userData.t += dt / 0.9; var sc = 0.4 + s.userData.t * 5; s.scale.set(sc, sc, 1); s.material.opacity = 0.5 * (1 - s.userData.t); if (s.userData.t >= 1) s.visible = false; });
          B.instanceMatrix.needsUpdate = WL.instanceMatrix.needsUpdate = WR.instanceMatrix.needsUpdate = true;
          eyes.geometry.attributes.position.needsUpdate = eyes.geometry.attributes.color.needsUpdate = true;
        }
      };
    })();

    // ---------------- 6. 洞窟金蟾（傳說中的三腳金蟾，嘴裡含著一枚古錢）：回音湖邊三隻，輪流叫 1、3、5，再一起叫（和弦）；走太近會跳進湖裡，等一下再爬回來 ----------------
    (function toads() {
      var LK = A.CAVE_LAKE, ANG = [0.15, Math.PI - 0.12, 1.62], KEYS = ['1', '3', '5'];
      var gold = '#d6a23a', dark = '#9a6c1c';
      var parts2 = [
        { g: new THREE.SphereGeometry(0.32, 12, 8), m: M4(0, 0.24, -0.04, 0, 0, 0, 1.15, 0.72, 1.2), c: function (v, c) { c.set(Math.sin(v.x * 40) * Math.sin(v.z * 37) > 0.6 ? dark : gold); } },
        { g: new THREE.SphereGeometry(0.22, 10, 7), m: M4(0, 0.33, 0.25, 0, 0, 0, 1.2, 0.75, 1), c: gold },
        { g: new THREE.SphereGeometry(0.07, 7, 5), m: M4(0.15, 0.47, 0.3), c: '#d8402a' }, { g: new THREE.SphereGeometry(0.07, 7, 5), m: M4(-0.15, 0.47, 0.3), c: '#d8402a' },
        { g: new THREE.CylinderGeometry(0.05, 0.07, 0.26, 6), m: M4(0.2, 0.1, 0.24, 0.3, 0, 0.35), c: dark }, { g: new THREE.CylinderGeometry(0.05, 0.07, 0.26, 6), m: M4(-0.2, 0.1, 0.24, 0.3, 0, -0.35), c: dark },
        { g: new THREE.CylinderGeometry(0.07, 0.1, 0.3, 6), m: M4(0, 0.1, -0.36, -0.6), c: dark },   // 三腳金蟾：後面只有一隻腳
        { g: new THREE.TorusGeometry(0.075, 0.025, 5, 10), m: M4(0, 0.26, 0.48, 0, 0, 0), c: '#f2d16b' }   // 嘴裡的古錢
      ];
      for (var w = 0; w < 6; w++) parts2.push({ g: new THREE.SphereGeometry(0.035, 5, 4), m: M4(Math.cos(w * 1.1) * 0.22, 0.42 + (w % 2) * 0.03, Math.sin(w * 1.1) * 0.18 - 0.05), c: dark });
      var bodyG = mergeParts(parts2);
      var bodyM = vcolMat({ rough: 0.35, metal: 0.45, em: 0.12, key: 'toad' });
      var sacG = new THREE.SphereGeometry(0.15, 10, 7), sacM = instGlowMat('#f0d9a0', { rough: 0.3 });
      var rockG = new THREE.CylinderGeometry(0.45, 0.55, 0.28, 8), rockM = new THREE.MeshStandardMaterial({ color: '#5d5772', emissive: '#121019', roughness: 0.9, flatShading: true });
      var Bm = instMesh(bodyG, bodyM, 3), Sm = instMesh(sacG, sacM, 3), Rm = instMesh(rockG, rockM, 3);
      root.add(Bm); root.add(Sm); root.add(Rm); tris(3 * (bodyG.attributes.position.count / 3 + sacG.index.count / 3 + rockG.index.count / 3));
      var list = ANG.map(function (a, i) {
        var x = LK.x + Math.cos(a) * 7.7, z = LK.z + Math.sin(a) * 7.7, y = fy(x, z) + 0.26, wx = LK.x + Math.cos(a) * 5.2, wz = LK.z + Math.sin(a) * 5.2;
        dmy.position.set(x, y - 0.14, z); dmy.rotation.set(0, a, 0); dmy.scale.setScalar(1); dmy.updateMatrix(); Rm.setMatrixAt(i, dmy.matrix);
        solid(x, z, 0.5, y, {});
        return { k: KEYS[i], home: new THREE.Vector3(x, y, z), water: new THREE.Vector3(wx, LK.y, wz), pos: new THREE.Vector3(x, y, z), face: Math.atan2(LK.x - x, LK.z - z), st: 'sit', t: 0, sac: 0, col: new THREE.Color(A.NOTE_COLORS[KEYS[i]]) };
      });
      var C = { t: 3, n: 0 };
      function croak(td, v, delay) { td.sacAt = delay; tone(td.k, -1, v, delay, 'croak'); }
      parts.toads = {
        tick: function (dt, t) {
          var pl = local(), hy = A.heroY(), dl = Math.hypot(pl[0] - LK.x, pl[1] - LK.z);
          // 叫：每 7 秒一輪；三輪裡兩輪是 1、3、5 輪流（琶音），一輪是一起叫（和弦）
          var dn = 1e9; list.forEach(function (q) { dn = Math.min(dn, Math.hypot(pl[0] - q.home.x, pl[1] - q.home.z)); });
          if (dn < 4.3) {
            C.t -= dt;
            if (C.t <= 0) {
              C.t = 7; C.n++; var v = distVol(dn, 2.6, 5, 0.5), chord = C.n % 3 === 0, sitting = list.filter(function (q) { return q.st === 'sit'; });
              sitting.forEach(function (q) { croak(q, v * (chord ? 0.7 : 1), chord ? 0 : KEYS.indexOf(q.k) * 0.5); });
              if (sitting.length === 3) A.zoneHint(chord ? 'toadChord' : 'toadArp', chord ? '聽！三隻金蟾一起叫：1、3、5 疊在一起，就是「和弦」' : '回音湖邊的金蟾（傳說中的三腳金蟾）輪流叫：1、3、5。仔細聽，等一下牠們會一起叫');
            }
          }
          list.forEach(function (q, i) {
            if (q.sacAt != null) { q.sacAt -= dt; if (q.sacAt <= 0) { q.sacAt = null; q.sac = 1; } }
            q.sac = Math.max(0, q.sac - dt * 1.8);
            var d = Math.hypot(pl[0] - q.home.x, pl[1] - q.home.z);
            if (q.st === 'sit' && d < 2.1 && A.walking()) { q.st = 'hopIn'; q.t = 0; tone(q.k, 0, 0.25, 0, 'short'); }
            if (q.st === 'hopIn' || q.st === 'hopOut') {
              q.t += dt / 0.75; var u = Math.min(1, q.t), from = q.st === 'hopIn' ? q.home : q.water, to = q.st === 'hopIn' ? q.water : q.home;
              q.pos.lerpVectors(from, to, u); q.pos.y += Math.sin(u * Math.PI) * 1.1;
              q.face = Math.atan2(to.x - from.x, to.z - from.z);
              if (u >= 1) {
                if (q.st === 'hopIn') { q.st = 'under'; q.t = 0; A.caveRipple(q.water.x, q.water.z, A.NOTE_COLORS[q.k]); tone(q.k, -1, 0.3, 0, 'croak'); for (var s = 0; s < 4; s++) A.spawnTrail(K.x + q.water.x + rr(-0.3, 0.3), LK.y + 0.15, K.z + q.water.z + rr(-0.3, 0.3), 'dust'); }
                else { q.st = 'sit'; q.face = Math.atan2(LK.x - q.home.x, LK.z - q.home.z); }
              }
            } else if (q.st === 'under') {
              q.t += dt; q.pos.copy(q.water); q.pos.y = LK.y - 0.6;
              if (q.t > 6 && d > 4) { q.st = 'hopOut'; q.t = 0; A.caveRipple(q.water.x, q.water.z, '#9fe8ff'); }
            } else { q.pos.copy(q.home); q.pos.y += q.sac * 0.03; }
            var hide = q.st === 'under';
            dmy.position.copy(q.pos); dmy.rotation.set(0, q.face, 0); dmy.scale.setScalar(hide ? 0.001 : 1); dmy.updateMatrix(); Bm.setMatrixAt(i, dmy.matrix);
            dmy.position.set(0, 0.14, 0.36).applyMatrix4(dmy.matrix); dmy.rotation.set(0, q.face, 0); dmy.scale.setScalar(hide ? 0.001 : 0.45 + q.sac * 0.85); dmy.updateMatrix(); Sm.setMatrixAt(i, dmy.matrix);
            Sm.setColorAt(i, col.copy(q.col).multiplyScalar(0.15 + q.sac * 1.1));
          });
          Bm.instanceMatrix.needsUpdate = Sm.instanceMatrix.needsUpdate = true; Sm.instanceColor.needsUpdate = true;
        }
      };
      // 先放好一次，第一格才不會在原點閃一下
      list.forEach(function (q, i) { dmy.position.copy(q.home); dmy.rotation.set(0, q.face, 0); dmy.scale.setScalar(1); dmy.updateMatrix(); Bm.setMatrixAt(i, dmy.matrix); Sm.setMatrixAt(i, dmy.matrix); Sm.setColorAt(i, col.setScalar(0.1)); });
    })();

    // ---------------- 7. 滴水石合奏：滴水石前面一塊「聽泉石」，站上去，五根鐘乳石會照拍子滴出一段五聲音階的曲子；每一滴落下都會濺起小水花 ----------------
    (function dripSong() {
      var drips = K.drips || [];
      if (!drips.length) return;
      var SX = 9.6, SZ = 9.0, sy = fy(SX, SZ);
      var stG = new THREE.CylinderGeometry(0.78, 0.9, 0.22, 16), stM = new THREE.MeshStandardMaterial({ color: '#7b7690', emissive: '#16141f', roughness: 0.85 });
      var st = new THREE.Mesh(stG, stM); st.position.set(SX, sy + 0.09, SZ); root.add(st);
      var ringM = new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 5, 32), ringM); ring.rotation.x = Math.PI / 2; ring.position.set(SX, sy + 0.21, SZ); root.add(ring);
      var ear = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 5, 20, Math.PI * 1.3), ringM); ear.rotation.x = Math.PI / 2; ear.position.set(SX, sy + 0.21, SZ); root.add(ear);
      solid(SX, SZ, 0.8, sy + 0.2);
      // 水花：一個點雲，落下時噴幾顆
      var NS = 48, spl = glowPoints(NS, 0.16), sv = []; for (var i = 0; i < NS; i++) sv.push({ t: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, c: new THREE.Color() });
      root.add(spl);
      function splash(dp) { var n = 0; for (var i = 0; i < NS && n < 7; i++) if (sv[i].t >= 1) { var s = sv[i], a = rr(0, 6.28), sp = rr(0.6, 1.4); s.t = 0; s.x = dp.x; s.y = dp.y + 0.05; s.z = dp.z; s.vx = Math.cos(a) * sp; s.vz = Math.sin(a) * sp; s.vy = rr(1.6, 2.6); s.c.set(A.NOTE_COLORS[dp.k]); n++; } }
      var SONG = [['1', 0], ['2', 0.5], ['3', 1.0], ['5', 1.5], ['6', 2.0], ['5', 2.5], ['3', 3.0], ['2', 4.0], ['3', 4.5], ['2', 5.0], ['1', 5.5]];
      var byKey = {}; drips.forEach(function (dp) { byKey[dp.k] = dp; });
      var P = { on: false, hold: 0, t0: 0, now: 0, q: {}, cool: 0 };
      function fallT(dp) { return Math.sqrt(Math.max(0.01, (dp.tipY - 0.11 - dp.y) / 20)); }
      function arm(dp, inSec) { dp.t = 0.9 + fallT(dp) - Math.max(0, inSec); }   // 讓這一滴剛好在 inSec 秒後落進石盆
      parts.drips = {
        tick: function (dt, t) {
          var pl = local(), d = Math.hypot(pl[0] - SX, pl[1] - SZ), onSt = d < 0.8 && A.walking() && A.grounded();
          K.dripSong = P.on; if (d < 2.6) A.zoneHint('dripSong', '站上滴水石前面那塊刻著耳朵的「聽泉石」，五根鐘乳石會一起滴出一段曲子');
          P.cool -= dt;
          if (onSt && !P.on && P.cool <= 0) { P.hold += dt; if (P.hold > 0.8) {
            P.on = true; P.now = 0; P.hold = 0; P.q = {};
            SONG.forEach(function (e) { var k = e[0]; if (!byKey[k]) return; (P.q[k] = P.q[k] || []).push(e[1] + 1.0); });
            Object.keys(P.q).forEach(function (k) { arm(byKey[k], P.q[k][0]); });
            A.zoneHint('dripPlay', '滴水石合奏：1 2 3 5 6 5 3，2 3 2 1。整首曲子只用了五個音（1 2 3 5 6），這叫「五聲音階」');
          } } else if (!onSt) P.hold = 0;
          if (P.on) {
            P.now += dt;
            Object.keys(P.q).forEach(function (k) {
              var dp = byKey[k], L2 = P.q[k];
              // 這一滴剛落下（dp.hit 剛被設成 1）：排下一滴
              if (dp.hit === 1 && L2.length && P.now >= L2[0] - 0.12) { L2.shift(); if (L2.length) arm(dp, L2[0] - P.now); }
            });
            if (P.now > 8) { P.on = false; P.cool = 6; }
          }
          ringM.opacity = (P.on ? 0.8 : 0.35) + 0.15 * Math.sin(t * 2);
          drips.forEach(function (dp) { if (dp.hit === 1 && !dp._spl) { splash(dp); dp._spl = true; } if (dp.hit < 1) dp._spl = false; });
          var pa = spl.geometry.attributes.position, ca = spl.geometry.attributes.color;
          sv.forEach(function (s, i) {
            if (s.t >= 1) { ca.setXYZ(i, 0, 0, 0); return; }
            s.t += dt / 0.7; s.vy -= 9 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
            pa.setXYZ(i, s.x, s.y, s.z); var k = 1 - s.t; ca.setXYZ(i, s.c.r * k, s.c.g * k, s.c.b * k);
          });
          pa.needsUpdate = ca.needsUpdate = true;
        }
      };
    })();

    // ---------------- 8. 靈鼠：礦石琴後面住著三隻銀白小靈鼠（尾巴尖會發光）；牠們跑過哪顆礦石，哪顆就輕輕響一下。第一次走近時，帶頭那隻會從 1 號一路跑到高音1，示範敲的順序 ----------------
    (function mice() {
      var CR = K.crystals || [];
      if (CR.length < 8) return;
      var AC = { x: -10, z: 6 }, RR = 10.2, A0 = 0, A1 = 196 * Math.PI / 180;
      var angOf = CR.map(function (c) { var a = Math.atan2(c.z - K.z - AC.z, c.x - K.x - AC.x); return a < -0.6 ? a + Math.PI * 2 : a; });   // 弧從 0° 到 196°，不繞圈，角度直接相減
      var bodyG = mergeParts([
        { g: new THREE.SphereGeometry(0.13, 9, 6), m: M4(0, 0.12, 0, 0, 0, 0, 0.85, 0.75, 1.35), c: function (v, c) { c.set(v.y < 0.07 ? '#f4f1ea' : '#d9dbe6'); } },
        { g: new THREE.ConeGeometry(0.075, 0.17, 7), m: M4(0, 0.13, 0.22, Math.PI / 2), c: '#e6e7ef' },
        { g: new THREE.SphereGeometry(0.018, 5, 4), m: M4(0, 0.13, 0.31), c: '#f08a9a' },
        { g: new THREE.CircleGeometry(0.055, 8), m: M4(0.06, 0.22, 0.14, -0.2, 0.5, 0), c: '#f3b6c4' },
        { g: new THREE.CircleGeometry(0.055, 8), m: M4(-0.06, 0.22, 0.14, -0.2, -0.5, 0), c: '#f3b6c4' },
        { g: new THREE.SphereGeometry(0.017, 5, 4), m: M4(0.045, 0.16, 0.25), c: '#16161c' },
        { g: new THREE.SphereGeometry(0.017, 5, 4), m: M4(-0.045, 0.16, 0.25), c: '#16161c' },
        { g: new THREE.CylinderGeometry(0.012, 0.004, 0.4, 4), m: M4(0, 0.1, -0.33, Math.PI / 2 + 0.25), c: '#c9c3d8', glow: function (v) { return v.z < -0.42 ? 1 : 0.2; } }
      ]);
      var mat = vcolMat({ rough: 0.7, em: 0.15, glow: 1.2, glowCol: '#9fe8ff', side: THREE.DoubleSide, key: 'mouse' });
      var n = 3, IM = instMesh(bodyG, mat, n), tips = glowPoints(n, 0.45);
      root.add(IM); root.add(tips); tris(n * bodyG.attributes.position.count / 3);
      var ms = [];
      for (var i = 0; i < n; i++) ms.push({ a: angOf[2 + i * 2], r: RR, ta: angOf[2 + i * 2], wait: rr(1, 4), sp: 0, ph: rr(0, 6.28), hop: 0, lastC: -1, flee: 0 });
      var demo = null, demoCool = 0, idleCool = 0, tmp = new THREE.Vector3();
      function pos(m) { return [AC.x + Math.cos(m.a) * m.r, AC.z + Math.sin(m.a) * m.r]; }
      function nearCrystal(a) { var best = -1, bd = 1e9; angOf.forEach(function (b, j) { var d = Math.abs(a - b); if (d < bd) { bd = d; best = j; } }); return bd < 0.06 ? best : -1; }
      parts.mice = {
        tick: function (dt, t) {
          var pl = local(), dC = Math.hypot(pl[0] - AC.x, pl[1] - AC.z);
          if (dC > 30) return;
          demoCool -= dt; idleCool -= dt;
          // 第一次（或隔一陣子）走到 1 號礦石附近：帶頭的靈鼠從 1 跑到高音1 示範
          var c0 = CR[0], d0 = Math.hypot(A.player.x - c0.x, A.player.z - c0.z);
          if (!demo && demoCool <= 0 && d0 < 3.2 && (!K.scale || !K.scale.next)) {
            var lead = 0; ms.forEach(function (m, j) { if (m.a < ms[lead].a) lead = j; });
            demo = { lead: lead, run: false }; demoCool = 75;
            ms.forEach(function (m) { m.flee = 0; m.wait = 0; m.ta = A0 - 0.3; });
            A.zoneHint('miceDemo', '礦石琴後面的靈鼠跑出來了！看牠從 1 號一路跑到高音1：這就是敲的順序。換你照著敲一次');
          }
          ms.forEach(function (m, j) {
            var p = pos(m), dp = Math.hypot(pl[0] - p[0], pl[1] - p[1]);
            var isLead = demo && j === demo.lead;
            if (demo) {
              // 帶頭的先跑到 1 號前面（不出聲），再從 1 號一路跑到高音1；另外兩隻跟在後面
              if (isLead) { if (!demo.run && Math.abs(m.a - m.ta) < 0.02) { demo.run = true; m.ta = A1 + 0.15; m.lastC = -1; } }
              else m.ta = demo.run ? ms[demo.lead].a - 0.22 * (j < demo.lead ? j + 1 : j) : A0 - 0.3 - 0.2 * (j + 1);
            } else if (dp < 2.2 && m.flee <= 0) {
              var ahead = -(pl[0] - p[0]) * Math.sin(m.a) + (pl[1] - p[1]) * Math.cos(m.a);   // 人在牠前進方向的哪一邊
              m.flee = 1.8; m.ta = clamp(ahead > 0 ? m.a - 1.1 : m.a + 1.1, A0 - 0.2, A1 + 0.2);
            } else if (m.wait <= 0 && Math.abs(m.a - m.ta) < 0.02) {
              m.wait = rr(2.5, 6); m.ta = clamp(angOf[Math.floor(rnd() * 8)] + rr(-0.05, 0.05), A0 - 0.2, A1 + 0.2);
            }
            m.flee -= dt;
            var da = m.ta - m.a, spd = (demo ? 5.2 : m.flee > 0 ? 6 : 2.6) / m.r;
            if (Math.abs(da) > 0.01 && m.wait <= 0) { var st = Math.sign(da) * Math.min(Math.abs(da), spd * dt); m.a += st; m.sp = st / dt; } else { m.sp *= 0.8; m.wait -= dt; }
            var moving = Math.abs(m.sp) > 0.05;
            // 跑過礦石：那顆礦石亮一下、輕輕響（示範時大聲一點）
            var ci = nearCrystal(m.a);
            if (ci >= 0 && ci !== m.lastC && moving) {
              m.lastC = ci; var cr = CR[ci];
              var loud = isLead && demo.run;
              if (loud || (!demo && idleCool <= 0 && dp < 3.5)) {
                tone(cr.k, 0, loud ? 0.5 : 0.16); cr.hit = Math.max(cr.hit, loud ? 1 : 0.5); if (!loud) idleCool = 1.2;
                if (loud) A.spawnTrail(cr.x, 1.6, cr.z, 'roll');
              }
              if (loud && ci === 7) { demo = null; ms.forEach(function (q) { q.wait = rr(2, 4); q.ta = q.a; }); }
            }
            if (ci < 0) m.lastC = -1;
            p = pos(m);
            var gy = fy(p[0], p[1]), hop = moving ? Math.abs(Math.sin(t * 18 + m.ph)) * 0.06 : 0;
            dmy.position.set(p[0], gy + hop, p[1]);
            var yaw = moving ? Math.atan2(-Math.sin(m.a) * Math.sign(m.sp), Math.cos(m.a) * Math.sign(m.sp)) : (m.yaw == null ? 0 : m.yaw + Math.sin(t * 1.3 + m.ph) * 0.004);
            m.yaw = yaw; dmy.rotation.set(moving ? 0 : -0.25 * Math.max(0, Math.sin(t * 0.8 + m.ph)), yaw, 0); dmy.scale.setScalar(1.4); dmy.updateMatrix();
            IM.setMatrixAt(j, dmy.matrix);
            tmp.set(0, 0.1, -0.53).applyMatrix4(dmy.matrix); tips.geometry.attributes.position.setXYZ(j, tmp.x, tmp.y, tmp.z);
            var gl = 0.55 + 0.3 * Math.sin(t * 3 + m.ph); tips.geometry.attributes.color.setXYZ(j, 0.62 * gl, 0.9 * gl, 1.0 * gl);
          });
          IM.instanceMatrix.needsUpdate = true; tips.geometry.attributes.position.needsUpdate = tips.geometry.attributes.color.needsUpdate = true;
        }
      };
    })();

    noCull(root);
    var ord = ['lingzhi', 'butterflies', 'score', 'turtle', 'bats', 'toads', 'drips', 'mice'];
    return {
      g: root, parts: parts,
      tick: function (dt, t) { ord.forEach(function (k) { if (parts[k]) parts[k].tick(dt, t); }); }
    };
  }

  // ---------- 對外 ----------
  L.init = function (api) {
    if (OFF || L.on) return;
    A = api; THREE = api.THREE; L.on = true;
    var g = new THREE.Group(); g.name = 'life-sky'; api.scene.add(g);
    L.stats.tris = 0;
    var cr = buildCranes(g), wh = buildWhales(g), fx = buildFox(g);
    noCull(g);
    sky = { g: g, cranes: cr, whales: wh, fox: fx };
    L.stats.skyTris = L.stats.tris;
  };
  L.cave = function (caveGroup) {
    if (!L.on || cave) return;
    var t0 = L.stats.tris; cave = buildCaveLife(caveGroup); L.stats.caveTris = L.stats.tris - t0;
  };
  L.tick = function (dt, t) {
    if (!L.on) return;
    var z = A.zone();
    if (sky) { sky.g.visible = z === 'sky'; if (z === 'sky') { sky.cranes.tick(dt, t); sky.whales.tick(dt, t); sky.fox.tick(dt, t); } }
    if (cave) { cave.g.visible = z === 'cave'; if (z === 'cave') cave.tick(dt, t); }
  };
  L._debug = function () { return { sky: sky, cave: cave, A: A }; };
})();
