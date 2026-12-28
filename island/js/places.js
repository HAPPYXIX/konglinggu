// 島上 8 個地點：每個對應練習室的功能（x1x 2026-12 定）
// x, z 是島上位置（島半徑約 60），r 是建築大小（擋住角色用），kind 決定蓋什麼建築
window.PLACES = [
  { id: 'prep',   name: '備課亭', desc: '曲目練習・練習計時',   kind: 'pavilion', x: -19, z: -24, r: 4.5 },
  { id: 'plaza',  name: '課堂廣場', desc: '課堂活動',           kind: 'plaza',    x: 2,   z: 4,   r: 3.2 },
  { id: 'games',  name: '遊戲谷', desc: '遊戲挑戰・節奏闖關',   kind: 'valley',   x: 28,  z: 19,  r: 3.5 },
  { id: 'star',   name: '星雲台', desc: '空靈達人（行雲・落星）', kind: 'star',    x: 0,   z: -84, r: 4.5, float: true, badge: '空島・要飛過去' }, // 浮空島，要飛過去
  { id: 'arena',  name: '擂台',   desc: '綜合對戰',             kind: 'arena',    x: 33,  z: -14, r: 12 },
  { id: 'spring', name: '感應泉', desc: '鼓靈感應',             kind: 'spring',   x: -33, z: -15, r: 9, badge: '山洞' },
  { id: 'study',  name: '書齋',   desc: '五線譜轉簡譜',         kind: 'study',    x: -4,  z: -36, r: 4 },
  { id: 'guide',  name: '指引碑', desc: '使用說明',             kind: 'stele',    x: 9,   z: 33,  r: 1.6 }
];
