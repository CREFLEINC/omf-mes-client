import { LOCALES, setLocale } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * 화면 글자판의 베트남어 판 — 베트남어 단말에서만 [한/영] 키에 낀다(작업자 관점 점검 2026-12-09).
 * 조합 자체는 `telex.test.ts` 가 잰다. 여기서는 판이 도는 차례 · 처음 판 · 키가 조합으로 이어지는지를 본다.
 */

/** ⚠ `vi` 는 vitest 의 이름이다 — 문구 쪽은 다른 이름으로 받는다. */
const words = LOCALES.vi.popUniform;

/* ⭐ 부품 모듈은 언어를 고른 «뒤에» 싣는다 — 모듈 최상위에서 문구를 붙잡는다. */
let PuTextKeyboard: typeof import('./text-keyboard').PuTextKeyboard;

beforeAll(async () => {
  setLocale('vi');
  ({ PuTextKeyboard } = await import('./text-keyboard'));
});

afterAll(() => {
  setLocale('ko');
});

const Harness = ({ initialMode }: { initialMode?: 'ko' | 'en' }) => {
  const [value, setValue] = useState('');

  return (
    <>
      <output>{value}</output>
      <PuTextKeyboard value={value} onChange={setValue} initialMode={initialMode} />
    </>
  );
};

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

const pressAll = (keys: string): void => {
  for (const key of keys) press(key);
};

/** [한/영] 키에 짙게 보이는 지금 판 이름. */
const nowLetters = (): string | null =>
  document.querySelector('.pu-tkbd-langs > .is-now')?.textContent ?? null;

describe('화면 글자판 — 베트남어 단말', () => {
  it('영문 판으로 열리고 [EN/VI/한] 키가 영문 → 베트남어 → 한글 → 영문으로 돈다', () => {
    render(<Harness />);
    expect(nowLetters()).toBe('EN');

    press(words.textKeyboard.lang);
    expect(nowLetters()).toBe('VI');

    press(words.textKeyboard.lang);
    expect(nowLetters()).toBe('한');
    expect(screen.getByRole('button', { name: 'ㅂ' })).toBeInTheDocument();

    press(words.textKeyboard.lang);
    expect(nowLetters()).toBe('EN');
  });

  it('영문 판은 조합하지 않고, 베트남어 판은 Telex 로 조합한다', () => {
    render(<Harness />);
    pressAll('looix');
    expect(screen.getByRole('status')).toHaveTextContent(/^looix$/u);

    press(words.keypad.clearAll);
    press(words.textKeyboard.lang);
    pressAll('mays');
    press(words.textKeyboard.space);
    pressAll('bij');
    press(words.textKeyboard.space);
    pressAll('looix');
    expect(screen.getByRole('status')).toHaveTextContent(/^máy bị lỗi$/u);
  });

  it('⇧ 로 친 대문자도 조합한다', () => {
    render(<Harness />);
    press(words.textKeyboard.lang);
    press(words.textKeyboard.shift);
    press('V');
    pressAll('ieejt');
    expect(screen.getByRole('status')).toHaveTextContent(/^Việt$/u);
  });

  it('글로 적는 칸(한글 판으로 여는 자리)은 베트남어 판으로 열린다', () => {
    render(<Harness initialMode="ko" />);
    expect(nowLetters()).toBe('VI');

    pressAll('hongr');
    expect(screen.getByRole('status')).toHaveTextContent(/^hỏng$/u);
  });

  it('기호 판에서 돌아오면 쓰던 글자 판이다', () => {
    render(<Harness />);
    press(words.textKeyboard.lang);
    press(words.textKeyboard.symbols);
    press(words.textKeyboard.symbols);
    expect(nowLetters()).toBe('VI');
  });
});
