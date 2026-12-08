import { useId } from 'react';
import { ESCAPE_DISTANCE, MAX_BODIES, MAX_STARS, MIN_POSITIVE_EDIT_DISTANCE } from './config';
import { isValidEditDistance } from './core/editDistance';
import type { BodyKind, CelestialBody } from './types';

type BodyEditorProps = {
  bodies: CelestialBody[];
  onAdd: (kind: BodyKind) => void;
  onRemove: (id: string) => void;
  onDistanceChange: (id: string, distance: number) => void;
};

export function BodyEditor({ bodies, onAdd, onRemove, onDistanceChange }: BodyEditorProps) {
  const distanceHintId = useId();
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
        <button type="button" disabled={atBodyLimit || atStarLimit} onClick={() => onAdd('star')}>
          恒星を追加
        </button>
      </div>
      {editableBodies.length > 0 && (
        <p id={distanceHintId}>
          距離は {MIN_POSITIVE_EDIT_DISTANCE}〜{ESCAPE_DISTANCE}。主星と重ねるときは 0 を指定できます。
        </p>
      )}
      {editableBodies.length > 0 && (
        <ul>
          {editableBodies.map((body) => (
            <li key={body.id}>
              <label>
                {body.name}の距離
                <input
                  type="number"
                  min={0}
                  max={ESCAPE_DISTANCE}
                  step="any"
                  aria-describedby={distanceHintId}
                  defaultValue={body.distance}
                  onChange={(event) => {
                    const distance = event.currentTarget.valueAsNumber;
                    if (isValidEditDistance(distance)) {
                      onDistanceChange(body.id, distance);
                    }
                  }}
                  onBlur={(event) => {
                    if (!isValidEditDistance(event.currentTarget.valueAsNumber)) {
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
