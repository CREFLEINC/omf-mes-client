import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  PartnerRoleConfirmDialog,
  type PartnerRoleConfirmDialogProps,
} from './partner-role-confirm-dialog';
import type { PartnerRoleOption } from './partner-role-draft';
import { PARTNER_ROLE_CODES } from './partner-role-vocab';

const RELEASED: PartnerRoleOption[] = [
  { roleTypeCode: PARTNER_ROLE_CODES.customer, label: '고객사', isKnown: true },
  { roleTypeCode: 'SAMPLE-ROLE-X', label: '샘플 역할 엑스', isKnown: false },
];

const renderDialog = (overrides: Partial<PartnerRoleConfirmDialogProps> = {}) => {
  const props: PartnerRoleConfirmDialogProps = {
    released: RELEASED,
    willHaveNoRole: false,
    isSaving: false,
    banner: null,
    onConfirm: vi.fn<() => void>(),
    onClose: vi.fn<() => void>(),
    ...overrides,
  };

  render(<PartnerRoleConfirmDialog {...props} />);

  return { props, user: userEvent.setup() };
};

const dialog = (): HTMLElement => screen.getByRole('dialog');

describe('PartnerRoleConfirmDialog — 스치는 클릭으로 닫히지 않는다', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(dialog());

    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('바닥 버튼 둘로만 나간다', async () => {
    const { props, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '계속 편집' }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '해제하고 저장' }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('Escape는 닫기 요청으로 이어지고 저장으로 이어지지 않는다', () => {
    const { props } = renderDialog();

    fireEvent(dialog(), new Event('cancel', { bubbles: false, cancelable: true }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();
  });
});
