import { setLocale } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { DatePicker } from './date-picker';

describe('DatePicker — 달력 월·요일을 화면 언어로 그린다(omf-all-around#501)', () => {
  afterEach(() => setLocale('ko'));

  const openCalendar = () => {
    render(<DatePicker aria-label="날짜" value="2026-12-15" onChange={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /날짜/ }));
    return screen.getByRole('dialog');
  };

  it('베트남어 화면이면 월 이름이 베트남어다', () => {
    setLocale('vi');
    expect(openCalendar().textContent).toMatch(/tháng 12/i);
  });

  it('한국어 화면은 종전처럼 한국어다', () => {
    expect(openCalendar().textContent).toContain('12월');
  });
});
