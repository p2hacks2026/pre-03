import { useRef, useState } from 'react';
import type { Universe } from './types';
import { universeRepository } from './universeRepository';

export function useUniverseSave() {
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);

  async function save(
    universe: Universe,
    name: string,
    overwriteId: string | undefined,
    onSaved: (universe: Universe) => void,
  ): Promise<string | void> {
    if (pending.current) return '宇宙を保存しています。';
    pending.current = true;
    setSaving(true);
    // ブラウザーと没入中の AR の両方で、同期の保存処理より先に進行表示を描けるようにする。
    await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
    try {
      const settings = { name, bodies: universe.bodies };
      const record = overwriteId ? universeRepository.update(overwriteId, settings) : universeRepository.create(settings);
      onSaved({ ...universe, id: record.id, name: record.name, createdAt: record.createdAt });
    } catch (cause) {
      return cause instanceof DOMException ? 'このブラウザに保存できませんでした。設定や空き容量を確認してください。' :
        cause instanceof Error ? cause.message : '宇宙を保存できませんでした。';
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return { saving, save };
}
