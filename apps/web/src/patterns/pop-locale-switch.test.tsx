import { setLocale } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCALE_STORAGE_KEY } from './locale-preference';
import { PopLocaleSwitch } from './pop-locale-switch';

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  setLocale('ko');
});

describe('POP 머리 줄 언어 전환', () => {
  it('다른 언어를 누르면 기억하고 다시 불러온다', async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    render(<PopLocaleSwitch reload={reload} />);

    await user.click(screen.getByRole('button', { name: 'Tiếng Việt' }));

    expect(globalThis.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('vi');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('지금 언어를 다시 누르면 아무 일도 하지 않는다', async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    render(<PopLocaleSwitch reload={reload} />);

    await user.click(screen.getByRole('button', { name: '한국어' }));

    expect(globalThis.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });
});
