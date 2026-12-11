import { MAX_BODIES, MAX_STARS } from './config';
import type { BodyKind, CelestialBody } from './types';

type BodyEditorProps = {
  bodies: CelestialBody[];
  onAdd: (kind: BodyKind, model?: CelestialBody['model']) => void;
  onRemove: (id: string) => void;
  onDistanceChange: (id: string, distance: number) => void;
};

export function BodyEditor({ bodies, onAdd, onRemove, onDistanceChange }: BodyEditorProps) {
  const atBodyLimit = bodies.length >= MAX_BODIES;
  const atStarLimit = bodies.filter((body) => body.kind === 'star').length >= MAX_STARS;
  const editableBodies = bodies.slice(1);

  return (
    <fieldset className="body-editor">
      <legend>天体の編集</legend>
      <div className="body-editor-actions">
        <button type="button" disabled={atBodyLimit} onClick={() => onAdd('planet')}>
          惑星を追加
        </button>
        <button type="button" disabled={atBodyLimit} onClick={() => onAdd('planet', 'moon')}>
          月を追加
        </button>
        <button type="button" disabled={atBodyLimit || atStarLimit} onClick={() => onAdd('star')}>
          恒星を追加
        </button>
      </div>
      {editableBodies.length > 0 && (
        <ul>
          {editableBodies.map((body) => (
            <li key={body.id}>
              <label>
                {body.name}の距離
                <input
                  type="number"
                  min={0}
                  step="any"
                  defaultValue={body.distance}
                  onChange={(event) => {
                    const distance = event.currentTarget.valueAsNumber;
                    if (Number.isFinite(distance) && distance >= 0) {
                      onDistanceChange(body.id, distance);
                    }
                  }}
                  onBlur={(event) => {
                    if (!event.currentTarget.validity.valid || event.currentTarget.value === '') {
                      event.currentTarget.value = String(body.distance);
                    }
                  }}
                />
              </label>
              <button type="button" aria-label={`${body.name}を削除`} onClick={() => onRemove(body.id)}>
                削除
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
