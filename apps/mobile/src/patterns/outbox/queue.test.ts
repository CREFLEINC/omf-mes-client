import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { OutboxDraft, OutboxEntry } from './queue';
import { createIdempotencyKey } from './key';

const store = vi.hoisted(() => new Map<string, string>());
const written = vi.hoisted(() => [] as { key: string; length: number }[]);
const refuse = vi.hoisted(() => ({ key: null as string | null }));

vi.mock('../local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  localKeys: () => Promise.resolve([...store.keys()]),
  writeLocal: (key: string, value: string) => {
    if (key === refuse.key) return Promise.reject(new Error('보관소가 거절했습니다'));
    written.push({ key, length: value.length });
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const draft = (key: string): OutboxDraft => ({
  label: '생산 실적',
  idempotencyKey: key,
  method: 'POST',
  path: '/production/results',
  body: {},
  occurredAt: '2026-09-01T00:00:00.000Z',
  confirmation: 'immediate',
});

let queue: typeof import('./queue');

const restartApp = async (): Promise<void> => {
  vi.resetModules();
  queue = await import('./queue');
};

const appendEntry: typeof queue.appendEntry = (...args) => queue.appendEntry(...args);
const readQueue: typeof queue.readQueue = () => queue.readQueue();
const writeQueue: typeof queue.writeQueue = (entries) => queue.writeQueue(entries);

const photo = (id: string, data: string): OutboxEntry => ({
  ...draft(`k-${id}`),
  id,
  file: { fileName: `${id}.jpg`, mimeType: 'image/jpeg', data },
});

beforeEach(async () => {
  store.clear();
  written.length = 0;
  refuse.key = null;
  await restartApp();
});

describe('큐 보관', () => {
  it('담은 것을 그대로 돌려준다', async () => {
    await writeQueue([{ ...draft('k-1'), id: 'a' }]);

    expect(await readQueue()).toEqual([{ ...draft('k-1'), id: 'a' }]);
  });

  it('담은 적이 없으면 빈 큐다', async () => {
    expect(await readQueue()).toEqual([]);
  });

  it('보관된 값이 깨져 있으면 옮겨 두고 빈 큐로 본다', async () => {
    store.set('outbox', '{');

    expect(await readQueue()).toEqual([]);
    expect(store.get('outbox-broken')).toBe('{');
  });

  it('배열이 아닌 값도 옮겨 둔다', async () => {
    store.set('outbox', '{"a":1}');

    expect(await readQueue()).toEqual([]);
    expect(store.get('outbox-broken')).toBe('{"a":1}');
  });
});

describe('사진 본문 보관', () => {
  it('앱을 다시 켜도 사진 본문까지 그대로 돌려준다', async () => {
    const entries = [photo('a', 'AAAA'), { ...draft('k-b'), id: 'b' }, photo('c', 'CCCC')];
    await writeQueue(entries);
    await restartApp();

    expect(await readQueue()).toEqual(entries);
    expect(store.get('outbox')).not.toContain('AAAA');
  });

  it('예전 앱이 본문을 함께 담아 둔 큐도 잃지 않고 옮긴다', async () => {
    const entries = [photo('a', 'AAAA')];
    store.set('outbox', JSON.stringify(entries));

    expect(await readQueue()).toEqual(entries);
    await writeQueue([...entries, { ...draft('k-b'), id: 'b' }]);
    await restartApp();

    expect(await readQueue()).toEqual([...entries, { ...draft('k-b'), id: 'b' }]);
  });

  it('다른 항목을 담을 때 사진 본문을 다시 쓰지 않는다', async () => {
    await writeQueue([photo('a', 'A'.repeat(1_000_000))]);
    await restartApp();
    const stored = await readQueue();
    written.length = 0;

    await writeQueue([...stored, { ...draft('k-b'), id: 'b' }]);

    expect(written.map((each) => each.key)).toEqual(['outbox']);
    expect(written[0]?.length).toBeLessThan(1_000);
  });

  it('보낸 항목의 본문만 지운다', async () => {
    await writeQueue([photo('a', 'AAAA'), photo('b', 'BBBB')]);
    await writeQueue([photo('b', 'BBBB')]);

    expect([...store.keys()].sort()).toEqual(['outbox', 'outbox-file:b']);
  });

  it('큐를 쓰지 못하면 전에 담아 둔 큐와 본문이 남는다', async () => {
    await writeQueue([photo('a', 'AAAA')]);
    refuse.key = 'outbox';

    await expect(writeQueue([])).rejects.toThrow();
    await restartApp();

    expect(await readQueue()).toEqual([photo('a', 'AAAA')]);
  });

  it('큐에 없는 본문은 앱을 켤 때 지우고, 깨진 큐를 옮겨 둔 때는 남긴다', async () => {
    await writeQueue([photo('a', 'AAAA')]);
    store.set('outbox-file:lost', 'LOST');

    store.set('outbox-broken', '{');
    await queue.dropUnusedBodies(await readQueue());
    expect(store.has('outbox-file:lost')).toBe(true);

    store.delete('outbox-broken');
    await queue.dropUnusedBodies(await readQueue());
    expect(store.has('outbox-file:lost')).toBe(false);
    expect(store.get('outbox-file:a')).toBe('AAAA');
  });
});

describe('큐에 담기', () => {
  it('뒤에 붙이고 식별자를 만들어 준다', () => {
    const next = appendEntry([], draft('k-1'));

    expect(next).toHaveLength(1);
    expect(next[0]?.id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('순서를 지킨다', () => {
    const next = appendEntry(appendEntry([], draft('k-1')), draft('k-2'));

    expect(next.map((entry) => entry.idempotencyKey)).toEqual(['k-1', 'k-2']);
  });

  it('큐 안의 같은 키는 다시 담지 않는다', () => {
    const once = appendEntry([], draft('k-1'));
    const twice = appendEntry(once, draft('k-1'));

    expect(twice).toHaveLength(1);
    expect(twice).toBe(once);
  });
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('멱등키', () => {
  it('계약이 요구하는 형식이다', () => {
    expect(createIdempotencyKey()).toMatch(UUID);
  });

  it('부를 때마다 다른 키다', () => {
    expect(createIdempotencyKey()).not.toEqual(createIdempotencyKey());
  });
});
