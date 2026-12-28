/* 不動物件自動合併（static batching）— 空靈島用，減少每一幀的繪圖次數
   做法：
   - 開場後每隔一陣子掃一次場景，找「一直沒動、不透明、一般材質」的網格。連續兩次掃描都沒變才算不動。
   - 同一個材質、同一格（40 公尺見方）的不動網格，不管原本在哪個群組，合併成一個網格（直接放在場景底下）。
   - 原本的網格留在原地（程式照樣找得到、可以改它），只是移到第 30 層，鏡頭和陰影看不到它。
   - 每一幀畫之前檢查所有原件和它往上每一層群組：位置、角度、大小、看不看得見、材質、幾何、圖層、父物件，只要有一件變了，
     那一組立刻拆回原樣（同一幀，不會閃）；之後又回到原樣就再合回去，一直不回來就拆掉整組重新合併（換世界時被藏起來的，回來後會再合併）。
   - 小東西（半徑 < 1.5 公尺）原本會「離遠就不畫」（detailCull），合併後改成整組判斷：組裡全部都太遠才不畫。
   three.js r149（全域 THREE）。拿掉這個檔案就回到原樣。

   用法：
     var SB = StaticBatch.create({ THREE, scene, camera, ink: INK, skip: function (o) { return 不要合併的物件; } });
     每一幀 render 前：SB.update(dt);
     detailCull 遇到 o.userData.sbM：SB.cull(o, off)，不要自己改它的圖層
     ?batch=off 可以關掉；__island.SB.stats() 看數字
*/
(function (root) {
  'use strict';
  var HIDE = 30, CELL = 40, MAXV = 4000, SCAN_EVERY = 1.6, FIRST_SCAN = 2.5, REJOIN = 0.4, PATIENCE = 8;

  function create(o) {
    var THREE = o.THREE || root.THREE, scene = o.scene, camera = o.camera, ink = o.ink, skipFn = o.skip || function () { return false; };
    var off = /[?&]batch=off/.test(location.search);
    var baseOBC = THREE.Material.prototype.onBeforeCompile, baseOBR = THREE.Object3D.prototype.onBeforeRender;
    var HIDE_MASK = 1 << HIDE;
    var cand = new Map();          // mesh → { sig, stable, ejects, cool }
    var batches = [], queue = [];  // 等著建的組
    var tScan = FIRST_SCAN, tNow = 0, frameNo = 0;
    var nodeMemo = new Map();      // 每一幀、每一組：節點 → 有沒有變（同一幀只算一次）
    var mA = new THREE.Matrix4(), mN = new THREE.Matrix3(), vA = new THREE.Vector3(), cp = new THREE.Vector3();

    // ---------- 判斷能不能合併 ----------
    function topOf(x) { var t = x; while (t.parent && !t.parent.isScene) t = t.parent; return t.parent && t.parent.isScene ? t : null; }
    function chainVisible(x, rootObj) { for (var p = x; p && p !== rootObj; p = p.parent) if (!p.visible) return false; return true; }
    function attrSig(g) {
      var ks = Object.keys(g.attributes).filter(function (k) { return k !== 'inkN'; }).sort();
      return ks.map(function (k) { return k + g.attributes[k].itemSize; }).join(',');
    }
    function matOf(m) { var a = m.material; return a && a.seeSrc || a; }   // 鏡頭穿透暫時換上的「挖洞版」算同一個材質
    function eligible(m) {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.isLine || m.isPoints || m.isSprite) return false;
      if (m.userData.isInk || m.userData.noBatch || m.userData.sbMerged || m.userData.sbM) return false;
      var mat = matOf(m); if (!mat || Array.isArray(mat)) return false;
      if (mat.transparent || mat.isShaderMaterial || mat.isRawShaderMaterial || mat.onBeforeCompile !== baseOBC || mat.isMeshDepthMaterial) return false;
      if (m.onBeforeRender !== baseOBR || m.customDepthMaterial || m.customDistanceMaterial) return false;
      var g = m.geometry; if (!g || !g.attributes.position || g.morphAttributes && Object.keys(g.morphAttributes).length) return false;
      if (g.attributes.position.count > MAXV || g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
      if (m.layers.mask !== 1 && m.layers.mask !== 2) return false;   // 第 0 層（平常）或第 1 層（離遠不畫）
      return true;
    }
    function verOf(g) { var a = g.attributes, v = 0; for (var k in a) v += a[k].version || 0; return v + (g.index ? g.index.version : 0); }

    // ---------- 節點快照：位置、角度、大小、可見、父物件（每一組各存一份） ----------
    function snapNode(n, snaps) {
      if (snaps.has(n)) return;
      snaps.set(n, { p: n.position.toArray(), q: n.quaternion.toArray(), s: n.scale.toArray(), v: n.visible, par: n.parent, m: n.matrixAutoUpdate ? null : n.matrix.elements.slice() });
    }
    function nodeSame(n, s) {
      var p = n.position, q = n.quaternion, c = n.scale;
      if (n.visible !== s.v || n.parent !== s.par) return false;
      if (p.x !== s.p[0] || p.y !== s.p[1] || p.z !== s.p[2]) return false;
      if (q.x !== s.q[0] || q.y !== s.q[1] || q.z !== s.q[2] || q.w !== s.q[3]) return false;
      if (c.x !== s.s[0] || c.y !== s.s[1] || c.z !== s.s[2]) return false;
      if (!n.matrixAutoUpdate) { var e = n.matrix.elements; for (var i = 0; i < 16; i++) if (e[i] !== s.m[i]) return false; }
      return true;
    }
    function chainSame(m, B) {   // 從 m 往上到最上層群組（不含）每一層都沒變
      for (var n = m; n && n !== B.rt; n = n.parent) {
        var r = nodeMemo.get(n);
        if (r === undefined) { var s = B.snaps.get(n); r = !!s && nodeSame(n, s); nodeMemo.set(n, r); }
        if (!r) return false;
      }
      return !!m.parent;
    }
    function snapChain(m, B) { for (var n = m; n && n !== B.rt; n = n.parent) snapNode(n, B.snaps); }
    function memberSig(m) {   // 掃描時比對用：世界矩陣＋材質＋幾何版本
      var rt = topOf(m); if (!rt) return null;
      m.updateWorldMatrix(true, false);
      return { rt: rt, e: m.matrixWorld.elements.map(function (x) { return Math.round(x * 1e5); }).join(','), mat: matOf(m), geo: m.geometry, ver: verOf(m.geometry), vis: chainVisible(m, scene) };
    }

    // ---------- 掃描 ----------
    function scan() {
      var seen = new Set(), walk = function (o, f) { if (o.kqOff) return; f(o); for (var i = 0; i < o.children.length; i++) walk(o.children[i], f); };
      walk(scene, function (m) {
        if (!m.isMesh) return;
        if (m.userData.sbM) { seen.add(m); return; }
        var c = cand.get(m);
        if (c && (c.cool > tNow || c.ejects >= 2)) { seen.add(m); return; }
        if (!eligible(m) || skipFn(m)) return;
        seen.add(m);
        var s = memberSig(m); if (!s || !s.vis) { if (c) c.stable = 0; return; }
        if (!c) { cand.set(m, { sig: s, stable: 0, ejects: 0, cool: 0 }); return; }
        var o = c.sig;
        if (o.rt === s.rt && o.e === s.e && o.mat === s.mat && o.geo === s.geo && o.ver === s.ver) c.stable++;
        else c.stable = 0;
        c.sig = s;
      });
      cand.forEach(function (c, m) { if (!seen.has(m)) { var tp = topOf(m); if (!tp || !tp.kqOff) cand.delete(m); } });
      // 穩定的分組
      var groups = new Map();
      cand.forEach(function (c, m) {
        if (c.stable < 1 || m.userData.sbM || c.cool > tNow || c.ejects >= 2 || !seen.has(m)) return;
        var g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
        vA.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld);
        var r = g.boundingSphere.radius * maxScale(m.matrixWorld), small = r < 1.5;
        var ie = m.userData.inkE, icat = ie && !ie.dead ? ie.cat : '';
        var key = [matOf(m).id, attrSig(g), m.castShadow ? 1 : 0, m.receiveShadow ? 1 : 0, m.renderOrder, m.frustumCulled ? 1 : 0, icat, small ? 's' : 'b',
          Math.floor(vA.x / CELL), Math.floor(vA.y / (CELL * 2)), Math.floor(vA.z / CELL)].join('|');
        var a = groups.get(key); if (!a) { a = { key: key, rt: scene, mat: matOf(m), icat: icat, small: small, list: [] }; groups.set(key, a); }
        a.list.push(m);
      });
      groups.forEach(function (a) { if (a.list.length >= 2) { a.list.forEach(function (m) { m.userData.sbM = { pending: true }; }); queue.push(a); } });
    }

    // ---------- 建合併網格 ----------
    function maxScale(me) { var e = me.elements; return Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])); }
    var MAPS = ['map', 'lightMap', 'aoMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'specularMap'];
    function needAttr(k, mat) {   // 用不到的屬性不複製，省記憶體
      if (k === 'inkN') return false;
      if (k === 'uv' || k === 'uv2') return MAPS.some(function (n) { return mat[n]; });
      if (k === 'color') return !!mat.vertexColors;
      if (k === 'tangent') return !!mat.normalMap;
      return true;
    }
    function mergeGeo(list, rt) {
      var g0 = list[0].geometry, mat0 = matOf(list[0]), names = Object.keys(g0.attributes).filter(function (k) { return needAttr(k, mat0); });
      var nv = 0, ni = 0;
      list.forEach(function (m) { var g = m.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
      var out = {}; names.forEach(function (k) { out[k] = new Float32Array(nv * g0.attributes[k].itemSize); });
      var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      var vo = 0, io = 0, inv = new THREE.Matrix4().copy(rt.matrixWorld).invert();
      list.forEach(function (m) {
        var g = m.geometry, n = g.attributes.position.count;
        mA.copy(inv).multiply(m.matrixWorld); mN.getNormalMatrix(mA);
        var flip = mA.determinant() < 0;
        names.forEach(function (k) {
          var a = g.attributes[k], sz = a.itemSize, d = out[k], b = vo * sz, i, x, y, z;
          if (k === 'position') for (i = 0; i < n; i++) { vA.fromBufferAttribute(a, i).applyMatrix4(mA); d[b + i * 3] = vA.x; d[b + i * 3 + 1] = vA.y; d[b + i * 3 + 2] = vA.z; }
          else if (k === 'normal') for (i = 0; i < n; i++) { vA.fromBufferAttribute(a, i).applyMatrix3(mN).normalize(); d[b + i * 3] = vA.x; d[b + i * 3 + 1] = vA.y; d[b + i * 3 + 2] = vA.z; }
          else if (k === 'tangent') for (i = 0; i < n; i++) { vA.set(a.getX(i), a.getY(i), a.getZ(i)).transformDirection(mA); d[b + i * 4] = vA.x; d[b + i * 4 + 1] = vA.y; d[b + i * 4 + 2] = vA.z; d[b + i * 4 + 3] = a.getW(i); }
          else for (i = 0; i < n; i++) { d[b + i * sz] = a.getX(i); if (sz > 1) d[b + i * sz + 1] = a.getY(i); if (sz > 2) d[b + i * sz + 2] = a.getZ(i); if (sz > 3) d[b + i * sz + 3] = a.getW(i); }
        });
        var gi = g.index, cnt = gi ? gi.count : n, t;
        for (t = 0; t < cnt; t += 3) {
          var i0 = gi ? gi.getX(t) : t, i1 = gi ? gi.getX(t + 1) : t + 1, i2 = gi ? gi.getX(t + 2) : t + 2;
          idx[io++] = vo + i0; if (flip) { idx[io++] = vo + i2; idx[io++] = vo + i1; } else { idx[io++] = vo + i1; idx[io++] = vo + i2; }
        }
        vo += n;
      });
      var geo = new THREE.BufferGeometry();
      names.forEach(function (k) { var a0 = g0.attributes[k]; geo.setAttribute(k, new THREE.BufferAttribute(out[k], a0.itemSize)); });
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      return geo;
    }
    function build(a) {
      var list = a.list.filter(function (m) { return m.parent && topOf(m) && cand.get(m) && eligible2(m) && chainVisible(m, scene); });
      a.list.forEach(function (m) { if (list.indexOf(m) < 0 && m.userData.sbM && m.userData.sbM.pending) delete m.userData.sbM; });
      if (list.length < 2) { a.list.forEach(function (m) { if (m.userData.sbM && m.userData.sbM.pending) delete m.userData.sbM; }); return null; }
      a.rt.updateWorldMatrix(true, false); list.forEach(function (m) { m.updateWorldMatrix(true, false); });
      var geo = mergeGeo(list, a.rt);
      var mesh = new THREE.Mesh(geo, a.mat);
      var f = list[0];
      mesh.castShadow = f.castShadow; mesh.receiveShadow = f.receiveShadow; mesh.renderOrder = f.renderOrder; mesh.frustumCulled = f.frustumCulled;
      mesh.matrixAutoUpdate = false; mesh.name = 'batch';
      mesh.userData.sbMerged = mesh.userData.noOcc = mesh.userData.noCull = mesh.userData.noBatch = true;
      a.rt.add(mesh); mesh.updateMatrixWorld(true);
      var B = { top0: topOf(f), key: a.key, rt: a.rt, mat: a.mat, icat: a.icat, small: a.small, mesh: mesh, members: [], snaps: new Map(), hidden: false, brokenT: 0, okT: 0, offN: 0, verts: geo.attributes.position.count };
      list.forEach(function (m) {
        snapChain(m, B);
        var rec = { b: B, mask: m.layers.mask, mat: matOf(m), geo: m.geometry, ver: verOf(m.geometry), cs: m.castShadow, rs: m.receiveShadow, ro: m.renderOrder, off: m.layers.mask === 2 };
        m.userData.sbM = rec; B.members.push(m); if (rec.off) B.offN++;
      });
      if (a.icat && ink) ink.add(mesh, a.icat);
      batches.push(B);
      hide(B);
      return B;
    }
    function eligible2(m) { var s = m.userData.sbM; if (s && !s.pending) return false; var mk = m.userData.sbM; delete m.userData.sbM; var ok = eligible(m) && !skipFn(m); if (mk) m.userData.sbM = mk; return ok; }

    // ---------- 藏、拆、檢查 ----------
    function setMask(m, k) { m.layers.mask = k; for (var i = 0; i < m.children.length; i++) if (m.children[i].userData.isInk) m.children[i].layers.mask = k; }   // 墨線外殼跟著
    function hide(B) { B.members.forEach(function (m) { setMask(m, HIDE_MASK); }); B.hidden = true; vis(B); }
    function show(B) { B.members.forEach(function (m) { var r = m.userData.sbM; if (m.layers.mask === HIDE_MASK) setMask(m, r.mask); }); B.hidden = false; vis(B); }
    function vis(B) { B.mesh.visible = B.hidden && (!B.small || B.offN < B.members.length); }
    function memberOK(m, B) {
      var r = m.userData.sbM;
      if (matOf(m) !== r.mat || m.geometry !== r.geo || verOf(m.geometry) !== r.ver || m.castShadow !== r.cs || m.receiveShadow !== r.rs || m.renderOrder !== r.ro) return false;
      if (B.hidden ? m.layers.mask !== HIDE_MASK : m.layers.mask !== r.mask) return false;
      return chainSame(m, B);
    }
    function dissolve(B, keepOut) {
      show(B);
      if (B.mesh.parent) B.mesh.parent.remove(B.mesh);
      if (ink && ink.remove) ink.remove(B.mesh);
      B.mesh.geometry.dispose();
      B.members.forEach(function (m) {
        var r = m.userData.sbM; delete m.userData.sbM;
        if (r && m.layers.mask === HIDE_MASK) setMask(m, r.mask);
        var c = cand.get(m); if (c) { c.stable = 0; if (keepOut && keepOut.indexOf(m) >= 0 && m.parent && chainVisible(m, scene)) { c.ejects++; c.cool = tNow + 12; } }   // 只是被藏起來（換世界）不算
      });
      batches.splice(batches.indexOf(B), 1);
    }
    function update(dt) {
      if (off) return;
      dt = Math.min(dt || 0.016, 0.1); tNow += dt; frameNo++;
      for (var i = batches.length - 1; i >= 0; i--) {
        var B = batches[i]; nodeMemo.clear();
        if (!B.mesh.parent) { dissolve(B); continue; }
        B.mesh.kqOff = !!(B.top0 && B.top0.kqOff); if (B.mesh.kqOff) continue;   // 第 10 批：不在這一層，先不用檢查
        var bad = null;
        for (var j = 0; j < B.members.length; j++) { var m = B.members[j]; if (!memberOK(m, B)) { (bad = bad || []).push(m); } }
        if (bad) {
          if (B.hidden) {   // 有人動了：馬上拆回原樣。剛被改的那件，圖層照它新的，其他的還原
            bad.forEach(function (m) { var r = m.userData.sbM; if (m.layers.mask !== HIDE_MASK) r.mask = m.layers.mask; });
            show(B);
          } else bad.forEach(function (m) { var r = m.userData.sbM; if (m.layers.mask !== r.mask && matOf(m) === r.mat) r.mask = m.layers.mask; });
          B.okT = 0; B.brokenT += dt;
          if (B.brokenT > PATIENCE) { dissolve(B, bad); continue; }
        } else if (!B.hidden) {
          B.okT += dt; if (B.okT > REJOIN) { B.brokenT = 0; hide(B); }
        }
      }
      // 掃描、建
      tScan -= dt;
      if (tScan <= 0) { tScan = SCAN_EVERY; scan(); }
      if (queue.length) {
        var t0 = performance.now();
        while (queue.length && performance.now() - t0 < 5) build(queue.shift());
      }
    }
    function cull(m, isOff) {   // detailCull 對已合併的小東西呼叫
      var r = m.userData.sbM; if (!r || r.pending) { m.layers.set(isOff ? 1 : 0); return; }
      if (r.off === isOff) return;
      r.off = isOff; r.mask = isOff ? 2 : 1; r.b.offN += isOff ? 1 : -1;
      if (!r.b.hidden) setMask(m, r.mask);
      vis(r.b);
    }
    function stats() {
      var mem = 0, hid = 0, v = 0; batches.forEach(function (B) { mem += B.members.length; if (B.hidden) hid++; v += B.verts; });
      return { on: !off, batches: batches.length, members: mem, active: hid, broken: batches.length - hid, verts: v, cand: cand.size, queue: queue.length };
    }
    function flush() { if (off) return stats(); scan(); scan(); while (queue.length) build(queue.shift()); return stats(); }   // 測試用：馬上掃兩次、全部建好
    // 轉場蓋住時用：先掃一次，畫幾格以後再掃一次、把要合併的建好
    function ahead(ms) { if (off) return 0; if (ms) { var t0 = performance.now(); while (queue.length && performance.now() - t0 < ms) build(queue.shift()); } else { tScan = SCAN_EVERY; scan(); } return queue.length; }
    return { ahead: ahead, update: update, cull: cull, stats: stats, flush: flush, HIDE: HIDE, batches: batches, setOff: function (v) { off = !!v; if (off) batches.slice().forEach(function (B) { dissolve(B); }); } };
  }
  root.StaticBatch = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
