// 水面倒影（2026-12-15 雲端做的獨立模組）：主海面、洞窟回音湖用。
// 原理：把畫面「對著水面鏡射」再畫一次到一張小貼圖，水面材質用波紋貼圖把它扭一扭再混進去。
// 不需要任何外部模型或圖片：波紋法線貼圖是程式現畫的（自己畫的，沒有授權問題）。
// 用法（全域 THREE，r149）：
//   var W = IslandWater.create(renderer, { quality: 'high' | 'low' | 'off' });
//   W.addPlane([海面 mesh], { y: 0, strength: 0.55 });          // 同一個高度的水面可以放一起，共用一張倒影
//   每一格：W.update(elapsed);（要在 renderer.render 之前）
//   W.setQuality('off')（手機可以關）、W.setStyle({ ink: 0.3 })（淡墨線：倒影偏灰、淡一點）
//   W.mountUI(document.getElementById('skyMenu'))：在「時間和天氣」選單加一排「水面倒影 高／低／關」
// 效能：高＝畫面一半解析度、每格更新；低＝三分之一解析度、隔一格更新、只畫大東西；關＝完全不多畫。
(function (root) {
  var KEY = 'kongling-island-water';
  var QUAL = {
    high: { res: 0.5, max: 1024, every: 1, minR: 0.25, sprites: true, inst: true },
    low: { res: 0.32, max: 512, every: 2, minR: 1.2, sprites: false, inst: false },
    off: null
  };

  // 可以無縫重複的水波法線貼圖：幾組不同方向的正弦波疊起來，算斜率當法線
  function normalTex(THREE) {
    var W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W;
    var c = cv.getContext('2d'), im = c.createImageData(W, W), d = im.data;
    var waves = [[1, 0, 1.0], [0, 1, 0.9], [1, 1, 0.6], [2, -1, 0.45], [-1, 3, 0.35], [3, 2, 0.25], [5, -3, 0.15], [-4, 5, 0.12]];
    for (var y = 0; y < W; y++) for (var x = 0; x < W; x++) {
      var u = x / W * Math.PI * 2, v = y / W * Math.PI * 2, dx = 0, dy = 0;
      for (var i = 0; i < waves.length; i++) {
        var w = waves[i], ph = w[0] * u + w[1] * v + i * 1.7, s = Math.cos(ph) * w[2];
        dx += s * w[0]; dy += s * w[1];
      }
      var nx = -dx * 0.12, ny = -dy * 0.12, nz = 1, l = Math.sqrt(nx * nx + ny * ny + nz * nz), o = (y * W + x) * 4;
      d[o] = (nx / l * 0.5 + 0.5) * 255; d[o + 1] = (ny / l * 0.5 + 0.5) * 255; d[o + 2] = (nz / l * 0.5 + 0.5) * 255; d[o + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    var t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }

  function pickDefault(o) {
    try { var s = localStorage.getItem(KEY); if (s && (s in QUAL)) return s; } catch (e) {}
    if (/[?&]water=(off|low|high)/.test(location.search)) return RegExp.$1;
    if (o.low) return 'off';
    if (o.touch) return 'low';
    return 'high';
  }

  root.IslandWater = {
    create: function (renderer, opts) {
      opts = opts || {};
      var THREE = root.THREE, W = {}, planes = [], frame = 0, elapsed = 0;
      var quality = opts.quality || pickDefault(opts), nrm = normalTex(THREE);
      var uTime = { value: 0 }, uInk = { value: opts.ink != null ? opts.ink : 0.12 }, uTint = { value: new THREE.Color(opts.tint || '#ffffff') };
      var uSun = { value: new THREE.Vector3(0.35, 0.75, 0.55).normalize() }, uSunC = { value: new THREE.Color('#fff4dc') };
      var tmpV = new THREE.Vector3(), camW = new THREE.Vector3(), rot = new THREE.Matrix4(), look = new THREE.Vector3(), tgt = new THREE.Vector3(),
        nrmV = new THREE.Vector3(0, 1, 0), pl = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), size = new THREE.Vector2();
      var listeners = [], busy = false;

      function patch(mesh, P) {
        var m = mesh.material, prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
        m.onBeforeCompile = function (sh, r) {
          if (prev) prev.call(this, sh, r);
          sh.uniforms.uRefl = P.uMap; sh.uniforms.uReflM = P.uMat; sh.uniforms.uReflOn = P.uOn; sh.uniforms.uNrm = { value: nrm };
          sh.uniforms.uWT = uTime; sh.uniforms.uInk = uInk; sh.uniforms.uRTint = uTint; sh.uniforms.uDist = P.uDist; sh.uniforms.uNSc = P.uNSc;
          sh.uniforms.uSunD = uSun; sh.uniforms.uSunC = uSunC; sh.uniforms.uSpec = P.uSpec;
          sh.vertexShader = 'uniform mat4 uReflM; varying vec4 vRUv; varying vec3 vRW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n{ vec4 rw = modelMatrix * vec4(transformed, 1.0); vRW = rw.xyz; vRUv = uReflM * rw; }');
          sh.fragmentShader = 'uniform sampler2D uRefl; uniform sampler2D uNrm; uniform float uReflOn; uniform float uWT; uniform float uInk; uniform vec3 uRTint; uniform float uDist; uniform float uNSc; uniform vec3 uSunD; uniform vec3 uSunC; uniform float uSpec; varying vec4 vRUv; varying vec3 vRW;\n' +
            sh.fragmentShader.replace('#include <output_fragment>', [
              'if (uReflOn > 0.001 && gl_FrontFacing) {',
              '  vec2 nuv = vRW.xz * uNSc;',
              '  vec3 n1 = texture2D(uNrm, nuv + vec2(uWT * 0.011, uWT * 0.007)).xyz * 2.0 - 1.0;',
              '  vec3 n2 = texture2D(uNrm, nuv * 1.83 + vec2(-uWT * 0.009, uWT * 0.013)).xyz * 2.0 - 1.0;',
              '  vec2 dw = n1.xy + n2.xy;',
              '  vec3 vd = normalize(cameraPosition - vRW);',
              '  float fr = 0.08 + 0.92 * pow(1.0 - clamp(vd.y, 0.0, 1.0), 4.0);',
              '  float far = clamp(length(cameraPosition - vRW) / 60.0, 0.0, 1.0);',   // 遠處波紋細，扭曲小一點
              '  vec4 ru = vRUv; ru.xy += dw * uDist * (1.0 - 0.6 * far) * ru.w;',
              '  vec3 rc = texture2D(uRefl, ru.xy / ru.w).rgb;',
              '  rc = mix(rc, vec3(dot(rc, vec3(0.299, 0.587, 0.114))), uInk) * uRTint;',
              '  outgoingLight = uReflOn > 1.5 ? rc : mix(outgoingLight, rc, clamp(fr * uReflOn, 0.0, 1.0));',   // uReflOn=2：只看倒影（除錯用）
              '  diffuseColor.a = mix(diffuseColor.a, 1.0, clamp(fr * uReflOn, 0.0, 1.0) * 0.7);',   // 斜看時水面較不透明（像真的水），倒影才看得清
              '  vec3 wn = normalize(vec3(dw.x * 0.35, 1.0, dw.y * 0.35));',
              '  float sp = pow(max(dot(reflect(-vd, wn), uSunD), 0.0), 180.0);',
              '  outgoingLight += uSunC * sp * uSpec * uReflOn;',
              '}',
              '#include <output_fragment>'].join('\n'));
        };
        m.customProgramCacheKey = function () { return (prevKey && prevKey !== THREE.Material.prototype.customProgramCacheKey ? prevKey.call(this) : (prev ? prev.toString() : '')) + '|refl'; };
        m.needsUpdate = true;
        mesh.onBeforeRender = function (r, scene, camera) { renderPlane(P, r, scene, camera); };
      }

      // 倒影裡不畫的東西（低畫質：小零件、粒子、重複物件）；每 300 格重算一次（模型是後來才讀進來的）
      function collect(P, scene) {
        var Qd = QUAL[quality], list = [], bb = new THREE.Box3(), m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), top = P.y + P.clipUp;
        // 整個在水面下的東西（海草、珊瑚、海床上的重複物件…）倒影裡本來就看不到，直接不畫。
        // 重複物件（InstancedMesh）的外框 three.js r149 不會自己算，視錐剔除擋不掉，所以這裡用每個複本的位置算一次最高點。
        function under(o) {
          var g = o.geometry; if (!g) return false; if (!g.boundingBox) g.computeBoundingBox();
          if (o.isInstancedMesh) {
            var hy = Math.max(Math.abs(g.boundingBox.max.y), Math.abs(g.boundingBox.min.y), g.boundingBox.max.x - g.boundingBox.min.x, g.boundingBox.max.z - g.boundingBox.min.z), mx = -1e9;
            for (var i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld); v3.setFromMatrixPosition(m4); var sc = m4.getMaxScaleOnAxis(); mx = Math.max(mx, v3.y + hy * sc); if (mx > top) return false; }
            if (mx <= top) return true;
            return false;
          }
          bb.copy(g.boundingBox).applyMatrix4(o.matrixWorld); return bb.max.y <= top;
        }
        // range：離水面中心太遠的東西不畫（小水池設小一點；大海預設 1000 公尺，擋掉別的世界）
        function away(o) {
          if (!P.range || !o.geometry) return false;
          var g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
          if (o.isInstancedMesh) {
            for (var i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld); v3.setFromMatrixPosition(m4); if (Math.hypot(v3.x - P.cx, v3.z - P.cz) - g.boundingSphere.radius * m4.getMaxScaleOnAxis() <= P.range) return false; }
            return true;
          }
          v3.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
          return Math.hypot(v3.x - P.cx, v3.z - P.cz) - g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() > P.range;
        }
        if (Qd) scene.traverse(function (o) {
          if (P.meshes.indexOf(o) >= 0) return;
          if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && (away(o) || (!o.isSprite && o.geometry && under(o)))) { list.push(o); return; }
          if (o.userData && o.userData.noRefl) { list.push(o); return; }
          if (!Qd.sprites && (o.isSprite || o.isPoints)) { list.push(o); return; }
          if (!Qd.inst && o.isInstancedMesh) { list.push(o); return; }
          if (Qd.minR > 0 && o.isMesh && o.geometry) {
            var g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
            var s = o.matrixWorld.getMaxScaleOnAxis(); if (g.boundingSphere.radius * s < Qd.minR) list.push(o);
          }
        });
        P.skip = list; P.skipAt = frame;
      }

      function renderPlane(P, r, scene, camera) {
        var Qd = QUAL[quality];
        if (busy || !Qd || P.on === false || !camera.isPerspectiveCamera) return;   // 陰影那一次（正交相機）不算
        if (P.done === frame) return;
        if (Qd.every > 1 && P.done >= 0 && frame - P.done < Qd.every) return;
        camW.setFromMatrixPosition(camera.matrixWorld);
        if (camW.y < P.y + 0.05) { P.uOn.value = 0; return; }   // 鏡頭在水下：不畫倒影
        P.uOn.value = P.strength;
        P.done = frame;
        // 解析度
        r.getDrawingBufferSize(size);
        var k = Math.min(Qd.res, Qd.max / Math.max(size.x, size.y)), w = Math.max(64, Math.round(size.x * k)), h = Math.max(64, Math.round(size.y * k));
        if (P.rt.width !== w || P.rt.height !== h) P.rt.setSize(w, h);
        // 鏡射相機（照 three.js Reflector 的算法；水面是水平的）
        var V = P.cam, pos = tmpV.set(camW.x, P.y, camW.z);
        rot.extractRotation(camera.matrixWorld);
        look.set(0, 0, -1).applyMatrix4(rot).add(camW);
        V.position.set(camW.x, 2 * P.y - camW.y, camW.z);
        tgt.set(look.x, 2 * P.y - look.y, look.z);
        V.up.set(0, 1, 0).applyMatrix4(rot); V.up.y = -V.up.y;
        V.lookAt(tgt); V.far = camera.far; V.near = camera.near;
        V.updateMatrixWorld(); V.projectionMatrix.copy(camera.projectionMatrix); V.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        V.layers.mask = camera.layers.mask;
        P.uMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(V.projectionMatrix).multiply(V.matrixWorldInverse);
        // 斜切近平面：水面以下的東西不畫（也順便被視錐剔除掉，不多花繪製）
        pl.setFromNormalAndCoplanarPoint(nrmV, pos.set(0, P.y + P.clipUp, 0)).applyMatrix4(V.matrixWorldInverse);
        clip.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
        var e = V.projectionMatrix.elements;
        q.x = (Math.sign(clip.x) + e[8]) / e[0]; q.y = (Math.sign(clip.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
        clip.multiplyScalar(2 / clip.dot(q));
        e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
        // 畫
        if (!P.skip || frame - P.skipAt > 300) collect(P, scene);
        var i, sk = P.skip, masks = P.masks; masks.length = sk.length;
        for (i = 0; i < sk.length; i++) { masks[i] = sk[i].layers.mask; sk[i].layers.mask = 0; }
        for (i = 0; i < P.meshes.length; i++) P.meshes[i].visible = false;
        var prt = r.getRenderTarget(), sa = r.shadowMap.autoUpdate, xr = r.xr.enabled, ac = r.autoClear;
        r.shadowMap.autoUpdate = false; r.xr.enabled = false; r.autoClear = true;
        r.setRenderTarget(P.rt); r.state.buffers.depth.setMask(true); r.clear();
        busy = true; try { r.render(scene, V); } finally { busy = false; }
        r.setRenderTarget(prt); r.shadowMap.autoUpdate = sa; r.xr.enabled = xr; r.autoClear = ac;
        var vp = camera.viewport; if (vp !== undefined) r.state.viewport(vp);
        for (i = 0; i < P.meshes.length; i++) P.meshes[i].visible = true;
        for (i = 0; i < sk.length; i++) sk[i].layers.mask = masks[i];
        P.draws = r.info.render.calls; P.tris = r.info.render.triangles;
      }

      W.addPlane = function (meshes, o) {
        o = o || {};
        var y = o.y != null ? o.y : meshes[0].getWorldPosition(new THREE.Vector3()).y;
        var P = {
          meshes: meshes.slice(), y: y, range: o.range || 1000, cx: 0, cz: 0, strength: o.strength != null ? o.strength : 0.55, clipUp: o.clipUp != null ? o.clipUp : 0.06,
          rt: new THREE.WebGLRenderTarget(256, 256, { samples: 0 }), cam: new THREE.PerspectiveCamera(), done: -9, skip: null, skipAt: 0, masks: [],
          uMap: { value: null }, uMat: { value: new THREE.Matrix4() }, uOn: { value: 0 },
          uDist: { value: o.distort != null ? o.distort : 0.035 }, uNSc: { value: o.waveScale != null ? o.waveScale : 0.09 }, uSpec: { value: o.sparkle != null ? o.sparkle : 0.9 }
        };
        // 斜切近平面會把鏡射相機的遠平面拉歪，2000 公尺外別的世界也會被畫進倒影 → 一律用 range 擋掉（預設 1000 公尺）
        { var c0 = new THREE.Vector3(); meshes[0].updateWorldMatrix(true, false); meshes[0].getWorldPosition(c0); P.cx = o.cx != null ? o.cx : c0.x; P.cz = o.cz != null ? o.cz : c0.z; }
        P.rt.texture.generateMipmaps = false;
        P.uMap.value = P.rt.texture;
        P.uOn.value = QUAL[quality] ? P.strength : 0;
        P.meshes.forEach(function (m) { patch(m, P); });
        planes.push(P);
        return P;
      };
      W.update = function (t) { frame++; if (t != null) uTime.value = t; };
      W.setQuality = function (qn) {
        if (!(qn in QUAL)) return; quality = qn;
        try { localStorage.setItem(KEY, qn); } catch (e) {}
        planes.forEach(function (P) { P.skip = null; P.done = -9; P.uOn.value = QUAL[qn] ? P.strength : 0; if (!QUAL[qn]) P.rt.setSize(1, 1); });
        listeners.forEach(function (f) { f(qn); });
      };
      W.quality = function () { return quality; };
      W.setStyle = function (s) { if (s.ink != null) uInk.value = s.ink; if (s.tint) uTint.value.set(s.tint); if (s.sunDir) uSun.value.copy(s.sunDir).normalize(); if (s.sunColor) uSunC.value.set(s.sunColor); };
      W.setOn = function (P, on) { P.on = on; if (!on) P.uOn.value = 0; };
      W.stats = function () { return planes.map(function (P) { return { y: P.y, w: P.rt.width, h: P.rt.height, skip: P.skip ? P.skip.length : 0, draws: P.draws, tris: P.tris, frame: P.done }; }); };
      W.planes = planes;
      // 「時間和天氣」選單加一排：水面倒影 高／低／關（點了選單不會關）
      W.mountUI = function (menu) {
        if (!menu || menu.querySelector('.sm-water')) return;
        var row = document.createElement('div');
        row.className = 'sm-row sm-water'; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-label', '水面倒影');
        row.style.cssText = 'grid-template-columns:auto repeat(3,1fr);align-items:center;padding-top:10px;margin-top:10px;border-top:1px dashed var(--line)';
        row.innerHTML = '<span style="font-weight:700;font-size:14px;padding:0 6px;color:var(--ink,inherit)">水面倒影</span>' +
          [['high', '高'], ['low', '低'], ['off', '關']].map(function (a) { return '<button type="button" role="radio" data-water="' + a[0] + '" aria-checked="false" style="min-height:44px"><span>' + a[1] + '</span></button>'; }).join('');
        menu.appendChild(row);
        function sync(qn) { row.querySelectorAll('[data-water]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.water === qn)); }); }
        row.addEventListener('click', function (e) { var b = e.target.closest('[data-water]'); if (!b) return; e.stopPropagation(); W.setQuality(b.dataset.water); });
        listeners.push(sync); sync(quality);
      };
      return W;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
