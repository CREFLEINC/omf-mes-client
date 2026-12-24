import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EMPTY_DECISION_FORM } from './decision-form';
import { DecisionFormPane, type DecisionFormPaneProps } from './decision-form-pane';
import type { DispositionLookup } from './lookups';

const t = messages.dispositionDecision;
const CODE = 'REWORK';

const lookup = (): DispositionLookup => ({
  entries: [{ value: '7001', label: 'EA', isActive: true }],
  truncated: false,
  isError: false,
  isLoading: false,
});

const baseProps = (): DecisionFormPaneProps => ({
  value: EMPTY_DECISION_FORM,
  errors: {},
  lockReason: undefined,
  isUncertain: false,
  onCheckOutcome: vi.fn(),
  dispositionOptions: [{ value: CODE, label: CODE }],
  uomId: 7001,
  uoms: lookup(),
  writeError: null,
  isSaving: false,
  canCancel: false,
  onChange: vi.fn(),
  onSave: vi.fn(),
  onCancel: vi.fn(),
  onReload: vi.fn(),
});

const renderPane = (overrides: Partial<DecisionFormPaneProps> = {}) => {
  const props = { ...baseProps(), ...overrides };
  return { ...render(<DecisionFormPane {...props} />), props, user: userEvent.setup() };
};

describe('DecisionFormPane', () => {
  it('고른 유형을 한 번 더 누르면 선택을 푼다(#352) — 안 고른 유형은 그대로 고른다', async () => {
    const options = [
      { value: 'SCRAP', label: '폐기' },
      { value: 'SORT', label: '선별' },
    ];
    const { props, user } = renderPane({
      dispositionOptions: options,
      value: { ...EMPTY_DECISION_FORM, dispositionTypeCode: 'SCRAP' },
    });
    const onChange = vi.mocked(props.onChange);

    await user.click(screen.getByRole('radio', { name: '폐기' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ dispositionTypeCode: '' }));

    onChange.mockClear();
    await user.click(screen.getByText('선별'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ dispositionTypeCode: 'SORT' }),
    );
  });

  it('처분을 고르면 값만 바꿔 알린다', async () => {
    const { props, user } = renderPane();

    await user.click(screen.getByRole('radio', { name: CODE }));

    expect(props.onChange).toHaveBeenCalledWith({
      ...EMPTY_DECISION_FORM,
      dispositionTypeCode: CODE,
    });
  });

  it('⭐ 적용 여부를 모르는 저장에는 빠져나갈 길을 함께 낸다', async () => {
    const { props, user } = renderPane({
      lockReason: t.form.uncertainReason,
      isUncertain: true,
    });

    await user.click(screen.getByRole('button', { name: t.form.checkOutcome }));

    expect(props.onCheckOutcome).toHaveBeenCalledOnce();
  });
});
