import { CelestialBody, SimBody, SimEvent } from '../types';
import { bodySize, ESCAPE_DISTANCE } from '../config';

/**
 * No.19: 衝突の判定（＆ 飲み込み・飛び出しの判定）
 * 共通ルール：
 * - 衝突（collision）：天体同士（惑星同士など）の距離が半径の合計以下になったとき
 * - 飲み込み（swallow）：恒星（kind === 'star'）と惑星が衝突したとき
 * - 飛び出し（escape）：主星（先頭の天体）から ESCAPE_DISTANCE（20）より遠く離れたとき
 *
 * @param simBodies 現在のシミュレーション天体配列
 * @param initialBodies 元の編集データ（恒星か惑星かの判定に使用）
 * @param elapsedTime 再生を始めてからの秒数
 */
export function checkEvents(
  simBodies: SimBody[],
  initialBodies: CelestialBody[],
  elapsedTime: number
): { bodies: SimBody[]; events: SimEvent[] } {
  const events: SimEvent[] = [];
  const nextBodies: SimBody[] = simBodies.map((b) => ({
    ...b,
    position: [...b.position],
    velocity: [...b.velocity],
  }));

  // IDから元の種類（star / planet）を引けるようにマップ化
  const kindMap = new Map(initialBodies.map((b) => [b.id, b.kind]));

  const count = nextBodies.length;

  // 1. 衝突（collision）と飲み込み（swallow）の判定
  for (let i = 0; i < count; i++) {
    if (!nextBodies[i].alive) continue;

    for (let j = i + 1; j < count; j++) {
      if (!nextBodies[j].alive) continue;

      const bodyA = nextBodies[i];
      const bodyB = nextBodies[j];

      const dx = bodyB.position[0] - bodyA.position[0];
      const dy = bodyB.position[1] - bodyA.position[1];
      const dz = bodyB.position[2] - bodyA.position[2];
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // お互いの（見える大きさの）半径の合計以下になったら衝突
      if (distance <= bodySize(bodyA.radius) + bodySize(bodyB.radius)) {
        const isBlackHoleA = bodyA.transformation === 'blackhole';
        const isBlackHoleB = bodyB.transformation === 'blackhole';

        // ブラックホールに当たった天体（惑星・他恒星など）はブラックホールを残して消滅する
        if (isBlackHoleA && !isBlackHoleB) {
          bodyB.alive = false;
          events.push({
            type: 'swallow',
            position: [...bodyB.position],
            bodyIds: [bodyA.id, bodyB.id],
            time: elapsedTime,
          });
        } else if (isBlackHoleB && !isBlackHoleA) {
          bodyA.alive = false;
          events.push({
            type: 'swallow',
            position: [...bodyA.position],
            bodyIds: [bodyB.id, bodyA.id],
            time: elapsedTime,
          });
        } else {
          const kindA = kindMap.get(bodyA.id);
          const kindB = kindMap.get(bodyB.id);

          // どちらかが恒星で、もう片方が惑星なら「飲み込み（swallow）」
          if (kindA === 'star' && kindB === 'planet') {
            bodyB.alive = false;
            events.push({
              type: 'swallow',
              position: [...bodyB.position],
              bodyIds: [bodyA.id, bodyB.id],
              time: elapsedTime,
            });
          } else if (kindB === 'star' && kindA === 'planet') {
            bodyA.alive = false;
            events.push({
              type: 'swallow',
              position: [...bodyA.position],
              bodyIds: [bodyB.id, bodyA.id],
              time: elapsedTime,
            });
          } else {
            // 惑星同士（または恒星同士）の衝突は「collision」で両方消える（仮ルール⑩）
            bodyA.alive = false;
            bodyB.alive = false;
            events.push({
              type: 'collision',
              position: [
                (bodyA.position[0] + bodyB.position[0]) / 2,
                (bodyA.position[1] + bodyB.position[1]) / 2,
                (bodyA.position[2] + bodyB.position[2]) / 2,
              ],
              bodyIds: [bodyA.id, bodyB.id],
              time: elapsedTime,
            });
          }
        }

        // 修正点1：Aが消えた場合、同じフレーム内でさらに別の天体Cと衝突しないよう内側ループを抜ける
        if (!bodyA.alive) break;
      }
    }
  }

  // 2. 飛び出し（escape）の判定（先頭の主星が生きていて、そこから距離 ESCAPE_DISTANCE を超えたら）
  // 修正点2：主星が消えている場合は判定しない（No.24で複数恒星対応時に再検討）
  const primaryStar = nextBodies[0];
  if (primaryStar?.alive) {
    for (let i = 1; i < count; i++) {
      const body = nextBodies[i];
      if (!body.alive) continue;

      const dx = body.position[0] - primaryStar.position[0];
      const dy = body.position[1] - primaryStar.position[1];
      const dz = body.position[2] - primaryStar.position[2];
      const distFromPrimary = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (distFromPrimary > ESCAPE_DISTANCE) {
        body.alive = false;
        events.push({
          type: 'escape',
          position: [...body.position],
          bodyIds: [body.id],
          time: elapsedTime,
        });
      }
    }
  }

  return { bodies: nextBodies, events };
}
