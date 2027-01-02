import { readFileSync } from 'node:fs';

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DockedNumberPad } from './docked-number-pad';

const keyboard = vi.hoisted(() => ({ hide: vi.fn(() => Promise.resolve()) }));

vi.mock('@capacitor/keyboard', () => ({ Keyboard: keyboard }));

const MOVE = {
  canPrevious: true,
  canNext: true,
  onPrevious: vi.fn(),
  onNext: vi.fn(),
  previousLabel: '앞 라인',
  nextLabel: '다음 라인',
};

describe('화면 아래 숫자판', () => {
  it('바꿔 쓰는 첫 키는 덧붙인 값이 상한을 넘어도 받고, 바꾼 값이 넘으면 막는다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <DockedNumberPad
        head="수량"
        value="30"
        onChange={onChange}
        onClose={vi.fn()}
        max={30}
        replaceOnFirstKey
      />,
    );

    await user.click(screen.getByRole('button', { name: '2' }));
    expect(onChange).toHaveBeenLastCalledWith('2');

    onChange.mockClear();
    rerender(
      <DockedNumberPad
        head="수량"
        value="30"
        onChange={onChange}
        onClose={vi.fn()}
        max={5}
        replaceOnFirstKey
        key="next"
      />,
    );
    await user.click(screen.getByRole('button', { name: '9' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('무엇을 적는 중인지 머리줄로 말한다', () => {
    render(<DockedNumberPad head="A-01 · 나사" value="" onChange={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText('A-01 · 나사')).toBeInTheDocument();
  });

  it('적을 칸이 하나면 이동 단추를 그리지 않는다', () => {
    render(<DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />);

    expect(screen.queryByRole('button', { name: '앞 라인' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다음 라인' })).not.toBeInTheDocument();
  });

  it('적을 칸이 여럿이면 이동 단추를 그린다', () => {
    render(
      <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} move={MOVE} />,
    );

    expect(screen.getByRole('button', { name: '앞 라인' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음 라인' })).toBeInTheDocument();
  });

  it('갈 곳이 없는 쪽은 눌리지 않는다', () => {
    render(
      <DockedNumberPad
        head="수량"
        value=""
        onChange={vi.fn()}
        onClose={vi.fn()}
        move={{ ...MOVE, canPrevious: false }}
      />,
    );

    expect(screen.getByRole('button', { name: '앞 라인' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '다음 라인' })).toBeEnabled();
  });

  it('닫는 길이 있다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<DockedNumberPad head="수량" value="7" onChange={vi.fn()} onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(onClose).toHaveBeenCalled();
  });

  it('머리줄의 닫기 단추로 닫는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<DockedNumberPad head="수량" value="7" onChange={vi.fn()} onClose={onClose} />);

    const close = screen.getByRole('button', { name: '닫기' });
    expect(close.closest('.docked-pad__top')).toHaveTextContent('수량');
    await user.click(close);

    expect(onClose).toHaveBeenCalled();
  });

  it('키는 1~9, 전체 지우기, 0, 한 글자 지우기, 소수점, 확인 순서로 놓인다', () => {
    render(
      <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} allowDecimal />,
    );

    const keys = screen.getByRole('group', { name: '숫자 입력 패드' });
    const order = within(keys)
      .getAllByRole('button')
      .map((key) => key.getAttribute('aria-label') ?? key.textContent);

    expect(order).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      expect.stringContaining('전체 지우기'),
      '0',
      '한 글자 지우기',
      '.',
      '확인',
    ]);
    expect(keys).toHaveClass('docked-pad__keys', 'docked-pad__keys--decimal');
  });

  it('소수점을 받지 않으면 소수점 키 자리를 두지 않는다', () => {
    render(<DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />);

    const keys = screen.getByRole('group', { name: '숫자 입력 패드' });

    expect(within(keys).getAllByRole('button')).toHaveLength(13);
    expect(within(keys).queryByRole('button', { name: '.' })).not.toBeInTheDocument();
    expect(keys).toHaveClass('docked-pad__keys');
    expect(keys).not.toHaveClass('docked-pad__keys--decimal');
  });

  it('화면 아래에 붙박이로 선다', () => {
    const { container } = render(
      <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />,
    );

    expect(container.querySelector('.docked-pad')).not.toBeNull();
  });
  it('숫자판 바깥을 누르면 닫는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <>
        <button type="button">바깥</button>
        <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={onClose} />
      </>,
    );

    await user.click(screen.getByRole('button', { name: '바깥' }));

    expect(onClose).toHaveBeenCalled();
  });

  it('숫자판 안을 누르면 닫지 않는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: '7' }));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('적는 칸을 숫자판 위로 끌어올린다', () => {
    const scrollIntoView = vi.fn();
    const { rerender } = render(<input aria-label="수량칸" />);

    const field = screen.getByLabelText('수량칸');
    field.scrollIntoView = scrollIntoView;
    field.focus();

    rerender(
      <>
        <input aria-label="수량칸" />
        <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />
      </>,
    );

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'end', behavior: 'smooth' });
  });
  it('다른 칸으로 옮기면 그 칸을 화면에 들인다', () => {
    const scrollIntoView = vi.fn();
    const pad = (fieldId: string, head: string) => (
      <>
        <input aria-label="첫 칸" id="q1" inputMode="none" />
        <input aria-label="둘째 칸" id="q2" inputMode="none" />
        <DockedNumberPad
          head={head}
          fieldId={fieldId}
          value=""
          onChange={vi.fn()}
          onClose={vi.fn()}
          move={MOVE}
        />
      </>
    );
    const { rerender } = render(pad('q1', '첫 칸'));

    const second = screen.getByLabelText('둘째 칸');
    second.scrollIntoView = scrollIntoView;

    rerender(pad('q2', '둘째 칸'));

    expect(document.activeElement).toBe(second);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'end', behavior: 'smooth' });
  });

  it('선 높이를 재어 알린다', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(437);

    try {
      render(<DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />);

      expect(document.documentElement.style.getPropertyValue('--docked-pad-height')).toBe('437px');
    } finally {
      height.mockRestore();
    }
  });

  it('지면 알린 높이를 거둔다', () => {
    const { unmount } = render(
      <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />,
    );

    unmount();

    expect(document.documentElement.style.getPropertyValue('--docked-pad-height')).toBe('');
  });

  it('서면 기기 자판을 내린다', () => {
    keyboard.hide.mockClear();
    render(<DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />);

    expect(keyboard.hide).toHaveBeenCalled();
  });

  it('떠 있는 동안만 문서에 표시를 남긴다', () => {
    const { unmount } = render(
      <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />,
    );

    expect(document.documentElement.hasAttribute('data-docked-pad')).toBe(true);

    unmount();

    expect(document.documentElement.hasAttribute('data-docked-pad')).toBe(false);
  });

  it('작업 카드가 있는 입고 화면의 여백 규칙보다 숫자판 여백 규칙이 우선한다', () => {
    const paddingRulesIn = (path: string) =>
      [
        ...readFileSync(path, 'utf-8')
          .replaceAll(/\/\*[\s\S]*?\*\//g, '')
          .matchAll(/([^{}]+)\{([^{}]*)\}/g),
      ]
        .filter(([, , body]) => /(^|[\s;])padding(-bottom)?:/.test(body ?? ''))
        .map(([, selector]) => (selector ?? '').trim());
    const weightOf = (selector: string) =>
      selector.replaceAll(/:(has|not|is)\(/g, '(').match(/\.[\w-]+|\[[^\]]+\]|:[\w-]+/g)?.length ??
      0;

    const { container } = render(
      <div className="shopfloor-receipt with-bottom-action-bar docked-pad-open">
        <div className="work-card" />
        <DockedNumberPad head="수량" value="" onChange={vi.fn()} onClose={vi.fn()} />
      </div>,
    );
    const weightsIn = (path: string) =>
      paddingRulesIn(path)
        .filter((selector) => container.firstElementChild!.matches(selector))
        .map(weightOf);
    const pad = weightsIn('src/patterns/docked-number-pad.css');
    const receipt = weightsIn('src/screens/shopfloor-receipt/screen.css');

    expect(receipt).toHaveLength(2);
    expect(Math.max(...pad)).toBeGreaterThan(Math.max(...receipt));
  });
});
