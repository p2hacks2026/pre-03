import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

function App() {
  return (
    <main>
      <h1>宇宙アプリ</h1>
      <p>ドラッグで回転、スクロールやピンチで拡大・縮小できます。</p>
      <div className="scene" role="region" aria-label="球の3Dプレビュー">
        <Canvas
          camera={{ position: [0, 0, 4] }}
          fallback={<p>3D表示にはWebGL対応のブラウザが必要です。</p>}
        >
          <ambientLight intensity={0.7} />
          <directionalLight position={[3, 4, 5]} intensity={2} />
          <mesh>
            <sphereGeometry args={[1, 48, 32]} />
            <meshStandardMaterial color="#9b59e6" roughness={0.55} />
          </mesh>
          <OrbitControls enablePan={false} minDistance={2} maxDistance={8} />
        </Canvas>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
