import { afterEach, describe, expect, it, vi } from 'vitest';

import { createIdempotencyKey } from './idempotency';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const withoutRandomUuid = (): void => {
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(
    undefined as unknown as ReturnType<Crypto['randomUUID']>,
  );
  Reflect.set(crypto, 'randomUUID', undefined);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createIdempotencyKey', () => {
  it('보안 컨텍스트에서는 플랫폼 구현을 그대로 쓴다', () => {
    const platform = vi.spyOn(crypto, 'randomUUID');

    expect(createIdempotencyKey()).toMatch(UUID_V4);
    expect(platform).toHaveBeenCalledTimes(1);
  });

  it('crypto.randomUUID가 없어도 던지지 않고 v4 UUID를 낸다', () => {
    withoutRandomUuid();

    expect(crypto.randomUUID).toBeUndefined();
    expect(createIdempotencyKey()).toMatch(UUID_V4);
  });

  it('대체 경로도 부를 때마다 다른 값을 낸다', () => {
    withoutRandomUuid();

    const keys = new Set(Array.from({ length: 500 }, () => createIdempotencyKey()));

    expect(keys.size).toBe(500);
  });

  it('평문 컨텍스트 흉내가 시험 사이에 되돌아간다', () => {
    expect(typeof crypto.randomUUID).toBe('function');
  });

  it('대체 경로가 crypto.getRandomValues에서 값을 얻는다', () => {
    withoutRandomUuid();

    const source = vi.spyOn(crypto, 'getRandomValues');

    createIdempotencyKey();

    expect(source).toHaveBeenCalledTimes(1);
    expect(source.mock.calls[0]?.[0]).toBeInstanceOf(Uint8Array);
  });
});
