import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PcFlow } from './PcFlow';
import { detectDevice, pickInitialMode, type DeviceInfo } from './views/viewMode';
import './style.css';
import './pc-flow.css';

function Entry() {
  const [device, setDevice] = useState<DeviceInfo>();
  useEffect(() => {
    let active = true;
    void detectDevice().then((detected) => { if (active) setDevice(detected); });
    return () => { active = false; };
  }, []);

  if (!device) return <main><p role="status">準備しています…</p></main>;
  const mode = pickInitialMode(device);
  return <PcFlow immersive={mode === 'xr'} browserMode={mode === 'pseudo-ar' ? mode : 'pc'} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
);
