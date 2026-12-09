import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CelestialBody } from './types';

const icons = {
  orbit: 'M18.7 7.6c2.08.08 3.43.6 3.72 1.56.6 1.96-3.58 5.2-9.34 7.25S2.16 18.52 1.56 16.56c-.3-.98.6-2.27 2.27-3.58M8 18a7.5 7.5 0 1 1 12-6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6 6-6-6 6-6',
  home: 'm3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  eye: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  quest: 'M5 6h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-3l-4-3-4 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM8 12h.01M16 12h.01',
  phone: 'M9 22h6a3 3 0 0 0 3-3V5a3 3 0 0 0-3-3H9a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3zM11 18h2',
  pc: 'M3 4h18v13H3zM8 21h8m-4-4v4',
  play: 'm8 5 12 7-12 7z',
  pause: 'M9 5v14m6-14v14',
  save: 'M5 3h12l4 4v14H3V3zM7 3v6h9V3M7 21v-7h10v7',
  edit: 'm5 15 11-11a2 2 0 0 1 3 3L8 18l-4 1zM14 6l4 4',
  check: 'm5 12 5 5L20 7',
  target: 'M12 2v5m0 10v5M2 12h5m10 0h5m-3 0a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
  warning: 'M12 8v5m0 4h.01M10 4l-8 14a1.4 1.4 0 0 0 1.2 2h17.6a1.4 1.4 0 0 0 1.2-2L14 4a2.3 2.3 0 0 0-4 0z',
} as const;

export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="dialog-inner">
        <div className="dialog-heading">
          <h2 id="dialog-title">{title}</h2>
          <button type="button" className="icon-button" aria-label="閉じる" onClick={onClose}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function NameForm({ initial = '', action, onSave, onClose }: { initial?: string; action: string; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSave(name.trim()); }}>
      <label className="field">宇宙の名前<input autoFocus required maxLength={40} value={name} onChange={(event) => setName(event.target.value)} placeholder="例 オーロラ銀河" /></label>
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={onClose}>取消</button>
        <button type="submit" className="primary" disabled={!name.trim()}>{action}</button>
      </div>
    </form>
  );
}

export function PlanetSwatch({ body }: { body: Pick<CelestialBody, 'color' | 'kind' | 'pattern'> }) {
  return <span aria-hidden="true" className={`planet-swatch ${body.kind} ${body.pattern}`} style={{ backgroundColor: body.color }} />;
}

export function UniversePreview({ bodies }: { bodies: CelestialBody[] }) {
  return (
    <div className="universe-preview starfield" aria-hidden="true">
      <div className="preview-ring" />
      <div className="preview-bodies">{[...bodies].sort((a, b) => a.distance - b.distance).slice(0, 5).map((body) => <PlanetSwatch key={body.id} body={body} />)}</div>
    </div>
  );
}
