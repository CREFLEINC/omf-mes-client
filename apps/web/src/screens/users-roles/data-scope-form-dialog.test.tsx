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
  it('새 줄이면 제목이 추가다', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: '접근 범위 추가' })).toBeInTheDocument();
  });

  it('고치는 줄이면 제목이 수정이다', () => {
    renderDialog({ isNew: false, draft: { ...emptyDraft, businessUnitId: '2001' } });

    expect(screen.getByRole('dialog', { name: '접근 범위 수정' })).toBeInTheDocument();
  });

  it('추가 창에는 고르라는 안내가 서고 수정 창에는 없다', () => {
    renderDialog();

    expect(
      screen.getByRole('button', { name: '추가할 사업부와 공장을 선택해 주세요.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '추가' })).toBeInTheDocument();
  });

  it('수정 창의 확정 단추는 「변경 적용」이다', () => {
    renderDialog({ isNew: false, draft: { ...emptyDraft, businessUnitId: '2001' } });

    expect(
      screen.queryByRole('button', { name: '추가할 사업부와 공장을 선택해 주세요.' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '변경 적용' })).toBeInTheDocument();
  });

  it('닫기 아이콘이 없고 취소로 닫는다', async () => {
    const { props, user } = renderDialog();

    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('두 축 모두 「(전체)」를 고를 수 있다', () => {
    renderDialog();

    expect(screen.getByText('사업부 선택')).toBeInTheDocument();
    expect(screen.getByText('공장 선택')).toBeInTheDocument();
  });

  it('두 축이 모두 비면 확인이 비활성이다 — 사유 문구는 내지 않는다(사용자 지시 2026-09-18)', () => {
    renderDialog();

    expect(confirmButton()).toBeDisabled();
    expect(screen.queryByText(/적어도 하나를 고른 뒤에/)).not.toBeInTheDocument();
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

  it('이미 있는 범위와 겹치면 확인이 비활성이고 사유가 보인다', () => {
    renderDialog({
      draft: { ...emptyDraft, businessUnitId: '2001' },
      otherDrafts: [{ draftId: 'saved:9001', businessUnitId: '2001', plantId: '' }],
    });

    expect(confirmButton()).toBeDisabled();
    expect(screen.getByText(/중복되지 않도록 선택해 주세요/)).toBeInTheDocument();
  });

  it('자기 자신은 중복으로 세지 않는다 — 고치는 줄을 그대로 확인할 수 있다', () => {
    const self: DataScopeDraft = { draftId: 'saved:9001', businessUnitId: '2001', plantId: '' };

    renderDialog({ draft: self, isNew: false, otherDrafts: [self] });

    expect(confirmButton()).toBeEnabled();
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
