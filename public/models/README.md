# Bさん担当の天体モデル

ZIPの `public/models/` に、glTF 2.0 Binary（.glb）を10点収録しています。プロジェクトの同名フォルダに配置し、アプリからは `/models/saturn.glb` のように参照できます。

| ファイル | 天体 |
| --- | --- |
| saturn.glb | 土星 |
| neptune.glb | 海王星 |
| moon.glb | 月 |
| antares.glb | アンタレス |
| rigel.glb | リゲル |
| polaris.glb | 北極星 |
| pluto.glb | 冥王星 |
| eris.glb | エリス |
| haumea.glb | ハウメア |
| makemake.glb | マケマケ |

- 上方向は +Y、正面は +Z、中心は原点です。本体は最大径1単位にそろえ、土星の環だけ本体の外に広がります。
- テクスチャは各GLBに内蔵し、長辺は最大1024 pxです。恒星にはシーン内の照明に左右されないマテリアルを使っています。周囲に広がる光の演出はアプリ側で追加できます。
- 月は既存のBlenderモデルを使用しました。それ以外の天体の表面は観測画像や資料を参考に制作した表現です。
- 書き出した10ファイルをBlenderへ再読み込みし、メッシュとテクスチャを確認しました。

## 月のテクスチャ

[2k_moon.jpg](https://ssi.solarsystemscope.com/textures/download/2k_moon.jpg) © [Solar System Scope](https://www.solarsystemscope.com/textures/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

2048 × 1024 pxから1024 × 512 pxへ縮小し、JPEGに再圧縮したものを内蔵しています。月のモデルを再配布する際は、このクレジットも添えてください。
