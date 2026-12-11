# Quest で表示する手のモデル

`generic-hand/left.glb`・`generic-hand/right.glb` は、WebXR Input Profiles（@webxr-input-profiles/assets 1.0.20）の
`profiles/generic-hand` をそのまま置いたものです（MIT License、Copyright (c) 2019 Amazon、
https://github.com/immersive-web/webxr-input-profiles ）。ライセンス本文は、同じパッケージの `LICENSE.md` を
`generic-hand/LICENSE.md` にそのまま置いています。

@react-three/xr は標準ではこのモデルを cdn.jsdelivr.net から読み込みます。通信が遅いと手が表示されるまで時間がかかり、
読み込めないと手が表示されないため、アプリと同じ場所から読むようにしています（`src/views/PushStopHand.tsx`）。
