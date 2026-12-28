// 讀取 blender_kit.py 輸出的模型。舊版（全域 THREE、<script>）和新版（ES module、打包）都能用：
//   舊版：<script src="three.min.js"> → <script src="models/xxx.js"> → <script src="load-model.js">
//         const group = await loadBlenderModel(THREE, BLENDER_MODELS.xxx, { srgb: renderer.outputEncoding !== THREE.sRGBEncoding });
//   打包：import './load-model.js'; import data from './models/xxx.bin.gz';（esbuild 加 --loader:.gz=binary）
//         const group = await loadBlenderModel(THREE, data);
// 選項：srgb＝畫面輸出沒有做 sRGB 轉換時設 true（否則顏色會太暗）；materials＝{ matte, glaze, gold, lamp } 換成專案自己的材質；
//       lampColor、lampGlow＝燈的顏色與亮度
(function (root) {
  async function unpack(data) {
    let u8 = data;
    if (typeof data === 'string') { const bin = atob(data); u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); }
    if (typeof DecompressionStream === 'undefined') throw new Error('這個瀏覽器太舊，無法解開模型（iPhone 需要 iOS 16.4 以上）');
    return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  root.loadBlenderModel = async function (THREE, data, opts = {}) {
    const buf = await unpack(data), hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl;
    const lamp = opts.lampColor || '#ffe2b0';
    const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, side: THREE.DoubleSide }, o));
    const make = {
      matte: () => std({ roughness: 0.75 }), glaze: () => std({ roughness: 0.36 }), gold: () => std({ roughness: 0.36, metalness: opts.envMap ? 0.55 : 0.15 }), // 沒有環境貼圖時金屬會變黑
      lamp: () => new THREE.MeshStandardMaterial({ color: lamp, emissive: lamp, emissiveIntensity: opts.lampGlow ?? 0.85, roughness: 0.6 }),
    };
    const group = new THREE.Group();
    for (const [name, p] of Object.entries(head)) {
      const g = new THREE.BufferGeometry(), q = new Int16Array(buf, base + p.off[0], p.n * 3), c8 = new Uint8Array(buf, base + p.off[2], p.n * 3), pos = new Float32Array(p.n * 3), col = new Float32Array(p.n * 3);
      for (let i = 0; i < pos.length; i++) { const a = i % 3; pos[i] = (q[i] + 32767) * p.sc[a] + p.lo[a]; const v = (c8[i] / 255) ** 2; col[i] = opts.srgb ? Math.pow(v, 1 / 2.2) : v; }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + p.off[1], p.n * 3), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(new (p.wide ? Uint32Array : Uint16Array)(buf, base + p.off[3], p.i), 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, (opts.materials && opts.materials[name]) || (make[name] || make.matte)()); m.name = name; m.castShadow = name !== 'lamp'; m.receiveShadow = true; group.add(m);
    }
    return group;
  };
})(typeof window !== 'undefined' ? window : globalThis);
