import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { UniverseStart } from './UniverseStart';
import './style.css';

// 銀河の名前 → ビッグバン（#66）→ 宇宙の編集画面（App。恒星の配置・天体の編集・モードの切り替え）
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UniverseStart renderEditor={(universe) => <App initialUniverse={universe} />} />
  </StrictMode>,
);
