import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { installPopScanCapture } from '../pop-scan-capture';
import { PuInput, PuKeypad, PuScanField, applyKeypadKey, puPadInputProps } from './field';
import { PuSearchBox } from './search-box';

const t = messages.popUniform;

describe('PuScanField [직접 입력] 창', () => {
  it('화면 칸에는 흐린 안내가 없고, 창은 제목 없이 「출하번호를 입력하세요」를 보인다', async () => {
    const onSubmit = vi.fn();
    render(
      <PuScanField label="출하번호" value="" onChange={() => undefined} onSubmit={onSubmit} />,
    );

    expect(screen.getByLabelText('출하번호').getAttribute('placeholder')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: t.scan.manual }));
    const dialog = screen.getByRole('dialog', { name: '출하번호 입력' });
    expect(dialog.querySelector('.pu-dialog-head')).toBeNull();
    const input = within(dialog).getByRole('textbox', { name: '출하번호' });
    expect(input.getAttribute('placeholder')).toBe('출하번호를 입력하세요');

    await userEvent.type(input, 'SH-1{Enter}');
    expect(onSubmit).toHaveBeenCalledWith('SH-1');
  });

  it('찾기 창은 단추가 [검색]이고 받침이 있으면 「을 입력하세요」', async () => {
    render(
      <PuScanField
        label="자재 관리 LOT 번호 또는 품목의 코드나 이름"
        value=""
        onChange={() => undefined}
        onSubmit={() => undefined}
        manual={{ search: true }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: t.scan.manual }));
    expect(screen.getByRole('button', { name: t.scan.search })).toBeTruthy();
    const dialog = screen.getByRole('dialog', {
      name: '자재 관리 LOT 번호 또는 품목의 코드나 이름 입력',
    });
    expect(
      within(dialog)
        .getByRole('textbox', { name: '자재 관리 LOT 번호 또는 품목의 코드나 이름' })
        .getAttribute('placeholder'),
    ).toBe('자재 관리 LOT 번호 또는 품목의 코드나 이름을 입력하세요');
  });
});

describe('PuScanField 지우기 단추', () => {
  it('값이 있을 때만 ×가 보이고, 누르면 값을 비운 뒤 스캔 칸에 다시 커서를 둔다', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [value, setValue] = useState('');
      return (
        <PuScanField
          label="LOT 번호"
          value={value}
          onChange={setValue}
          onSubmit={() => undefined}
        />
      );
    };
    render(<Harness />);

    const clearName = messages.popUniform.scan.clear;
    expect(screen.queryByRole('button', { name: clearName })).not.toBeInTheDocument();

    const input = screen.getByRole('textbox', { name: 'LOT 번호' });
    await user.type(input, 'P0000WRONG');
    await user.click(screen.getByRole('button', { name: clearName }));

    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('button', { name: clearName })).not.toBeInTheDocument();
  });

  it('잠긴 칸에는 ×를 보이지 않는다', () => {
    render(
      <PuScanField
        label="LOT 번호"
        value="P0000WRONG"
        disabled
        onChange={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    expect(
      screen.queryByRole('button', { name: messages.popUniform.scan.clear }),
    ).not.toBeInTheDocument();
  });
});

describe('PuSearchBox', () => {
  it('넣을 값의 이름이 칸 위에 서고, 창 안 칸 안내는 「… 을/를 입력하세요」다', async () => {
    render(
      <PuSearchBox
        label="찾기"
        heading="공급사 또는 품목의 코드나 이름"
        value=""
        onChange={() => undefined}
      />,
    );

    expect(screen.getByText('공급사 또는 품목의 코드나 이름')).toBeTruthy();
    const box = screen.getByRole('searchbox', { name: '찾기' });
    expect(box.getAttribute('placeholder')).toBeNull();

    await userEvent.click(box);
    expect(screen.getByRole('dialog', { name: '찾기 입력' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: '찾기' }).getAttribute('placeholder')).toBe(
      '공급사 또는 품목의 코드나 이름을 입력하세요',
    );
  });
});

describe('PuScanField 이어서 스캔', () => {
  const FIRST = 'M0000032026-A1';
  const SECOND = 'M0000032026-B2';

  const renderKeeping = (onSubmit: (value: string) => void) => {
    const Harness = () => {
      const [value, setValue] = useState('');
      return <PuScanField label="LOT 번호" value={value} onChange={setValue} onSubmit={onSubmit} />;
    };
    render(<Harness />);

    return screen.getByRole<HTMLInputElement>('textbox', { name: 'LOT 번호' });
  };

  it.each([
    ['끝', undefined],
    ['가운데', 5],
    ['처음', 0],
  ])('조회한 값이 남은 칸의 %s에 커서가 있어도 새 스캔이 앞 값을 대체한다', async (_, caret) => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const input = renderKeeping(onSubmit);

    await user.type(input, `${FIRST}{Enter}`);
    await user.type(input, `${SECOND}{Enter}`, {
      initialSelectionStart: caret,
      initialSelectionEnd: caret,
    });

    expect(onSubmit.mock.calls).toEqual([[FIRST], [SECOND]]);
    expect(input).toHaveValue(SECOND);
  });

  it('Enter 를 보내지 않는 스캐너로 값 가운데에 스캔해도 앞 값을 대체한다', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const input = renderKeeping(onSubmit);

    await user.type(input, `${FIRST}{Enter}`);
    await user.type(input, SECOND, { initialSelectionStart: 5, initialSelectionEnd: 5 });

    await waitFor(() => expect(onSubmit.mock.calls).toEqual([[FIRST], [SECOND]]));
  });

  it('같은 라벨을 다시 스캔해도 번호가 두 번 붙지 않는다', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const input = renderKeeping(onSubmit);

    await user.type(input, `${FIRST}{Enter}`);
    await user.type(input, `${FIRST}{Enter}`);

    expect(onSubmit.mock.calls).toEqual([[FIRST], [FIRST]]);
  });

  it('[직접 입력]으로 넣은 값도 다음 스캔이 대체한다', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const input = renderKeeping(onSubmit);

    await user.click(screen.getByRole('button', { name: t.scan.manual }));
    await user.type(within(screen.getByRole('dialog')).getByRole('textbox'), `${FIRST}{Enter}`);
    await user.type(input, `${SECOND}{Enter}`);

    expect(onSubmit.mock.calls).toEqual([[FIRST], [SECOND]]);
  });

  it('조회한 값 뒤에 손으로 몇 글자를 더하면 고친 값 그대로 보낸다', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const input = renderKeeping(onSubmit);

    await user.type(input, `${FIRST}{Enter}`);
    await user.type(input, '-07{Enter}');

    expect(onSubmit.mock.calls).toEqual([[FIRST], [`${FIRST}-07`]]);
  });
});

describe('패드 수량 칸 키보드 입력', () => {
  const PadQty = ({ disabled = false }: { disabled?: boolean }) => {
    const [text, setText] = useState('');
    return (
      <PuInput
        aria-label="수량"
        value={text}
        {...puPadInputProps({
          onKey: (key) => {
            setText((prev) => applyKeypadKey(prev, key, { decimal: false }));
          },
          onClearAll: () => {
            setText('');
          },
          disabled,
        })}
      />
    );
  };

  it('숫자 · 지움 키는 패드와 같은 규칙으로 들어가고 글자는 들어가지 않는다', async () => {
    const user = userEvent.setup();
    render(<PadQty />);
    const input = screen.getByRole('textbox', { name: '수량' });

    await user.click(input);
    await user.keyboard('1a2.3');
    expect(input).toHaveValue('123');

    await user.keyboard('{Backspace}');
    expect(input).toHaveValue('12');

    await user.keyboard('{Delete}');
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('inputmode', 'none');
  });

  it('스캔이 시작돼 커서가 스캔 칸으로 넘어가면 첫 글자를 막지 않는다', () => {
    render(
      <>
        <PadQty />
        <input data-pop-scan="" aria-label="스캔" />
      </>,
    );
    const uninstall = installPopScanCapture();
    const input = screen.getByRole('textbox', { name: '수량' });
    input.focus();

    const isAllowed = fireEvent.keyDown(input, { key: 'L' });
    uninstall();

    expect(screen.getByRole('textbox', { name: '스캔' })).toHaveFocus();
    expect(isAllowed).toBe(true);
  });

  it('패드가 잠겨 있으면 키보드도 받지 않는다', async () => {
    const user = userEvent.setup();
    render(<PadQty disabled />);
    const input = screen.getByRole('textbox', { name: '수량' });

    await user.click(input);
    await user.keyboard('5');
    expect(input).toHaveValue('');
  });
});

describe('숫자 패드 키보드 입력', () => {
  const Pad = ({
    decimal = true,
    disabled = false,
    children,
  }: {
    decimal?: boolean;
    disabled?: boolean;
    children?: ReactNode;
  }) => {
    const [text, setText] = useState('');
    return (
      <>
        <output aria-label="값">{text}</output>
        <PuKeypad
          targetLabel="수량"
          decimal={decimal}
          disabled={disabled}
          onKey={(key) => {
            setText((prev) => applyKeypadKey(prev, key, { decimal }));
          }}
          onClearAll={() => {
            setText('');
          }}
        />
        {children}
      </>
    );
  };
  const value = (): string => screen.getByLabelText('값').textContent ?? '';

  it('커서가 없어도, 패드 단추를 누른 뒤에도 키보드 숫자를 받는다', async () => {
    const user = userEvent.setup();
    render(<Pad />);

    await user.keyboard('12');
    await user.click(screen.getByRole('button', { name: '3' }));
    await user.keyboard('.5');
    expect(value()).toBe('123.5');

    await user.keyboard('{Backspace}');
    expect(value()).toBe('123.');
    await user.keyboard('{Delete}');
    expect(value()).toBe('');
  });

  it('잠긴 패드는 받지 않고, 정수 패드는 소수점을 받지 않는다', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Pad disabled />);
    await user.keyboard('7');
    expect(value()).toBe('');

    rerender(<Pad decimal={false} />);
    await user.keyboard('1.2');
    expect(value()).toBe('12');
  });

  it('다른 입력 칸에서 치는 숫자는 가져오지 않는다', async () => {
    const user = userEvent.setup();
    render(
      <Pad>
        <input aria-label="비고" />
      </Pad>,
    );
    await user.type(screen.getByRole('textbox', { name: '비고' }), '42');
    expect(screen.getByRole('textbox', { name: '비고' })).toHaveValue('42');
    expect(value()).toBe('');
  });

  it('위에 창이 떠 있으면 뒤 화면의 패드는 받지 않는다', async () => {
    const user = userEvent.setup();
    render(
      <Pad>
        <div role="dialog" />
      </Pad>,
    );
    await user.keyboard('9');
    expect(value()).toBe('');
  });

  it('글자로 시작하는 스캔에 섞인 숫자는 수량에 넣지 않는다', () => {
    render(<Pad />);
    for (const key of 'LOT-1054') fireEvent.keyDown(document.body, { key });
    expect(value()).toBe('');
  });

  it('한글 입력기가 켜진 숫자와 쉼표 배열의 숫자판 소수점도 받는다', () => {
    render(<Pad />);
    fireEvent.keyDown(document.body, { key: 'Process', code: 'Digit4' });
    fireEvent.keyDown(document.body, { key: ',', code: 'NumpadDecimal' });
    fireEvent.keyDown(document.body, { key: 'Process', code: 'Numpad2' });
    expect(value()).toBe('4.2');
  });
});
