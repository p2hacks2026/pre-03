import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PcFlow } from './PcFlow';
import { UniverseStart } from './UniverseStart';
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
  if (mode !== 'xr' && (mode === 'pseudo-ar' || device.mobileBrowser)) {
    return <PcFlow mobileStart={<UniverseStart renderEditor={(universe) => <App initialUniverse={universe} />} />} />;
  }
  return <PcFlow immersive={mode === 'xr'} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
);
