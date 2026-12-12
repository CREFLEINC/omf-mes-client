import { vi } from 'vitest';

export const withoutRandomUuid = (): void => {
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(
    undefined as unknown as ReturnType<Crypto['randomUUID']>,
  );
  Reflect.set(crypto, 'randomUUID', undefined);
};
