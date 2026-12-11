# 天体の柄の素材（#14）

3Dモデルを持たない天体（両手やパネルで作った天体）の柄に使う写真です。
`src/scene/patternTexture.ts` が白黒にして、天体の色を掛けてから球に貼ります。

| ファイル | 柄 | 元の写真 | 出典・ライセンス |
|---|---|---|---|
| `stripe.jpg` | しま | 木星の全球画像（1024×512） | NASA/JPL/Space Science Institute（PIA07782）、パブリックドメイン。`public/models/jupiter.glb` と同じ写真 |
| `spot.jpg` | まだら | 月の全球画像（LRO、1024×512） | NASA's Scientific Visualization Studio「CGI Moon Kit」（`lroc_color_poles_1k.jpg`）、パブリックドメイン |

柄を増やすときは、正距円筒図法（横:縦 = 2:1）の写真を1枚足し、`patternTexture.ts` の `SOURCES` に加えます。
