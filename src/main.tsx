import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PcFlow } from './PcFlow';
import { loadCanvasFont } from './uiFont';
import { detectDevice, pickInitialMode, type DeviceInfo } from './views/viewMode';
import '@fontsource/m-plus-rounded-1c/japanese-400.css';
import '@fontsource/m-plus-rounded-1c/japanese-700.css';
import './style.css';
import './pc-flow.css';

const canvasFontReady = loadCanvasFont();

function Entry() {
  const [device, setDevice] = useState<DeviceInfo>();
  useEffect(() => {
    let active = true;
    void Promise.all([detectDevice(), canvasFontReady]).then(([detected]) => { if (active) setDevice(detected); });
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
