import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PLACEHOLDER_DISPOSAL_ISSUE_CODES, toCodeOptionSets } from './code-options';
import { DisposalForm, type DisposalFormProps } from './disposal-form';
import { EMPTY_DISPOSAL_DRAFT } from './types';
import { CODE_FIELD_NAMES } from './validation';

const t = messages.disposalIssue;

const FILLED_CODES = toCodeOptionSets({
  issueType: ['SAMPLE_GI_TYPE_A'],
  sourceDocumentType: ['INBOUND_RECEIPT'],
  reason: ['SAMPLE_GI_REASON_A'],
  receiptType: [],
  status: [],
  issueStatus: [],
});

const noop = (): void => {
};

const FILLED_PARTNERS = [{ value: '9251', label: 'SAMPLE-PARTNER-01 · 합성 폐기업체 가' }];

const filledPartners = (): Partial<DisposalFormProps> => ({
  disposalPartnerOptions: FILLED_PARTNERS,
  disposalPartnerCondition: 'ready',
});

const renderForm = (overrides: Partial<DisposalFormProps> = {}) =>
  render(
    <DisposalForm
      values={EMPTY_DISPOSAL_DRAFT}
      codeOptions={toCodeOptionSets(PLACEHOLDER_DISPOSAL_ISSUE_CODES)}
      disposalPartnerOptions={[]}
      disposalPartnerCondition="rolePending"
      fieldErrors={{}}
      isLocked={false}
      onChangeCode={noop}
      onChangeIssuedDate={noop}
      onChangeIssuedTime={noop}
      onChangeRemarks={noop}
      onToggleSelfDisposal={noop}
      onChangeDisposalPartner={noop}
      onChangeReason={noop}
      {...overrides}
    />,
  );

const codeBoxes = (): HTMLElement[] => [
  screen.getByLabelText(t.formFields.issueType),
  screen.getByLabelText(t.formFields.sourceDocumentType),
  screen.getByLabelText(t.formFields.reason),
];

describe('DisposalForm 자리표시', () => {
  it('값 목록이 비면 코드 셋이 잠기고 사유가 보인다', () => {
    renderForm();

    expect(screen.getByLabelText(t.formFields.issueType)).toBeDisabled();
    expect(screen.getByLabelText(t.formFields.reason)).toBeDisabled();

    const sourceDocumentType = screen.getByLabelText(t.formFields.sourceDocumentType);
    expect(sourceDocumentType).toBeEnabled();
    expect(sourceDocumentType).not.toHaveAccessibleDescription(messages.pendingCode.note);

    expect(screen.getAllByRole('combobox')).toHaveLength(4);
    expect(screen.getAllByText(messages.pendingCode.note).length).toBeGreaterThan(0);
  });

  it('값 목록이 채워지면 코드 칸이 열린다', () => {
    renderForm({ codeOptions: FILLED_CODES });

    for (const box of codeBoxes()) expect(box).toBeEnabled();
  });

  it.each(['폐기 계정', '도착지 유형'])('%s 칸이 없다', (label) => {
    renderForm({ codeOptions: FILLED_CODES });

    expect(screen.getByLabelText(t.formFields.issueType)).toBeInTheDocument();
    expect(screen.getByLabelText(t.formFields.sourceDocumentType)).toBeInTheDocument();
    expect(screen.getByLabelText(t.formFields.reason)).toBeInTheDocument();

    expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  });
});

describe('DisposalForm 도착지', () => {
  it('자체 폐기 체크와 폐기 거래처 선택칸이 있다', () => {
    renderForm();

    expect(screen.getByLabelText(t.formFields.selfDisposal)).not.toBeChecked();
    expect(screen.getByLabelText(t.formFields.disposalPartner)).toBeInTheDocument();
  });

  it('선택지가 없으면 잠기고 왜 잠겼는지가 이름에 이어진다', () => {
    renderForm();

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toBeDisabled();
    expect(partner).toHaveAccessibleDescription(expect.stringContaining(messages.pendingCode.note));
  });

  it('선택지가 차면 열리고 안내를 거둔다', () => {
    renderForm(filledPartners());

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toBeEnabled();
    expect(partner).not.toHaveAccessibleDescription(
      expect.stringContaining(messages.pendingCode.note),
    );
  });

  it('화면이 준 사정에서 안내와 자리표시가 함께 나온다', () => {
    renderForm({ disposalPartnerCondition: 'failed' });

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toHaveAccessibleDescription(expect.stringContaining(t.form.partnerFailedNote));
    expect(partner).toHaveTextContent(t.form.partnerFailedPlaceholder);
    expect(partner).not.toHaveTextContent(messages.pendingCode.placeholder);
    expect(partner).toBeDisabled();
  });

  it('0건이면 그 사실을 안내와 자리표시가 함께 말한다', () => {
    renderForm({ disposalPartnerCondition: 'empty' });

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toHaveTextContent(t.form.partnerEmptyPlaceholder);
    expect(partner).not.toHaveTextContent(messages.pendingCode.placeholder);
  });

  it('낡은 목록이 남아 있어도 실패면 잠근다', () => {
    renderForm({ disposalPartnerOptions: FILLED_PARTNERS, disposalPartnerCondition: 'failed' });

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toBeDisabled();
    expect(partner).toHaveAccessibleDescription(expect.stringContaining(t.form.partnerFailedNote));
  });

  it('오는 중이면 불러오는 중이라 말한다', () => {
    renderForm({ disposalPartnerCondition: 'loading' });

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toHaveTextContent(t.values.referenceLoading);
    expect(partner).not.toHaveTextContent(t.form.partnerEmptyPlaceholder);
  });

  it('선택지가 차 있어도 잘림 안내는 남는다', () => {
    renderForm({
      disposalPartnerOptions: FILLED_PARTNERS,
      disposalPartnerCondition: 'truncated',
    });

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toBeEnabled();
    expect(partner).toHaveAccessibleDescription(
      expect.stringContaining(t.form.partnerTruncatedNote),
    );
  });

  it('선택지가 차면 트리거의 자리표시 문구도 사라진다', () => {
    const { unmount } = renderForm();

    expect(screen.getByLabelText(t.formFields.disposalPartner)).toHaveTextContent(
      messages.pendingCode.placeholder,
    );
    unmount();

    renderForm(filledPartners());

    expect(screen.getByLabelText(t.formFields.disposalPartner)).not.toHaveTextContent(
      messages.pendingCode.placeholder,
    );
  });

  it('자체 폐기를 체크하면 선택지가 있어도 선택칸이 잠긴다', () => {
    renderForm({
      ...filledPartners(),
      values: { ...EMPTY_DISPOSAL_DRAFT, isSelfDisposal: true },
    });

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toBeDisabled();
    expect(partner).toHaveAccessibleDescription(expect.stringContaining(t.form.selfDisposalChosen));
  });

  it('체크를 누르면 그 사실을 알린다', async () => {
    const onToggleSelfDisposal = vi.fn();
    const user = userEvent.setup();

    renderForm({ onToggleSelfDisposal });
    await user.click(screen.getByLabelText(t.formFields.selfDisposal));

    expect(onToggleSelfDisposal).toHaveBeenLastCalledWith(true);
  });

  it('체크를 풀면 그 사실도 알린다', async () => {
    const onToggleSelfDisposal = vi.fn();
    const user = userEvent.setup();

    renderForm({ values: { ...EMPTY_DISPOSAL_DRAFT, isSelfDisposal: true }, onToggleSelfDisposal });
    await user.click(screen.getByLabelText(t.formFields.selfDisposal));

    expect(onToggleSelfDisposal).toHaveBeenLastCalledWith(false);
  });

  it('거래처 오류가 계약 필드 이름으로 그 칸에 붙는다', () => {
    renderForm({
      ...filledPartners(),
      fieldErrors: { destinationId: '폐기 역할이 없는 거래처입니다' },
    });

    expect(screen.getByLabelText(t.formFields.disposalPartner)).toHaveAccessibleDescription(
      expect.stringContaining('폐기 역할이 없는 거래처입니다'),
    );
  });

  it('도착지 칸 아래에 늘 떠 있는 안내가 없다', () => {
    renderForm();

    expect(screen.queryByText(/승인 뒤에는 이 화면에서 바꿀 수 없/)).not.toBeInTheDocument();
  });
});

describe('DisposalForm 상신 사유', () => {
  it('사유 칸에 예시가 붙고 칸 아래 보조 문구는 없다', () => {
    renderForm();

    const reason = screen.getByLabelText(t.formFields.submitReason);

    expect(reason).toHaveAttribute('placeholder', t.form.reasonPlaceholder);
    expect(screen.queryByText(/결재함 목록의 요약이 됩니다/)).not.toBeInTheDocument();
  });

  it('친 글자를 그대로 알린다', async () => {
    const onChangeReason = vi.fn();
    const user = userEvent.setup();

    renderForm({ onChangeReason });
    await user.type(screen.getByLabelText(t.formFields.submitReason), '가');

    expect(onChangeReason).toHaveBeenLastCalledWith('가');
  });

  it('사유 오류가 그 칸에 붙는다', () => {
    renderForm({ fieldErrors: { reason: t.errors.reasonRequired } });

    const reason = screen.getByLabelText(t.formFields.submitReason);

    expect(screen.getByText(t.errors.reasonRequired)).toBeInTheDocument();
    expect(reason).toHaveAccessibleDescription(expect.stringContaining(t.errors.reasonRequired));
  });

  it('폐기 사유 코드와 상신 사유가 서로 다른 칸이다', () => {
    renderForm({ codeOptions: FILLED_CODES });

    expect(screen.getByLabelText(t.formFields.reason)).not.toBe(
      screen.getByLabelText(t.formFields.submitReason),
    );
  });
});

describe('DisposalForm 출고 일시', () => {
  it('미리 채우는 값이 없다', () => {
    renderForm();

    expect(screen.getByLabelText(t.formFields.issuedTime)).toHaveValue('');
  });

  it('시각을 고치면 그 값을 알린다', () => {
    const onChangeIssuedTime = vi.fn();

    renderForm({ onChangeIssuedTime });
    fireEvent.change(screen.getByLabelText(t.formFields.issuedTime), {
      target: { value: '09:30' },
    });

    expect(onChangeIssuedTime).toHaveBeenCalledWith('09:30');
  });

  it('출고 일시 오류가 한 번만 서고 두 칸이 함께 가리킨다', () => {
    renderForm({ fieldErrors: { issuedAt: '출고 일시를 확인해 주세요' } });

    expect(screen.getAllByText('출고 일시를 확인해 주세요')).toHaveLength(1);
    expect(screen.getByLabelText(t.formFields.issuedDate)).toHaveAccessibleDescription(
      '출고 일시를 확인해 주세요',
    );
    expect(screen.getByLabelText(t.formFields.issuedTime)).toHaveAccessibleDescription(
      '출고 일시를 확인해 주세요',
    );
  });

  it('영업일이 파생임을 출고 일자 옆 ⓘ 로 밝힌다', () => {
    renderForm();

    expect(screen.getByRole('button', { name: t.form.businessDateDerived })).toBeInTheDocument();
    expect(screen.queryByText(t.form.businessDateDerived)).not.toBeInTheDocument();
  });
});

describe('DisposalForm 잠금', () => {
  it('전송 중에는 모든 칸이 잠긴다', () => {
    renderForm({
      ...filledPartners(),
      codeOptions: FILLED_CODES,
      isLocked: true,
    });

    for (const box of screen.getAllByRole('combobox')) expect(box).toBeDisabled();

    expect(screen.getByLabelText(t.formFields.issuedTime)).toBeDisabled();
    expect(screen.getByLabelText(t.formFields.remarks)).toBeDisabled();
    expect(screen.getByLabelText(t.formFields.selfDisposal)).toBeDisabled();
    expect(screen.getByLabelText(t.formFields.disposalPartner)).toBeDisabled();
    expect(screen.getByLabelText(t.formFields.submitReason)).toBeDisabled();
  });
});

describe('DisposalForm 없는 것', () => {
  it('ERP 송신 토글도 그 안내도 없다', () => {
    renderForm();

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText(/ERP 송신 여부/)).not.toBeInTheDocument();
  });

  it('코드 오류가 계약 필드 이름으로 그 칸에 붙는다', () => {
    renderForm({
      codeOptions: FILLED_CODES,
      fieldErrors: { [CODE_FIELD_NAMES.issueType]: '쓸 수 없는 코드입니다' },
    });

    expect(screen.getByLabelText(t.formFields.issueType)).toHaveAccessibleDescription(
      '쓸 수 없는 코드입니다',
    );
  });
});
