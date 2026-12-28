/*
 * 空靈島 NPC 模組（一般 <script>，用全域 THREE r149，不是 ES module）
 *
 * 需要先載入：three.min.js → npc/vendor/meshopt_decoder.js → npc/vendor/GLTFLoader.js
 *            → npc/vendor/SkeletonUtils.js → npc/npc-places.js → npc/npc.js
 *
 * 用法：
 *   IslandNPC.load(THREE, scene, { groundAt: groundAt, quality: 'high', zone: 'sky' }).then(function (npc) {
 *     // 每一幀：npc.update(dt, camera.position);
 *     // 換區域：npc.setZone('sea');   （網站自己的 ZONE 先換好，再呼叫，NPC 才會用新區域的地面高度）
 *   });
 *
 * 控制器（controller）：
 *   update(dt, camPos)   每幀呼叫；camPos 用 camera.position
 *   setZone(name)        只顯示這一區的 NPC（'sky'、'sea'、'cave'）
 *   setVisible(bool)     全部顯示／隱藏（例如進入練習室時關掉）
 *   list                 NPC 陣列：{ id, model, zone, say, root(Object3D), mixer, actions, current, dist, ... }
 *   get(id)              用 id 找 NPC
 *   nearest(pos, r)      r 公尺內最近、有 say 的 NPC（沒有就 null），可拿來顯示對話
 *   play(id, 'Cheer')    播一次動作，播完回到原本的待機／走路
 *   refreshGround()      重新用 groundAt 貼地
 *   dispose()            從場景移除並釋放記憶體
 *
 * 選項（opts）：
 *   places      放置清單，預設 window.NPC_PLACES
 *   baseUrl     模型資料夾，預設 'npc/models/'（模型檔名 = baseUrl + model + '.glb'）
 *   groundAt    function (x, z) → 地面高度 y；沒給 y 的 NPC 會用它
 *   quality     'high'（預設）或 'low'：low = 每區最多 maxLowPerZone 個、不投影、用較便宜的 Lambert 材質
 *   zone        一開始的區域，預設 'sky'
 *   updateDist  超過這個距離（公尺）就不更新動畫，預設 40
 *   hideDist    超過這個距離就整個隱藏，預設 90
 *   farAnimStep 介於 updateDist 與 hideDist 之間時，每隔幾秒才更新一次動畫；0 = 完全停住（預設 0）
 *   shadows     要不要投影，預設 quality === 'high'
 *   faceCam     站著的 NPC 在玩家靠近（faceDist 內）時轉頭面向玩家，預設 true
 *   faceDist    預設 5
 *   maxLowPerZone low 畫質時每區最多幾個，預設 3（places 裡 low:false 的會先被省略）
 */
(function (root) {
  'use strict';

  // 每個模型的基本資料：walkRef = 動畫 timeScale 1 時大約的步行速度（公尺／秒），用來讓腳步不打滑
  var MODEL_INFO = {
    mage: { walkRef: 0.9 }, rogue: { walkRef: 0.9 }, rogue_hooded: { walkRef: 0.9 },
    knight: { walkRef: 0.9 }, barbarian: { walkRef: 0.9 },
    fox: { walkRef: 0.85 }
  };

  var TAU = Math.PI * 2;
  function wrapAngle(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
  function turnToward(cur, target, maxStep) { var d = wrapAngle(target - cur); if (Math.abs(d) <= maxStep) return target; return cur + (d > 0 ? maxStep : -maxStep); }
  function deg(v) { return (v || 0) * Math.PI / 180; }

  // ---------- 換色：把貼圖畫到 canvas，膚色和很暗的地方（頭髮、眼睛）不動，其他地方「上色」成 tint ----------
  // 上色 = 保留原本的明暗，把顏色換成 tint（像修圖軟體的「上色」），amount 是新舊顏色的比例
  function isSkin(r, g, b) { return r >= 170 && g >= 110 && r > g && g > b && r - b >= 40 && r - b <= 140 && g - b >= 15; }
  function tintTexture(THREE, tex, hex, amount, tintSkin) {
    var img = tex && tex.image; if (!img || !img.width) return null;
    if (typeof document === 'undefined') return null;
    var cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    var cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
    var d = cx.getImageData(0, 0, cv.width, cv.height), p = d.data, c = new THREE.Color(hex);
    var tr = c.r * 255, tg = c.g * 255, tb = c.b * 255, tl = (0.299 * tr + 0.587 * tg + 0.114 * tb) || 1;
    for (var i = 0; i < p.length; i += 4) {
      var r = p[i], g = p[i + 1], b = p[i + 2], l = 0.299 * r + 0.587 * g + 0.114 * b;
      if (l < 40) continue;                                   // 頭髮、眼睛、黑線
      if (!tintSkin && isSkin(r, g, b)) continue;
      var k = Math.min(1.25, l / 150) * tl / 255;             // 原本亮的地方新顏色也亮
      var nr = Math.min(255, tr * k * 255 / tl), ng = Math.min(255, tg * k * 255 / tl), nb = Math.min(255, tb * k * 255 / tl);
      p[i] = r + (nr - r) * amount; p[i + 1] = g + (ng - g) * amount; p[i + 2] = b + (nb - b) * amount;
    }
    cx.putImageData(d, 0, 0);
    var t = new THREE.CanvasTexture(cv);
    t.flipY = tex.flipY; t.encoding = tex.encoding; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
    t.magFilter = tex.magFilter; t.minFilter = tex.minFilter; t.anisotropy = tex.anisotropy;
    return t;
  }

  function forEachMesh(obj, fn) { obj.traverse(function (o) { if (o.isMesh) fn(o); }); }

  function load(THREE, scene, opts) {
    opts = opts || {};
    if (!THREE.GLTFLoader || !THREE.SkeletonUtils) return Promise.reject(new Error('IslandNPC：請先載入 npc/vendor/GLTFLoader.js 和 SkeletonUtils.js'));
    var O = {
      places: opts.places || root.NPC_PLACES || [],
      baseUrl: opts.baseUrl != null ? opts.baseUrl : 'npc/models/',
      groundAt: opts.groundAt || null,
      quality: opts.quality === 'low' ? 'low' : 'high',
      zone: opts.zone || 'sky',
      updateDist: opts.updateDist || 40,
      hideDist: opts.hideDist || 90,
      farAnimStep: opts.farAnimStep || 0,
      faceCam: opts.faceCam !== false,
      faceDist: opts.faceDist || 5,
      maxLowPerZone: opts.maxLowPerZone || 3
    };
    O.shadows = opts.shadows != null ? !!opts.shadows : O.quality === 'high';
    var low = O.quality === 'low';

    // low 畫質：先拿掉 low:false 的，再每區只留前幾個
    var places = O.places.slice();
    if (low) {
      var perZone = {};
      places = places.filter(function (p) {
        if (p.low === false) return false;
        var z = p.zone || 'sky'; perZone[z] = (perZone[z] || 0) + 1;
        return perZone[z] <= O.maxLowPerZone;
      });
    }

    var loader = new THREE.GLTFLoader(opts.manager);
    if (root.MeshoptDecoder) loader.setMeshoptDecoder(root.MeshoptDecoder);
    var needed = {};
    places.forEach(function (p) { needed[p.model] = true; });
    var models = {}, owned = []; // owned：dispose 時要釋放的 geometry／material／texture

    function prepTemplate(name, gltf) {
      var scn = gltf.scene;
      forEachMesh(scn, function (m) {
        m.castShadow = O.shadows; m.receiveShadow = false;
        if (low) {
          var src = m.material, lm = new THREE.MeshLambertMaterial({ map: src.map, color: src.color.clone(), side: src.side });
          src.dispose(); m.material = lm;
        }
        owned.push(m.geometry, m.material); if (m.material.map) owned.push(m.material.map);
      });
      var clips = {};
      gltf.animations.forEach(function (c) { clips[c.name] = c; });
      models[name] = { scene: scn, clips: clips, info: MODEL_INFO[name] || { walkRef: 0.9 }, tints: {} };
    }

    // 先讀 <name>.glb.js（模型轉成文字包在 js 裡；claude.ai 的頁面不能放 .glb 檔），讀不到再讀 <name>.glb
    function fetchModel(name) {
      var G = window.NPC_GLB = window.NPC_GLB || {};
      var viaJs = G[name] ? Promise.resolve() : new Promise(function (ok, bad) {
        var s = document.createElement('script'); s.src = O.baseUrl + name + '.glb.js'; s.onload = ok; s.onerror = bad; document.head.appendChild(s);
      });
      return viaJs.then(function () {
        if (!G[name]) throw new Error('no embedded ' + name);
        var bin = atob(G[name]), buf = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        delete G[name];
        return new Promise(function (ok, bad) { loader.parse(buf.buffer, O.baseUrl, ok, bad); });
      }).catch(function () { return loader.loadAsync(O.baseUrl + name + '.glb'); });
    }
    var jobs = Object.keys(needed).map(function (name) {
      return fetchModel(name).then(function (g) { prepTemplate(name, g); }, function (e) {
        console.warn('IslandNPC：模型載入失敗', name, e);
      });
    });

    return Promise.all(jobs).then(function () {
      var list = [];
      places.forEach(function (p) {
        var M = models[p.model]; if (!M) return;
        list.push(makeNPC(p, M));
      });
      return makeController(list);
    });

    function tintedMaterial(M, mat, p) {
      var key = p.tint + '|' + (p.tintAmount != null ? p.tintAmount : 0.85) + '|' + !!p.tintSkin + '|' + mat.uuid;
      if (!M.tints[key]) {
        var nm = mat.clone();
        var t = tintTexture(THREE, mat.map, p.tint, p.tintAmount != null ? p.tintAmount : 0.85, !!p.tintSkin);
        if (t) { nm.map = t; owned.push(t); } else nm.color = new THREE.Color(p.tint);
        owned.push(nm); M.tints[key] = nm;
      }
      return M.tints[key];
    }

    function makeNPC(p, M) {
      var obj = THREE.SkeletonUtils.clone(M.scene);
      if (p.tint) forEachMesh(obj, function (m) { m.material = tintedMaterial(M, m.material, p); });
      var holder = new THREE.Group();
      holder.name = 'npc:' + p.id;
      holder.add(obj);
      var s = p.scale || 1;
      holder.scale.setScalar(s);
      var x = p.x || 0, z = p.z || 0;
      var y = p.y != null ? p.y : (O.groundAt ? O.groundAt(x, z) : 0);
      holder.position.set(x, y, z);
      holder.rotation.y = deg(p.rot);
      holder.matrixAutoUpdate = true;
      scene.add(holder);

      var mixer = new THREE.AnimationMixer(obj), actions = {};
      Object.keys(M.clips).forEach(function (k) { actions[k] = mixer.clipAction(M.clips[k]); });
      var idleName = actions[p.idle || 'Idle'] ? (p.idle || 'Idle') : Object.keys(actions)[0];
      var walkName = actions[p.walk || 'Walk'] ? (p.walk || 'Walk') : null;
      var path = (p.path && p.path.length && walkName) ? p.path.map(function (q) { return { x: q[0], z: q[1] }; }) : null;

      var npc = {
        id: p.id, place: p, model: p.model, zone: p.zone || 'sky', say: p.say || '',
        root: holder, object: obj, mixer: mixer, actions: actions,
        idleName: idleName, walkName: walkName, current: null,
        path: path, wp: 0, pauseLeft: 0, speed: p.speed || 0.8,
        heading: holder.rotation.y, homeRot: holder.rotation.y,
        dist: 0, animAcc: 0, groundAcc: 0, active: true,
        play: function (name, fade, once) { return playAnim(npc, name, fade, once); }
      };
      playAnim(npc, path ? walkName : idleName, 0);
      // 讓大家的動作不要同步
      if (npc.current) { var a = actions[npc.current]; a.time = Math.random() * a.getClip().duration; }
      return npc;
    }

    function playAnim(npc, name, fade, once) {
      var next = npc.actions[name]; if (!next) return false;
      if (npc.current === name && !once) return true;
      var prev = npc.current ? npc.actions[npc.current] : null;
      fade = fade == null ? 0.3 : fade;
      next.reset();
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = !!once;
      if (name === npc.walkName) next.timeScale = npc.speed / ((models[npc.model].info.walkRef || 0.9) * (npc.place.scale || 1));
      else next.timeScale = 1;
      next.setEffectiveWeight(1).play();
      if (prev && prev !== next) { if (fade > 0) { next.fadeIn(fade); prev.fadeOut(fade); } else prev.stop(); }
      npc.current = name;
      if (once) {
        var done = function (e) {
          if (e.action !== next) return;
          npc.mixer.removeEventListener('finished', done);
          playAnim(npc, npc.path && npc.pauseLeft <= 0 ? npc.walkName : npc.idleName, 0.3);
        };
        npc.mixer.addEventListener('finished', done);
        npc.busy = true; npc.busyUntil = next.getClip().duration / Math.abs(next.timeScale || 1);
      }
      return true;
    }

    function makeController(list) {
      var visible = true, zone = O.zone, tmp = { x: 0, y: 0, z: 0 };

      // 換到某區時，用 groundAt 重新算一次高度（網站的 groundAt 會看目前的 ZONE，所以要等網站先換好區域再呼叫 setZone）
      function applyVis(n) {
        var was = n.active;
        n.active = visible && n.zone === zone;
        if (!n.active) n.root.visible = false;
        else if (!was && O.groundAt && n.place.y == null) n.root.position.y = O.groundAt(n.root.position.x, n.root.position.z);
      }
      list.forEach(function (n) { n.active = false; applyVis(n); });

      function stepWalker(n, dt, near) {
        if (n.busy) return;
        if (n.pauseLeft > 0) {
          n.pauseLeft -= dt;
          if (n.pauseLeft <= 0) playAnim(n, n.walkName);
          return;
        }
        var pos = n.root.position, tgt = n.path[n.wp];
        var dx = tgt.x - pos.x, dz = tgt.z - pos.z, d = Math.hypot(dx, dz);
        if (d < 0.25) {
          n.wp = (n.wp + 1) % n.path.length;
          var pz = n.place.pause;
          if (pz > 0) { n.pauseLeft = pz * (0.7 + Math.random() * 0.6); playAnim(n, n.idleName); }
          return;
        }
        var want = Math.atan2(dx, dz);                         // 模型正面朝 +z
        n.heading = turnToward(n.heading, want, 3.0 * dt);
        var face = Math.cos(wrapAngle(want - n.heading));     // 還沒轉過去時先慢下來，避免橫著滑
        var step = Math.min(d, n.speed * Math.max(0, face) * dt);
        pos.x += Math.sin(n.heading) * step; pos.z += Math.cos(n.heading) * step;
        n.root.rotation.y = n.heading;
        if (O.groundAt && n.place.y == null) {
          n.groundAcc += dt;
          if (near || n.groundAcc > 0.5) { pos.y = O.groundAt(pos.x, pos.z); n.groundAcc = 0; }
        }
      }

      function stepIdle(n, dt, camPos) {
        if (!O.faceCam || n.place.faceCam === false || !camPos) return;
        var pos = n.root.position, want;
        if (n.dist < O.faceDist) want = Math.atan2(camPos.x - pos.x, camPos.z - pos.z);
        else want = n.homeRot;
        if (Math.abs(wrapAngle(want - n.heading)) > 0.01) { n.heading = turnToward(n.heading, want, 2.5 * dt); n.root.rotation.y = n.heading; }
      }

      var ctl = {
        list: list,
        get: function (id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; },
        update: function (dt, camPos) {
          dt = Math.min(Math.max(dt || 0, 0), 0.1);
          var cp = camPos || tmp;
          for (var i = 0; i < list.length; i++) {
            var n = list[i];
            if (!n.active) continue;
            var pos = n.root.position, dx = pos.x - cp.x, dy = pos.y - cp.y, dz = pos.z - cp.z;
            n.dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (n.dist > O.hideDist) {
              n.root.visible = false;
              if (n.path) stepWalker(n, dt, false);            // 看不到時也繼續走，只是不播動畫
              continue;
            }
            n.root.visible = true;
            var near = n.dist <= O.updateDist;
            if (n.busy) { n.busyUntil -= dt; if (n.busyUntil <= 0) n.busy = false; }
            if (n.path) stepWalker(n, dt, near); else stepIdle(n, dt, camPos);
            if (near) { n.mixer.update(dt + n.animAcc); n.animAcc = 0; }
            else if (O.farAnimStep > 0) { n.animAcc += dt; if (n.animAcc >= O.farAnimStep) { n.mixer.update(n.animAcc); n.animAcc = 0; } }
          }
        },
        setVisible: function (v) { visible = !!v; list.forEach(applyVis); },
        setZone: function (z) { zone = z; list.forEach(applyVis); },
        getZone: function () { return zone; },
        // 地形改變後（或網站換完區域後）重新貼地
        refreshGround: function () { if (O.groundAt) list.forEach(function (n) { if (n.active && n.place.y == null) n.root.position.y = O.groundAt(n.root.position.x, n.root.position.z); }); },
        // 找最近、有 say 的 NPC（給網站顯示對話泡泡用）
        nearest: function (pos, maxDist) {
          var best = null, bd = maxDist || 3.5;
          for (var i = 0; i < list.length; i++) {
            var n = list[i]; if (!n.active || !n.root.visible || !n.say) continue;
            var d = Math.hypot(n.root.position.x - pos.x, n.root.position.z - pos.z);
            if (d < bd) { bd = d; best = n; }
          }
          return best;
        },
        // 讓某個 NPC 播一次動作（例如 'Cheer'），播完自動回到原本的動作
        play: function (id, name) { var n = ctl.get(id); return n ? playAnim(n, name, 0.25, true) : false; },
        dispose: function () {
          list.forEach(function (n) {
            n.mixer.stopAllAction(); n.mixer.uncacheRoot(n.object);
            if (n.root.parent) n.root.parent.remove(n.root);
          });
          list.length = 0;
          owned.forEach(function (o) { if (o && o.dispose) o.dispose(); });
          owned.length = 0;
        }
      };
      return ctl;
    }
  }

  root.IslandNPC = { load: load, MODEL_INFO: MODEL_INFO };
})(typeof window !== 'undefined' ? window : globalThis);
