import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { DataScopeDraft } from './data-scope-draft';
import { DataScopeFormDialog, type DataScopeFormDialogProps } from './data-scope-form-dialog';

const BUSINESS_UNIT_OPTIONS = [
  { value: '2001', label: 'SYN-BU-01 · 합성 사업부 A' },
  { value: '2002', label: 'SYN-BU-02 · 합성 사업부 B' },
];

const PLANT_OPTIONS = [{ value: '4001', label: 'SYN-PLT-01 · 합성 공장 A' }];

const emptyDraft: DataScopeDraft = { draftId: 'new:1', businessUnitId: '', plantId: '' };

const renderDialog = (overrides: Partial<DataScopeFormDialogProps> = {}) => {
  const props: DataScopeFormDialogProps = {
    draft: emptyDraft,
    isNew: true,
    otherDrafts: [],
    businessUnitOptions: BUSINESS_UNIT_OPTIONS,
    plantOptions: PLANT_OPTIONS,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };

  render(<DataScopeFormDialog {...props} />);

  return { props, user: userEvent.setup() };
};

const confirmButton = (): HTMLElement => screen.getByRole('button', { name: /^(추가|변경 적용)$/ });

describe('DataScopeFormDialog', () => {
  it('닫기 아이콘이 없고 취소로 닫는다', async () => {
    const { props, user } = renderDialog();

    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('한 축만 골라도 확인을 누를 수 있다', async () => {
    const { props, user } = renderDialog({ draft: { ...emptyDraft, businessUnitId: '2001' } });

    expect(confirmButton()).toBeEnabled();

    await user.click(confirmButton());

    expect(props.onConfirm).toHaveBeenCalledWith({
      draftId: 'new:1',
      businessUnitId: '2001',
      plantId: '',
    });
  });

  it('축을 고치면 막힘이 풀리고 확인이 그 값으로 열린다', async () => {
    const { props, user } = renderDialog();

    expect(confirmButton()).toBeDisabled();

    await user.click(screen.getByLabelText('사업부'));
    await user.click(await screen.findByRole('option', { name: 'SYN-BU-01 · 합성 사업부 A' }));

    await user.click(confirmButton());

    expect(props.onConfirm).toHaveBeenCalledWith({
      draftId: 'new:1',
      businessUnitId: '2001',
      plantId: '',
    });
  });

  it('고른 축을 「(전체)」로 되돌릴 수 있다', async () => {
    const { props, user } = renderDialog({
      draft: { ...emptyDraft, businessUnitId: '2001', plantId: '4001' },
    });

    await user.click(screen.getByLabelText('공장'));
    await user.click(await screen.findByRole('option', { name: '공장 선택' }));
    await user.click(confirmButton());

    expect(props.onConfirm).toHaveBeenCalledWith({
      draftId: 'new:1',
      businessUnitId: '2001',
      plantId: '',
    });
  });

  it('취소는 아무것도 확정하지 않고 닫는다', async () => {
    const { props, user } = renderDialog({ draft: { ...emptyDraft, businessUnitId: '2001' } });

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('선택 목록에 없는 값도 버리지 않고 그대로 확인한다', async () => {
    const { props, user } = renderDialog({ draft: { ...emptyDraft, businessUnitId: '9999' } });

    await user.click(confirmButton());

    expect(props.onConfirm).toHaveBeenCalledWith({
      draftId: 'new:1',
      businessUnitId: '9999',
      plantId: '',
    });
  });
});
