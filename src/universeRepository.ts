import { BODY_MODELS, isBodyModelId } from './bodyModels';
import { MAX_PLANETS, MAX_STARS } from './config';
import { BODY_PATTERNS } from './core/bodyEdits';
import type { CelestialBody, Universe } from './types';

type UniverseSettings = Pick<Universe, 'bodies'>;
export type SavedUniverse = Pick<Universe, 'id' | 'createdAt' | 'name'> & UniverseSettings & { updatedAt: string };
type StoredUniverse = SavedUniverse & { autoNamed?: unknown };
type Library = { universes: SavedUniverse[]; lastNumber?: string };

const storageKey = 'my-universe:library';

function isBody(value: unknown): value is CelestialBody {
  if (!value || typeof value !== 'object') return false;
  const body = value as Partial<CelestialBody>;
  return typeof body.id === 'string' && Boolean(body.id) &&
    typeof body.name === 'string' && Boolean(body.name.trim()) &&
    (body.kind === 'star' || body.kind === 'planet') &&
    (body.model === undefined || (isBodyModelId(body.model) && BODY_MODELS[body.model].kind === body.kind)) &&
    body.pattern !== undefined && BODY_PATTERNS.includes(body.pattern) &&
    typeof body.color === 'string' && /^#[\da-f]{6}$/i.test(body.color) &&
    [body.radius, body.mass, body.distance, body.speedRatio].every(Number.isFinite) &&
    body.radius! > 0 && body.mass! > 0 && body.distance! >= 0 && body.speedRatio! >= 0;
}

function isUniverse(value: unknown): value is StoredUniverse {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<SavedUniverse>;
  if (typeof record.id !== 'string' || !record.id || typeof record.name !== 'string' || !record.name.trim() ||
    typeof record.createdAt !== 'string' || !Number.isFinite(Date.parse(record.createdAt)) ||
    typeof record.updatedAt !== 'string' || !Number.isFinite(Date.parse(record.updatedAt)) ||
    !Array.isArray(record.bodies) || !record.bodies.every(isBody)) return false;

  const [primary] = record.bodies;
  const stars = record.bodies.filter((body) => body.kind === 'star').length;
  return primary?.kind === 'star' && primary.distance === 0 &&
    stars <= MAX_STARS && record.bodies.length - stars <= MAX_PLANETS &&
    new Set(record.bodies.map((body) => body.id)).size === record.bodies.length;
}

function read(): Library {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return { universes: [] };
  let data: { version?: unknown; universes?: unknown; lastNumber?: unknown } | null;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('保存データを読み込めませんでした。');
  }
  if (data?.version !== 1 || !Array.isArray(data.universes) || !data.universes.every(isUniverse) ||
    new Set(data.universes.map((universe) => universe.id)).size !== data.universes.length) {
    throw new Error('保存データの形式を確認できませんでした。');
  }
  // 連番が無効でも宇宙は読み込める。次の新規保存で既存の名前から連番を復元する。
  const lastNumber = typeof data.lastNumber === 'string' && /^[0-9]+$/.test(data.lastNumber)
    ? data.lastNumber : undefined;
  // プレビュー版で自動命名された数字名を読み替え、次の書き込みで名前として保存する。
  const universes = data.universes.map(({ autoNamed, ...record }: StoredUniverse) =>
    autoNamed === true && /^[0-9]+$/.test(record.name)
      ? { ...record, name: `宇宙${record.name}` }
      : record);
  return { universes, lastNumber };
}

function write({ universes, lastNumber }: Library) {
  if (!universes.every(isUniverse)) throw new Error('宇宙の設定を確認してください。');
  const snapshots = universes.map(({ id, name, createdAt, updatedAt, bodies }) => ({
    id, name, createdAt, updatedAt,
    bodies: bodies.map(({ id, kind, model, name, color, radius, mass, pattern, distance, speedRatio }) => ({
      id, kind, model, name, color, radius, mass, pattern, distance, speedRatio,
    })),
  }));
  localStorage.setItem(storageKey, JSON.stringify({ version: 1, universes: snapshots, lastNumber }));
}

function change(id: string, update: (record: SavedUniverse) => SavedUniverse | null) {
  const library = read();
  const { universes } = library;
  const index = universes.findIndex((record) => record.id === id);
  if (index < 0) throw new Error('この宇宙は保存一覧にありません。');
  const record = update(universes[index]);
  universes.splice(index, 1, ...(record ? [record] : []));
  write(library);
  return record;
}

async function writeLocked<T>(operation: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(storageKey, operation) : operation();
}

export function createId() {
  return globalThis.crypto.randomUUID?.() ?? `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function createDraftUniverse(bodies: CelestialBody[] = []): Universe {
  return { id: createId(), name: '', ownerId: '', ownerName: '', isPublic: false, createdAt: new Date().toISOString(), bodies };
}

export const universeRepository = {
  list: () => read().universes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  create(settings: UniverseSettings) {
    return writeLocked(() => {
      const { universes, lastNumber } = read();
      let highest = BigInt(lastNumber ?? '0');
      for (const { name } of universes) {
        const digits = name.normalize('NFKC').trim().replace(/^宇宙\s*/, '');
        if (!/^[0-9]+$/.test(digits)) continue;
        const number = BigInt(digits);
        if (number > highest) highest = number;
      }
      const nextNumber = String(highest + 1n);
      const now = new Date().toISOString();
      const record: SavedUniverse = { ...settings, name: `宇宙${nextNumber}`, id: createId(), createdAt: now, updatedAt: now };
      write({ universes: [...universes, record], lastNumber: nextNumber });
      return record;
    });
  },
  update(id: string, settings: UniverseSettings) {
    return writeLocked(() => {
      const updated = change(id, (record) => ({ ...record, ...settings, updatedAt: new Date().toISOString() }));
      if (!updated) throw new Error('宇宙を更新できませんでした。');
      return updated;
    });
  },
  rename(id: string, name: string) {
    return writeLocked(() => change(id, (record) => ({ ...record, name, updatedAt: new Date().toISOString() })));
  },
  remove(id: string) {
    return writeLocked(() => { change(id, () => null); });
  },
};
