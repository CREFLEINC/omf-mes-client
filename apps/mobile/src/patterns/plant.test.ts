import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentPlantId, forgetPlant, readPlantId, rememberPlant } from './plant';

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('./local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

describe('단말이 선 공장', () => {
  beforeEach(async () => {
    store.clear();
    await forgetPlant();
  });

  it('등록할 때 남겨 둔 공장을 낸다', async () => {
    await rememberPlant(7);

    expect(currentPlantId()).toBe(7);
  });

  it('앱을 다시 켜도 남아 있다', async () => {
    await rememberPlant(7);
    await forgetPlant();
    expect(currentPlantId()).toBeNull();

    store.set('plant-id', '7');
    expect(await readPlantId()).toBe(7);
    expect(currentPlantId()).toBe(7);
  });

  it('남겨 둔 적이 없으면 지어내지 않는다', async () => {
    expect(await readPlantId()).toBeNull();
    expect(currentPlantId()).toBeNull();
  });

  it('등록을 지우면 공장도 잊는다', async () => {
    await rememberPlant(7);
    await forgetPlant();

    expect(currentPlantId()).toBeNull();
    expect(await readPlantId()).toBeNull();
  });

  it('저장된 값이 수가 아니면 지어내지 않는다', async () => {
    store.set('plant-id', 'seven');

    expect(await readPlantId()).toBeNull();
  });
});
