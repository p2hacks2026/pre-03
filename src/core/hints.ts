import { isBlackHoleCandidate } from '../config';
import type { CelestialBody, SimEvent } from '../types';

/**
 * 出来事が発生したとき、次に何を変えればいいかの調整ヒントを返す
 */
export function hintFor(event: SimEvent, bodies: CelestialBody[]): string {
  const involved = event.bodyIds
    .map((id) => bodies.find((b) => b.id === id))
    .filter((b): b is CelestialBody => b !== undefined);

  const names = involved.map((b) => b.name);

  switch (event.type) {
    case 'ignite':
      return `${names[0] ? `「${names[0]}」` : '惑星'}が点火しました。光る前の姿で回したいときは質量を下げてみよう`;
    case 'blackhole':
      return `${names[0] ? `「${names[0]}」` : '恒星'}がブラックホールになりました。恒星のまま回したいときは質量を下げてみよう`;
    case 'collision': {
      const target = names.length >= 2 ? `「${names[0]}」と「${names[1]}」の` : '2つの天体の';
      return `${target}距離をもう少し離すか、速さを変えてみよう`;
    }
    case 'swallow': {
      const swallower = involved[0];
      if (swallower && isBlackHoleCandidate(swallower, swallower.mass)) {
        const victim = involved[1];
        const target = victim ? `「${victim.name}」` : '天体';
        return `${target}がブラックホールに吸い込まれました。恒星のまま回したいときは質量を下げてみよう`;
      }
      // 飲み込まれた側（惑星側）の名前を優先して表示する
      const planet = involved.find((b) => b.kind === 'planet') ?? involved[involved.length - 1];
      const target = planet ? `「${planet.name}」の` : '';
      return `${target}速さを少し上げるか、主星からの距離を離してみよう`;
    }
    case 'escape': {
      const target = names.length >= 1 ? `「${names[0]}」の` : '';
      return `${target}速さを少し下げるか、主星を重くしてみよう`;
    }
  }
}
