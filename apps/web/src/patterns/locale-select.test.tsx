import { setLocale } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCALE_STORAGE_KEY } from './locale-preference';
import { LocaleSelect } from './locale-select';

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  setLocale('ko');
});

const openChoices = async (name = '언어'): Promise<void> => {
  const user = userEvent.setup();

  await user.click(screen.getByRole('combobox', { name }));
};

describe('언어 선택', () => {
  it('고를 언어가 각자 제 언어로 선다', async () => {
    render(<LocaleSelect reload={vi.fn()} />);

    await openChoices();

    expect(screen.getByRole('option', { name: '한국어' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tiếng Việt' })).toBeInTheDocument();
  });

  it('지금 보고 있는 언어가 골라진 채로 선다', async () => {
    setLocale('vi');
    render(<LocaleSelect reload={vi.fn()} />);

    await openChoices('Ngôn ngữ');

    expect(screen.getByRole('option', { name: 'Tiếng Việt' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('고르면 브라우저에 남기고 새로고침한다', async () => {
    const reload = vi.fn();
    render(<LocaleSelect reload={reload} />);

    await openChoices();
    await userEvent.setup().click(screen.getByRole('option', { name: 'Tiếng Việt' }));

    expect(globalThis.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('vi');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('같은 언어를 다시 고르면 새로고침하지 않는다', async () => {
    const reload = vi.fn();
    render(<LocaleSelect reload={reload} />);

    await openChoices();
    await userEvent.setup().click(screen.getByRole('option', { name: '한국어' }));

    expect(reload).not.toHaveBeenCalled();
  });

  it('베트남어로 서면 칸 이름도 베트남어다', () => {
    setLocale('vi');
    render(<LocaleSelect reload={vi.fn()} />);

    expect(screen.getByRole('combobox', { name: 'Ngôn ngữ' })).toBeInTheDocument();
  });
});
