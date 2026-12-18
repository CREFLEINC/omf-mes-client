import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PuScanField } from './field';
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
