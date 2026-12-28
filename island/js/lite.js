/* 空島減負擔（手機、低畫質才啟用；電腦完全不受影響） — lite.js，2026-12-26 第 9 批
   1. 少面版：遠處的東西換成面數少的版本。只重排三角形、共用原本的頂點，所以顏色、光影、位置都不變；
      換的距離是「誤差在畫面上大約一個點」的地方，近看一定是原本的模型。
      事先算好的放在 js/lite-data.js（副本/第9批/工具/bake.cjs 產生）；對不到的（隨機長出來的東西）在手機閒的時候慢慢算。
   2. 合併池：同一區不會動的東西，不管什麼顏色都合成一次畫。每一件仍然可以各自換少面版、離遠不畫、
      被程式改動（變淡、移動、藏起來）時立刻拿出來用原本的畫法，還原後再放回去。
   3. 單件的遠看版：人物、骨架動畫、正在變淡的建築，直接換幾何的三角形清單。
   4. 遠處的光點一次畫完。
   關掉：網址加 ?lite=0。拿掉這個檔案就回到原樣。
*/
(function (root) {
  'use strict';
  function* thin(geo, err, grain, soft) {   // soft：越遠的版本，顏色和光影可以差多一點（1＝嚴，0＝不管）
    if (soft == null) soft = 1;
    grain = grain || 4000; var ops = 0, lim = err * err, CW = 22 * soft, NW = 6 * soft;   // CW：顏色（三色相加）差 0.21 就算誤差用完；NW：法線差 54 度
    var pa = geo.attributes.position, na = geo.attributes.normal, ca = geo.attributes.color, n = pa.count, ix = geo.index, ni = ix ? ix.count : n, i, j, k;
    var ids = new Uint32Array(ni); for (i = 0; i < ni; i++) ids[i] = ix ? ix.getX(i) : i;
    // 位置相同的頂點算同一點
    var pid = new Int32Array(n).fill(-1), X = [], Y = [], Z = [], map = new Map(), wed = [];
    for (i = 0; i < ni; i++) { var v = ids[i]; if (pid[v] >= 0) continue; var x = pa.getX(v), y = pa.getY(v), z = pa.getZ(v), key = Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000), p = map.get(key);
      if (p === undefined) { p = X.length; map.set(key, p); X.push(x); Y.push(y); Z.push(z); wed.push([]); } pid[v] = p; wed[p].push(v); if (++ops > grain) { ops = 0; yield; } }
    map = null; var np = X.length, T = [], W = [];   // T＝位置編號，W＝原頂點編號
    for (i = 0; i + 2 < ni; i += 3) { var a = pid[ids[i]], b = pid[ids[i + 1]], c = pid[ids[i + 2]]; if (a === b || b === c || a === c) continue; T.push(a, b, c); W.push(ids[i], ids[i + 1], ids[i + 2]); }
    var nt = T.length / 3, dead = new Uint8Array(nt), adj = new Array(np); for (i = 0; i < np; i++) adj[i] = [];
    for (i = 0; i < nt; i++) { adj[T[i * 3]].push(i); adj[T[i * 3 + 1]].push(i); adj[T[i * 3 + 2]].push(i); }
    // 太小的獨立小塊直接不要
    var uf = new Int32Array(np); for (i = 0; i < np; i++) uf[i] = i; function find(q) { while (uf[q] !== q) { uf[q] = uf[uf[q]]; q = uf[q]; } return q; }
    for (i = 0; i < nt; i++) { var r0 = find(T[i * 3]); uf[find(T[i * 3 + 1])] = r0; uf[find(T[i * 3 + 2])] = r0; }
    var bb = new Map(); for (i = 0; i < np; i++) { var r = find(i), q = bb.get(r); if (!q) bb.set(r, [X[i], Y[i], Z[i], X[i], Y[i], Z[i]]); else { q[0] = Math.min(q[0], X[i]); q[1] = Math.min(q[1], Y[i]); q[2] = Math.min(q[2], Z[i]); q[3] = Math.max(q[3], X[i]); q[4] = Math.max(q[4], Y[i]); q[5] = Math.max(q[5], Z[i]); } }
    var tiny = new Map(); bb.forEach(function (q, r) { tiny.set(r, Math.hypot(q[3] - q[0], q[4] - q[1], q[5] - q[2]) < err * 1.6); });
    var at = 0, as = 0; function area(i) { var a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2], ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); }
    for (i = 0; i < nt; i++) { var ar = area(i); at += ar; if (tiny.get(find(T[i * 3]))) as += ar; }
    if (as < at * 0.06) for (i = 0; i < nt; i++) if (tiny.get(find(T[i * 3]))) dead[i] = 1;
    yield;
    // 疊在一起的薄層（衣服裡外層、貼在牆上的板子）：靠得越近越不准動，裡層才不會戳到外層外面
    var KL = new Float32Array(np).fill(1);
    if (na && geo.attributes.aT) { var RC = err * 7, gr = new Map(), gk = function (a, b, c) { return a * 73856093 ^ b * 19349663 ^ c * 83492791; };
      for (i = 0; i < np; i++) { var h0 = gk(Math.floor(X[i] / RC), Math.floor(Y[i] / RC), Math.floor(Z[i] / RC)), l0 = gr.get(h0); if (!l0) gr.set(h0, l0 = []); if (l0.length < 60) l0.push(i); }
      for (i = 0; i < np; i++) { var ci = Math.floor(X[i] / RC), cj = Math.floor(Y[i] / RC), ck = Math.floor(Z[i] / RC), root0 = find(i), cl = 1e9, vi = wed[i][0], ax = na.getX(vi), ay = na.getY(vi), az = na.getZ(vi);
        for (var g1 = -1; g1 < 2; g1++) for (var g2 = -1; g2 < 2; g2++) for (var g3 = -1; g3 < 2; g3++) { var l2 = gr.get(gk(ci + g1, cj + g2, ck + g3)); if (!l2) continue; for (j = 0; j < l2.length; j++) { var o2 = l2[j]; if (find(o2) === root0) continue; var ddx = X[i] - X[o2], ddy = Y[i] - Y[o2], ddz = Z[i] - Z[o2], d2 = ddx * ddx + ddy * ddy + ddz * ddz; if (d2 > RC * RC) continue; var vo = wed[o2][0], bx = na.getX(vo), by = na.getY(vo), bz = na.getZ(vo); if (Math.abs(ax * bx + ay * by + az * bz) < 0.5) continue; var pd = Math.max(Math.abs(ddx * bx + ddy * by + ddz * bz), Math.abs(ddx * ax + ddy * ay + ddz * az)); if (pd < cl) cl = pd; } }
        var lv = Math.max(err * 0.12, cl * 0.33); if (lv < err) KL[i] = lim / (lv * lv); if ((ops += 6) > grain) { ops = 0; yield; } } }
    // 每一點的誤差矩陣（面的平面＋破口邊緣）
    var Q = new Float64Array(np * 11);
    function plane(p, nx, ny, nz, d, w) { var o = p * 11; Q[o] += w * nx * nx; Q[o + 1] += w * nx * ny; Q[o + 2] += w * nx * nz; Q[o + 3] += w * nx * d; Q[o + 4] += w * ny * ny; Q[o + 5] += w * ny * nz; Q[o + 6] += w * ny * d; Q[o + 7] += w * nz * nz; Q[o + 8] += w * nz * d; Q[o + 9] += w * d * d; Q[o + 10] += w; }
    var TN = new Float64Array(nt * 3);
    function nrm(a, b, c, o) { var ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a]; o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx; return Math.hypot(o[0], o[1], o[2]); }
    var N = [0, 0, 0], N2 = [0, 0, 0], edge = new Map();
    for (i = 0; i < nt; i++) {
      if (dead[i]) continue; var A = T[i * 3], B = T[i * 3 + 1], CC = T[i * 3 + 2], L = nrm(A, B, CC, N); if (L < 1e-12) { dead[i] = 1; continue; }
      var nx = N[0] / L, ny = N[1] / L, nz = N[2] / L, d = -(nx * X[A] + ny * Y[A] + nz * Z[A]), w = L * 0.5 + 1e-7; TN[i * 3] = nx; TN[i * 3 + 1] = ny; TN[i * 3 + 2] = nz;
      plane(A, nx, ny, nz, d, w); plane(B, nx, ny, nz, d, w); plane(CC, nx, ny, nz, d, w);
      for (j = 0; j < 3; j++) { var e0 = T[i * 3 + j], e1 = T[i * 3 + (j + 1) % 3], ek = e0 < e1 ? e0 * np + e1 : e1 * np + e0; var ev = edge.get(ek); edge.set(ek, ev === undefined ? i : -1); }
      if (++ops > grain / 4) { ops = 0; yield; }
    }
    edge.forEach(function (t, ek) {   // 只有一個面用到的邊＝破口，要守住
      if (t < 0) return; var a = Math.floor(ek / np), b = ek % np, ex = X[b] - X[a], ey = Y[b] - Y[a], ez = Z[b] - Z[a], l2 = ex * ex + ey * ey + ez * ez; if (l2 < 1e-14) return;
      var px = ey * TN[t * 3 + 2] - ez * TN[t * 3 + 1], py = ez * TN[t * 3] - ex * TN[t * 3 + 2], pz = ex * TN[t * 3 + 1] - ey * TN[t * 3], pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
      var dd = -(px * X[a] + py * Y[a] + pz * Z[a]); plane(a, px, py, pz, dd, l2 * 2); plane(b, px, py, pz, dd, l2 * 2);
    });
    edge = null; yield;
    // 同一點上可能有好幾個頂點（稜角、不同布料交界）：每一個都要在對面找到顏色、法線、分色相近的，否則不併
    var EX = Object.keys(geo.attributes).filter(function (k) { return ['position', 'normal', 'color', 'uv', 'uv2', 'inkN', 'tangent', 'skinIndex', 'skinWeight'].indexOf(k) < 0 && !geo.attributes[k].isInterleavedBufferAttribute && !geo.attributes[k].isInstancedBufferAttribute; }).map(function (k) { return geo.attributes[k]; });
    var NO = null, CO = null, XO = null, xs = 0; EX.forEach(function (a) { xs += a.itemSize; });
    (function () { if (na) { NO = new Float32Array(n * 3); for (var i = 0; i < n; i++) { NO[i * 3] = na.getX(i); NO[i * 3 + 1] = na.getY(i); NO[i * 3 + 2] = na.getZ(i); } } if (ca) { CO = new Float32Array(n * 3); for (i = 0; i < n; i++) { CO[i * 3] = ca.getX(i); CO[i * 3 + 1] = ca.getY(i); CO[i * 3 + 2] = ca.getZ(i); } }
      if (xs) { XO = new Float32Array(n * xs); var o = 0; EX.forEach(function (a) { var z = a.itemSize, k = a.normalized ? 1 : 1; for (var i = 0; i < n; i++) for (var h = 0; h < z; h++) XO[i * xs + o + h] = a.array[i * z + h] * k; o += z; }); } })();
    // 每個頂點管到多大的色塊：小於約三個點的，顏色、光影差一點看不出來
    var SZ = new Float32Array(n), S4 = 1 / (9 * lim); for (i = 0; i < nt; i++) if (!dead[i]) { var sa = area(i); for (j = 0; j < 3; j++) { var sv = W[i * 3 + j]; if (sa > SZ[sv]) SZ[sv] = sa; } }
    function gap(a, b) {   // 兩個頂點看起來差多少（1＝誤差剛好用完）
      var d = 0, t; if (XO) for (var h = 0; h < xs; h++) { t = Math.abs(XO[a * xs + h] - XO[b * xs + h]); if (t > 0.05) return 1e6; }
      if (CO) { t = Math.abs(CO[a * 3] - CO[b * 3]) + Math.abs(CO[a * 3 + 1] - CO[b * 3 + 1]) + Math.abs(CO[a * 3 + 2] - CO[b * 3 + 2]); d += t * t * CW; }
      if (NO) { t = 1 - (NO[a * 3] * NO[b * 3] + NO[a * 3 + 1] * NO[b * 3 + 1] + NO[a * 3 + 2] * NO[b * 3 + 2]); d += t * t * NW; } return d;
    }
    function cost(u, v) {   // u 併到 v 的位置
      var o = u * 11, o2 = v * 11, x = X[v], y = Y[v], z = Z[v], s = 0, f = [o, o2];
      for (var h = 0; h < 2; h++) { var q = f[h], e = Q[q] * x * x + 2 * Q[q + 1] * x * y + 2 * Q[q + 2] * x * z + 2 * Q[q + 3] * x + Q[q + 4] * y * y + 2 * Q[q + 5] * y * z + 2 * Q[q + 6] * y + Q[q + 7] * z * z + 2 * Q[q + 8] * z + Q[q + 9]; s = Math.max(s, Math.abs(e) / (Q[q + 10] || 1)); }
      s *= Math.max(KL[u], KL[v]); if (s > lim) return s; var a = wed[u], b = wed[v], mx = 0; for (h = 0; h < a.length; h++) { var mn = 1e9; for (var g = 0; g < b.length; g++) { var t = gap(a[h], b[g]); if (t < mn) mn = t; } if (mn < 1e5) mn *= Math.min(1, SZ[a[h]] * S4); if (mn > mx) mx = mn; } s += lim * mx;
      return s;
    }
    function wedge(wv, v) {   // 併過去以後，用那一點上法線、顏色最像的頂點
      var l = wed[v]; if (l.length === 1) return l[0]; var best = l[0], bd = 1e9;
      for (var h = 0; h < l.length; h++) { var t = l[h], d = gap(wv, t); if (d < bd) { bd = d; best = t; } }
      return best;
    }
    var lock = new Int32Array(np), pass = 0;
    for (pass = 1; pass < 40; pass++) {
      // 蒐集便宜的邊
      var EU = [], EV = [], EC = [], seen = new Int32Array(np).fill(-1), cap = lim * Math.min(1, Math.pow(4, pass - 4));
      for (var u = 0; u < np; u++) {
        var al = adj[u]; if (!al.length) continue; var best = -1, bc = cap;
        for (j = 0; j < al.length; j++) { var t = al[j]; if (dead[t]) continue; for (k = 0; k < 3; k++) { var v2 = T[t * 3 + k]; if (v2 === u || seen[v2] === u) continue; seen[v2] = u; var cs = cost(u, v2); if (cs <= bc) { bc = cs; best = v2; } } }
        if (best >= 0) { EU.push(u); EV.push(best); EC.push(bc); }
        if (++ops > grain / 8) { ops = 0; yield; }
      }
      if (!EU.length) { if (cap >= lim) break; continue; }
      var ord = new Uint32Array(EU.length); for (i = 0; i < ord.length; i++) ord[i] = i; ord.sort(function (a, b) { return EC[a] - EC[b]; }); yield;
      var done = 0;
      for (i = 0; i < ord.length; i++) {
        var U = EU[ord[i]], V = EV[ord[i]]; if (lock[U] === pass || lock[V] === pass) continue;
        var tl = adj[U], ok = true, s0 = 0, s1 = 0;
        for (j = 0; j < tl.length && ok; j++) {   // 不能讓面翻過來
          var t2 = tl[j]; if (dead[t2]) continue; var a0 = T[t2 * 3], b0 = T[t2 * 3 + 1], c0 = T[t2 * 3 + 2]; if (a0 === V || b0 === V || c0 === V) { s0 += nrm(a0, b0, c0, N); continue; }
          var l1 = nrm(a0, b0, c0, N), l3 = nrm(a0 === U ? V : a0, b0 === U ? V : b0, c0 === U ? V : c0, N2); if (l3 < 1e-12 || N[0] * N2[0] + N[1] * N2[1] + N[2] * N2[2] < 0.25 * l1 * l3) ok = false; s0 += l1; s1 += l3;
        }
        if (s1 < s0 * 0.62) ok = false;   // 細細的繩子、欄杆不能併到不見
        if (!ok) continue;
        var vl = adj[V];
        for (j = 0; j < tl.length; j++) {
          var t4 = tl[j]; if (dead[t4]) continue; var o4 = t4 * 3;
          if (T[o4] === V || T[o4 + 1] === V || T[o4 + 2] === V) { dead[t4] = 1; continue; }
          for (k = 0; k < 3; k++) { if (T[o4 + k] === U) { T[o4 + k] = V; var w0 = W[o4 + k], w1 = W[o4 + k] = wedge(w0, V); if (SZ[w0] > SZ[w1]) SZ[w1] = SZ[w0]; } lock[T[o4 + k]] = pass; }
          vl.push(t4);
        }
        for (j = 0; j < 11; j++) Q[V * 11 + j] += Q[U * 11 + j]; if (KL[U] > KL[V]) KL[V] = KL[U];
        adj[U] = []; lock[U] = lock[V] = pass; done++; if (vl.length > 24) adj[V] = vl.filter(function (t) { return !dead[t]; });
        if ((ops += 8) > grain) { ops = 0; yield; }
      }
      if (!done && cap >= lim) break;
    }
    var out = []; for (i = 0; i < nt; i++) if (!dead[i]) out.push(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]);
    return n > 65535 ? new Uint32Array(out) : new Uint16Array(out);
  }
  function run(geo, err, soft) { var g = thin(geo, err, 1e9, soft), r; do r = g.next(); while (!r.done); return r.value; }
  root.IslandThin = { thin: thin, run: run };
})(typeof window !== 'undefined' ? window : globalThis);
(function (root) {
  'use strict';
  var HIDE_MASK = 1 << 30;   // 第 30 層：鏡頭看不到，但「鏡頭有沒有被擋」的射線照樣掃得到（跟 static-batch.js 同一層）
  function tris(g) { return (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3; }
  function hashGeo(g) {   // 認得是哪一個模型：頂點數＋三角形數＋抽樣 48 個頂點的位置
    var p = g.attributes.position, n = p.count, a = 0x811c9dc5, b = 0x1b873593, st = Math.max(1, Math.floor(n / 48));
    function mix(v) { a = Math.imul(a ^ v, 0x01000193) >>> 0; b = Math.imul(b + v | 0, 0x85ebca6b) >>> 0; b ^= b >>> 13; }
    mix(n); mix(g.index ? g.index.count : 0);
    for (var i = 0; i < n; i += st) { mix(Math.floor(p.getX(i) * 100 + 0.37)); mix(Math.floor(p.getY(i) * 100 + 0.37)); mix(Math.floor(p.getZ(i) * 100 + 0.37)); }
    return a.toString(36) + '.' + (b >>> 0).toString(36);
  }
  var ERR = [0.006, 0.015, 0.03, 0.06, 0.13], SOFT = [2.5, 2.5, 1.6, 1.1, 0.7];   // 每一級的誤差（公尺）
  function worth(t, last) { return t > 0 && (t < last * 0.8 || last - t > 700); }   // 省得夠多才留這一級

  function create(o) {
    var THREE = o.THREE, scene = o.scene, camera = o.camera, ink = o.ink, renderer = o.renderer, low = o.low, zoneFn = o.zone, skipFn = o.skip || function () { return false; };
    if (/[?&]lite=0/.test(location.search) || !renderer.capabilities.isWebGL2 || !root.IslandThin) return null;
    var baseOBC = THREE.Material.prototype.onBeforeCompile, baseOBR = THREE.Object3D.prototype.onBeforeRender;
    var TOL = +(/[?&]tol=([\d.]+)/.exec(location.search) || [])[1] || (low ? 0.002 : 0.0013);   // 一個點有多大（弧度）：誤差 ÷ 距離 小於這個就看不出來
    var clock = root.__ltClock || function () { return performance.now(); };
    var tNow = 0, frame = 0, api = { rev: 0, on: true };
    var vA = new THREE.Vector3(), vB = new THREE.Vector3(), mA = new THREE.Matrix4(), mI = new THREE.Matrix4(), mN = new THREE.Matrix3(), cp = new THREE.Vector3(), cpAll = new THREE.Vector3(1e9, 0, 0);

    // ================= 少面版的倉庫 =================
    var lodMap = new WeakMap(), wait = [], data = null, dataState = 0, pend = [], thinJob = null;
    function lodOf(g, sc) {
      var L = lodMap.get(g); if (L) return L;
      L = { lv: [] }; lodMap.set(g, L);
      var t = tris(g); if (t < 90 || g.attributes.position.count > 65535 || g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return L;
      var q = { g: g, L: L, sc: sc || 1, t: t }; if (dataState < 2) pend.push(q); else resolve(q); return L;
    }
    function resolve(q) {
      var e = data && data.map.get(hashGeo(q.g));
      if (e && e.nv === q.g.attributes.position.count) { q.L.lv = e.lv.map(function (l) { return new Lv(l); }); return; }
      if (q.t >= 260) { q.n = 0; wait.push(q); }
    }
    function Lv(l) { this.err = l[0]; this.cnt = l[1]; this.off = l[2]; this.geo = this._ix = null; }   // 用到這一級才解開
    Object.defineProperty(Lv.prototype, 'ix', { get: function () { return this._ix || (this._ix = decode(this.cnt, this.off)); } });
    function decode(cnt, off) { var out = new Uint16Array(cnt), lo = data.lo, hi = data.hi, p = 0; for (var i = 0; i < cnt; i++) { var z = lo[off + i] | hi[off + i] << 8; p = p + (z & 1 ? -(z + 1 >> 1) : z >> 1) & 0xffff; out[i] = p; } return out; }
    api.setData = function (b64) {   // null＝讀不到，全部改成現場慢慢算
      function done() { dataState = 2; pend.splice(0).forEach(resolve); }
      if (!b64 || typeof DecompressionStream === 'undefined') { done(); return Promise.resolve(); }
      dataState = 1; var s = atob(b64), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(function (buf) {
        var hl = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), n = H.n, m = new Map(), off = 0;
        H.g.forEach(function (e) { m.set(e[0], { nv: e[1], lv: e.slice(2).map(function (l) { var r = [l[0] / 1e5, l[1], off]; off += l[1]; return r; }) }); });
        data = { map: m, lo: new Uint8Array(buf, 4 + hl, n), hi: new Uint8Array(buf, 4 + hl + n, n) }; done();
      }).catch(function (e) { console.warn('少面版資料讀取失敗，改成現場計算：', e); data = null; done(); });
    };
    function stepThin() {   // 對不到的：一格最多做 2 毫秒
      if (!thinJob) { if (!wait.length) return; wait.sort(function (a, b) { return b.t - a.t; }); var q = wait.shift(); thinJob = { q: q, i: q.g.boundingSphere && q.g.boundingSphere.radius * q.sc < 1.6 ? 0 : 1, last: q.t, it: null }; }
      var t0 = clock(), J = thinJob;
      do {
        if (!J.it) { if (J.i >= ERR.length) { thinJob = null; api.rev2 = 1; return; } J.err = ERR[J.i++] / J.q.sc; J.it = root.IslandThin.thin(J.q.g, J.err, 1200, SOFT[J.i - 1]); }
        var r = J.it.next(); if (r.done) { J.it = null; if (worth(r.value.length / 3, J.last)) { J.last = r.value.length / 3; J.q.L.lv.push({ err: J.err, ix: r.value, geo: null }); } }
      } while (clock() - t0 < 1.2 && thinJob);
    }
    // 這個距離可以用第幾級（-1＝原本的）。cur：現在用的，避免在邊界來回跳
    function pick(L, sc, d, cur, tol) {
      var w = -1; for (var i = 0; i < L.lv.length; i++) if (L.lv[i].err * sc <= d * tol * (i > cur ? 0.92 : 1.04)) w = i; return w;
    }

    // ================= 合併池的共用材質：每個頂點記「我是第幾號材質」，顏色、發光、粗糙度查表 =================
    var PW = 256, PH = 12, pal = new Float32Array(PW * PH * 4), palT = new THREE.DataTexture(pal, PW, PH, THREE.RGBAFormat, THREE.FloatType), slots = [], slotOf = new WeakMap(), palU = { value: palT };
    palT.minFilter = palT.magFilter = THREE.NearestFilter; palT.generateMipmaps = false; palT.needsUpdate = true;
    var MAPS = ['map', 'lightMap', 'aoMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'envMap'];
    function poolable(m) {
      if (!m || !m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.onBeforeCompile !== baseOBC || m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.wireframe || m.polygonOffset || !m.visible || !m.colorWrite || !m.depthWrite || !m.depthTest || m.blending !== THREE.NormalBlending || !m.toneMapped || m.side === THREE.BackSide || m.fog === false) return false;
      for (var i = 0; i < MAPS.length; i++) if (m[MAPS[i]]) return false;
      return slotOf.has(m) || slots.length < PW * 4;
    }
    function slot(m) { var i = slotOf.get(m); if (i === undefined) { i = slots.length; slots.push(m); slotOf.set(m, i); palPut(i, m); } return i; }
    function palPut(i, m) {
      var a = ((i >> 8) * 3 * PW + (i & 255)) * 4, b = a + PW * 4, c = b + PW * 4, k = m.emissiveIntensity, ch = false;
      function put(j, v) { v = Math.fround(v); if (pal[j] !== v) { pal[j] = v; ch = true; } }
      put(a, m.color.r); put(a + 1, m.color.g); put(a + 2, m.color.b); put(a + 3, m.envMapIntensity); put(b, m.emissive.r * k); put(b + 1, m.emissive.g * k); put(b + 2, m.emissive.b * k); put(b + 3, m.roughness); put(c, m.metalness);
      if (ch) palT.needsUpdate = true;
    }
    var VH = 'attribute vec4 aPC;\nuniform highp sampler2D uPal;\nvarying vec4 vPC;\nvarying vec4 vPE;\nvarying float vPM;\n',
      VB = '\n{ float pi = floor(aPC.w * 65535.0 + 0.5), py = floor(pi / 256.0), px = (pi - py * 256.0 + 0.5) / 256.0; vec4 p0 = texture2D(uPal, vec2(px, (py * 3.0 + 0.5) / 12.0)); vPC = vec4(p0.rgb * aPC.rgb * 2.0, p0.a); vPE = texture2D(uPal, vec2(px, (py * 3.0 + 1.5) / 12.0)); vPM = texture2D(uPal, vec2(px, (py * 3.0 + 2.5) / 12.0)).r; }\n';
    function poolPatch(sh) {
      sh.uniforms.uPal = palU;
      sh.vertexShader = VH + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>' + VB);
      sh.fragmentShader = 'varying vec4 vPC;\nvarying vec4 vPE;\nvarying float vPM;\n' + sh.fragmentShader
        .replace('#include <envmap_common_pars_fragment>', THREE.ShaderChunk.envmap_common_pars_fragment.replace('uniform float envMapIntensity;', '#define envMapIntensity vPC.w'))
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPC.rgb;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPE.w;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPM;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vPE.rgb;');
    }
    var poolMats = new Map();
    function poolMat(side, flat) {
      var k = side + '|' + flat, m = poolMats.get(k); if (m) return m;
      m = new THREE.MeshStandardMaterial({ side: side, flatShading: flat }); m.onBeforeCompile = function (sh) { poolPatch(sh); }; m.customProgramCacheKey = function () { return 'litepool'; }; m.userData.inkPlain = poolPatch; m.name = 'pool'; poolMats.set(k, m); return m;
    }

    // ================= 哪些東西可以進池 =================
    function matOf(m) { var a = m.material; return a && a.seeSrc || a; }
    function geoOf(m) { var r = m.userData.ltS; return r && m.geometry === r.cur ? r.g : m.geometry; }
    function verOf(g) { var a = g.attributes, v = 0; for (var k in a) v += a[k].version || 0; return v + (g.index ? g.index.version : 0); }
    function chainVisible(x) { for (var p = x; p; p = p.parent) if (!p.visible) return false; return true; }
    function inScene(x) { while (x.parent) x = x.parent; return x === scene; }
    function near0(m) { return Math.abs(m.matrixWorld.elements[12]) < 1000; }
    function eligible(m) {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh) return false; var u = m.userData; if (u.isInk || u.noBatch || u.sbMerged || u.noPool || u.sbM && !u.sbM.pending) return false;
      if (Array.isArray(m.material) || !poolable(matOf(m)) || m.onBeforeRender !== baseOBR || m.customDepthMaterial || !m.frustumCulled || m.renderOrder !== 0) return false;
      var g = m.geometry; if (!g || g.isInstancedBufferGeometry || !g.attributes.position || !g.attributes.normal || g.morphAttributes && Object.keys(g.morphAttributes).length) return false;
      if (g.attributes.position.count > 30000 || g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
      return near0(m) && !skipFn(m);
    }
    api.takes = function (m) { return api.on && !!(m.userData.lt || eligible(m)); };   // static-batch.js 問：這件你要管嗎

    // ================= 掃描 =================
    var cand = new Map(), pools = [], byKey = new Map(), queue = [], tScan = 2.2, solo = [], soloSet = new Set();
    function maxScale(e) { return Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])); }
    function sameM(a, b) { for (var i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-5) return false; return true; }
    function scan() {
      var seen = new Set(), glow = [], two = new Map();
      (function walk(p) {
        for (var i = 0; i < p.children.length; i++) {
          var m = p.children[i]; if (!m.visible) continue; walk(m);
          if (m.isSprite) { glow.push(m); continue; }
          if (!m.isMesh) continue; var u = m.userData, mm = m.material;
          if (mm.transparent && mm.side === THREE.DoubleSide && mm.forceSinglePass === false) { if (mm.blending === THREE.AdditiveBlending || FLAT[m.geometry.type] && !m.isInstancedMesh && mm.onBeforeCompile === baseOBC) { if (!two.has(mm)) two.set(mm, true); } else two.set(mm, false); }
          if (u.lt) { if (u.lt.st === 2) soloAdd(m); continue; }
          if (!eligible(m)) { soloAdd(m); continue; }
          seen.add(m); var c = cand.get(m), mw = m.matrixWorld.elements, g = m.geometry, mt = matOf(m), ver = verOf(g);
          if (!c) { cand.set(m, { mw: new Float32Array(mw), mt: mt, g: g, ver: ver, n: 0, k: 0 }); continue; }
          if (c.mt === mt && c.g === g && c.ver === ver && sameM(c.mw, mw)) c.n++; else { c.n = 0; c.mw.set(mw); c.mt = mt; c.g = g; c.ver = ver; if (++c.k > 2) soloAdd(m); }
        }
      })(scene);
      var by2 = new Map(); two.forEach(function (ok, m) {
        if (!ok) return; var pr = renderer.properties.get(m).currentProgram; if (!pr) { m.forceSinglePass = true; m.needsUpdate = true; return; }
        var l = by2.get(pr.cacheKey); if (!l) by2.set(pr.cacheKey, l = []); l.push(m);
      }); twoL = Array.from(by2.values());   // 平面、相加混色：正反面分兩次畫沒有差別，畫一次就好（three.js 預設畫兩次，而且每格都要重查一次程式）
      cand.forEach(function (c, m) { if (!seen.has(m)) cand.delete(m); });
      var groups = new Map(), Z = 128, MAXV = 60000;
      cand.forEach(function (c, m) {
        if (c.n < 1 || busy.has(m)) return; var g = m.geometry, mt = c.mt; if (!g.boundingSphere) g.computeBoundingSphere();
        vA.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld); var ie = m.userData.inkE, cat = ie && !ie.dead ? ie.cat : '';
        var key = [mt.side, mt.flatShading ? 1 : 0, renderer.shadowMap.enabled ? (m.castShadow ? 1 : 0) + (m.receiveShadow ? 2 : 0) : '', cat, Math.floor((vA.x + Z / 2) / Z), Math.floor((vA.z + Z / 2) / Z)].join('|');
        var a = groups.get(key); if (!a) groups.set(key, a = { key: key, cat: cat, list: [], nv: 0 }); a.list.push(m); a.nv += g.attributes.position.count;
      });
      groups.forEach(function (a) {
        if (queue.some(function (q) { return q.key === a.key; })) return; var part = null, nv = 0;
        a.list.forEach(function (m) { var n = m.geometry.attributes.position.count; if (!part || nv + n > MAXV) { part = { key: a.key, cat: a.cat, list: [] }; queue.push(part); nv = 0; } part.list.push(m); nv += n; });
      });
      // 同一格分批進來的（模型陸續讀好），小塊的合成一塊
      byKey.forEach(function (l, key) {
        if (l.length < 2 || groups.has(key) || queue.some(function (q) { return q.key === key; })) return;
        var pick2 = [], nv = 0; l.slice().sort(function (a, b) { return a.nv - b.nv; }).forEach(function (p) { if (tNow - p.born > 5 && nv + p.nv <= MAXV && p.mem.every(function (r) { return r.st !== 2; })) { nv += p.nv; pick2.push(p); } });
        if (pick2.length > 1) queue.push({ key: key, cat: l[0].cat, list: [], join: pick2 });
      });
      pickGlow(glow);
    }

    // ================= 新材質輪流編 =================
    // 顯示卡第一次用到一種新材質要先編譯，會停一下。一次只編一種：站著、捏角色時間隔短，走動中間隔長；還沒輪到的照原本畫
    var warmed = new Set(), lastW = -9, twoL = [], wCam = null, wVP = new THREE.Vector4();
    function may() { return tNow - lastW > (o.still && o.still() ? 0.35 : 2.5); }
    function kindOf(key) { return key.split('|').slice(0, 2).join('|'); }
    function warmUp(me) {   // 用 1×1 的小畫面先畫一次，材質就編好了
      if (!wCam) { wCam = new THREE.PerspectiveCamera(); wCam.layers.set(27); } scene.traverse(function (l) { if (l.isLight) l.layers.enable(27); });
      var sm = renderer.shadowMap, k0 = me.layers.mask, v0 = me.visible, f0 = me.frustumCulled, a0 = sm.autoUpdate, n0 = sm.needsUpdate, w0 = scene.matrixWorldAutoUpdate;
      me.layers.enable(27); me.visible = true; me.frustumCulled = false; sm.autoUpdate = sm.needsUpdate = false; scene.matrixWorldAutoUpdate = false;
      renderer.getViewport(wVP); renderer.setViewport(0, 0, 1, 1); renderer.render(scene, wCam); renderer.setViewport(wVP);
      me.layers.mask = k0; me.visible = v0; me.frustumCulled = f0; sm.autoUpdate = a0; sm.needsUpdate = n0; scene.matrixWorldAutoUpdate = w0;
    }
    function nextJob() { for (var i = 0; i < queue.length; i++) if (warmed.has(kindOf(queue[i].key))) return i; return may() ? 0 : -1; }
    function stepTwo() { if (!twoL.length || job || !may()) return; twoL.shift().forEach(function (m) { m.forceSinglePass = true; m.needsUpdate = true; }); lastW = tNow; }

    // ================= 建池 =================
    var busy = new Set(), job = null, FLAT = { PlaneGeometry: 1, CircleGeometry: 1, RingGeometry: 1, ShapeGeometry: 1 };
    function* build(a) {
      var list = a.list.filter(function (m) { return !m.userData.lt && eligible(m) && inScene(m); });
      if (a.join) a.join.forEach(function (p) { p.mem.forEach(function (r) { if (!r.gone) list.push(r.m); }); });
      if (!list.length) return;
      var nv = 0, ni = 0, ctr = new THREE.Vector3(), bb = new THREE.Box3();
      list.forEach(function (m) { busy.add(m); var g = geoOf(m); nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; if (!g.boundingSphere) g.computeBoundingSphere(); vA.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld); bb.expandByPoint(vA); });
      bb.getCenter(ctr);
      var geo = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), N = new Int16Array(nv * 4), K = new Uint16Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); geo.setAttribute('aPC', new THREE.BufferAttribute(K, 4, true));
      var ia = new THREE.BufferAttribute(I, 1); ia.setUsage(THREE.DynamicDrawUsage); geo.setIndex(ia);
      var mt = matOf(list[0]), me = new THREE.Mesh(geo, poolMat(mt.side, !!mt.flatShading)), p = { key: a.key, cat: a.cat, mesh: me, geo: geo, ia: ia, mem: [], dirty: true, born: tNow, ctr: ctr, nv: nv };
      me.position.copy(ctr); me.updateMatrix(); me.matrixAutoUpdate = false; me.name = 'pool'; me.castShadow = list[0].castShadow; me.receiveShadow = list[0].receiveShadow; me.raycast = function () {};
      me.userData.sbMerged = me.userData.noOcc = me.userData.noCull = me.userData.noBatch = me.userData.ltPool = true; me.userData.seeTest = function (c, d, len) { return seeTest(p, c, d, len); };
      var vo = 0, R = 0; yield;
      for (var i = 0; i < list.length; i++) {
        var m = list[i], g = geoOf(m); if (!m.parent || vo + g.attributes.position.count > nv) { busy.delete(m); continue; }
        var r = { p: p, m: m, vo: vo, g: g, nv: g.attributes.position.count, c: new THREE.Vector3(), R: 0, b0: new THREE.Vector3(), b1: new THREE.Vector3(), sc: 1, st: 0, off: false, in: false, lv: -1, t: 0 };
        vo += r.nv; bake(r); r.lod = lodOf(g, r.sc); p.mem.push(r); R = Math.max(R, r.c.distanceTo(ctr) + r.R); yield;
      }
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R + 0.5); geo.boundingBox = new THREE.Box3(new THREE.Vector3(-R, -R, -R), new THREE.Vector3(R, R, R));
      while (o.ready && !o.ready(me)) yield 1;   // 第 10 批：材質在背景編，編好才換上（不會閃一下不見）
      // 到這裡才一次換上
      if (a.join) a.join.forEach(function (q) { q.mem.forEach(function (r) { if (!r.gone) delete r.m.userData.lt; }); drop(q); });
      memo.clear(); p.mem.forEach(function (r) { busy.delete(r.m); cand.delete(r.m); if (r.m.userData.lt) { r.gone = true; return; } r.m.userData.lt = r; r.st = Math.min(2, state(r)); if (soloSet.has(r.m)) soloDrop(r.m); hide(r, r.st !== 2); });
      scene.add(me); me.updateMatrixWorld(true); pools.push(p); if (!byKey.has(a.key)) byKey.set(a.key, []); byKey.get(a.key).push(p);
      select(p, true); assemble(p); if (a.cat && ink) ink.add(me, a.cat); api.rev++;
      var kd = kindOf(a.key); if (!warmed.has(kd)) { warmed.add(kd); warmUp(me); lastW = tNow; }
    }
    function stepBuild() {
      var t0 = clock(); do { if (!job) { var nj = queue.length ? nextJob() : -1; if (nj < 0) return; job = build(queue.splice(nj, 1)[0]); } var jn = job.next(); if (jn.done) job = null; else if (jn.value) return; } while (clock() - t0 < 2.5);
    }
    // 「鏡頭有沒有被擋」：整塊池子很大，要一件一件看
    function seeTest(p, c, d, len) {
      for (var i = 0; i < p.mem.length; i++) {
        var r = p.mem[i]; if (r.gone || r.st || r.off) continue; vA.copy(r.c).sub(c); var t = Math.max(0, Math.min(len, vA.dot(d))), R = r.R + 1.2; if (vA.addScaledVector(d, -t).lengthSq() > R * R) continue; if (r.R < 2.5) return true;
        var lo = 0, hi = len, ok = true; for (var q = 0; q < 3 && ok; q++) { var x = 'xyz'[q], v = d[x], mn = r.b0[x] - 1.2 - c[x], mx = r.b1[x] + 1.2 - c[x]; if (Math.abs(v) < 1e-6) { if (mn > 0 || mx < 0) ok = false; } else { var u = mn / v, w = mx / v; if (u > w) { var h = u; u = w; w = h; } lo = Math.max(lo, u); hi = Math.min(hi, w); if (lo > hi) ok = false; } }
        if (ok) return true;
      }
      return false;
    }
    function drop(p) { if (ink && ink.remove) ink.remove(p.mesh); scene.remove(p.mesh); p.geo.dispose(); if (p.ig) p.ig.dispose(); if (p.sg) p.sg.dispose(); pools.splice(pools.indexOf(p), 1); var l = byKey.get(p.key); l.splice(l.indexOf(p), 1); if (!l.length) byKey.delete(p.key); }
    function bake(r) {   // 把這一件的頂點寫進池裡
      var m = r.m, g = r.g, p = r.p, A = p.geo.attributes, P = A.position.array, N = A.normal.array, K = A.aPC.array, ps = g.attributes.position, ns = g.attributes.normal, cs = g.attributes.color, mt = matOf(m), vc = cs && mt.vertexColors, id = slot(mt), n = r.nv, o0 = r.vo;
      mA.copy(m.matrixWorld); mN.getNormalMatrix(mA); r.flip = mA.determinant() < 0; r.mt = mt; r.mw = r.mw || new Float32Array(16); r.mw.set(m.matrixWorld.elements); r.par = m.parent; r.ver = verOf(g); r.cs = m.castShadow; r.rs = m.receiveShadow;
      for (var i = 0; i < n; i++) {
        vA.fromBufferAttribute(ps, i).applyMatrix4(mA); var j = (o0 + i) * 3; P[j] = vA.x - p.ctr.x; P[j + 1] = vA.y - p.ctr.y; P[j + 2] = vA.z - p.ctr.z;
        vA.fromBufferAttribute(ns, i).applyMatrix3(mN).normalize(); j = (o0 + i) * 4; N[j] = vA.x * 32767; N[j + 1] = vA.y * 32767; N[j + 2] = vA.z * 32767;
        K[j] = vc ? Math.min(65535, cs.getX(i) * 32767.5 + 0.5) : 32768; K[j + 1] = vc ? Math.min(65535, cs.getY(i) * 32767.5 + 0.5) : 32768; K[j + 2] = vc ? Math.min(65535, cs.getZ(i) * 32767.5 + 0.5) : 32768; K[j + 3] = id;
      }
      A.position.needsUpdate = A.normal.needsUpdate = A.aPC.needsUpdate = true;
      if (!g.boundingSphere) g.computeBoundingSphere(); r.sc = maxScale(m.matrixWorld.elements); r.c.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld); r.R = g.boundingSphere.radius * r.sc; if (!g.boundingBox) g.computeBoundingBox(); bbx.copy(g.boundingBox).applyMatrix4(m.matrixWorld); r.b0.copy(bbx.min); r.b1.copy(bbx.max);
      var fig = false; for (var q = m; q; q = q.parent) if (q.userData.isFig) fig = true;
      r.far = r.R < 1.5 && !m.userData.noCull ? Math.max(fig ? 32 : 16, r.R * (low ? 130 : 200)) : 1e9;
    }
    function setMask(m, k) { m.layers.mask = k; for (var i = 0; i < m.children.length; i++) if (m.children[i].userData.isInk) m.children[i].layers.mask = k; }
    function hide(r, on) { setMask(r.m, on ? HIDE_MASK : r.off ? 2 : 1); }

    // ================= 每一件現在該怎麼畫 =================
    var memo = new Map(), bbx = new THREE.Box3(), fr = new THREE.Frustum();
    // 在不在鏡頭裡：a＝多留幾公尺，k＝離越遠多留越多（轉頭時不用每格重排）
    function inView(r, a, k) { var c = r.c, d = c.distanceTo(cp); var m = -(r.R + a + d * k); for (var i = 0; i < 4; i++) if (fr.planes[i].distanceToPoint(c) < m) return false; return true; }
    function sameQ(a, b) { return Math.abs(a[12] - b[12]) < 1e-5 && Math.abs(a[13] - b[13]) < 1e-5 && Math.abs(a[14] - b[14]) < 1e-5 && Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[5] - b[5]) < 1e-5 && Math.abs(a[8] - b[8]) < 1e-5; }
    function state(r, deep) {   // 0＝沒變，1＝被藏起來，2＝被改動（移動、換材質、變淡…）
      var m = r.m; if (m.parent !== r.par || !r.par) return 3;
      if (matOf(m) !== r.mt || r.mt.transparent || geoOf(m) !== r.g || deep !== false && verOf(r.g) !== r.ver || m.castShadow !== r.cs || m.receiveShadow !== r.rs) return 2;
      if (!m.visible) return 1; var v = memo.get(r.par); if (v === undefined) { v = chainVisible(r.par); memo.set(r.par, v); } if (!v) return 1;
      return sameQ(m.matrixWorld.elements, r.mw) ? 0 : 2;
    }
    function check(p, deep) {
      for (var i = 0; i < p.mem.length; i++) {
        var r = p.mem[i]; if (r.gone) continue; var s = state(r, deep);
        if (s === 3) { if (!inScene(r.m)) { r.gone = true; p.dirty = true; delete r.m.userData.lt; setMask(r.m, 1); continue; } s = 2; r.par = r.m.parent; }
        if (r.st === 2) {
          if (s === 0 || s === 1) { r.t += 1; if (r.t > 4) back(r); }
          else {   // 停下來了就重新記住新的樣子
            var mw = r.m.matrixWorld.elements; if (!r.w) r.w = new Float32Array(16); var vv = verOf(geoOf(r.m));
            if (sameM(r.w, mw) && r.wv === vv && r.wm === matOf(r.m)) r.t2 = (r.t2 || 0) + 1; else { r.t2 = 0; r.w.set(mw); r.wv = vv; r.wm = matOf(r.m); }
            r.t = 0; if (r.t2 > 11 && !(r.n > 11) && geoOf(r.m) === r.g && chainVisible(r.m) && poolable(r.wm) && r.wm.side === p.mesh.material.side && !!r.wm.flatShading === p.mesh.material.flatShading) { soloDrop(r.m); bake(r); back(r); }
          }
        } else if (s === 2) { r.st = 2; r.t = r.t2 = 0; if (!sameM(r.m.matrixWorld.elements, r.mw)) r.n = (r.n || 0) + 1; hide(r, false); p.dirty = p.now = true; api.rev++; }
        else if (s !== r.st) { r.st = s; p.dirty = p.now = true; }
        if (r.st !== 2 && r.m.layers.mask !== HIDE_MASK) hide(r, true);   // 別的程式重設了圖層
      }
    }
    function back(r) { soloDrop(r.m); r.st = 0; r.t = r.t2 = 0; hide(r, true); r.p.dirty = r.p.now = true; api.rev++; }
    function inkFar(c) { return ink.CATS[c].far * (ink.quality === 'high' ? 1 : 0.7) + 1; }
    function boxDist(r) { var a = Math.max(r.b0.x - cp.x, 0, cp.x - r.b1.x), b = Math.max(r.b0.y - cp.y, 0, cp.y - r.b1.y), c = Math.max(r.b0.z - cp.z, 0, cp.z - r.b1.z); return Math.sqrt(a * a + b * b + c * c); }
    function select(p, first) {   // 依距離選少面版、離遠不畫
      for (var i = 0; i < p.mem.length; i++) {
        var r = p.mem[i]; if (r.gone) continue; var d0 = r.c.distanceTo(cp), off = d0 > r.far * (r.off ? 0.92 : 1), lv = pick(r.lod, r.sc, Math.max(0.2, boxDist(r)), first ? 9 : r.lv, TOL);
        if (off !== r.off) { r.off = off; if (r.st === 2) hide(r, false); else p.dirty = true; } if (lv !== r.lv) { r.lv = lv; if (!off) p.dirty = true; }
        if (p.cat && ink) { var nr = boxDist(r) < inkFar(p.cat) * (r.nr ? 1.06 : 1); if (nr !== r.nr) { r.nr = nr; p.now = p.now || !off; } }
      }
    }
    function seenNow(r) { var c = r.c, m = -(r.R + 0.4); for (var i = 0; i < 4; i++) { var q = fr.planes[i], n = q.normal; if (n.x * c.x + n.y * c.y + n.z * c.z + q.constant < m) return false; } return true; }
    function look(p) {   // 轉頭：有看得見卻沒排進去的零件，這一格馬上重排
      if (p.now) return; for (var i = 0; i < p.mem.length; i++) { var r = p.mem[i]; if (!r.in && !r.gone && !r.st && !r.off && seenNow(r)) { p.now = true; return; } }
    }
    function waste(p) { var w = 0; for (var i = 0; i < p.mem.length; i++) { var r = p.mem[i]; if (r.in && !inView(r, 2, 0.34)) w += r.k; } return w > 900 || w > p.k * 0.3 && w > 90; }
    function put(I, k, r) {   // 把一件的三角形寫進清單
      var g = r.g, ix = r.lv < 0 ? g.index && g.index.array : r.lod.lv[r.lv].ix, n = r.lv < 0 && g.index ? g.index.count : ix ? ix.length : r.nv, o0 = r.vo, j; r.k = n;
      if (r.flip) for (j = 0; j < n; j += 3) { I[k++] = o0 + (ix ? ix[j] : j); I[k++] = o0 + (ix ? ix[j + 2] : j + 2); I[k++] = o0 + (ix ? ix[j + 1] : j + 1); }
      else if (ix) for (j = 0; j < n; j++) I[k++] = o0 + ix[j]; else for (j = 0; j < n; j++) I[k++] = o0 + j;
      return k;
    }
    function flush(geo, k) { var a = geo.index; geo.setDrawRange(0, k); a.updateRange.offset = 0; a.updateRange.count = k || 1; a.needsUpdate = true; }
    function sub(p) {   // 同一份頂點、另一份三角形清單（描邊、陰影各用各的）
      var g = new THREE.BufferGeometry(); g.attributes = p.geo.attributes; g.boundingSphere = p.geo.boundingSphere; g.boundingBox = p.geo.boundingBox; var ia = new THREE.BufferAttribute(new p.ia.array.constructor(p.ia.array.length), 1); ia.setUsage(THREE.DynamicDrawUsage); g.setIndex(ia); g.setDrawRange(0, 0); return g;
    }
    function assemble(p) {
      var k = 0, i, r; if (p.dirty) p.sd = true; p.dirty = p.now = false;
      for (i = 0; i < p.mem.length; i++) { r = p.mem[i]; r.in = !(r.gone || r.st || r.off) && inView(r, 1.5, 0.26); if (r.in) k = put(p.ia.array, k, r); }
      flush(p.geo, k); p.mesh.visible = k > 0; p.k = k;
      if (!p.cat || !p.mesh.userData.inkE) return; var h = p.mesh.userData.inkE.hull; if (!h) return; if (!p.ig) p.ig = sub(p); if (h.geometry !== p.ig) h.geometry = p.ig;
      k = 0; for (i = 0; i < p.mem.length; i++) { r = p.mem[i]; if (r.in && r.nr) k = put(p.ig.index.array, k, r); } flush(p.ig, k);
    }
    // 陰影：只畫光照範圍裡的
    var sun = o.sun, sf = null;
    if (sun && sun.shadow) { var sm = renderer.shadowMap, sr = sm.render; sm.render = function (l, sc, c) {
      if (!sm.enabled || !l.length || (!sm.autoUpdate && !sm.needsUpdate) || asleep || !api.on || sc !== scene) return sr(l, sc, c);
      sf = sun.shadow.getFrustum().planes; var L = [], i, k, r; function hit(r, a) { for (var q = 0; q < 6; q++) if (sf[q].distanceToPoint(r.c) < -(r.R + a)) return false; return true; }
      for (i = 0; i < pools.length; i++) {
        var p = pools[i]; if (!p.mesh.castShadow) continue; if (!p.sg) { p.sg = sub(p); p.sd = true; }
        if (!p.sd) for (k = 0; k < p.mem.length; k++) { r = p.mem[k]; if (!r.is && !r.gone && !r.st && !r.off && hit(r, 0.5)) { p.sd = true; break; } }
        if (p.sd) { p.sd = false; var n = 0; for (k = 0; k < p.mem.length; k++) { r = p.mem[k]; r.is = !(r.gone || r.st || r.off) && hit(r, 5); if (r.is) n = put(p.sg.index.array, n, r); } flush(p.sg, n); p.sk = n; }
        L.push(p, p.mesh.visible); p.mesh.geometry = p.sg; p.mesh.visible = p.sk > 0;
      }
      sr(l, sc, c); for (i = 0; i < L.length; i += 2) { L[i].mesh.geometry = L[i].geo; L[i].mesh.visible = L[i + 1]; }
    }; }

    // ================= 單件：人物、骨架、變淡中的建築 =================
    function soloAdd(m) {
      if (soloSet.has(m)) return; var u = m.userData; if (u.ltL || u.isInk || u.sbMerged || u.noLite || u.sbM || Array.isArray(m.material) || m.isInstancedMesh || m.material.isShaderMaterial) return;
      var g = m.geometry; if (!g || g.isInstancedBufferGeometry || !g.attributes.position || !g.attributes.normal || g.groups.length > 1 || tris(g) < 300 || !near0(m) || skipFn(m)) return;
      if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius > 40 && tris(g) > 4000 && !m.castShadow) { landAdd(m, g); return; } soloSet.add(m); var s = { m: m, g: g, cur: g, lv: -1, L: null, k: g.attributes.aT || m.isSkinnedMesh ? 0.6 : 1 }; m.userData.ltS = s; solo.push(s);
    }
    // 主島地面：很大一片，一定有一半在鏡頭後面。切成 12 公尺一格，只畫看得到的格子（形狀完全不變）
    var land = [];
    function landAdd(m, g) {
      var ix = g.index, n = ix ? ix.count : g.attributes.position.count, by = new Map(), ps = g.attributes.position; m.updateWorldMatrix(true, false);
      for (var i = 0; i < n; i += 3) { vA.set(0, 0, 0); for (var j = 0; j < 3; j++) { vB.fromBufferAttribute(ps, ix ? ix.getX(i + j) : i + j); vA.addScaledVector(vB, 1 / 3); } vA.applyMatrix4(m.matrixWorld); var k = Math.floor(vA.x / 12) + '_' + Math.floor(vA.z / 12), c = by.get(k); if (!c) by.set(k, c = { l: [], bb: new THREE.Box3(), in: false }); for (j = 0; j < 3; j++) { var v = ix ? ix.getX(i + j) : i + j; c.l.push(v); c.bb.expandByPoint(vB.fromBufferAttribute(ps, v).applyMatrix4(m.matrixWorld)); } }
      var a = altGeo(g, { ix: ps.count > 65535 ? new Uint32Array(n) : new Uint16Array(n) }), q = { m: m, g: g, a: a, c: [], n: 0 }; a.index.setUsage(THREE.DynamicDrawUsage);
      by.forEach(function (c) { var s = c.bb.getBoundingSphere(new THREE.Sphere()); q.c.push({ ix: c.l, c: s.center, R: s.radius, in: false }); }); m.geometry = a; m.userData.ltL = q; land.push(q);
      m.raycast = function (rc, h) { var g0 = this.geometry; this.geometry = q.g; THREE.Mesh.prototype.raycast.call(this, rc, h); this.geometry = g0; };
    }
    function landDrop(q) { if (q.m.geometry === q.a) q.m.geometry = q.g; delete q.m.raycast; delete q.m.userData.ltL; q.a.index = null; }
    function stepLand() {
      for (var i = 0; i < land.length; i++) {
        var q = land[i], go = false, w = 0, j, c; for (j = 0; j < q.c.length; j++) { c = q.c[j]; if (!c.in) { if (seenNow(c)) { go = true; break; } } else if ((frame & 7) === 0 && !inView(c, 2, 0.34)) w += c.ix.length; }
        if (!go && w < 1200) continue; var I = q.a.index.array, k = 0; for (j = 0; j < q.c.length; j++) { c = q.c[j]; c.in = inView(c, 1.5, 0.26); if (c.in) { I.set(c.ix, k); k += c.ix.length; } }
        q.a.setDrawRange(0, k); q.a.index.updateRange.offset = 0; q.a.index.updateRange.count = k || 1; q.a.index.needsUpdate = true;
      }
    }
    function soloSwap(s, g) { var m = s.m; m.geometry = s.cur = g; var u = m.userData; if (u.inkE && u.inkE.hull) u.inkE.hull.geometry = g; if (u.mate) u.mate.geometry = g; }
    function soloDrop(m) { var s = m.userData.ltS; if (!s) return; if (m.geometry === s.cur && s.cur !== s.g) soloSwap(s, s.g); delete m.userData.ltS; soloSet.delete(m); solo.splice(solo.indexOf(s), 1); }
    function altGeo(g, l) { if (l.geo) return l.geo; var a = new THREE.BufferGeometry(); a.attributes = g.attributes; a.morphAttributes = g.morphAttributes; a.morphTargetsRelative = g.morphTargetsRelative; a.boundingSphere = g.boundingSphere; a.boundingBox = g.boundingBox; a.userData = g.userData; a.setIndex(new THREE.BufferAttribute(l.ix, 1)); return (l.geo = a); }
    function stepSolo(i0, st) {
      for (var i = solo.length - 1; i >= 0; i--) {
        if (st > 1 && i % st !== i0) continue; var s = solo[i], m = s.m;
        if (!m.parent || m.userData.sbM && !m.userData.sbM.pending) { soloDrop(m); continue; }
        if (m.geometry !== s.cur) { s.g = s.cur = m.geometry; s.L = null; s.lv = -1; if (!s.g.boundingSphere) s.g.computeBoundingSphere(); }   // 別的程式換了幾何（換髮型…）
        if (!m.visible || m.layers.mask === HIDE_MASK) continue;
        var e = m.matrixWorld.elements, sc = maxScale(e); if (!s.L) s.L = lodOf(s.g, sc); if (!s.L.lv.length) continue;
        vA.copy(s.g.boundingSphere.center).applyMatrix4(m.matrixWorld); var d = Math.max(0.2, vA.distanceTo(cp) - s.g.boundingSphere.radius * sc), a = m.material, thinOut = m.userData.mate && a.transparent && a.opacity < 0.6;
        var lv = pick(s.L, sc, thinOut ? Math.max(d, 9) : d, s.lv, TOL * s.k * (thinOut ? a.opacity < 0.3 ? 5 : 2.5 : 1)); if (lv !== s.lv) { s.lv = lv; soloSwap(s, lv < 0 ? s.g : altGeo(s.g, s.L.lv[lv])); }
      }
    }

    // ================= 遠處的光點一次畫完 =================
    var GL = null, glowL = [], GN = 320;
    function pickGlow(l) {
      var old = glowL; glowL = l.filter(function (s) { var m = s.material; return (s.userData.ltG || s.layers.mask === 1) && m.map === o.glowTex && m.blending === THREE.AdditiveBlending && !m.depthWrite && m.depthTest && m.fog && m.sizeAttenuation && !m.rotation && s.renderOrder === 0 && near0(s) && s.center.x === 0.5 && s.center.y === 0.5; });
      old.forEach(function (s) { if (s.userData.ltG && glowL.indexOf(s) < 0) { s.userData.ltG = false; s.layers.mask = 1; } });
    }
    function mkGlow() {
      var geo = new THREE.InstancedBufferGeometry(), pg = new THREE.PlaneGeometry(1, 1), S = THREE.ShaderLib.sprite; geo.index = pg.index; geo.setAttribute('position', pg.attributes.position); geo.setAttribute('uv', pg.attributes.uv);
      GL = { P: new THREE.InstancedBufferAttribute(new Float32Array(GN * 4), 4), S: new THREE.InstancedBufferAttribute(new Float32Array(GN * 4), 4), H: new THREE.InstancedBufferAttribute(new Float32Array(GN), 1) }; [GL.P, GL.S, GL.H].forEach(function (a) { a.setUsage(THREE.DynamicDrawUsage); }); geo.setAttribute('iP', GL.P); geo.setAttribute('iS', GL.S); geo.setAttribute('iH', GL.H);
      var m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
        vertexShader: 'attribute vec4 iP; attribute vec4 iS; attribute float iH; varying vec2 vGU; varying vec4 vGS;\n#include <common>\n#include <fog_pars_vertex>\nvoid main() { vGU = uv; vGS = iS; vec4 mvPosition = viewMatrix * vec4(iP.xyz, 1.0); mvPosition.xy += position.xy * vec2(iP.w, iH); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
        fragmentShader: 'uniform sampler2D map; varying vec2 vGU; varying vec4 vGS;\n#include <common>\n#include <fog_pars_fragment>\nvoid main() { vec4 diffuseColor = vGS * texture2D(map, vGU); gl_FragColor = diffuseColor;\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n#include <fog_fragment>\n}' });
      m.uniforms.map.value = o.glowTex; GL.m = new THREE.Mesh(geo, m); GL.m.frustumCulled = false; GL.m.name = 'glows'; GL.m.raycast = function () {}; GL.m.matrixAutoUpdate = false; GL.m.userData.sbMerged = GL.m.userData.noOcc = GL.m.userData.noCull = GL.m.userData.noSee = true; scene.add(GL.m);
    }
    function stepGlow() {
      if (!glowL.length) { if (GL) GL.m.visible = false; return; } if (!GL) { if (job || !may()) return; mkGlow(); GL.m.visible = false; lastW = tNow; } if (!GL.ok) { if (o.ready && !o.ready(GL.m)) return; GL.ok = true; } camera.getWorldDirection(vB); var n = 0, P = GL.P.array, S = GL.S.array, H = GL.H.array;
      for (var i = 0; i < glowL.length; i++) {
        var s = glowL[i], e = s.matrixWorld.elements, dx = e[12] - cp.x, dy = e[13] - cp.y, dz = e[14] - cp.z, d = dx * dx + dy * dy + dz * dz, far = n < GN && d > (s.userData.ltG ? 225 : 289);   // 近的照原本畫（前後遮擋比較準）
        if (far !== !!s.userData.ltG) { s.userData.ltG = far; s.layers.mask = far ? HIDE_MASK : 1; } if (!far) continue;
        var m = s.material; if (m.opacity < 0.004 || dx * vB.x + dy * vB.y + dz * vB.z < 0) continue; if ((frame + i * 2) % 10 === 1 || s.userData.ltV === undefined) s.userData.ltV = chainVisible(s); if (!s.userData.ltV) continue; var w = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
        var k = n * 4; P[k] = e[12]; P[k + 1] = e[13]; P[k + 2] = e[14]; P[k + 3] = w; H[n] = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]); S[k] = m.color.r; S[k + 1] = m.color.g; S[k + 2] = m.color.b; S[k + 3] = m.opacity; n++;
      }
      GL.m.geometry.instanceCount = n; GL.m.visible = n > 0; if (n) { GL.P.updateRange.count = GL.S.updateRange.count = n * 4; GL.H.updateRange.count = n; GL.P.needsUpdate = GL.S.needsUpdate = GL.H.needsUpdate = true; }
      GL.m.matrixWorld.makeTranslation(cp.x + vB.x * 30, cp.y + vB.y * 30, cp.z + vB.z * 30);   // 畫的先後：當成 30 公尺外的東西
    }

    // ================= 每一格 =================
    var asleep = false, quiet = 0, cam0 = new Float64Array(16), fov0 = 0;
    api.update = function (dt) {
      if (!api.on) return; tNow += Math.min(dt || 0.016, 0.1); frame++;
      if (zoneFn() !== 'sky') { if (!asleep) { asleep = true; pools.forEach(function (p) { p.mesh.visible = false; }); if (GL) GL.m.visible = false; } return; }
      if (asleep) { asleep = false; cpAll.x = 1e9; pools.forEach(function (p) { p.dirty = p.now = true; }); }
      camera.updateMatrixWorld(); cp.setFromMatrixPosition(camera.matrixWorld); fr.setFromProjectionMatrix(mA.multiplyMatrices(camera.projectionMatrix, mI.copy(camera.matrixWorld).invert())); var i, p;
      for (i = frame & 1; i < slots.length; i += 2) palPut(i, slots[i]);
      memo.clear(); for (i = 0; i < pools.length; i++) if ((frame + i) % 4 === 0) check(pools[i], (frame + i) % 16 === 0);
      var ce = camera.matrixWorld.elements, turn = !sameQ(ce, cam0) || Math.abs(ce[2] - cam0[2]) + Math.abs(ce[6] - cam0[6]) + Math.abs(camera.fov - fov0) > 1e-5; if (turn) { cam0.set(ce); fov0 = camera.fov; }
      var all = cp.distanceToSquared(cpAll) > 9 || api.rev2; if (all) { cpAll.copy(cp); api.rev2 = 0; }
      for (i = 0; i < pools.length; i++) { p = pools[i]; if (all || (frame + i) % 8 === 0) { select(p); if (p.dirty || waste(p)) p.now = true; } if (p.cat && !p.ig && p.mesh.userData.inkE && p.mesh.userData.inkE.hull) p.now = true; if (turn || p.dirty) look(p); if (p.now) assemble(p); }
      stepSolo(frame % 6, all ? 1 : 6); if (turn || (frame & 7) === 0) stepLand();
      tScan -= dt; if (tScan <= 0) { tScan = tNow < 60 ? 1.4 : 3; scan(); } if (api.onQuiet && quiet < 2 && tNow > (quiet ? 25 : 6) && !queue.length && !job) { quiet++; api.onQuiet(); } stepBuild(); stepTwo();
      if (frame & 1) stepGlow(); if (dataState === 2) stepThin();
    };
    api.setOn = function (on) {   // 測試用：當場開關，新舊可以同一個畫面比
      if (on === api.on) return; api.on = on;
      if (!on) { pools.slice().forEach(function (p) { p.mem.forEach(function (r) { if (!r.gone) { hide(r, false); delete r.m.userData.lt; } }); drop(p); }); solo.slice().forEach(function (s) { soloDrop(s.m); }); land.splice(0).forEach(landDrop); glowL.forEach(function (s) { if (s.userData.ltG) { s.userData.ltG = false; s.layers.mask = 1; } }); if (GL) GL.m.visible = false; queue = []; job = null; busy.clear(); cand.clear(); api.rev++; }
    };
    api.stats = function () { var m = 0, k = 0, o2 = 0; pools.forEach(function (p) { m += p.mem.length; k += p.k / 3; p.mem.forEach(function (r) { if (r.st === 2) o2++; }); }); return { pools: pools.length, members: m, tris: k, out: o2, solo: solo.length, mats: slots.length, wait: wait.length + (thinJob ? 1 : 0), queue: queue.length + (job ? 1 : 0) + twoL.length, glow: glowL.length, data: dataState, verts: pools.reduce(function (a, p) { return a + p.nv; }, 0) }; };
    api.thinFlora = function (g, err) {   // 花的中距離版：顏色在 aC、葉或花瓣在 aLeaf
      var a = new THREE.BufferGeometry(), b = new THREE.BufferGeometry(); a.attributes = { position: g.attributes.position, normal: g.attributes.normal, color: g.attributes.aC }; if (g.attributes.aLeaf) a.attributes.aLeaf = g.attributes.aLeaf; a.index = g.index;
      Object.keys(g.attributes).forEach(function (k) { b.setAttribute(k, g.attributes[k]); }); b.setIndex(new THREE.BufferAttribute(root.IslandThin.run(a, err, 1), 1)); b.boundingSphere = g.boundingSphere; return b;
    };
    api.pools = pools; api.solo = solo; api.lodOf = lodOf; api.hashGeo = hashGeo; api.waiting = wait;
    return api;
  }
  root.IslandLite = { create: create, hashGeo: hashGeo, tris: tris, ERR: ERR, SOFT: SOFT, worth: worth };
})(typeof window !== 'undefined' ? window : globalThis);
