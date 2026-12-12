# 天体の柄の素材（#14）

3Dモデルを持たない天体（両手やパネルで作った天体）の柄に使う写真です。
`src/scene/patternTexture.ts` が白黒にして、天体の色を掛けてから球に貼ります。

| ファイル | 柄 | 元の写真 | 出典・ライセンス |
|---|---|---|---|
| `stripe.jpg` | しま | 木星の全球画像（1024×512） | NASA/JPL/Space Science Institute（PIA07782）、パブリックドメイン。`public/models/jupiter.glb` と同じ写真 |
| `spot.jpg` | まだら | 月の全球画像（LRO、1024×512） | NASA's Scientific Visualization Studio「CGI Moon Kit」（`lroc_color_poles_1k.jpg`）、パブリックドメイン |
| `cloud.jpg` | くも | 地球の雲（2048×1024 を 1024×512 に縮小） | Solar System Scope（`2k_earth_clouds.jpg`、NASA の画像が元）、CC BY 4.0 |
| `swirl.jpg` | うず | 金星の大気（2048×1024 を 1024×512 に縮小） | Solar System Scope（`2k_venus_atmosphere.jpg`、NASA の画像が元）、CC BY 4.0 |
| `land.jpg` | 大陸 | 火星の全球画像（1024×512） | NASA/USGS、パブリックドメイン。`public/models/mars.glb` と同じ写真 |
| `crater.jpg` | クレーター | 水星の全球画像（MESSENGER MDIS Basemap MD3Color Global Mosaic、1024×512） | NASA/JHUAPL/Carnegie Institution of Washington、パブリックドメイン。`public/models/mercury.glb` と同じ写真 |
| `crack.jpg` | ひび | エウロパの全球モザイク（Voyager・Galileo、1024×512。南極側のデータがない黒い行を切って伸ばした） | U.S. Geological Survey / Planetary Data System（Wikimedia Commons「Europa Voyager GalileoSSI global mosaic.jpg」）、パブリックドメイン |
| `groove.jpg` | すじ | エンケラドスの全球画像（Cassini、15960×7980 を 1024×512 に縮小） | NASA/JPL-Caltech/Space Science Institute/Lunar and Planetary Institute（Wikimedia Commons「Enceladus Color Map.jpg」）、パブリックドメイン |
| `volcano.jpg` | 火山 | イオの全球画像（PIA00319、2468×1051 を 1024×512 に変形） | NASA/JPL/USGS（Wikimedia Commons「Io map projection PIA00319.jpg」）、パブリックドメイン |

柄を増やすときは、正距円筒図法（横:縦 = 2:1）の写真を1枚足し、`patternTexture.ts` の `SOURCES` に加えます。

3Dモデルの天体（`public/models` の .glb）には、この柄は貼りません。

## CC BY 4.0 の素材の表記（`cloud.jpg`・`swirl.jpg`）

| ファイル | 元の素材 | 提供元 | ライセンス |
|---|---|---|---|
| `cloud.jpg` | Earth Clouds 2k（`2k_earth_clouds.jpg`） | [Solar System Scope](https://www.solarsystemscope.com/textures/)（NASA の画像をもとに制作） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `swirl.jpg` | Venus Atmosphere 2k（`2k_venus_atmosphere.jpg`） | [Solar System Scope](https://www.solarsystemscope.com/textures/)（NASA の画像をもとに制作） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

元の素材から変えたところ：
- 2048×1024 から 1024×512 に縮小し、JPEG で保存し直しています（このフォルダのファイル）。
- アプリで表示するときに、白黒にして明るさの幅をならし、天体の色を掛けてから球に貼っています（`src/scene/patternTexture.ts`）。

このフォルダの README はアプリと一緒に配布されます（`/textures/README.md`）。発表資料などでアプリを紹介するときも「Textures: Solar System Scope, CC BY 4.0」のように出典を添えてください。
