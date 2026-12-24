import { messages } from '@omf-mes/i18n';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PuScanField } from './field';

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
