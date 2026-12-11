import { BODY_MODELS, isBodyModelId } from './bodyModels';
import { MAX_PLANETS, MAX_STARS } from './config';
import { BODY_PATTERNS } from './core/bodyEdits';
import type { CelestialBody, Universe } from './types';

export type UniverseSettings = Pick<Universe, 'name' | 'bodies'>;
export type SavedUniverse = Pick<Universe, 'id' | 'createdAt'> & UniverseSettings & { updatedAt: string };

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

function isUniverse(value: unknown): value is SavedUniverse {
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

function read(): SavedUniverse[] {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return [];
  let data: { version?: unknown; universes?: unknown } | null;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('保存データを読み込めませんでした。');
  }
  if (data?.version !== 1 || !Array.isArray(data.universes) || !data.universes.every(isUniverse) ||
    new Set(data.universes.map((universe) => universe.id)).size !== data.universes.length) {
    throw new Error('保存データの形式を確認できませんでした。');
  }
  return data.universes;
}

function write(universes: SavedUniverse[]) {
  if (!universes.every(isUniverse)) throw new Error('宇宙の設定を確認してください。');
  const snapshots = universes.map(({ id, name, createdAt, updatedAt, bodies }) => ({
    id, name, createdAt, updatedAt,
    bodies: bodies.map(({ id, kind, model, name, color, radius, mass, pattern, distance, speedRatio }) => ({
      id, kind, model, name, color, radius, mass, pattern, distance, speedRatio,
    })),
  }));
  localStorage.setItem(storageKey, JSON.stringify({ version: 1, universes: snapshots }));
}

function change(id: string, update: (record: SavedUniverse) => SavedUniverse | null) {
  const universes = read();
  const index = universes.findIndex((record) => record.id === id);
  if (index < 0) throw new Error('この宇宙は保存一覧にありません。');
  const record = update(universes[index]);
  universes.splice(index, 1, ...(record ? [record] : []));
  write(universes);
  return record;
}

export function createId() {
  return globalThis.crypto.randomUUID?.() ?? `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function createDraftUniverse(bodies: CelestialBody[] = []): Universe {
  return { id: createId(), name: '', ownerId: '', ownerName: '', isPublic: false, createdAt: new Date().toISOString(), bodies };
}

export const universeRepository = {
  list: () => read().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  create(settings: UniverseSettings) {
    const now = new Date().toISOString();
    const record = { ...settings, id: createId(), createdAt: now, updatedAt: now };
    write([...read(), record]);
    return record;
  },
  update(id: string, settings: UniverseSettings) {
    const updated = change(id, (record) => ({ ...record, ...settings, updatedAt: new Date().toISOString() }));
    if (!updated) throw new Error('宇宙を更新できませんでした。');
    return updated;
  },
  rename(id: string, name: string) {
    return change(id, (record) => ({ ...record, name, updatedAt: new Date().toISOString() }));
  },
  remove(id: string) {
    change(id, () => null);
  },
};
