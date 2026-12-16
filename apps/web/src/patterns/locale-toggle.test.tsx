import { setLocale } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCALE_STORAGE_KEY } from './locale-preference';
import { LocaleToggle } from './locale-toggle';

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  setLocale('ko');
});

describe('관리웹 머리 줄 언어 전환', () => {
  it('지금 언어가 눌린 상태로 보인다', () => {
    render(<LocaleToggle reload={vi.fn()} />);

    expect(screen.getByRole('group', { name: '언어' })).toBeVisible();
    expect(screen.getByRole('button', { name: '한국어' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Tiếng Việt' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('베트남어로 보고 있으면 베트남어가 눌린 상태이고 묶음 이름도 베트남어다', () => {
    setLocale('vi');
    render(<LocaleToggle reload={vi.fn()} />);

    expect(screen.getByRole('group', { name: 'Ngôn ngữ' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tiếng Việt' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '한국어' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('다른 언어를 누르면 기억하고 다시 불러온다', async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    render(<LocaleToggle reload={reload} />);

    await user.click(screen.getByRole('button', { name: 'Tiếng Việt' }));

    expect(globalThis.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('vi');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('지금 언어를 다시 누르면 아무 일도 하지 않는다', async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    render(<LocaleToggle reload={reload} />);

    await user.click(screen.getByRole('button', { name: '한국어' }));

    expect(globalThis.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });
});
