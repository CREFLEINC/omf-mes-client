import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { OpenForm, type OpenFormProps } from './open-form';
import { EMPTY_OPEN_DRAFT } from './open-request';

const t = messages.stocktaking;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 창고 가';
const SAMPLE_COUNT_TYPE = 'SAMPLE_COUNT_TYPE_A';

const baseProps = (overrides: Partial<OpenFormProps> = {}): OpenFormProps => ({
  draft: EMPTY_OPEN_DRAFT,
  warehouseOptions: [{ value: '9101', label: WAREHOUSE_LABEL }],
  countTypeOptions: [],
  fieldErrors: {},
  isLocked: false,
  onChangeCountType: vi.fn<(value: string) => void>(),
  onChangeWarehouse: vi.fn<(value: string) => void>(),
  onChangePlannedDate: vi.fn<(value: string) => void>(),
  onChangeBlindCount: vi.fn<(checked: boolean) => void>(),
  ...overrides,
});

const renderForm = (overrides: Partial<OpenFormProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<OpenForm {...props} />);

  return { ...result, ...props, user: userEvent.setup() };
};

describe('OpenForm — 개시 입력 칸', () => {
  it('선택지가 차면 고를 수 있다', async () => {
    const { user, onChangeCountType } = renderForm({
      countTypeOptions: [{ value: SAMPLE_COUNT_TYPE, label: SAMPLE_COUNT_TYPE }],
    });

    await user.click(screen.getByLabelText(t.fields.countType));
    await user.click(screen.getByRole('option', { name: SAMPLE_COUNT_TYPE }));

    expect(onChangeCountType).toHaveBeenCalledWith(SAMPLE_COUNT_TYPE);
  });

  it('계획일과 블라인드를 고치면 그대로 알린다', async () => {
    const { user, onChangePlannedDate, onChangeBlindCount } = renderForm();

    await pickDate(user, screen.getByLabelText(t.fields.plannedDate), '2026-08-06');
    await user.click(screen.getByRole('checkbox', { name: t.fields.blindCount }));

    expect(onChangePlannedDate).toHaveBeenLastCalledWith('2026-08-06');
    expect(onChangeBlindCount).toHaveBeenCalledWith(true);
  });
});
