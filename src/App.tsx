import { Canvas } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import type { CelestialBody } from './types/universe';
import { METERS_PER_DISTANCE } from './lib/constants';

// 土台の確認用の画面（PCモード）。恒星から右に一列に並べて表示するだけ。
// 各担当はこれを置き換えて作っていく。
const sampleBodies: CelestialBody[] = [
  { id: 'sun', kind: 'star', name: '太陽', color: '#ffcc33', radius: 0.08, mass: 1, pattern: 'none', distance: 0, speed: 'auto' },
  { id: 'earth', kind: 'planet', name: '地球', color: '#3b82f6', radius: 0.03, mass: 3.003e-6, pattern: 'none', distance: 1, speed: 'auto' },
  { id: 'jupiter', kind: 'planet', name: '木星', color: '#d4a373', radius: 0.05, mass: 9.55e-4, pattern: 'stripe', distance: 2, speed: 'auto' },
];

export default function App() {
  return (
    <Canvas camera={{ position: [0.5, 0.6, 1.2], fov: 50 }}>
      <color attach="background" args={['#05060f']} />
      <Stars radius={20} depth={10} count={2000} factor={2} fade />
      <ambientLight intensity={0.15} />
      {sampleBodies.map((body) => (
        <mesh key={body.id} position={[body.distance * METERS_PER_DISTANCE, 0, 0]}>
          <sphereGeometry args={[body.radius, 32, 32]} />
          {body.kind === 'star' ? (
            <meshBasicMaterial color={body.color} />
          ) : (
            <meshStandardMaterial color={body.color} />
          )}
          {body.kind === 'star' && <pointLight intensity={3} decay={0} />}
        </mesh>
      ))}
      <OrbitControls makeDefault />
    </Canvas>
  );
}
