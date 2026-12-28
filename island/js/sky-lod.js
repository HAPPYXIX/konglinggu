/* 空靈島：重複物件（InstancedMesh）的遠近與視野剔除 —— sky-lod.js
 * 2026-12-15 雲端版。和 island.js 的 detailCull／zoneCull、自然物 S.lv 系統並存。
 *
 * 做法：原本的 InstancedMesh 留在場景裡當「資料來源」（不再直接畫），旁邊放一個共用幾何和材質的「代理」。
 * 每隔幾格，只把「在目前世界、不太遠、在畫面（含陰影邊緣）裡」的那幾個複本抄進代理，所以三角面只算看得到的。
 *   · 原本的程式照舊用 setMatrixAt／setColorAt／visible 改原物件，下一次更新就會帶到代理（看 version 變化）。
 *   · 扁平、方正的零件（木板、踏石、橋板）遠處改畫一個方塊（12 面），近處才畫原本的造型；
 *     其他零件太遠就不畫（距離跟大小成正比，小花小草最先消失）。
 *   · 有水面倒影的世界（水世界、洞窟）只用距離、不用畫面剔除，倒影裡才不會缺東西。
 * 用法（island.js 內，renderer/scene/camera 建好以後）：
 *   var SKYLOD = window.IslandSkyLOD ? IslandSkyLOD.create(THREE, scene, camera, { low: low, zone: function () { return ZONE; } }) : null;
 *   迴圈裡 render 前：if (SKYLOD) SKYLOD.update();
 * 關掉：網址加 ?lod=0，或 localStorage 'kongling-island-lod' = '0'。
 */
(function () {
  'use strict';
  function create(THREE, scene, camera, opt) {
    opt = opt || {};
    var off = false;
    try { off = /[?&]lod=0\b/.test(location.search) || localStorage.getItem('kongling-island-lod') === '0'; } catch (e) {}
    var HOME = opt.home || { sky: 0, sea: 2000, cave: -2000 };
    var K = opt.low ? 0.75 : 1;                  // 低畫質：距離再縮一點
    var MIN_TRIS = opt.minTris || 2400;          // 總三角面少於這個的不處理（不值得）
    var MIN_COUNT = 6;
    var list = [], seen = new WeakSet(), tick = 0, scanN = 0;
    var frus = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), v = new THREE.Vector3();
    var lastPos = new THREE.Vector3(1e9, 0, 0), lastQ = new THREE.Quaternion(), lastZone = '';
    var stats = { meshes: 0, inst: 0, drawn: 0, boxed: 0 };

    function tris(g) { return (g.index ? g.index.count : g.attributes.position.count) / 3; }
    function flatBox(g) {   // 扁平或方正的零件 → 遠處用方塊
      if (!g.boundingBox) g.computeBoundingBox();
      var s = g.boundingBox.getSize(new THREE.Vector3()), mx = Math.max(s.x, s.y, s.z), mn = Math.min(s.x, s.y, s.z);
      return g.type === 'ExtrudeGeometry' || g.type === 'BoxGeometry' || mn < mx * 0.22;
    }
    function boxGeo(g) {
      var b = g.boundingBox, s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      var bg = new THREE.BoxGeometry(Math.max(s.x, 0.01), Math.max(s.y, 0.01), Math.max(s.z, 0.01)); bg.translate(c.x, c.y, c.z);
      // 原本的材質可能讀自訂頂點屬性（例如 aTint、uv），方塊也給一份預設值，免得著色器缺東西
      Object.keys(g.attributes).forEach(function (k) {
        if (bg.attributes[k]) return; var a = g.attributes[k], n = bg.attributes.position.count;
        bg.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * a.itemSize).fill(k === 'color' ? 1 : 0), a.itemSize));
      });
      return bg;
    }
    function mkProxy(src, geo, cap) {
      var p = new THREE.InstancedMesh(geo, src.material, cap);
      p.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (src.instanceColor) { p.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); p.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      p.castShadow = src.castShadow; p.receiveShadow = src.receiveShadow; p.renderOrder = src.renderOrder;
      p.frustumCulled = false; p.count = 0; p.visible = false; p.matrixAutoUpdate = false;
      p.userData.noCull = true; p.userData.lodProxy = src; p.userData.noRefl = src.userData.noRefl;
      p.name = (src.name || 'inst') + '·lod';
      return p;
    }
    function adopt(src) {
      seen.add(src);
      if (src.userData.noCull || src.userData.lodProxy || src.userData.noLod) return;
      if (src.count < MIN_COUNT || tris(src.geometry) * src.count < MIN_TRIS) return;
      if (Array.isArray(src.material) || src.isSkinnedMesh) return;
      // 幾何裡有自己的「每個複本一份」的資料（例如顏色深淺、搖擺相位）就不處理：代理的順序跟原本不同，資料會對錯人
      var ga = src.geometry.attributes; for (var k in ga) if (ga[k].isInstancedBufferAttribute || ga[k].isInterleavedBufferAttribute) return;
      if (src.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;   // 每格自己更新的（動畫）也不處理
      var g = src.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      if (g.boundingSphere.radius > 40) { g.computeBoundingSphere(); if (g.boundingSphere.radius > 40) return; }   // 有些幾何半徑被設成 90 當「永不剔除」，重算一次
      var it = { src: src, cap: src.count, ver: -1, cver: -1, pos: null, rad: null, flat: flatBox(g) && tris(g) > 24 };
      it.near = mkProxy(src, g, it.cap);
      if (it.flat) it.far = mkProxy(src, boxGeo(g), it.cap);
      // 淡墨線 D：原物件被設成不畫（layers=0）後它的描線殼也跟著不畫，所以近處代理再描一次（遠處方塊不描）
      if (src.userData.inkE && window.__ink) window.__ink.add(it.near, src.userData.inkE.cat);
      (src.parent || scene).add(it.near); if (it.far) (src.parent || scene).add(it.far);
      it.near.matrix.copy(src.matrix); if (it.far) it.far.matrix.copy(src.matrix);
      src.userData.noCull = true;   // zoneCull 不要再改它的 layers
      src.layers.mask = 0;          // 原物件只當資料來源，不畫（也不進陰影）
      list.push(it); stats.meshes = list.length;
    }
    function scan() {
      scene.traverse(function (o) { if (o.isInstancedMesh && !seen.has(o)) adopt(o); });
    }
    function cache(it) {   // 每個複本的世界中心與半徑（原物件改了矩陣才重算）
      var s = it.src, n = s.count, g = s.geometry, c = g.boundingSphere.center, r0 = g.boundingSphere.radius, m = s.instanceMatrix.array;
      if (n > it.cap) return false;   // 原物件長大了：交給原本的畫法
      s.updateWorldMatrix(true, false);
      if (!it.pos || it.pos.length < n * 3) { it.pos = new Float32Array(it.cap * 3); it.rad = new Float32Array(it.cap); }
      var mw = s.matrixWorld, sc = mw.getMaxScaleOnAxis(), e;
      for (var i = 0; i < n; i++) {
        e = i * 16;
        v.set(c.x, c.y, c.z).applyMatrix4(pm.fromArray(m, e)).applyMatrix4(mw);
        it.pos[i * 3] = v.x; it.pos[i * 3 + 1] = v.y; it.pos[i * 3 + 2] = v.z;
        var sx = m[e] * m[e] + m[e + 1] * m[e + 1] + m[e + 2] * m[e + 2], sy = m[e + 4] * m[e + 4] + m[e + 5] * m[e + 5] + m[e + 6] * m[e + 6], sz = m[e + 8] * m[e + 8] + m[e + 9] * m[e + 9] + m[e + 10] * m[e + 10];
        it.rad[i] = r0 * Math.sqrt(Math.max(sx, sy, sz)) * sc;   // 被設成 0 的複本（清空地面用）半徑會是 0 → 不畫
      }
      it.ver = s.instanceMatrix.version; it.n = n;
      it.near.matrix.copy(s.matrix); if (it.far) it.far.matrix.copy(s.matrix);
      return true;
    }
    function shown(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
    function release(it) {   // 交還給原本的畫法
      it.src.layers.mask = 1; it.src.userData.noCull = false; it.src.userData.noLod = true;
      [it.near, it.far].forEach(function (p) { if (p) { p.parent && p.parent.remove(p); p.dispose(); } });
      list.splice(list.indexOf(it), 1); stats.meshes = list.length;
    }
    function fill(it, cp, home, useFrus) {
      var s = it.src;
      if (s.instanceMatrix.version !== it.ver || s.count !== it.n) { if (!cache(it)) { release(it); return; } }
      var near = it.near, far = it.far;
      if (!shown(s) || Math.abs(avgX(it) - home) > 1000) { near.visible = false; if (far) far.visible = false; return; }
      var sm = s.instanceMatrix.array, sc = s.instanceColor && s.instanceColor.array, nm = near.instanceMatrix.array, ncol = near.instanceColor && near.instanceColor.array;
      var fm = far && far.instanceMatrix.array, fcol = far && far.instanceColor && far.instanceColor.array;
      var a = 0, b = 0, j, k, r, d, dx, dy, dz, deep = opt.deep && opt.deep();   // deep：鏡頭在水面上，遠處的水底東西不畫
      for (var i = 0; i < it.n; i++) {
        r = it.rad[i]; if (r <= 1e-4) continue;
        dx = it.pos[i * 3] - cp.x; dy = it.pos[i * 3 + 1] - cp.y; dz = it.pos[i * 3 + 2] - cp.z; d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        var lim = Math.min(260, Math.max(34, r * 140)) * K;     // 多遠還畫：半徑 0.3 m → 42 m，半徑 1 m → 140 m
        if (it.flat) lim = Math.max(lim, 200 * K);             // 方塊版本畫得比較遠
        if (d > lim + r || (deep && d > 40 + r && it.pos[i * 3 + 1] + r < -1)) continue;
        if (useFrus) { sph.center.set(it.pos[i * 3], it.pos[i * 3 + 1], it.pos[i * 3 + 2]); sph.radius = r * 1.15 + 1.2 + d * 0.05; if (!frus.intersectsSphere(sph)) continue; }
        var useFar = it.flat && d > (28 + r * 30) * K;
        if (useFar) { j = b++; for (k = 0; k < 16; k++) fm[j * 16 + k] = sm[i * 16 + k]; if (fcol && sc) { fcol[j * 3] = sc[i * 3]; fcol[j * 3 + 1] = sc[i * 3 + 1]; fcol[j * 3 + 2] = sc[i * 3 + 2]; } }
        else { j = a++; for (k = 0; k < 16; k++) nm[j * 16 + k] = sm[i * 16 + k]; if (ncol && sc) { ncol[j * 3] = sc[i * 3]; ncol[j * 3 + 1] = sc[i * 3 + 1]; ncol[j * 3 + 2] = sc[i * 3 + 2]; } }
      }
      near.count = a; near.visible = a > 0; if (a) { near.instanceMatrix.needsUpdate = true; if (ncol) near.instanceColor.needsUpdate = true; }
      if (far) { far.count = b; far.visible = b > 0; if (b) { far.instanceMatrix.needsUpdate = true; if (fcol) far.instanceColor.needsUpdate = true; } }
      // 顏色變了（季節、時間）但矩陣沒變：下一輪照樣抄，不用特別處理
      stats.drawn += a + b; stats.boxed += b; stats.inst += it.n;
    }
    function avgX(it) {
      if (it.ax != null && it.axv === it.ver) return it.ax;
      var x = 0, c = 0; for (var i = 0; i < it.n; i++) if (it.rad[i] > 1e-4) { x += it.pos[i * 3]; c++; }
      it.ax = c ? x / c : 0; it.axv = it.ver; return it.ax;
    }
    function update(force) {
      if (off) return;
      if (scanN-- <= 0) { scanN = 240; scan(); }   // 模型是陸續讀進來的，每 240 格再找一次新的
      var z = opt.zone ? opt.zone() : 'sky', cp = camera.position;
      camera.updateMatrixWorld();
      var moved = cp.distanceToSquared(lastPos) > 0.25 || Math.abs(camera.quaternion.dot(lastQ)) < 0.9995 || z !== lastZone;
      tick++;
      if (!force && !moved && tick % 20) return;   // 鏡頭沒動就少算
      if (!force && tick % 2 && z === lastZone) return;
      lastPos.copy(cp); lastQ.copy(camera.quaternion); lastZone = z;
      var useFrus = z === 'sky';   // 有水面倒影的世界不用畫面剔除
      if (useFrus) { pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frus.setFromProjectionMatrix(pm); }
      var home = HOME[z] != null ? HOME[z] : 0;
      stats.drawn = stats.boxed = stats.inst = 0;
      for (var i = list.length - 1; i >= 0; i--) fill(list[i], cp, home, useFrus);
    }
    function setOn(on) {
      off = !on;
      list.forEach(function (it) { it.src.layers.mask = on ? 0 : 1; it.src.userData.noCull = on; it.src.userData.zx = null; if (!on) { it.near.visible = false; if (it.far) it.far.visible = false; } });   // 關掉時交還給 zoneCull
      try { localStorage.setItem('kongling-island-lod', on ? '1' : '0'); } catch (e) {}
      if (on) update(true);
    }
    if (off) return { update: function () {}, setOn: function (on) { if (on) { off = false; update(true); } }, stats: function () { return stats; }, list: list, off: true };
    return { update: update, setOn: setOn, stats: function () { return stats; }, list: list };
  }
  window.IslandSkyLOD = { create: create };
})();
