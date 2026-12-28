/* 淡墨線（畫風 D）— 空靈島用的描邊模組
   做法：反向外殼（inverted hull）。替每個要描邊的網格加一個「只畫背面、往螢幕外推幾個像素」的子物件，
   顏色＝物件自己的顏色往墨色混，所以線是淡淡的、跟著物件色調走，不是死黑。
   - 線寬以螢幕像素計，沿著世界座標有起伏（像毛筆），背光那一側比較粗，越遠越細到消失。
   - 物件原本的頂點變形（樹的風、衣襬、頭髮、魚尾）照樣套用：外殼直接沿用原材質的 onBeforeCompile。
   - 分類：building 建築、drum 鼓、char 人物、creature 生物、prop 小擺設、rock 石頭、foliage 樹、seaweed 海草。
   - 品質：off 關、low 簡（只描建築、鼓、人物、生物，距離較短）、high 全。弱手機預設關，其他手機預設簡，電腦預設全。
   - 白天墨灰、黃昏帶褐、夜晚帶藍；洞窟裡變細變淡、石頭樹木不描；潛到水裡整個淡出。
   three.js r149（全域 THREE）。不改原本的物件、材質，拿掉這個檔案就回到原樣。

   用法（詳見 合併說明.md）：
     var INK = InkLines.create({ renderer, scene, camera, low, isTouch });
     INK.add(物件, '分類');            // Mesh、Group、InstancedMesh 都可以，會往下找網格
     INK.update({ d, k, n, zone, under, sun });   // 每一幀 render 前呼叫
     INK.mountUI(document.getElementById('skyMenu'));
   之後才載入的模組（新生物、NPC）：window.__ink ? __ink.add(o, 'creature') : (window.__inkQ = window.__inkQ || []).push([o, 'creature'])
*/
(function (root) {
  'use strict';

  // 每一類的線：w＝線寬（CSS 像素）、s＝濃淡（0～1，1＝整條是墨色）、far＝畫到多遠（公尺）、back＝外殼往後退幾公尺（薄布、屋瓦內側不會冒出墨塊）、\n  // low＝「簡」也要描、cave＝洞窟裡的倍數
  var CATS = {
    building: { w: 2.6, s: 0.86, far: 95, back: 0.15, low: true, cave: 0.8 },
    drum:     { w: 2.8, s: 0.88, far: 60, back: 0.08, low: true, cave: 0.85 },
    char:     { w: 2.4, s: 0.85, far: 38, back: 0.05, low: true, cave: 0.9 },
    creature: { w: 2.2, s: 0.8, far: 48, back: 0.08, low: true, cave: 0.85 },
    prop:     { w: 2.0, s: 0.75, far: 42, back: 0.06, low: true, cave: 0.7 },
    rock:     { w: 1.7, s: 0.6, far: 46, back: 0.1, low: false, cave: 0 },
    foliage:  { w: 1.3, s: 0.42, far: 36, back: 0.2, low: false, cave: 0 },
    seaweed:  { w: 1.1, s: 0.35, far: 24, back: 0.1, low: false, cave: 0 }
  };
  // 天色：墨色、濃淡倍數
  var MOOD = {
    d: { ink: [0.075, 0.08, 0.085], s: 1.0 },     // 白天：墨灰
    k: { ink: [0.16, 0.085, 0.05], s: 0.95 },      // 黃昏：赭褐
    n: { ink: [0.03, 0.045, 0.11], s: 0.8 }        // 夜晚：靛藍
  };
  var CAVE_INK = [0.035, 0.03, 0.06], CAVE_W = 0.8, CAVE_S = 0.7;
  var Q_LOW = { w: 0.9, far: 0.7 }, Q_HIGH = { w: 1, far: 1 };
  var KEY = 'kongling-ink';

  function create(o) {
    var THREE = o.THREE || root.THREE, renderer = o.renderer, camera = o.camera;
    var entries = [], queue = [], byMat = new Map(), budget = o.budgetMs || 3;
    var quality = pickQuality(o);
    var G = {   // 全部外殼共用的 uniform
      uInkPx: { value: new THREE.Vector2(0.001, 0.001) },
      uInkBias: { value: 0.004 },
      uInkSun: { value: new THREE.Vector3(0, 1, 0) },
      uInkC: { value: new THREE.Color(0.075, 0.08, 0.085) },
      uInkMix: { value: 0.82 },
      uInkF: { value: 1.6 },
      uInkG: { value: 1 }
    };
    var U = {}, on = {};   // 每一類自己的 uniform、目前有沒有開
    Object.keys(CATS).forEach(function (c) { U[c] = { uInkW: { value: 0 }, uInkS: { value: 0 }, uInkFar: { value: 1 }, uInkBack: { value: 0.1 } }; on[c] = false; });
    var g = 1, lastT = 0, tick = 0, zone = 'sky', dprV = new THREE.Vector2(), sunV = new THREE.Vector3(), tgtV = new THREE.Vector3(), posV = new THREE.Vector3();

    function pickQuality(o) {
      var m = /[?&]ink=(off|low|high)/.exec(location.search); if (m) return m[1];
      try { var s = localStorage.getItem(KEY); if (s === 'off' || s === 'low' || s === 'high') return s; } catch (e) {}
      return o.low ? 'off' : o.isTouch ? 'low' : 'high';
    }

    // ---------- 幾何：位置相同的頂點把法線平均，外殼在稜角才不會裂開 ----------
    function ensureInkN(geo) {
      if (geo.attributes.inkN) return;
      var pos = geo.attributes.position; if (!geo.attributes.normal) geo.computeVertexNormals();
      var nor = geo.attributes.normal, n = pos.count, out = new Float32Array(n * 3), map = new Map(), id = new Int32Array(n), k = 0, i;
      for (i = 0; i < n; i++) {
        var key = Math.round(pos.getX(i) * 2000) + ',' + Math.round(pos.getY(i) * 2000) + ',' + Math.round(pos.getZ(i) * 2000), j = map.get(key);
        if (j === undefined) { j = k++; map.set(key, j); }
        id[i] = j;
      }
      var acc = new Float32Array(k * 3);
      for (i = 0; i < n; i++) {
        var x = nor.getX(i), y = nor.getY(i), z = nor.getZ(i), l = Math.hypot(x, y, z) || 1, b = id[i] * 3;
        acc[b] += x / l; acc[b + 1] += y / l; acc[b + 2] += z / l;
      }
      for (i = 0; i < n; i++) {
        var c = id[i] * 3, ax = acc[c], ay = acc[c + 1], az = acc[c + 2], L = Math.hypot(ax, ay, az);
        if (L < 1e-4) { ax = nor.getX(i); ay = nor.getY(i); az = nor.getZ(i); L = Math.hypot(ax, ay, az) || 1; }
        out[i * 3] = ax / L; out[i * 3 + 1] = ay / L; out[i * 3 + 2] = az / L;
      }
      geo.setAttribute('inkN', new THREE.BufferAttribute(out, 3));
    }

    // ---------- 材質 ----------
    var VHEAD = 'attribute vec3 inkN;\nuniform float uInkW, uInkFar, uInkBias, uInkBack, uInkF, uInkG;\nuniform vec2 uInkPx;\nuniform vec3 uInkSun;\nvarying float vInkK;\n';
    var VBODY = [
      '#include <project_vertex>',
      '{',
      '  vec3 iN = inkN;',
      '  #ifdef USE_SKINNING',
      '  iN = ( skinMatrix * vec4( iN, 0.0 ) ).xyz;',   // 骨架動畫（人物、小狐狸）：法線跟著骨頭轉
      '  #endif',
      '  #ifdef USE_INSTANCING',
      '  iN = mat3( instanceMatrix ) * iN;',
      '  #endif',
      '  vec3 vN = normalize( mat3( modelViewMatrix ) * iN );',
      '  vec4 iW = vec4( transformed, 1.0 );',
      '  #ifdef USE_INSTANCING',
      '  iW = instanceMatrix * iW;',
      '  #endif',
      '  iW = modelMatrix * iW;',
      '  float iD = - mvPosition.z;',
      '  float iFade = 1.0 - smoothstep( uInkFar * 0.55, uInkFar, iD );',
      '  float iNz = 0.5 + 0.5 * sin( dot( iW.xyz, vec3( 1.37, 2.11, 1.73 ) ) * uInkF + sin( iW.y * uInkF * 2.3 + iW.x * 0.7 ) * 1.7 );',   // 毛筆的粗細起伏
      '  float iSide = mix( 1.3, 0.7, smoothstep( -0.5, 0.7, dot( vN, uInkSun ) ) );',   // 背光那一側粗一點
      '  float iPx = uInkW * uInkG * iFade * mix( 0.6, 1.3, iNz ) * iSide;',
      '  gl_Position = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 + uInkBias ) + normalize( mvPosition.xyz ) * uInkBack, 1.0 );',   // 沿視線往後退：只在輪廓外露出來，不會蓋到本體
      '  gl_Position.xy += vN.xy / max( length( vN.xy ), 0.35 ) * iPx * uInkPx * gl_Position.w;',
      '  vInkK = iFade;',
      '}'].join('\n');
    var FHEAD = 'uniform vec3 uInkC;\nuniform float uInkS, uInkMix;\nvarying float vInkK;\n';
    var FBODY = [
      'vec3 iBase = diffuseColor.rgb;',
      'vec3 iLine = mix( iBase * 0.32, uInkC, uInkMix );',
      'gl_FragColor = vec4( mix( iBase, iLine, clamp( uInkS * vInkK, 0.0, 1.0 ) ), 1.0 );'].join('\n');
    function patch(sh, cat) {
      Object.keys(G).forEach(function (k) { sh.uniforms[k] = G[k]; });
      Object.keys(U[cat]).forEach(function (k) { sh.uniforms[k] = U[cat][k]; });
      sh.vertexShader = VHEAD + sh.vertexShader.replace('#include <project_vertex>', VBODY);
      sh.fragmentShader = FHEAD + sh.fragmentShader.replace('#include <output_fragment>', FBODY);
    }
    var baseOBC = THREE.Material.prototype.onBeforeCompile;
    function usable(m) {
      return m && !m.isShaderMaterial && !m.isRawShaderMaterial && !m.isPointsMaterial && !m.isLineBasicMaterial && !m.isSpriteMaterial &&
        !m.wireframe && m.blending !== THREE.AdditiveBlending && m.visible !== false && m.colorWrite !== false && !(m.transparent && m.opacity < 0.98);
    }
    function inkMat(src, cat) {
      var per = byMat.get(src); if (!per) { per = {}; byMat.set(src, per); }
      if (per[cat]) return per[cat];
      var m;
      var plain = src.userData.inkPlain; if (src.onBeforeCompile !== baseOBC && !plain) {   // 有自己的頂點變形（風、衣襬…）：用同一種材質，先套原本的，再加描邊
        m = src.clone();
        var srcKey = src.customProgramCacheKey.call(src);
        m.onBeforeCompile = function (sh, r) { src.onBeforeCompile.call(this, sh, r); patch(sh, cat); };
        m.customProgramCacheKey = function () { return srcKey + '|ink'; };
      } else {                                   // 一般材質：用最省的 MeshBasicMaterial
        m = new THREE.MeshBasicMaterial({ vertexColors: src.vertexColors, map: src.map || null, alphaMap: src.alphaMap || null, alphaTest: src.alphaTest || 0, fog: src.fog !== false });
        m.onBeforeCompile = function (sh) { if (plain) plain(sh); patch(sh, cat); };
        m.customProgramCacheKey = function () { return plain ? 'inkP' : 'inkB'; };
      }
      if (src.color) m.color = src.color;   // 同一個顏色物件：日夜變色時線也跟著變
      m.side = THREE.BackSide; m.transparent = false; m.opacity = 1; m.depthWrite = true; m.depthTest = true;
      m.blending = THREE.NormalBlending; m.polygonOffset = false; m.shadowSide = null; m.envMap = null;
      if ('emissiveIntensity' in m) m.emissiveIntensity = 0;
      m.name = (src.name || '') + '·ink'; m.userData.inkOf = src;
      return (per[cat] = m);
    }

    // ---------- 加、建、拿掉 ----------
    function add(obj, cat, opt) {
      if (!obj) return;
      if (!CATS[cat]) cat = 'prop';
      opt = opt || {};
      obj.traverse(function (m) {
        if (!(m.isMesh || m.isInstancedMesh) || m.userData.isInk || m.userData.inkE) return;
        if (m.name === 'lamp' || (opt.skip && opt.skip(m))) return;
        var mats = Array.isArray(m.material) ? m.material : [m.material];
        if (!mats.some(usable)) return;
        var e = { src: m, cat: cat, hull: null, dead: false, mat0: m.material };
        m.userData.inkE = e; entries.push(e); queue.push(e);
      });
    }
    function build(e) {
      var src = e.src, geo = src.geometry; if (!geo || !geo.attributes.position) { e.dead = true; return; }
      ensureInkN(geo);
      var mat = Array.isArray(src.material) ? src.material.map(function (m) { return usable(m) ? inkMat(m, e.cat) : invisible(); }) : inkMat(src.material, e.cat);
      var h;
      if (src.isInstancedMesh) {
        h = new THREE.InstancedMesh(geo, mat, 1); h.instanceMatrix = src.instanceMatrix; if (src.instanceColor) h.instanceColor = src.instanceColor; h.count = src.count;
      } else if (src.isSkinnedMesh && src.skeleton) {   // 骨架動畫：外殼用同一副骨頭，跟著一起動
        h = new THREE.SkinnedMesh(geo, mat); h.bindMode = src.bindMode; h.bind(src.skeleton, src.bindMatrix);
      } else h = new THREE.Mesh(geo, mat);
      h.frustumCulled = src.frustumCulled; h.castShadow = h.receiveShadow = false; h.matrixAutoUpdate = false;
      h.renderOrder = src.renderOrder; h.raycast = function () {};
      h.userData.isInk = h.userData.noOcc = h.userData.noCull = true; h.name = 'ink';
      src.add(h); e.hull = h; e.mat0 = src.material;
    }
    var invM = null;
    function invisible() { if (!invM) { invM = new THREE.MeshBasicMaterial(); invM.visible = false; } return invM; }
    function remove(obj) {
      obj.traverse(function (m) { var e = m.userData && m.userData.inkE; if (e) kill(e); });
    }
    function kill(e) {
      e.dead = true; if (e.hull && e.hull.parent) e.hull.parent.remove(e.hull); e.hull = null; delete e.src.userData.inkE;
    }

    // ---------- 每一幀 ----------
    function update(s) {
      s = s || {};
      var now = performance.now(), dt = s.dt != null ? s.dt : lastT ? Math.min(0.1, (now - lastT) / 1000) : 0.016; lastT = now; tick++;
      zone = s.zone || 'sky';
      var cave = zone === 'cave', target = quality === 'off' || s.under ? 0 : 1;
      g += (target - g) * Math.min(1, dt * 7); if (Math.abs(target - g) < 0.01) g = target;
      G.uInkG.value = g;
      // 螢幕：線寬以 CSS 像素計
      renderer.getDrawingBufferSize(dprV); var pr = renderer.getPixelRatio();
      G.uInkPx.value.set(2 * pr / Math.max(1, dprV.x), 2 * pr / Math.max(1, dprV.y));
      // 天色
      var d = s.d != null ? s.d : 1, k = s.k || 0, n = s.n || 0, t = d + k + n || 1, c = G.uInkC.value, sm;
      if (cave) { c.setRGB(CAVE_INK[0], CAVE_INK[1], CAVE_INK[2]); sm = CAVE_S; }
      else {
        c.setRGB((MOOD.d.ink[0] * d + MOOD.k.ink[0] * k + MOOD.n.ink[0] * n) / t, (MOOD.d.ink[1] * d + MOOD.k.ink[1] * k + MOOD.n.ink[1] * n) / t, (MOOD.d.ink[2] * d + MOOD.k.ink[2] * k + MOOD.n.ink[2] * n) / t);
        sm = (MOOD.d.s * d + MOOD.k.s * k + MOOD.n.s * n) / t;
      }
      // 光的方向（換成鏡頭座標）
      if (s.sun) {
        s.sun.updateMatrixWorld(); sunV.setFromMatrixPosition(s.sun.matrixWorld);
        if (s.sun.target) { s.sun.target.updateMatrixWorld(); tgtV.setFromMatrixPosition(s.sun.target.matrixWorld); sunV.sub(tgtV); }
        if (sunV.lengthSq() > 1e-6) G.uInkSun.value.copy(sunV.normalize()).transformDirection(camera.matrixWorldInverse);
      }
      // 每一類
      var Qm = quality === 'high' ? Q_HIGH : Q_LOW;
      Object.keys(CATS).forEach(function (cn) {
        var C = CATS[cn], u = U[cn], z = cave ? C.cave : 1;
        on[cn] = g > 0.01 && quality !== 'off' && (quality === 'high' || C.low) && z > 0;
        u.uInkW.value = C.w * Qm.w * (cave ? CAVE_W : 1) * z;
        u.uInkS.value = C.s * sm * Math.min(1, z + 0.2);
        u.uInkFar.value = C.far * Qm.far; u.uInkBack.value = C.back;
      });
      // 還沒建外殼的：每一幀最多用 budget 毫秒
      if (queue.length) {
        var t0 = performance.now(), rest = [];
        for (var i = 0; i < queue.length; i++) {
          var e = queue[i]; if (e.dead) continue;
          if (!on[e.cat] || performance.now() - t0 > (s.ms || budget)) { rest.push(e); continue; }
          build(e);
        }
        queue = rest;
      }
      // 顯示與否：跟著本體的圖層、數量、材質淡出；太遠就不畫
      var cp = camera.position, prune = tick % 120 === 0;
      for (var j = 0; j < entries.length; j++) {
        var E = entries[j]; if (E.dead) continue;
        var h = E.hull, src = E.src;
        if (prune || !E.top) { if (!inScene(src)) { if (prune) kill(E); continue; } E.top = topOf(src); }
        if (E.top.kqOff) continue;   // 第 10 批：不在的那一層，不用管
        if (!h) continue;
        var vis = on[E.cat];
        if (vis) { var m = src.material; vis = Array.isArray(m) ? true : usable(m); }
        if (vis && !src.isInstancedMesh) {
          posV.setFromMatrixPosition(src.matrixWorld);
          var r = (src.geometry.boundingSphere ? src.geometry.boundingSphere.radius : 1) * maxScale(src.matrixWorld);
          vis = posV.distanceTo(cp) - r < CATS[E.cat].far * Qm.far;
        }
        if (src.isInstancedMesh) h.count = src.count;
        h.layers.mask = src.layers.mask;
        h.visible = vis;
      }
      if (prune) entries = entries.filter(function (e) { return !e.dead; });
    }
    function topOf(o) { while (o.parent && !o.parent.isScene) o = o.parent; return o; }
    function pending() { var n = 0; queue.forEach(function (e) { if (!e.dead && on[e.cat] && !topOf(e.src).kqOff) n++; }); return n; }
    function inScene(o) { while (o.parent) o = o.parent; return o.isScene; }
    function maxScale(m) { var e = m.elements; return Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])); }

    // ---------- 品質、開關 ----------
    var uiRows = [];
    function setQuality(q, keep) {
      if (q !== 'off' && q !== 'low' && q !== 'high') return;
      quality = q; if (!keep) try { localStorage.setItem(KEY, q); } catch (e) {}
      if (q !== 'off') entries.forEach(function (e) { if (!e.hull && !e.dead && queue.indexOf(e) < 0) queue.push(e); });
      uiRows.forEach(syncUI);
    }
    function degrade() { if (quality === 'high') setQuality('low', true); }   // 開場太卡時呼叫（不記住，下次照常判斷）
    function syncUI(row) { row.querySelectorAll('[data-ink]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.ink === quality)); }); }
    function mountUI(box) {
      if (!box) return null;
      if (!document.getElementById('inkCss')) {
        var st = document.createElement('style'); st.id = 'inkCss';
        st.textContent = '.sm-ink{grid-template-columns:auto repeat(3,1fr);align-items:center;padding-top:10px;margin-top:10px;border-top:1px dashed var(--line)}' +
          '.sm-ink>b{font-family:var(--serif);font-size:15px;color:var(--gold);padding:0 6px 0 4px;line-height:1.2}.sm-ink>b small{display:block;font-size:11px;font-weight:400;color:var(--sub)}' +
          '.sm-row.sm-ink button{min-height:44px;flex-direction:row}';
        document.head.appendChild(st);
      }
      var row = document.createElement('div'); row.className = 'sm-row sm-ink'; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-label', '淡墨線');
      row.innerHTML = '<b>淡墨線<small>描邊</small></b>' +
        '<button type="button" role="radio" data-ink="off" aria-checked="false"><span>關</span></button>' +
        '<button type="button" role="radio" data-ink="low" aria-checked="false" title="只描建築、鼓和人物"><span>簡</span></button>' +
        '<button type="button" role="radio" data-ink="high" aria-checked="false" title="樹木、石頭也描"><span>全</span></button>';
      row.addEventListener('click', function (ev) { var b = ev.target.closest('[data-ink]'); if (b) setQuality(b.dataset.ink); });
      box.appendChild(row); uiRows.push(row); syncUI(row); return row;
    }
    function stats() {
      var n = 0, tri = 0;
      entries.forEach(function (e) {
        var h = e.hull; if (!h || !h.visible || !h.parent || !h.parent.visible) return;
        var c = h.isInstancedMesh ? h.count : 1; if (!c) return;
        var gm = h.geometry, k = gm.index ? gm.index.count : gm.attributes.position.count; n++; tri += k / 3 * c;
      });
      return { quality: quality, entries: entries.length, hulls: entries.filter(function (e) { return e.hull; }).length, drawCalls: n, triangles: Math.round(tri), queue: queue.length, fade: g };
    }

    var api = { pending: pending, add: add, remove: remove, update: update, setQuality: setQuality, degrade: degrade, mountUI: mountUI, stats: stats, CATS: CATS, MOOD: MOOD, uniforms: G,
      get quality() { return quality; } };
    // 先到的模組排好隊了：現在補上
    var q0 = root.__inkQ || []; root.__inkQ = null; q0.forEach(function (a) { add(a[0], a[1], a[2]); });
    root.__ink = api;
    return api;
  }

  root.InkLines = { create: create, CATS: CATS, MOOD: MOOD };
})(typeof window !== 'undefined' ? window : globalThis);
