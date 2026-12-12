import { MAX_UNIVERSE_NAME_LENGTH } from './config';
import type { Universe } from './types';

export function formatUniverseName({ name, autoNamed }: Pick<Universe, 'name' | 'autoNamed'>): string {
  return autoNamed === true && /^[0-9]+$/.test(name) ? `宇宙 ${name}` : name;
}

export function validateUniverseName(input: string): { name: string } | { error: string } {
  const name = input.trim();
  if (!name) return { error: '宇宙の名前を入力してください。' };
  if (Array.from(name).length > MAX_UNIVERSE_NAME_LENGTH) {
    return { error: `名前は${MAX_UNIVERSE_NAME_LENGTH}文字までです。` };
  }
  return { name };
}
