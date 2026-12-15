import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, renderWithProviders } from '../../test/api-harness';
import { ServerAddressSetting } from './server-address';

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../../patterns/local-store', () => ({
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

vi.mock('../../patterns/device-token', () => ({
  readDeviceToken: () => Promise.resolve('t'),
  writeDeviceToken: () => Promise.resolve(),
  currentDeviceToken: () => 't',
  clearDeviceToken: () => Promise.resolve(),
}));

beforeEach(() => {
  store.clear();
  vi.stubEnv('VITE_API_BASE_URL', 'http://192.30.0.10:9000/api');
});

const renderSetting = (check: (base: string) => Promise<boolean>) => {
  const onSaved = vi.fn();

  renderWithProviders(
    <ServerAddressSetting
      check={check}
      onSaved={onSaved}
      trigger={(open, current) => (
        <button type="button" onClick={open}>
          {`서버 주소 ${current}`}
        </button>
      )}
    />,
    { fetch: createStubFetch([]) },
  );

  return { onSaved };
};

const openAndType = async (value: string) => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /서버 주소/ }));
  const field = await screen.findByRole('textbox', { name: '서버 주소' });
  await user.clear(field);
  await user.type(field, value);

  return user;
};

describe('ServerAddressSetting', () => {
  it('연결되면 저장하고 앱을 다시 띄운다', async () => {
    const check = vi.fn(() => Promise.resolve(true));
    const { onSaved } = renderSetting(check);

    const user = await openAndType('192.168.1.75:3110');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(check).toHaveBeenCalledWith('http://192.168.1.75:3110/api');
    expect(store.get('server-address')).toBe('http://192.168.1.75:3110/api');
  });

  it('연결되지 않으면 알리고, 한 번 더 누르면 그래도 저장한다', async () => {
    const { onSaved } = renderSetting(() => Promise.resolve(false));

    const user = await openAndType('192.168.1.99:3110');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText('이 주소로 연결하지 못했습니다')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(store.has('server-address')).toBe(false);

    await user.click(screen.getByRole('button', { name: '그래도 저장' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(store.get('server-address')).toBe('http://192.168.1.99:3110/api');
  });

  it('읽을 수 없는 주소는 연결해 보지 않는다', async () => {
    const check = vi.fn(() => Promise.resolve(true));
    renderSetting(check);

    const user = await openAndType('192.168.1:3110');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText(/주소 형식이 올바르지 않습니다/)).toBeInTheDocument();
    expect(check).not.toHaveBeenCalled();
  });

  it('빌드 주소로 되돌리면 저장한 주소를 지운다', async () => {
    store.set('server-address', 'http://192.168.1.75:3110/api');
    const { onSaved } = renderSetting(() => Promise.resolve(true));

    const user = await openAndType('192.168.1.75:3110');
    await user.click(screen.getByRole('button', { name: /기본 주소로 되돌리기/ }));
    expect(screen.getByRole('textbox', { name: '서버 주소' })).toHaveValue('192.30.0.10:9000');

    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(store.has('server-address')).toBe(false);
  });
});
