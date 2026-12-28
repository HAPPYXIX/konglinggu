# 空靈島 環境音素材來源與授權（AUDIO_CREDITS）

2026-12-15 建立。螢火森林環境音試做：使用者選了 風1、葉1、鳥3、蟲2，風音量 1.5 倍。
第二輪（全島）：使用者選了 浪3、瀑2、水下1（合成）、鷗1、溪B（Pixabay）；合成溪流不自然，改用真實錄音。

授權說明：
- Pixabay Content License：可免費商用，不必標示作者；不可把音檔原樣單獨出售或散布，不可用於訓練 AI。
- 程式合成：本專案程式即時產生，沒有外部授權問題。

| 代碼 | 用在哪 | 來源 | 原作者 | 授權 | 需標示 | 下載日 | 修改 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| 風1 | 空島、水世界底層微風（洞窟沒有） | 程式合成（island/js/ambience.js） | 本專案 | 自製 | 否 | 不需 | 音量為評估起點的 1.5 倍 | 使用中（試做） |
| 葉1 | 螢火森林樹葉沙沙，循環 | Pixabay「Soft Wind Leaves」https://pixabay.com/sound-effects/nature-soft-wind-leaves-316393/ | storegraphic | Pixabay Content License | 否 | 2026-12-15 | 拉平前後音量、去低頻、1.2 秒交叉淡化成 13.9 秒循環；單聲道 24 kHz 48 kbps | 使用中（試做） |
| 鳥3 | 螢火森林白天鳥鳴點綴，每 8 到 25 秒一聲 | Pixabay「Bird Chirp」https://pixabay.com/sound-effects/nature-bird-chirp-88706/ | freesound_community（作者 swiftoid，Freesound） | Pixabay Content License | 否 | 2026-12-15 | 只留 1.5 到 3.3 秒的鳥叫、去低頻、淡入淡出；播放時隨機音高 ±8%、音量 ±3 dB、左右位置 | 使用中（試做） |
| 蟲2 | 螢火森林夜晚蟲鳴，循環（黃昏較小聲） | Pixabay「crickets」https://pixabay.com/sound-effects/nature-crickets-395138/ | blender_abstract | Pixabay Content License | 否 | 2026-12-15 | 去低頻、0.6 秒交叉淡化成 8.5 秒循環；單聲道 24 kHz 40 kbps | 使用中（試做） |
| 浪3 | 水世界中間小島沙灘的海浪，約 5 秒一波 | 程式合成（island/js/ambience.js） | 本專案 | 自製 | 否 | 不需 | 參數同「空靈島全島環境音試聽」頁 | 使用中（試做） |
| 瀑2 | 水世界瀑布山壁，越靠近越大聲 | 程式合成（island/js/ambience.js） | 本專案 | 自製 | 否 | 不需 | 同上 | 使用中（試做） |
| 水下1 | 水世界潛到水下（珊瑚迷宮、寶船、龍宮一帶）低沉水聲＋氣泡 | 程式合成（island/js/ambience.js） | 本專案 | 自製 | 否 | 不需 | 同上 | 使用中（試做） |
| 鷗1 | 水世界中間小島沙灘，白天和黃昏每 15 到 40 秒偶爾叫一次 | Pixabay「Seagulls SFX」https://pixabay.com/sound-effects/nature-seagulls-sfx-339728/ | DRAGON-STUDIO | Pixabay Content License | 否 | 2026-12-15 | 只留 1.7 到 5.9 秒、去低頻、淡入淡出，4.2 秒；單聲道 24 kHz 40 kbps；播放時隨機音高 ±6%、音量 ±3 dB、左右位置 | 使用中（試做） |
| 溪B | 空島南端雲瀑的小水池和小溪，離溪 4 公尺內最大、18 公尺外沒有 | Pixabay「Babbling Brook」https://pixabay.com/sound-effects/nature-babbling-brook-25319/ | freesound_community（作者 mycompasstv，Freesound） | Pixabay Content License | 否 | 2026-12-15 | 取 12 到 23 秒、去低頻、1 秒交叉淡化成 10 秒循環；單聲道 24 kHz 40 kbps | 使用中（試做） |

原始下載檔（未修改）的 sha256：
- amb-leaves-316393.mp3 779add32ea6ec6d604edab377a97535d72890e0e2924171bb5ae63e2ad0a6b39（482,324 bytes）
- amb-bird-88706.mp3 1232be1a326cdf7b78d7b992a80d610286ee346ad1aabe1bc9c22dc62e393c75（95,520 bytes）
- amb-crickets-395138.mp3 b743db84b04606f97b5ab3c1bc3cb63b338a0c945577890b320ff5c58669dce2（292,571 bytes）
- amb-gull-339728.mp3 56c8b6198251c9b299aa0c9b0d123f4671cabefe0bb0c941d96c6ea914b94b54（259,134 bytes）
- amb-brook-25319.mp3 44e454dd4ea02bcaea8c0c214678dcc3e2a6cd02cd7edc011dbab5fe71aaf32d（690,720 bytes）

原始檔存在電腦 C:\空靈鼓\網站-3D島嶼\素材\環境音\。

沒選的候選（風2、風3、葉2、葉3、鳥1、鳥2、鳥4、蟲1、蟲3）沒有下載，也沒有用在遊戲裡。
