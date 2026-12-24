import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { partnerFixtures, partnerRoleFixtures } from './fixtures';
import { toPartnerRoleChoices, toPartnerRoleDraft } from './partner-role-draft';
import { PartnerRolePane, type PartnerRolePaneProps } from './partner-role-pane';
import { PARTNER_ROLE_CODES } from './partner-role-vocab';

const BASELINE = toPartnerRoleDraft(partnerRoleFixtures);

const CHOICES = toPartnerRoleChoices(partnerRoleFixtures, BASELINE);

const UNKNOWN_CODE = 'SAMPLE-ROLE-X';

const UNKNOWN_LABEL = '샘플 역할 엑스 알 수 없는 역할';

const renderPane = (overrides: Partial<PartnerRolePaneProps> = {}) => {
  const props: PartnerRolePaneProps = {
    partner: partnerFixtures[0]!,
    choices: CHOICES,
    hasSavedRole: true,
    isRolesLoading: false,
    rolesLoadError: null,
    banner: null,
    isDirty: false,
    isLocked: false,
    isSaving: false,
    onToggleRole: vi.fn<(roleTypeCode: string) => void>(),
    onSave: vi.fn<() => void>(),
    onCancel: vi.fn<() => void>(),
    ...overrides,
  };

  render(<PartnerRolePane {...props} />);

  return { props, user: userEvent.setup() };
};

const rolePane = (): HTMLElement => screen.getByRole('region', { name: '거래처 역할' });

const roleCheckbox = (name: string): HTMLElement =>
  within(rolePane()).getByRole('checkbox', { name });

describe('PartnerRolePane — 역할 체크칸', () => {
  it('ⓘ 를 눌러도 체크가 바뀌지 않는다', async () => {
    const { props, user } = renderPane();

    await user.click(
      within(rolePane()).getByRole('button', {
        name: '반품·클레임 입고 등록과 LOT 생산 이력 조회에서 고객사로 선택할 수 있습니다.',
      }),
    );

    expect(props.onToggleRole).not.toHaveBeenCalled();
  });

  it('체크칸을 누르면 그 역할 코드가 올라간다', async () => {
    const { props, user } = renderPane();

    await user.click(roleCheckbox('공급사'));
    expect(props.onToggleRole).toHaveBeenCalledWith(PARTNER_ROLE_CODES.supplier);

    await user.click(roleCheckbox(UNKNOWN_LABEL));
    expect(props.onToggleRole).toHaveBeenCalledWith(UNKNOWN_CODE);
  });
});

describe('PartnerRolePane — 저장과 취소', () => {
  it('고친 것이 있으면 저장과 취소를 누를 수 있다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(within(rolePane()).getByRole('button', { name: '저장' }));
    await user.click(within(rolePane()).getByRole('button', { name: '취소' }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });
});
