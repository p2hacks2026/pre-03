import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
import { Color } from 'three';

const Appearance = createContext({ light: false, toggle: () => {} });

export function PanelAppearanceProvider({ children }: { children: ReactNode }) {
  const [light, setLight] = useState(false);
  return <Appearance.Provider value={{ light, toggle: () => setLight((value) => !value) }}>
    {children}
  </Appearance.Provider>;
}

export function usePanelAppearance() {
  const { light, toggle } = useContext(Appearance);
  return { light, toggle, text: light ? '#091a32' : '#ffffff' };
}

export function readableTextColor(background: string) {
  const { r, g, b } = new Color(background);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#071324' : '#ffffff';
}

export function PanelBackdrop({ width, height, centerY = 0 }: { width: number; height: number; centerY?: number }) {
  const points = useMemo(() => {
    const x = width / 2;
    const y = height / 2;
    const cut = Math.min(0.028, height / 4);
    return new Float32Array([
      -x + cut, -y, 0, x - cut, -y, 0,
      x, -y + cut, 0, x, y - cut, 0,
      x - cut, y, 0, -x + cut, y, 0,
      -x, y - cut, 0, -x, -y + cut, 0,
    ]);
  }, [width, height]);

  return <lineLoop position={[0, centerY, 0]} raycast={() => null}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[points, 3]} />
    </bufferGeometry>
    <lineBasicMaterial color="#65eaff" transparent opacity={0.55} depthWrite={false} toneMapped={false} />
  </lineLoop>;
}
