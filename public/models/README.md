# Bさん担当の天体モデル

Issue #91 のB担当分のうち、glTF 2.0 Binary（.glb）の9点を収録しています。アプリからは `/models/saturn.glb` のように参照できます。天王星（`uranus.glb`）は素材がそろい次第追加します。

| ファイル | 天体 |
| --- | --- |
| saturn.glb | 土星 |
| neptune.glb | 海王星 |
| antares.glb | アンタレス |
| rigel.glb | リゲル |
| polaris.glb | 北極星 |
| pluto.glb | 冥王星 |
| eris.glb | エリス |
| haumea.glb | ハウメア |
| makemake.glb | マケマケ |

- 上方向は +Y、正面は +Z、中心は原点です。この9点は本体の最大径が1なので、描画時に半径1へ換算します。土星の環は本体の外に広がります。
- テクスチャは各GLBに内蔵し、長辺は最大1024 pxです。恒星にはシーン内の照明に左右されないマテリアルを使っています。天体の表面は観測画像や資料を参考に制作した表現です。

# Aさん担当の天体モデル

Issue #91 のA担当分のうち9点と、彗星の核1点を収録しています。

| ファイル | 天体 |
| --- | --- |
| sun.glb | 太陽 |
| mercury.glb | 水星 |
| venus.glb | 金星 |
| mars.glb | 火星 |
| jupiter.glb | 木星 |
| ceres.glb | ケレス |
| sirius.glb | シリウス |
| betelgeuse.glb | ベテルギウス |
| vega.glb | ベガ |
| comet.glb | 彗星の核（アプリにはまだつないでいない。#51） |

- 上方向は +Y、中心は原点です。この10点は本体の半径が1です（`src/bodyModels.ts` の `sourceRadius: 1`）。
- 地球（`earth.glb`）は追加予定です。

## Aさん担当のテクスチャの出典

| ファイル | 素材 | 作者・提供 | ライセンス | 入手元 |
| --- | --- | --- | --- | --- |
| mercury.glb（色） | MESSENGER MDIS Basemap MD3Color Global Mosaic | NASA / JHUAPL / Carnegie Institution of Washington | パブリックドメイン | Wikimedia Commons |
| mercury.glb（凹凸） | MESSENGER DEM Global 665m（標高データ） | NASA / JHUAPL / Carnegie Institution of Washington | パブリックドメイン | Wikimedia Commons |
| venus.glb | Venus atmosphere 2k texture | [Solar System Scope](https://www.solarsystemscope.com/textures/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)（表記が必要） | Wikimedia Commons |
| mars.glb | Viking MDIM 2.1 Color Mosaic | NASA / USGS | パブリックドメイン | Wikimedia Commons |
| ceres.glb（色・凹凸） | Ceres Dawn FC Global Mosaic 400m | NASA/JPL-Caltech/UCLA/MPS/DLR/IDA | 公開データ（作者名の表記が必要） | USGS Astrogeology |
| jupiter.glb | Jupiter Cylindrical Map – Dec 2000（PIA07782） | NASA / JPL（カッシーニ探査機） | パブリックドメイン | Wikimedia Commons |

- 縮小・再圧縮して .glb に内蔵しています（長辺1024px以下）。
- 金星とケレスを使うとき（発表資料・配布など）は、上の作者名を添えてください。
- `sun.glb` と `saturn.glb` は、外部の画像素材を使っていません。.glb の中の画像は、制作時に Blender で作った模様です（自作）。
