import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BackSide, CanvasTexture, type Camera, Euler, MathUtils, type Mesh, type MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { PLACE_STAR_AR_DISTANCE_METERS, toMeters } from './config';
import type { BodyPattern, CelestialBody, SimBody, SimEvent, Vec3 } from './types';
import { Icon, PlanetSwatch } from './ui';

export type StarPlacementHandler = (position: Vec3) => void;

export function getArStarPosition(camera: Camera): Vec3 {
  const direction = camera.getWorldDirection(new Vector3());
  return camera.getWorldPosition(new Vector3()).addScaledVector(direction, PLACE_STAR_AR_DISTANCE_METERS).toArray();
}

type SceneProps = {
  bodies: CelestialBody[];
  simulated?: SimBody[];
  origin: Vec3;
  placement: boolean;
  onPlace?: StarPlacementHandler;
  selectedId?: string;
  onSelect: (id: string) => void;
  stream: MediaStream | null;
  orientationEnabled: boolean;
  event?: SimEvent;
  onEventDirection: (direction: string) => void;
};

const uprightCamera = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const cameraAxis = new Vector3(0, 0, 1);
const floorRotation: Vec3 = [-Math.PI / 2, 0, 0];

function Surface({ body, position, selected, onSelect }: { body: CelestialBody; position: Vec3; selected: boolean; onSelect: () => void }) {
  const texture = useMemo(() => createSurfaceTexture(body.pattern), [body.pattern]);
  useEffect(() => () => texture?.dispose(), [texture]);
  const star = body.kind === 'star';
  const radius = toMeters(body.radius);

  return (
    <group position={position}>
      <mesh onClick={(event) => { if (event.delta <= 3) { event.stopPropagation(); onSelect(); } }}>
        <sphereGeometry args={[radius, 36, 24]} />
        <meshStandardMaterial color={body.color} map={texture} roughness={0.76} emissive={body.color} emissiveIntensity={star ? 0.68 : 0.14} />
      </mesh>
      {selected && <mesh>
        <sphereGeometry args={[radius * 1.16, 36, 24]} />
        <meshBasicMaterial color="#e1d9ff" side={BackSide} transparent opacity={0.76} depthWrite={false} />
      </mesh>}
      {star && <mesh>
        <sphereGeometry args={[radius * 1.23, 30, 20]} />
        <meshBasicMaterial color={body.color} transparent opacity={0.12} depthWrite={false} />
      </mesh>}
    </group>
  );
}

function createSurfaceTexture(pattern: BodyPattern) {
  if (pattern === 'none') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (pattern === 'stripe') {
    for (let index = 0; index < 10; index++) {
      ctx.fillStyle = index % 2 ? '#999' : '#c8c8c8';
      ctx.fillRect(0, index * 13, canvas.width, index % 3 === 0 ? 8 : 4);
    }
  } else {
    ctx.fillStyle = '#8c8c8c';
    for (let index = 0; index < 24; index++) {
      ctx.beginPath();
      ctx.ellipse((index * 73) % 241 + 7, (index * 61) % 108 + 10, 3 + index % 5, 2 + index % 3, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return new CanvasTexture(canvas);
}

function EventEffect({ event, position, onDirection }: { event: SimEvent; position: Vec3; onDirection: (direction: string) => void }) {
  const mesh = useRef<Mesh>(null);
  const material = useRef<MeshBasicMaterial>(null);
  const age = useRef(0);
  const lastDirection = useRef<string | undefined>(undefined);
  const world = useMemo(() => new Vector3(...position), [position[0], position[1], position[2]]);
  const projected = useMemo(() => new Vector3(), []);
  const cameraSpace = useMemo(() => new Vector3(), []);

  useFrame(({ camera }, delta) => {
    age.current += delta;
    mesh.current?.scale.setScalar(1 + Math.min(age.current, 1.15) * 8);
    if (material.current) material.current.opacity = 0.8 * Math.max(0, 1 - age.current / 1.15);
    projected.copy(world).project(camera);
    cameraSpace.copy(world).applyMatrix4(camera.matrixWorldInverse);
    let direction = '';
    if (cameraSpace.z >= 0) direction = '後方';
    else if (Math.max(Math.abs(projected.x), Math.abs(projected.y)) > 1) {
      direction = Math.abs(projected.x) > Math.abs(projected.y) ? (projected.x < 0 ? '左' : '右') : (projected.y < 0 ? '下' : '上');
    }
    if (direction !== lastDirection.current) {
      lastDirection.current = direction;
      onDirection(direction);
    }
  });

  return <mesh position={position} ref={mesh}><sphereGeometry args={[0.045, 16, 10]} /><meshBasicMaterial ref={material} color={event.type === 'escape' ? '#bbc9ff' : '#ffb37e'} wireframe transparent depthWrite={false} /></mesh>;
}

function Scene({ bodies, simulated, origin, placement, onPlace, selectedId, onSelect, stream, orientationEnabled, event, onEventDirection }: SceneProps) {
  const { camera, size } = useThree();
  const ar = Boolean(stream);
  const extent = Math.max(1.7, ...bodies.map((body) => toMeters(body.distance + body.radius)));
  const target = useMemo<Vec3>(() => [origin[0] + (placement ? 0 : extent / 3), origin[1], origin[2]], [origin, extent, placement]);
  const narrow = size.width < 520;

  useLayoutEffect(() => {
    if (ar) {
      camera.position.set(0, 0, 0);
      camera.lookAt(0, 0, -1);
    } else {
      const space = extent * (narrow ? 2.05 : 1.35);
      camera.position.set(target[0], target[1] + space * 0.57, target[2] + space);
      camera.lookAt(...target);
    }
  }, [ar, camera, extent, narrow, target]);

  useEffect(() => {
    if (!ar || !orientationEnabled) return;
    const deviceAngles = new Euler();
    const screenRotation = new Quaternion();
    const updateCamera = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
      if (alpha == null || beta == null || gamma == null) return;
      const screenAngle = window.screen.orientation?.angle ?? window.orientation ?? 0;
      deviceAngles.set(MathUtils.degToRad(beta), MathUtils.degToRad(alpha), MathUtils.degToRad(-gamma), 'YXZ');
      camera.quaternion.setFromEuler(deviceAngles).multiply(uprightCamera)
        .multiply(screenRotation.setFromAxisAngle(cameraAxis, MathUtils.degToRad(-screenAngle)));
    };
    window.addEventListener('deviceorientation', updateCamera);
    return () => window.removeEventListener('deviceorientation', updateCamera);
  }, [ar, camera, orientationEnabled]);

  function placeFromPcClick(click: ThreeEvent<MouseEvent>) {
    if (!onPlace || click.delta > 3) return;
    click.stopPropagation();
    onPlace([click.point.x, 0, click.point.z]);
  }

  function toScenePosition(position: Vec3): Vec3 {
    return [origin[0] + toMeters(position[0]), origin[1] + toMeters(position[1]), origin[2] + toMeters(position[2])];
  }

  return (
    <>
      <ambientLight intensity={1.3} />
      <directionalLight position={[-3, 4, 5]} intensity={2.5} color="#e4d8ff" />
      {!ar && <OrbitControls target={target} enablePan={false} minDistance={0.25} maxDistance={24} />}
      {!ar && placement && <gridHelper args={[20, 40, '#7660aa', '#382e57']} position={[0, origin[1] - 0.025, 0]} />}
      {onPlace && !ar && <mesh rotation={floorRotation} onClick={placeFromPcClick}>
        <planeGeometry args={[20, 20]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>}
      {!placement && !simulated && <mesh position={[origin[0] + extent / 2, origin[1], origin[2]]}>
        <boxGeometry args={[extent, 0.004, 0.004]} /><meshBasicMaterial color="#7c6bba" />
      </mesh>}
      {!onPlace && simulated && !ar && bodies.slice(1).map((body) => {
        const distance = toMeters(body.distance);
        return <mesh key={body.id} position={origin} rotation={floorRotation}><ringGeometry args={[distance, distance + 0.003, 100]} /><meshBasicMaterial color="#8d78d0" opacity={0.36} transparent depthWrite={false} /></mesh>;
      })}
      {bodies.map((body, index) => {
        const state = simulated?.[index];
        if (state && !state.alive) return null;
        return <Surface key={body.id} body={body} position={toScenePosition(state?.position ?? [body.distance, 0, 0])} selected={selectedId === body.id} onSelect={() => onSelect(body.id)} />;
      })}
      {event && <EventEffect key={`${event.time}-${event.bodyIds.join(':')}`} event={event} position={toScenePosition(event.position)} onDirection={onEventDirection} />}
    </>
  );
}

export default function SceneView(props: SceneProps) {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<Camera | null>(null);
  const ar = Boolean(props.stream);
  useEffect(() => {
    if (video.current) video.current.srcObject = props.stream;
  }, [props.stream]);

  function placeAtGuide() {
    props.onPlace?.(ar && camera.current ? getArStarPosition(camera.current) : [0, 0, 0]);
  }

  return (
    <div className="scene starfield" role="region" aria-label={props.simulated ? '宇宙の3D再生' : '天体の3D配置'}>
      {ar && <video ref={video} className="camera-feed" autoPlay muted playsInline />}
      <Canvas camera={{ fov: 45 }} dpr={[1, 1.6]} onCreated={(state) => { camera.current = state.camera; }} fallback={
        <div className="scene-fallback"><p>3D表示にはWebGLが必要です。</p><div className="preview-bodies">{props.bodies.filter((_, index) => props.simulated?.[index]?.alive !== false).map((body) => <PlanetSwatch key={body.id} body={body} />)}</div></div>
      }>
        <Scene {...props} />
      </Canvas>
      {props.onPlace && <button type="button" className="crosshair icon-button" aria-label="照準の位置に恒星を置く" onClick={placeAtGuide}><Icon name="target" size={42} /></button>}
      <span className="scene-label"><span />{ar ? 'カメラAR' : '模擬表示'}</span>
    </div>
  );
}
