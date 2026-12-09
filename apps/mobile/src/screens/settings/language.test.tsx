import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadLocaleChoice } from '../../patterns/locale-choice';
import { createStubFetch, renderWithProviders } from '../../test/api-harness';
import { LanguageSetting } from './language';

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

const renderSetting = () => {
  const onSaved = vi.fn();

  renderWithProviders(
    <LanguageSetting
      onSaved={onSaved}
      trigger={(open, current) => (
        <button type="button" onClick={open}>
          {`언어 · Ngôn ngữ ${current}`}
        </button>
      )}
    />,
    /* 이 창은 서버에 묻지 않는다. */
    { fetch: createStubFetch([]) },
  );

  return { onSaved };
};

beforeEach(() => {
  store.clear();
});

/*
 * 전에는 기기의 시스템 언어만 따랐다(PDA 사용성 점검 2-8). 기기 언어가 우리가 내지 않는 언어면 한국어로 뜨는데,
 * 앱 안에서 바꿀 길이 없었다.
 */
describe('앱 언어 고르기', () => {
  it('고른 적이 없으면 기기 언어를 따른다고 보인다', async () => {
    renderSetting();

    expect(
      await screen.findByRole('button', { name: '언어 · Ngôn ngữ 기기 언어 따름' }),
    ).toBeInTheDocument();
  });

  it('언어 이름은 그 언어의 글자로 적는다', async () => {
    const user = userEvent.setup();
    renderSetting();

    await user.click(await screen.findByRole('button', { name: /기기 언어 따름/ }));

    expect(await screen.findByRole('radio', { name: '기기 언어 따름' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '한국어' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Tiếng Việt' })).toBeInTheDocument();
  });

  it('고르고 저장하면 기기에 적어 두고 앱을 다시 띄운다', async () => {
    const user = userEvent.setup();
    const { onSaved } = renderSetting();

    await user.click(await screen.findByRole('button', { name: /기기 언어 따름/ }));
    await user.click(await screen.findByRole('radio', { name: 'Tiếng Việt' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(await loadLocaleChoice()).toBe('vi');
  });

  it('바꾼 것이 없으면 저장을 막는다 - 다시 띄울 까닭이 없다', async () => {
    const user = userEvent.setup();
    const { onSaved } = renderSetting();

    await user.click(await screen.findByRole('button', { name: /기기 언어 따름/ }));

    expect(await screen.findByRole('button', { name: '저장' })).toBeDisabled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('기기 언어 따름으로 되돌리면 적어 둔 것을 지운다', async () => {
    store.set('locale', 'vi');
    const user = userEvent.setup();
    const { onSaved } = renderSetting();

    await user.click(await screen.findByRole('button', { name: /Tiếng Việt/ }));
    await user.click(await screen.findByRole('radio', { name: '기기 언어 따름' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(await loadLocaleChoice()).toBeNull();
  });

  it('우리가 내지 않는 언어가 적혀 있으면 고른 적이 없는 것으로 본다', async () => {
    store.set('locale', 'constructor');

    expect(await loadLocaleChoice()).toBeNull();
  });
});
