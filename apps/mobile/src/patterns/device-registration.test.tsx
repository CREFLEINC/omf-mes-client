import { act, render, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DeviceRegistrationProvider, useDeviceRegistration } from './device-registration';
import { currentPlantId, forgetPlant, rememberPlant } from './plant';

const keystore = vi.hoisted(() => ({
  token: null as string | null,
  readFails: false,
  clearFails: false,
}));

vi.mock('./device-token', () => ({
  readDeviceToken: () =>
    keystore.readFails
      ? Promise.reject(new Error('잠금 저장소 오류'))
      : Promise.resolve(keystore.token),
  writeDeviceToken: (value: string) => {
    keystore.token = value;
    return Promise.resolve();
  },
  clearDeviceToken: () => {
    if (keystore.clearFails) {
      return Promise.reject(new Error('잠금 저장소 오류'));
    }

    keystore.token = null;
    return Promise.resolve();
  },
  currentDeviceToken: () => keystore.token,
}));

const store = vi.hoisted(() => new Map<string, string>());

const removes = vi.hoisted(() => ({ fails: false }));

vi.mock('./local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    if (removes.fails) {
      return Promise.reject(new Error('보관소가 거절했습니다'));
    }

    store.delete(key);
    return Promise.resolve();
  },
}));

afterEach(async () => {
  keystore.token = null;
  keystore.readFails = false;
  keystore.clearFails = false;
  removes.fails = false;
  store.clear();
  await forgetPlant();
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <DeviceRegistrationProvider>{children}</DeviceRegistrationProvider>
);

const mount = () => renderHook(() => useDeviceRegistration(), { wrapper });

describe('단말 등록 상태', () => {
  it('토큰이 없으면 미등록이다', async () => {
    const { result } = mount();

    await waitFor(() => {
      expect(result.current.status).toBe('unregistered');
    });
  });

  it('토큰이 있으면 등록됨이다', async () => {
    keystore.token = 'tok-1';

    const { result } = mount();

    await waitFor(() => {
      expect(result.current.status).toBe('registered');
    });
  });

  it('읽기 전에는 판정하지 않는다', () => {
    const { result } = mount();

    expect(result.current.status).toBe('loading');
  });

  it('보관소를 읽지 못하면 미등록으로 둔다', async () => {
    keystore.readFails = true;

    const { result } = mount();

    await waitFor(() => {
      expect(result.current.status).toBe('unregistered');
    });
  });

  it('토큰을 보관하고 확인까지 끝나야 등록됨이 된다', async () => {
    const { result } = mount();
    await waitFor(() => {
      expect(result.current.status).toBe('unregistered');
    });

    let seen: string | null = null;

    await act(async () => {
      await result.current.register('tok-2', () => {
        seen = keystore.token;
        return Promise.resolve();
      });
    });

    expect(seen).toBe('tok-2');
    expect(result.current.status).toBe('registered');
    expect(keystore.token).toBe('tok-2');
  });

  it('서버가 받지 않은 토큰은 남기지 않는다', async () => {
    const { result } = mount();
    await waitFor(() => {
      expect(result.current.status).toBe('unregistered');
    });

    await act(async () => {
      await expect(
        result.current.register('tok-3', () => Promise.reject(new Error('거절'))),
      ).rejects.toThrow('거절');
    });

    expect(result.current.status).toBe('unregistered');
    expect(keystore.token).toBeNull();
  });

  it('등록을 풀면 토큰이 사라진다', async () => {
    keystore.token = 'tok-1';
    const { result } = mount();
    await waitFor(() => {
      expect(result.current.status).toBe('registered');
    });

    await act(async () => {
      await result.current.unregister();
    });

    expect(result.current.status).toBe('unregistered');
    expect(keystore.token).toBeNull();
  });

  it('기동할 때 남겨 둔 공장을 되살린다', async () => {
    keystore.token = 'tok-1';
    store.set('plant-id', '7');

    const { result } = mount();

    await waitFor(() => {
      expect(result.current.status).toBe('registered');
    });
    expect(currentPlantId()).toBe(7);
  });

  it('공장을 되살리기 전에는 등록됨이라 하지 않는다', async () => {
    keystore.token = 'tok-1';
    store.set('plant-id', '7');

    const { result } = mount();

    await waitFor(() => {
      expect(result.current.status).toBe('registered');
    });
    expect(currentPlantId()).not.toBeNull();
  });

  it('등록을 풀면 공장도 잊는다 — 남기면 다음 등록까지 옛 공장으로 쓴다', async () => {
    keystore.token = 'tok-1';
    await rememberPlant(7);
    const { result } = mount();
    await waitFor(() => {
      expect(result.current.status).toBe('registered');
    });

    await act(async () => {
      await result.current.unregister();
    });

    expect(currentPlantId()).toBeNull();
  });

  it('공장을 잊지 못해도 등록된 채로 두지 않는다', async () => {
    keystore.token = 'tok-2';
    await rememberPlant(7);
    const { result } = mount();
    await waitFor(() => {
      expect(result.current.status).toBe('registered');
    });

    removes.fails = true;
    await act(async () => {
      await result.current.unregister();
    });

    expect(result.current.status).toBe('unregistered');
  });

  it.each([
    ['토큰을 못 지워도', () => (keystore.clearFails = true)],
    ['공장을 못 잊어도', () => (removes.fails = true)],
  ])('되돌리기에서 %s 원래 오류를 가리지 않는다', async (_label, breakStep) => {
    const { result } = mount();
    await waitFor(() => {
      expect(result.current.status).toBe('unregistered');
    });

    const original = new Error('서버에 닿지 못했습니다');
    breakStep();

    await act(async () => {
      await expect(result.current.register('tok-4', () => Promise.reject(original))).rejects.toBe(
        original,
      );
    });
  });

  it('서버가 받지 않으면 공장도 남기지 않는다', async () => {
    const { result } = mount();
    await waitFor(() => {
      expect(result.current.status).toBe('unregistered');
    });

    await act(async () => {
      await expect(
        result.current.register('tok-3', async () => {
          await rememberPlant(9);
          throw new Error('거절');
        }),
      ).rejects.toThrow('거절');
    });

    expect(currentPlantId()).toBeNull();
  });

  it('프로바이더 밖에서는 쓸 수 없다', () => {
    const Probe = () => {
      useDeviceRegistration();
      return null;
    };

    expect(() => {
      render(<Probe />);
    }).toThrow(/DeviceRegistrationProvider/);
  });
});
