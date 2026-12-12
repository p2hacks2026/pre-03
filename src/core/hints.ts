import type { CelestialBody, SimEvent } from '../types';

export function hintFor(event: SimEvent, bodies: CelestialBody[]): string {
  const involved = event.bodyIds
    .map((id) => bodies.find((b) => b.id === id))
    .filter((b): b is CelestialBody => b !== undefined);

  const names = involved.map((b) => b.name);

  switch (event.type) {
    case 'collision': {
      const target = names.length >= 2 ? `「${names[0]}」と「${names[1]}」が` : '2つの天体が';
      return `${target}すれ違うとき、互いの重力で引っ張り合って進路が曲がった！重力の影響は距離が近いほど強くなるので、間隔を広げて試してみよう`;
    }
    case 'swallow': {
      const planet = involved.find((b) => b.kind === 'planet') ?? involved[involved.length - 1];
      const target = planet ? `「${planet.name}」は` : '';
      return `${target}横に飛ぶ勢い（慣性）が足りず、カーブを描ききる前に主星へ引き寄せられた！速さを上げて横に飛び出す力を強めるか、距離を離してみよう`;
    }
    case 'escape': {
      const target = names.length >= 1 ? `「${names[0]}」は` : '';
      return `${target}主星の重力で進路を曲げきれないほどの猛スピードになり、宇宙の彼方へ直進！速さを下げるか、主星を重くして引力を強くしてみよう`;
    }
  }
}
