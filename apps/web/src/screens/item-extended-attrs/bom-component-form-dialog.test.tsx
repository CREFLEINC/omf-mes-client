import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BomComponentFormDialog } from './bom-component-form-dialog';
import type { BomComponentFormValues } from './bom-component-mappers';
import type { SelectOption } from './types';

vi.mock('../../patterns/item-text');

const ROUTING_OPERATIONS: SelectOption[] = [
  { value: '8001', label: 'Rev 2 · 1. 합성 공정 A' },
  { value: '8002', label: 'Rev 2 · 2. 합성 공정 B' },
];

const values = (overrides: Partial<BomComponentFormValues> = {}): BomComponentFormValues => ({
  routingOperationId: '8002',
  actualUseProcessId: '3001',
  lotTraceRequired: true,
  backflushAllowed: false,
  ...overrides,
});

const renderDialog = (overrides: Partial<Parameters<typeof BomComponentFormDialog>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<BomComponentFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onClose = vi.fn<() => void>();

  render(
    <BomComponentFormDialog
      itemCode="SYN-ITEM-02"
      itemName="합성 품목 B"
      loadError={null}
      values={values()}
      onChange={onChange}
      routingOperationOptions={() => ROUTING_OPERATIONS}
      fieldErrors={{}}
      banner={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onClose={onClose}
      {...overrides}
    />,
  );

  return { onChange, onSave, onClose, user: userEvent.setup() };
};

describe('BomComponentFormDialog — 입력', () => {
  it('공정을 고르면 바깥에 알린다', async () => {
    const { onChange, user } = renderDialog();

    await user.click(screen.getByLabelText('투입 공정'));
    await user.click(screen.getByRole('option', { name: 'Rev 2 · 1. 합성 공정 A' }));

    expect(onChange).toHaveBeenCalledWith({ routingOperationId: '8001' });
  });

  it('공정을 비울 수 있다', async () => {
    const { onChange, user } = renderDialog();

    await user.click(screen.getByLabelText('투입 공정'));
    await user.click(screen.getByRole('option', { name: '미지정' }));

    expect(onChange).toHaveBeenCalledWith({ routingOperationId: '' });
  });

  it('확장 표시를 끄면 바깥에 알린다', async () => {
    const { onChange, user } = renderDialog();

    await user.click(screen.getByRole('switch', { name: 'LOT 추적 필수' }));

    expect(onChange).toHaveBeenCalledWith({ lotTraceRequired: false });
  });

  it('저장과 취소가 바깥에 알린다', async () => {
    const { onSave, onClose, user } = renderDialog({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
