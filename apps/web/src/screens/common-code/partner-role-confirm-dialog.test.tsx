import { fireEvent, render, screen, within } from '@testing-library/react';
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

describe('PartnerRoleConfirmDialog — 잃는 것을 전부 밝힌다 (결정 10)', () => {
  it('해제되는 역할 이름이 전부 나열된다', () => {
    renderDialog();

    const panel = dialog();

    expect(within(panel).getByText('저장하면 아래 역할이 해제됩니다.')).toBeInTheDocument();
    expect(within(panel).getByText('고객사')).toBeInTheDocument();
    expect(within(panel).getByText('샘플 역할 엑스')).toBeInTheDocument();
  });

  it('해제되지 않는 역할은 창에 나오지 않는다', () => {
    renderDialog();

    const panel = dialog();

    expect(within(panel).getByText('고객사')).toBeInTheDocument();
    expect(within(panel).queryByText('공급사')).not.toBeInTheDocument();
  });

  it('어휘 밖 역할에는 모르는 역할 표식이 함께 붙는다', () => {
    renderDialog();

    expect(within(dialog()).getByText('이 화면이 모르는 역할')).toBeInTheDocument();
  });

  it('어휘 밖 역할의 이름과 표식이 붙어 읽히지 않는다', () => {
    renderDialog();

    const rows = within(dialog())
      .getAllByRole('listitem')
      .map((row) => row.textContent);

    expect(rows).toEqual(['고객사', '샘플 역할 엑스 이 화면이 모르는 역할']);
  });

  it('어휘 안 역할만 해제되면 그 표식이 붙지 않는다', () => {
    renderDialog({ released: [RELEASED[0]!] });

    const panel = dialog();

    expect(within(panel).getByText('고객사')).toBeInTheDocument();
    expect(within(panel).queryByText('이 화면이 모르는 역할')).not.toBeInTheDocument();
  });

  it('전부 해제하는 저장에서는 하나도 남지 않는다는 사실을 함께 낸다', () => {
    renderDialog({ willHaveNoRole: true });

    expect(
      within(dialog()).getByText('저장하면 이 거래처의 역할이 하나도 남지 않습니다.'),
    ).toBeInTheDocument();
  });

  it('남는 역할이 있으면 그 문장을 내지 않는다', () => {
    renderDialog();

    const panel = dialog();

    expect(within(panel).getByText('고객사')).toBeInTheDocument();
    expect(
      within(panel).queryByText('저장하면 이 거래처의 역할이 하나도 남지 않습니다.'),
    ).not.toBeInTheDocument();
  });
});

describe('PartnerRoleConfirmDialog — 스치는 클릭으로 닫히지 않는다', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(dialog());

    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('닫기 손잡이가 없다', () => {
    renderDialog();

    expect(within(dialog()).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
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

describe('PartnerRoleConfirmDialog — 저장 중과 실패', () => {
  it('저장 중에는 두 버튼이 잠긴다', () => {
    renderDialog({ isSaving: true });

    expect(screen.getByRole('button', { name: '해제하고 저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '계속 편집' })).toBeDisabled();
  });

  it('저장 실패 배너를 창 안에 낸다', () => {
    renderDialog({ banner: <p>저장하지 못했습니다</p> });

    expect(within(dialog()).getByText('저장하지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '해제하고 저장' })).toBeInTheDocument();
  });

  it('창 안에 고치는 칸이 없다', () => {
    renderDialog();

    const panel = dialog();

    expect(within(panel).getByText('고객사')).toBeInTheDocument();
    expect(within(panel).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(panel).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(panel).queryAllByRole('combobox')).toHaveLength(0);
  });
});
