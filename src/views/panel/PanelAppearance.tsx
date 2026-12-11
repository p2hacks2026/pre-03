import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
import { Color, Shape } from 'three';

const Appearance = createContext({ light: false, toggle: () => {} });

export function PanelAppearanceProvider({ children }: { children: ReactNode }) {
  const [light, setLight] = useState(false);
  return <Appearance.Provider value={{ light, toggle: () => setLight((value) => !value) }}>
    {children}
  </Appearance.Provider>;
}

export function usePanelAppearance() {
  const { light, toggle } = useContext(Appearance);
  return { light, toggle, background: light ? '#b9dcff' : '#102542', text: light ? '#091a32' : '#ffffff' };
}

export function readableTextColor(background: string) {
  const { r, g, b } = new Color(background);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#071324' : '#ffffff';
}

export function PanelBackdrop({ width, height, centerY = 0 }: { width: number; height: number; centerY?: number }) {
  const { background } = usePanelAppearance();
  const shape = useMemo(() => {
    const x = width / 2;
    const y = height / 2;
    const cut = Math.min(0.028, height / 4);
    const outline = new Shape();
    outline.moveTo(-x + cut, -y);
    outline.lineTo(x - cut, -y);
    outline.lineTo(x, -y + cut);
    outline.lineTo(x, y - cut);
    outline.lineTo(x - cut, y);
    outline.lineTo(-x + cut, y);
    outline.lineTo(-x, y - cut);
    outline.lineTo(-x, -y + cut);
    outline.closePath();
    return outline;
  }, [width, height]);

  return <mesh position={[0, centerY, 0]}>
    <shapeGeometry args={[shape]} />
    <meshBasicMaterial color={background} transparent opacity={0.77} />
  </mesh>;
}
