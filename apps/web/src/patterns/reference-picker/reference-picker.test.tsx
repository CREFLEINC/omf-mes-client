import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { ReferenceField, type ReferenceSource } from './reference-picker';

const t = messages.screenPatterns.referencePicker;

const source = (search = vi.fn()): ReferenceSource => ({
  title: '생산 라인 선택',
  key: ['test-line'],
  columns: { code: '라인 코드', name: '라인명' },
  search: search.mockResolvedValue({
    items: [
      { id: 1, code: 'LN-A', name: '사출 A라인' },
      { id: 2, code: 'LN-B', name: '조립 B라인' },
    ],
    total: 2,
  }),
});

describe('ReferenceField와 PickerDialog(C-12)', () => {
  it('칸을 누르면 팝업이 열리고, 행을 눌러 고른 뒤 [선택]으로 채운다', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    renderWithProviders(
      <ReferenceField
        label="생산 라인"
        valueLabel=""
        source={source()}
        onPick={onPick}
        onClear={vi.fn()}
      />,
    );
    const field = screen.getByLabelText('생산 라인');
    expect(field).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(field);
    const dialog = await screen.findByRole('dialog', { name: '생산 라인 선택' });
    const pick = within(dialog).getByRole('button', { name: t.pick });
    expect(pick).toBeDisabled();
    expect(pick).toHaveAccessibleDescription(t.pickReason);
    await user.click(await within(dialog).findByText('조립 B라인'));
    await user.click(pick);
    expect(onPick).toHaveBeenCalledWith({ id: 2, code: 'LN-B', name: '조립 B라인' });
  });

  it('전체 표시 선택값도 팝업 선택과 지우기를 제공한다', async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    const onPick = vi.fn();
    const value = '긴 이름의 생산 라인 ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    renderWithProviders(
      <ReferenceField
        wrapValue
        label="생산 라인"
        valueLabel={value}
        source={source()}
        onPick={onPick}
        onClear={onClear}
      />,
    );
    expect(screen.getByRole('button', { name: '생산 라인' })).toHaveTextContent(value);
    await user.click(screen.getByRole('button', { name: t.clear('생산 라인') }));
    expect(onClear).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: '생산 라인' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByText('조립 B라인'));
    await user.click(within(dialog).getByRole('button', { name: t.pick }));
    expect(onPick).toHaveBeenCalledWith({ id: 2, code: 'LN-B', name: '조립 B라인' });
  });
});
