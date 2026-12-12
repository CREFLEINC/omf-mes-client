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

const UNKNOWN_LABEL = '샘플 역할 엑스 이 화면이 모르는 역할';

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

const detailPane = (): HTMLElement => screen.getByRole('region', { name: '거래처 상세 정보' });

const rolePane = (): HTMLElement => screen.getByRole('region', { name: '거래처 역할' });

const factValue = (pane: HTMLElement, label: string): HTMLElement => {
  const term = within(pane).getByText(label, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement) || value.tagName !== 'DD')
    throw new Error(`${label} 값 없음`);
  return value;
};

const roleCheckbox = (name: string): HTMLElement =>
  within(rolePane()).getByRole('checkbox', { name });

describe('PartnerRolePane — 기본 정보는 고칠 수 없다 (결정 12)', () => {
  it('기본 정보 구획에 입력칸이 하나도 없다', () => {
    renderPane();

    const pane = detailPane();

    expect(within(pane).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('spinbutton')).toHaveLength(0);
  });

  it('구획 제목 「거래처 상세 정보」가 서고 외부 수신본 안내는 없다', () => {
    renderPane();

    expect(
      within(detailPane()).getByRole('heading', { name: '거래처 상세 정보' }),
    ).toBeInTheDocument();
    expect(within(detailPane()).queryByText(/외부 시스템에서 받은 자료라/)).toBeNull();
  });

  it('거래처코드와 거래처명을 그대로 낸다', () => {
    renderPane();

    const pane = detailPane();

    expect(within(pane).getByText('SAMPLE-PTNR-A')).toBeInTheDocument();
    expect(within(pane).getByText('샘플 거래처 가')).toBeInTheDocument();
  });

  it('값마다 이름이 붙어 있다', () => {
    renderPane();

    const pane = detailPane();

    expect(factValue(pane, '거래처코드')).toHaveTextContent('SAMPLE-PTNR-A');
    expect(factValue(pane, '거래처명')).toHaveTextContent('샘플 거래처 가');
    expect(factValue(pane, 'ERP 코드')).toHaveTextContent('SAMPLE-ERP-A');
  });

  it('국가·ERP 코드가 없으면 미지정 표기를 낸다', () => {
    renderPane({ partner: partnerFixtures[1]! });

    const pane = detailPane();

    expect(factValue(pane, '국가')).toHaveTextContent('—');
    expect(factValue(pane, 'ERP 코드')).toHaveTextContent('—');
  });

  it('사용 여부를 값으로 낸다', () => {
    renderPane();
    expect(factValue(detailPane(), '사용 유무')).toHaveTextContent('사용');
  });

  it('미사용 거래처는 미사용으로 낸다', () => {
    renderPane({ partner: partnerFixtures[2]! });
    expect(factValue(detailPane(), '사용 유무')).toHaveTextContent('미사용');
  });

  it('거래처 번호를 화면에 내지 않는다', () => {
    renderPane();

    expect(within(detailPane()).getByText('SAMPLE-PTNR-A')).toBeInTheDocument();
    expect(screen.queryByText('9001')).not.toBeInTheDocument();
  });
});

describe('PartnerRolePane — 역할 체크칸', () => {
  it('어휘 다섯과 붙어 있는 어휘 밖 역할이 체크칸으로 선다', () => {
    renderPane();

    expect(within(rolePane()).getAllByRole('checkbox')).toHaveLength(6);
  });

  it('붙어 있는 역할이 체크돼 있고 나머지는 꺼져 있다', () => {
    renderPane();

    expect(roleCheckbox('고객사')).toBeChecked();
    expect(roleCheckbox('폐기 업체')).toBeChecked();
    expect(roleCheckbox(UNKNOWN_LABEL)).toBeChecked();
    expect(roleCheckbox('공급사')).not.toBeChecked();
    expect(roleCheckbox('기타')).not.toBeChecked();
  });

  it('어휘 다섯을 먼저, 어휘 밖 코드를 뒤에 세운다', () => {
    renderPane();

    expect(within(rolePane()).getAllByRole('checkbox')).toEqual([
      roleCheckbox('고객사'),
      roleCheckbox('공급사'),
      roleCheckbox('외주 제작사'),
      roleCheckbox('폐기 업체'),
      roleCheckbox('기타'),
      roleCheckbox(UNKNOWN_LABEL),
    ]);
  });

  it('어휘 안의 역할에 서버 이름을 쓰지 않는다', () => {
    renderPane();

    expect(within(rolePane()).queryByText('폐기처리')).not.toBeInTheDocument();
  });

  it('어휘 밖 역할에는 모르는 역할 표식이 이름과 떨어져 붙는다', () => {
    renderPane();

    expect(roleCheckbox(UNKNOWN_LABEL)).toBeInTheDocument();
  });

  it('어휘 안의 역할에는 모르는 역할 표식이 붙지 않는다', () => {
    renderPane();

    expect(within(rolePane()).getAllByText('이 화면이 모르는 역할')).toHaveLength(1);
  });

  it('어휘 밖 역할에 저장하면 해제된다는 안내가 보이고 그 칸에 이어져 있다', () => {
    renderPane();

    const note = within(rolePane()).getByText(/목록에 없는 역할은 저장할 때 빠집니다/);

    expect(roleCheckbox(UNKNOWN_LABEL).getAttribute('aria-describedby')).toBe(
      note.getAttribute('id'),
    );
    expect(roleCheckbox('고객사').getAttribute('aria-describedby')).toBeNull();
  });

  it('역할 구획에 제목이 서고 근거가 있는 역할 이름 옆에만 ⓘ 가 선다', () => {
    renderPane();

    const pane = within(rolePane());
    expect(pane.getByRole('heading', { name: '거래처 역할' })).toHaveClass('subsection-title');
    const texts = [
      '반품·클레임 입고 등록과 LOT 생산 이력 조회에서 고객사로 고를 수 있습니다.',
      'LOT 생산 이력 조회에서 공급사로 고를 수 있습니다.',
      '「폐기 및 기타출고」와 「제품 폐기 요청」에서 폐기 업체로 고를 수 있습니다.',
    ];
    const tips = pane.getAllByRole('button', { name: /고를 수 있습니다\.$/ });
    expect(tips.map((tip) => tip.getAttribute('aria-label'))).toEqual(texts);
    for (const text of texts) expect(pane.queryByText(text)).toBeNull();
    expect(
      roleCheckbox('고객사')
        .closest('label')
        ?.contains(tips[0] ?? null),
    ).toBe(false);
  });

  it('ⓘ 를 눌러도 체크가 바뀌지 않는다', async () => {
    const { props, user } = renderPane();

    await user.click(
      within(rolePane()).getByRole('button', {
        name: '반품·클레임 입고 등록과 LOT 생산 이력 조회에서 고객사로 고를 수 있습니다.',
      }),
    );

    expect(props.onToggleRole).not.toHaveBeenCalled();
  });

  it('어휘 밖 역할이 없으면 그 안내를 내지 않는다', () => {
    renderPane({ choices: toPartnerRoleChoices([], []) });

    expect(within(rolePane()).getAllByRole('checkbox')).toHaveLength(5);
    expect(within(rolePane()).queryByText(/저장에서 거절되기 때문입니다/)).not.toBeInTheDocument();
  });

  it('체크칸을 누르면 그 역할 코드가 올라간다', async () => {
    const { props, user } = renderPane();

    await user.click(roleCheckbox('공급사'));
    expect(props.onToggleRole).toHaveBeenCalledWith(PARTNER_ROLE_CODES.supplier);

    await user.click(roleCheckbox(UNKNOWN_LABEL));
    expect(props.onToggleRole).toHaveBeenCalledWith(UNKNOWN_CODE);
  });
});

describe('PartnerRolePane — 역할 구획의 세 갈래 (C19)', () => {
  it('붙은 역할이 하나도 없으면 없다고 밝힌다', () => {
    renderPane({ choices: toPartnerRoleChoices([], []), hasSavedRole: false });

    expect(within(rolePane()).getByText('지정된 역할이 없습니다')).toBeInTheDocument();
  });

  it('그 안내가 안내 영역으로 선다', () => {
    renderPane({ choices: toPartnerRoleChoices([], []), hasSavedRole: false });

    expect(within(rolePane()).getByRole('status')).toHaveTextContent('지정된 역할이 없습니다');
  });

  it('붙은 역할이 있으면 그 문구를 내지 않는다', () => {
    renderPane();

    expect(within(rolePane()).queryByText('지정된 역할이 없습니다')).not.toBeInTheDocument();
  });

  it('불러오는 중에는 체크칸 대신 진행 안내를 낸다', () => {
    renderPane({ choices: [], hasSavedRole: false, isRolesLoading: true });

    const pane = rolePane();

    expect(
      within(pane).getByRole('status', { name: '거래처 역할을 불러오는 중' }),
    ).toBeInTheDocument();
    expect(within(pane).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(pane).queryByText('지정된 역할이 없습니다')).not.toBeInTheDocument();
  });

  it('조회 실패 표시가 있으면 체크칸도 빈 상태도 내지 않는다', () => {
    renderPane({
      choices: [],
      hasSavedRole: false,
      rolesLoadError: <p>불러오지 못했습니다</p>,
    });

    const pane = rolePane();

    expect(within(pane).getByText('불러오지 못했습니다')).toBeInTheDocument();
    expect(within(pane).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(pane).queryByText('지정된 역할이 없습니다')).not.toBeInTheDocument();
    expect(within(pane).queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
  });
});

describe('PartnerRolePane — 저장과 취소', () => {
  it('고친 것이 없으면 저장이 비활성이고 사유가 보인다', () => {
    renderPane();

    const save = within(rolePane()).getByRole('button', { name: '저장' });

    expect(save).toBeDisabled();
    expect(within(rolePane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('고친 것이 있으면 저장과 취소를 누를 수 있다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(within(rolePane()).getByRole('button', { name: '저장' }));
    await user.click(within(rolePane()).getByRole('button', { name: '취소' }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('저장 중에는 체크칸과 저장·취소가 잠긴다', () => {
    renderPane({ isDirty: true, isLocked: true, isSaving: true });

    const pane = rolePane();

    for (const box of within(pane).getAllByRole('checkbox')) {
      expect(box).toBeDisabled();
    }
    expect(within(pane).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(pane).getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('남의 저장이 나가는 중이면 사유와 함께 잠기고 진행 표시를 돌지 않는다', () => {
    renderPane({ isDirty: true, isLocked: true, isSaving: false });

    const pane = rolePane();

    expect(within(pane).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(pane).getByRole('button', { name: '저장' })).toBeDisabled();
    for (const box of within(pane).getAllByRole('checkbox')) {
      expect(box).toBeDisabled();
    }
  });

  it('내 저장이 나가는 중이면 남의 저장 사유를 내지 않는다', () => {
    renderPane({ isDirty: true, isLocked: true, isSaving: true });

    const pane = rolePane();

    expect(
      within(pane).queryByText(/저장은 다른 거래처의 저장이 끝난 뒤에/),
    ).not.toBeInTheDocument();
    expect(within(pane).queryByText(/저장은 역할을 고친 뒤에/)).not.toBeInTheDocument();
  });

  it('저장 실패 배너를 받은 자리에 낸다', () => {
    renderPane({ banner: <p>저장하지 못했습니다</p> });

    expect(within(rolePane()).getByText('저장하지 못했습니다')).toBeInTheDocument();
  });
});

describe('PartnerRolePane — 화면이 역할 코드를 지어내지 않는다 (C35)', () => {
  it('역할 코드를 직접 칠 수 있는 칸이 없다', () => {
    renderPane();

    expect(roleCheckbox('고객사')).toBeInTheDocument();
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });

  it('역할을 개별로 더하거나 지우는 버튼이 없다', () => {
    renderPane({ isDirty: true });

    const names = within(rolePane())
      .getAllByRole('button')
      .filter((button) => !button.classList.contains('info-tip'))
      .map((button) => button.textContent);

    expect(names).toEqual(['취소', '저장']);
  });
});
