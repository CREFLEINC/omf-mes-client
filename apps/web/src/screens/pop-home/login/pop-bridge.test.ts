import { afterEach, describe, expect, it } from 'vitest';

import { readOutboxSize, readWorkerDirectory, writeWorkerDirectory } from './pop-bridge';

describe('셸 통로', () => {
  afterEach(() => {
    delete (globalThis as { pop?: unknown }).pop;
  });

  const failingBridge = () => {
    (globalThis as { pop?: unknown }).pop = {
      cache: {
        get: () => Promise.reject(new Error('통로 실패')),
        put: () => Promise.reject(new Error('통로 실패')),
      },
      outbox: { size: () => Promise.reject(new Error('통로 실패')) },
    };
  };

  it('큐를 세지 못하면 던지지 않고 0을 낸다', async () => {
    failingBridge();

    await expect(readOutboxSize()).resolves.toBe(0);
  });

  it('목록을 넣지 못하면 던지지 않고 실패를 알린다', async () => {
    failingBridge();

    await expect(writeWorkerDirectory(10, [], '2026-09-01T00:00:00Z')).resolves.toBe(false);
  });

  it('목록을 읽지 못하면 던지지 않고 «받은 적 없음»으로 본다', async () => {
    failingBridge();

    await expect(readWorkerDirectory(10)).resolves.toBeNull();
  });

  it('통로가 아예 없어도 던지지 않는다', async () => {
    await expect(readOutboxSize()).resolves.toBe(0);
    await expect(writeWorkerDirectory(null, [], '2026-09-01T00:00:00Z')).resolves.toBe(false);
    await expect(readWorkerDirectory(null)).resolves.toBeNull();
  });
});
