import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { UniverseStart } from './UniverseStart';
import './style.css';

// 新規作成 → ビッグバン → 宇宙の編集 → 命名と再生
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UniverseStart renderEditor={(universe) => <App initialUniverse={universe} />} />
  </StrictMode>,
);
