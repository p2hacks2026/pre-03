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
