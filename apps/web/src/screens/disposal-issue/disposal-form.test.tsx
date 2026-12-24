import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PLACEHOLDER_DISPOSAL_ISSUE_CODES, toCodeOptionSets } from './code-options';
import { DisposalForm, type DisposalFormProps } from './disposal-form';
import { EMPTY_DISPOSAL_DRAFT } from './types';

const t = messages.disposalIssue;

const noop = (): void => {};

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

describe('DisposalForm 출고 일시', () => {
  it('시각을 고치면 그 값을 알린다', () => {
    const onChangeIssuedTime = vi.fn();

    renderForm({ onChangeIssuedTime });
    fireEvent.change(screen.getByLabelText(t.formFields.issuedTime), {
      target: { value: '09:30' },
    });

    expect(onChangeIssuedTime).toHaveBeenCalledWith('09:30');
  });
});
