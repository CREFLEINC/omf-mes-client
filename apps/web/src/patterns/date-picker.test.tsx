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

describe('달력 「지우기」 단추 — 베트남어 글자 바꾸기(app.css) 대상 확인(omf-all-around#501)', () => {
  it('app.css 가 고르는 라이브러리 클래스(_footer_1gr7c > _clear_1gr7c)가 그대로다 — web-ui 를 올려 바뀌면 app.css 도 고친다', () => {
    render(
      <DatePicker aria-label="날짜" clearable value="2026-12-15" onChange={() => undefined} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /날짜/ }));
    const clear = screen.getByRole('button', { name: '지우기' });
    expect(clear.className).toMatch(/_clear_1gr7c/);
    expect(clear.parentElement?.className).toMatch(/_footer_1gr7c/);
  });
});
