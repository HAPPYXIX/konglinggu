// 空靈島 NPC 放置清單（給 npc/npc.js 用）
// 欄位：
//   id     代號（不重複）
//   model  模型檔名：mage、rogue、rogue_hooded、knight、barbarian、fox（= npc/models/<model>.glb）
//   zone   哪一區才出現：'sky'（主島）、'sea'（海底世界的小島）、'cave'
//   x, z   位置（公尺）；y 不寫就用網站的 groundAt(x, z)
//   rot    面向角度（度）：0 = 面向 +z，90 = 面向 +x，180 = 面向 -z，-90 = 面向 -x
//   scale  大小倍數（人物 1 ≈ 1.6 公尺高；狐狸 1 ≈ 0.6 公尺高）
//   tint   衣服換色（'#rrggbb'，膚色不會被染；tintAmount 0～1 控制濃淡，預設 0.85）
//   path   [[x, z], ...] 有寫就會沿著這些點慢慢繞圈走；speed＝速度（公尺／秒，預設 0.8），pause＝每到一點停幾秒
//   idle / walk  動畫名稱（人物有 Idle、Walk、Cheer、Sit；狐狸有 Idle、Walk、Run）
//   say    靠近時網站可以顯示的一句話
//   low    設 false 的話，低畫質時不出現
window.NPC_PLACES = [
  // ── 主島（sky）──
  { id: 'teacher',  model: 'mage',         zone: 'sky', x: 6.5,   z: 6.5,   rot: -120, scale: 1,    tint: '#b9dcc9',
    say: '歡迎來到課堂廣場！今天一起敲出空靈的聲音吧。' },                       // 課堂廣場旁的老師
  { id: 'kid-sit',  model: 'rogue',        zone: 'sky', x: -2.5,  z: 8,     rot: 150,  scale: 0.8,  idle: 'Sit', low: false,
    say: '我在等上課，你也來聽嗎？' },                                          // 廣場邊坐著等上課的小朋友
  { id: 'scholar',  model: 'barbarian',    zone: 'sky', x: 0.5,   z: -31.5, rot: -140, scale: 1,    tint: '#d9cfb8',
    say: '五線譜換成簡譜，其實一點都不難。' },                                  // 書齋門口的老學究
  { id: 'prep-mate',model: 'rogue_hooded', zone: 'sky', x: -13.5, z: -20,   rot: -125, scale: 0.95, tint: '#a9c4e8',
    say: '先在備課亭練一練，等一下就不緊張了。' },                              // 備課亭旁的練習生
  { id: 'walker',   model: 'knight',       zone: 'sky', x: 8,     z: 9,     rot: 60,   scale: 0.95, tint: '#e8d8b0',
    path: [[8, 9], [15, 13], [21, 13.5], [18, 8], [11, 6.5]], speed: 0.8, pause: 2,
    say: '遊戲谷今天有新的節奏挑戰喔！' },                                      // 廣場和遊戲谷之間散步
  { id: 'fox',      model: 'fox',          zone: 'sky', x: 5,     z: 30,    rot: 90,   scale: 1,    low: false,
    path: [[5, 30], [12, 29], [13.5, 35.5], [6.5, 37]], speed: 0.9, pause: 3 },  // 指引碑附近的小狐狸

  // ── 海底世界的小島（sea）── 小島中心 (2000, 0)，半徑約 4.6
  { id: 'sea-hermit', model: 'mage',       zone: 'sea', x: 2001.4, z: 0.8,  rot: -70,  scale: 0.95, tint: '#9fd3e0',
    say: '聽，海浪也有自己的節拍。' }
];
