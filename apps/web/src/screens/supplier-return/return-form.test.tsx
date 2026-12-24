import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toCodeOptionSets, PLACEHOLDER_SUPPLIER_RETURN_CODES } from './code-options';
import { partnerFixtures } from './fixtures';
import { ReturnForm, type ReturnFormProps } from './return-form';
import { EMPTY_RETURN_DRAFT, type SelectOption } from './types';

const t = messages.supplierReturn;

const SUPPLIER_OPTIONS: SelectOption[] = partnerFixtures.map((partner) => ({
  value: String(partner.partnerId),
  label: `${partner.partnerCode} · ${partner.partnerName}`,
}));

const setIssuedTime = (value: string): void => {
  fireEvent.change(screen.getByLabelText(t.fields.issuedTime), { target: { value } });
};

const noop = (): void => {};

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

  it('공급사 목록이 실패하면 사유와 복구 수단을 함께 낸다', async () => {
    const user = userEvent.setup();
    const onRetrySupplierOptions = vi.fn();

    renderForm({ hasSupplierError: true, onRetrySupplierOptions });

    expect(screen.getByText(t.reasons.partnersFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetrySupplierOptions).toHaveBeenCalledTimes(1);
  });
});
