import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PcFlow } from './PcFlow';
import { UniverseStart } from './UniverseStart';
import { detectDevice, modeSupportOf, pickInitialMode, type DeviceInfo, type ViewMode } from './views/viewMode';
import './style.css';
import './pc-flow.css';

function Entry() {
  const [device, setDevice] = useState<DeviceInfo>();
  const [otherMode, setOtherMode] = useState<ViewMode>();
  useEffect(() => {
    let active = true;
    void detectDevice().then((detected) => { if (active) setDevice(detected); });
    return () => { active = false; };
  }, []);

  if (!device) return <main><p role="status">準備しています…</p></main>;
  if (otherMode || device.mobileBrowser || pickInitialMode(device) !== 'pc') {
    return <UniverseStart renderEditor={(universe) => <App initialUniverse={universe} initialViewMode={otherMode} />} />;
  }
  return <PcFlow support={modeSupportOf(device)} onOtherDevice={setOtherMode} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
);
