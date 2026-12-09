import { VIEW_MODE_LABEL, type ModeSupport, type ViewMode } from './viewMode';

type Props = {
  mode: ViewMode;
  support: ModeSupport;
  busy: boolean;
  onChange: (mode: ViewMode) => void;
};

/** 画面の端に置くモード切り替えのボタン。この端末で使えないモードは押せない */
export function ModeSwitcher({ mode, support, busy, onChange }: Props) {
  const modes = Object.keys(VIEW_MODE_LABEL) as ViewMode[];
  return (
    <nav className="mode-switcher" aria-label="見せ方の切り替え">
      {modes.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={m === mode}
          disabled={busy || !support[m]}
          onClick={() => onChange(m)}
        >
          {VIEW_MODE_LABEL[m]}
        </button>
      ))}
    </nav>
  );
}
