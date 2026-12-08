import { ESCAPE_DISTANCE, MIN_POSITIVE_EDIT_DISTANCE } from '../config';

export function isValidEditDistance(distance: number): boolean {
  return distance === 0 ||
    (distance >= MIN_POSITIVE_EDIT_DISTANCE && distance <= ESCAPE_DISTANCE);
}
