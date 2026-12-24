import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HeaderForm } from './header-form';
import type { AdjustHeaderDraft, SelectOption } from './types';

const t = messages.stockAdjust;

const FIRST_REASON_CODE = 'SYN-RSN-ALPHA';
const FIRST_REASON_LABEL = `${FIRST_REASON_CODE} · 합성 사유 가`;

const REASON_OPTIONS: SelectOption[] = [
  { value: FIRST_REASON_CODE, label: FIRST_REASON_LABEL },
  { value: 'SYN-RSN-OMEGA', label: 'SYN-RSN-OMEGA · 합성 사유 나' },
];

const VALUES: AdjustHeaderDraft = { reasonCode: '', sendToErp: true };

const renderForm = (
  overrides: Partial<AdjustHeaderDraft> = {},
  props: {
    reasonOptions?: SelectOption[];
    reasonNote?: string;
    fieldErrors?: Record<string, string>;
    isLocked?: boolean;
  } = {},
) => {
  const onChange = vi.fn();

  const view = render(
    <HeaderForm
      values={{ ...VALUES, ...overrides }}
      reasonOptions={props.reasonOptions ?? REASON_OPTIONS}
      reasonNote={props.reasonNote}
      fieldErrors={props.fieldErrors ?? {}}
      isLocked={props.isLocked ?? false}
      onChange={onChange}
    />,
  );

  return { ...view, onChange, user: userEvent.setup() };
};

describe('HeaderForm — 계약이 받는 두 값', () => {
  it('사유를 고르면 그 값이 올라간다', async () => {
    const { onChange, user } = renderForm();

    await user.click(screen.getByLabelText(t.fields.reasonCode));
    await user.click(screen.getByRole('option', { name: FIRST_REASON_LABEL }));

    expect(onChange).toHaveBeenCalledWith({ reasonCode: FIRST_REASON_CODE });
  });

  it.each(['SYN-RSN-ALPHA', 'COUNT_VARIANCE', '0', 'false', '합성'])(
    '임의 코드 %s도 같게 다뤄진다',
    async (code) => {
      const { onChange, user } = renderForm(
        {},
        { reasonOptions: [{ value: code, label: `${code} · 합성 사유` }] },
      );

      const field = screen.getByLabelText(t.fields.reasonCode);

      expect(field).toBeEnabled();

      await user.click(field);
      await user.click(screen.getByRole('option', { name: `${code} · 합성 사유` }));

      expect(onChange).toHaveBeenCalledWith({ reasonCode: code });
    },
  );
});
