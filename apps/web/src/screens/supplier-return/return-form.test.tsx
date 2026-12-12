import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toCodeOptionSets, PLACEHOLDER_SUPPLIER_RETURN_CODES } from './code-options';
import { INTERNAL_IDS, PARTNER_LABEL, partnerFixtures } from './fixtures';
import { ReturnForm, type ReturnFormProps } from './return-form';
import { EMPTY_RETURN_DRAFT, type SelectOption } from './types';
import { CODE_FIELD_NAMES } from './validation';

const t = messages.supplierReturn;

const SUPPLIER_OPTIONS: SelectOption[] = partnerFixtures.map((partner) => ({
  value: String(partner.partnerId),
  label: `${partner.partnerCode} · ${partner.partnerName}`,
}));

const FILLED_CODES = toCodeOptionSets({
  issueType: ['SAMPLE_ISSUE_TYPE_A'],
  sourceDocumentType: ['SAMPLE_SOURCE_TYPE_A'],
  destinationType: ['SAMPLE_DESTINATION_TYPE_A'],
  reason: ['SAMPLE_REASON_A'],
  receiptType: [],
  status: [],
});

const issuedDateTrigger = (): HTMLElement => screen.getByLabelText(t.fields.issuedDate);

const setIssuedTime = (value: string): void => {
  fireEvent.change(screen.getByLabelText(t.fields.issuedTime), { target: { value } });
};

const noop = (): void => {
};

const renderForm = (overrides: Partial<ReturnFormProps> = {}) =>
  render(
    <ReturnForm
      values={EMPTY_RETURN_DRAFT}
      supplierOptions={SUPPLIER_OPTIONS}
      hasSupplierError={false}
      codeOptions={toCodeOptionSets(PLACEHOLDER_SUPPLIER_RETURN_CODES)}
      fieldErrors={{}}
      isLocked={false}
      onChangeSupplier={noop}
      onChangeCode={noop}
      onChangeIssuedDate={noop}
      onChangeIssuedTime={noop}
      onChangeReplacementExpected={noop}
      onChangeSendToErp={noop}
      onChangeRemarks={noop}
      onRetrySupplierOptions={noop}
      {...overrides}
    />,
  );

describe('ReturnForm — 반품 정보 구획', () => {
  it('여덟 칸의 라벨이 보인다', () => {
    renderForm();

    for (const label of [
      t.fields.supplier,
      t.fields.issueType,
      t.fields.sourceDocumentType,
      t.fields.destinationType,
      t.fields.reason,
      t.fields.issuedDate,
      t.fields.issuedTime,
      t.fields.remarks,
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    expect(screen.getByLabelText(t.fields.replacementExpected)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.sendToErp)).toBeInTheDocument();
  });

  it('선택칸이 다섯이다 — 공급사와 코드 넷', () => {
    renderForm();

    expect(screen.getAllByRole('combobox')).toHaveLength(5);
  });

  it('공급사를 이름으로 고르고 내부 번호를 내지 않는다', () => {
    const { container } = renderForm({
      values: { ...EMPTY_RETURN_DRAFT, supplier: '9901' },
    });

    expect(container.textContent ?? '').toContain(PARTNER_LABEL);

    for (const id of INTERNAL_IDS) {
      expect(container.textContent ?? '').not.toContain(id);
    }
  });

  it('코드 선택지가 비어 있으면 자리표시와 사유가 붙는다', () => {
    renderForm();

    expect(screen.getAllByText(messages.pendingCode.note)).toHaveLength(2);
    expect(screen.getAllByText(messages.pendingCode.placeholder).length).toBeGreaterThan(0);
  });

  it('코드 선택지가 차면 자리표시와 사유가 사라진다', () => {
    renderForm({ codeOptions: FILLED_CODES });

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
    expect(screen.queryByText(messages.pendingCode.placeholder)).not.toBeInTheDocument();
  });

  it('전송 중에는 모든 입력칸이 잠긴다', () => {
    renderForm({ isLocked: true, codeOptions: FILLED_CODES });

    for (const control of screen.getAllByRole('combobox')) {
      expect(control).toBeDisabled();
    }

    expect(screen.getByLabelText(t.fields.issuedTime)).toBeDisabled();
    expect(screen.getByLabelText(t.fields.remarks)).toBeDisabled();
    expect(screen.getByLabelText(t.fields.replacementExpected)).toBeDisabled();
    expect(screen.getByLabelText(t.fields.sendToErp)).toBeDisabled();
    expect(issuedDateTrigger()).toBeDisabled();
  });

  it('전송 중이 아니면 입력칸이 열려 있다', () => {
    renderForm({ codeOptions: FILLED_CODES });

    for (const control of screen.getAllByRole('combobox')) {
      expect(control).not.toBeDisabled();
    }

    expect(screen.getByLabelText(t.fields.issuedTime)).not.toBeDisabled();
  });

  it('코드 칸의 오류가 그 칸에 붙는다', () => {
    renderForm({
      codeOptions: FILLED_CODES,
      fieldErrors: { [CODE_FIELD_NAMES.reason]: '서버가 준 사유 오류' },
    });

    expect(screen.getByText('서버가 준 사유 오류')).toBeInTheDocument();
  });

  it('공급사 오류가 그 칸에 붙는다', () => {
    renderForm({ fieldErrors: { destinationId: '서버가 준 공급사 오류' } });

    expect(screen.getByText('서버가 준 공급사 오류')).toBeInTheDocument();
  });

  it('출고 일시 오류가 한 번만 그려지고 두 칸이 함께 그것을 가리킨다', () => {
    renderForm({ fieldErrors: { issuedAt: '서버가 준 일시 오류' } });

    const errors = screen.getAllByText('서버가 준 일시 오류');

    expect(errors).toHaveLength(1);

    const errorId = errors[0]?.getAttribute('id') ?? '';

    expect(errorId).not.toBe('');
    expect(screen.getByLabelText(t.fields.issuedTime)).toHaveAttribute('aria-describedby', errorId);
    expect(issuedDateTrigger()).toHaveAttribute('aria-describedby', errorId);
  });

  it('비고 오류가 그 칸에 붙는다', () => {
    renderForm({ fieldErrors: { remarks: '서버가 준 비고 오류' } });

    expect(screen.getByText('서버가 준 비고 오류')).toBeInTheDocument();
  });

  it('ERP 송신이 켜진 채로 시작하고 대체입고 예정은 꺼져 있다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.sendToErp)).toBeChecked();
    expect(screen.getByLabelText(t.fields.replacementExpected)).not.toBeChecked();
  });

  it('토글을 누르면 그 값을 알린다', async () => {
    const user = userEvent.setup();
    const onChangeSendToErp = vi.fn();
    const onChangeReplacementExpected = vi.fn();

    renderForm({ onChangeSendToErp, onChangeReplacementExpected });

    await user.click(screen.getByLabelText(t.fields.sendToErp));
    await user.click(screen.getByLabelText(t.fields.replacementExpected));

    expect(onChangeSendToErp).toHaveBeenCalledWith(false);
    expect(onChangeReplacementExpected).toHaveBeenCalledWith(true);
  });

  it('시각과 비고에 친 글자를 그대로 알린다', async () => {
    const user = userEvent.setup();
    const onChangeIssuedTime = vi.fn();
    const onChangeRemarks = vi.fn();

    renderForm({ onChangeIssuedTime, onChangeRemarks });

    setIssuedTime('09:12');
    await user.type(screen.getByLabelText(t.fields.remarks), '가');

    expect(onChangeIssuedTime).toHaveBeenCalledWith('09:12');
    expect(onChangeRemarks).toHaveBeenCalledWith('가');
  });

  it('영업일이 파생값이라는 사실과 대체입고 예정의 뜻을 ⓘ 로 밝힌다', () => {
    renderForm();

    expect(screen.getByRole('button', { name: t.notes.businessDateDerived })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.notes.replacementExpectedNote }),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.notes.businessDateDerived)).not.toBeInTheDocument();
    expect(screen.queryByText(t.notes.replacementExpectedNote)).not.toBeInTheDocument();
  });

  it('ERP 송신 토글 아래 설명문을 두지 않는다', () => {
    renderForm();

    expect(screen.queryByText(/ERP 송신 설정은/)).not.toBeInTheDocument();
  });

  it('공급사 목록이 잘렸다는 안내를 그대로 낸다', () => {
    renderForm({ supplierNote: t.reasons.partnersTruncated });

    expect(screen.getByText(t.reasons.partnersTruncated)).toBeInTheDocument();
  });

  it('잘리지 않았으면 그 안내가 없다', () => {
    renderForm();

    expect(screen.queryByText(t.reasons.partnersTruncated)).not.toBeInTheDocument();
  });

  it('공급사 목록이 실패하면 사유와 복구 수단을 함께 낸다', async () => {
    const user = userEvent.setup();
    const onRetrySupplierOptions = vi.fn();

    renderForm({ hasSupplierError: true, onRetrySupplierOptions });

    expect(screen.getByText(t.reasons.partnersFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetrySupplierOptions).toHaveBeenCalledTimes(1);
  });

  it('실패하지 않았으면 복구 수단을 내지 않는다', () => {
    renderForm();

    expect(screen.queryByText(t.reasons.partnersFailed)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});

describe('ReturnForm — 보조 문구와 오류가 함께 있을 때', () => {
  const supplierBox = (): HTMLElement => screen.getByRole('combobox', { name: t.fields.supplier });

  it('둘 다 접근 이름에 이어진다', () => {
    renderForm({
      supplierNote: t.reasons.partnersTruncated,
      fieldErrors: { destinationId: '합성 공급사 오류' },
    });

    expect(screen.getByText(t.reasons.partnersTruncated)).toBeInTheDocument();
    expect(screen.getByText('합성 공급사 오류')).toBeInTheDocument();

    expect(supplierBox()).toHaveAccessibleDescription(
      expect.stringContaining(t.reasons.partnersTruncated),
    );
    expect(supplierBox()).toHaveAccessibleDescription(expect.stringContaining('합성 공급사 오류'));
  });

  it('하나만 있으면 그것만 이어진다', () => {
    renderForm({ supplierNote: t.reasons.partnersTruncated });

    expect(supplierBox()).toHaveAccessibleDescription(t.reasons.partnersTruncated);
  });
});
