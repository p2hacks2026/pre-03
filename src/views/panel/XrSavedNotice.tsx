import { useEffect } from 'react';
import { PanelText } from './PanelParts';
import { usePanelPlacement } from './usePanelPlacement';

export function XrSavedNotice({ onDismiss }: { onDismiss: () => void }) {
  const anchor = usePanelPlacement();
  useEffect(() => {
    const timeout = window.setTimeout(onDismiss, 1000);
    return () => window.clearTimeout(timeout);
  }, [onDismiss]);

  return <group ref={anchor} name="xr-saved-notice">
    <PanelText position={[0, 0.16]} width={0.27} height={0.057} align="center"
      background="#00000088" textColor="#ffffff" lines={['保存されました']} />
  </group>;
}
