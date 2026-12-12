import { isBlackHoleCandidate, PLANET_IGNITION_MASS } from '../config';
import type { CelestialBody, SimBody, SimEvent } from '../types';
import { stepGravity } from './gravity';
import { createInitialSimBodies } from './orbit';
import { checkEvents } from './collision';

/**
 * シミュレーション全体の状態
 */
export type SimulationState = {
  bodies: SimBody[];      // 現在の各天体の位置・速度・生存状態
  elapsedTime: number;    // 再生を始めてからの経過時間（秒）
  events: SimEvent[];     // これまでに起きた出来事の履歴
  /** 手でつかんでいる天体の id。この天体は重力・衝突の計算から外し、その場に止めておく（③ PinchToMove が書く） */
  heldIds?: string[];
};

/**
 * 編集画面のデータ（CelestialBody[]）から、再生開始時の初期状態を作る
 */
export function initSimulation(initialBodies: CelestialBody[]): SimulationState {
  return {
    bodies: createInitialSimBodies(initialBodies),
    elapsedTime: 0,
    events: [],
  };
}

/**
 * 1フレーム分のシミュレーションを進めるメイン関数
 * 共通ルール：「前回からの経過時間（dt）」で進め、端末の速さで動きが変わらないようにする
 *
 * @param state 現在のシミュレーション状態
 * @param initialBodies 元の編集データ（恒星・惑星の判定に使用）
 * @param dt 前回のフレームからの経過時間（秒）
 * @param timeScale 早送り・スロー倍率（通常は 1）
 */
export function stepSimulation(
  state: SimulationState,
  initialBodies: CelestialBody[],
  dt: number,
  timeScale: number = 1
): { nextState: SimulationState; newEvents: SimEvent[] } {
  // タブ切り替えなどで dt が極端に大きくなったときの暴走防止（最大0.05秒に制限）
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const effectiveDt = safeDt * timeScale;

  if (effectiveDt <= 0) {
    return { nextState: state, newEvents: [] };
  }

  // 早送り（×2・×5・×10）でも1ステップあたりの刻み幅を通常時（最大0.0125秒）以下に保ち、軌道崩れ・すり抜けを防ぐ
  const subSteps = Math.max(4, Math.ceil(4 * timeScale));
  const subDt = effectiveDt / subSteps;

  // つかんでいる天体は計算に入れない（動かさない・ぶつからない・他の天体を引っぱらない）
  const held = new Set(state.heldIds ?? []);
  let currentBodies = held.size > 0 ? state.bodies.filter((b) => !held.has(b.id)) : state.bodies;
  let currentTime = state.elapsedTime;
  const allNewEvents: SimEvent[] = [];

  const bodyById = new Map(initialBodies.map((body) => [body.id, body]));
  currentBodies = currentBodies.map((body) => {
    if (!body.alive || body.transformation) return body;
    const initial = bodyById.get(body.id);
    if (!initial) return body;
    const transformation = initial.kind === 'planet' && body.mass >= PLANET_IGNITION_MASS ? 'ignite'
      : isBlackHoleCandidate(initial, body.mass) ? 'blackhole'
      : undefined;
    if (!transformation) return body;
    allNewEvents.push({
      type: transformation,
      position: [...body.position],
      bodyIds: [body.id],
      time: currentTime,
    });
    return transformation === 'blackhole'
      ? { ...body, transformation, velocity: [0, 0, 0] }
      : { ...body, transformation };
  });

  for (let i = 0; i < subSteps; i++) {
    currentTime += subDt;

    // 1. サブステップ分の重力を計算して位置と速度を更新（gravity.ts）
    currentBodies = stepGravity(currentBodies, subDt);

    // 2. 各サブステップごとに衝突・飲み込み・飛び出しを判定（collision.ts）
    const { bodies: checkedBodies, events: stepEvents } = checkEvents(
      currentBodies,
      initialBodies,
      currentTime
    );

    currentBodies = checkedBodies;
    if (stepEvents.length > 0) {
      allNewEvents.push(...stepEvents);
    }
  }

  // 外していた天体を元の並び順に戻す
  if (held.size > 0) {
    const stepped = new Map(currentBodies.map((b) => [b.id, b]));
    currentBodies = state.bodies.map((b) => stepped.get(b.id) ?? b);
  }

  return {
    nextState: {
      ...state,
      bodies: currentBodies,
      elapsedTime: state.elapsedTime + effectiveDt,
      events: [...state.events, ...allNewEvents],
    },
    newEvents: allNewEvents,
  };
}
