import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { OpenForm, type OpenFormProps } from './open-form';
import { EMPTY_OPEN_DRAFT } from './open-request';
import { OPEN_FIELD_NAMES } from './validation';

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
  it('칸이 넷이다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.countType)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.warehouse)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.plannedDate)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: t.fields.blindCount })).toBeInTheDocument();
  });

  it('실사 유형 선택지가 비어 있으면 자리표시가 붙는다', () => {
    renderForm();

    expect(screen.getByText(messages.pendingCode.placeholder)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.warehouse)).toBeInTheDocument();
  });

  it('선택지가 차면 고를 수 있다', async () => {
    const { user, onChangeCountType } = renderForm({
      countTypeOptions: [{ value: SAMPLE_COUNT_TYPE, label: SAMPLE_COUNT_TYPE }],
    });

    await user.click(screen.getByLabelText(t.fields.countType));
    await user.click(screen.getByRole('option', { name: SAMPLE_COUNT_TYPE }));

    expect(onChangeCountType).toHaveBeenCalledWith(SAMPLE_COUNT_TYPE);
  });

  it('폼에 안내문을 두지 않는다', () => {
    const { container } = renderForm();

    expect(container.querySelector('.field-note')).toBeNull();
  });

  it('필수 칸 셋에 빨간 필수 표시를 붙이고, 접근 이름은 그대로다', () => {
    const { container } = renderForm();

    expect(screen.getByLabelText(t.fields.countType)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.warehouse)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.plannedDate)).toBeInTheDocument();
    expect(container.textContent ?? '').toContain('*');
  });

  it('초안의 값이 그대로 보인다', () => {
    renderForm({
      countTypeOptions: [{ value: SAMPLE_COUNT_TYPE, label: SAMPLE_COUNT_TYPE }],
      draft: {
        countType: SAMPLE_COUNT_TYPE,
        warehouse: '9101',
        plannedDate: '2026-08-06',
        blindCount: true,
      },
    });

    expect(screen.getByLabelText(t.fields.countType)).toHaveTextContent(SAMPLE_COUNT_TYPE);
    expect(screen.getByLabelText(t.fields.warehouse)).toHaveTextContent(WAREHOUSE_LABEL);
    expect(screen.getByLabelText(t.fields.plannedDate)).toHaveTextContent('2026-08-06');
    expect(screen.getByRole('checkbox', { name: t.fields.blindCount })).toBeChecked();
  });

  it('계획일과 블라인드를 고치면 그대로 알린다', async () => {
    const { user, onChangePlannedDate, onChangeBlindCount } = renderForm();

    await pickDate(user, screen.getByLabelText(t.fields.plannedDate), '2026-08-06');
    await user.click(screen.getByRole('checkbox', { name: t.fields.blindCount }));

    expect(onChangePlannedDate).toHaveBeenLastCalledWith('2026-08-06');
    expect(onChangeBlindCount).toHaveBeenCalledWith(true);
  });
});

describe('OpenForm — 오류와 잠금', () => {
  it('인라인 오류가 그 칸에 붙는다', () => {
    renderForm({
      fieldErrors: {
        [OPEN_FIELD_NAMES.plannedDate]: t.errors.plannedDateInvalid,
        [OPEN_FIELD_NAMES.countType]: t.errors.codeTooLong(50),
      },
    });

    expect(screen.getByText(t.errors.plannedDateInvalid)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.plannedDate)).toBeInvalid();
    expect(screen.getByText(t.errors.codeTooLong(50))).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.countType)).toBeInvalid();
  });

  it('오류가 없으면 오류 문구를 내지 않는다', () => {
    renderForm();

    expect(screen.queryByText(t.errors.plannedDateInvalid)).not.toBeInTheDocument();
  });

  it('실사 유형 오류가 칸에 이어진다', () => {
    renderForm({ fieldErrors: { [OPEN_FIELD_NAMES.countType]: t.errors.codeTooLong(50) } });

    const countType = screen.getByLabelText(t.fields.countType);
    const describedBy = countType.getAttribute('aria-describedby') ?? '';

    expect(screen.getByText(t.errors.codeTooLong(50))).toBeInTheDocument();
    expect(describedBy.split(' ')).toHaveLength(1);
  });

  it('전송 중에는 네 칸이 다 잠긴다', () => {
    renderForm({ isLocked: true });

    expect(screen.getByLabelText(t.fields.countType)).toBeDisabled();
    expect(screen.getByLabelText(t.fields.warehouse)).toBeDisabled();
    expect(screen.getByLabelText(t.fields.plannedDate)).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: t.fields.blindCount })).toBeDisabled();
  });

  it('전송 중이 아니면 네 칸이 다 열려 있다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.countType)).not.toBeDisabled();
    expect(screen.getByLabelText(t.fields.warehouse)).not.toBeDisabled();
    expect(screen.getByLabelText(t.fields.plannedDate)).not.toBeDisabled();
    expect(screen.getByRole('checkbox', { name: t.fields.blindCount })).not.toBeDisabled();
  });
});

describe('OpenForm — 현황 관리 배치(isBlindFirst · omf-all-around#405)', () => {
  it('첫 줄은 실사 유형 · 블라인드 실사, 다음 줄은 창고 · 계획일 차례다', () => {
    renderForm({ isBlindFirst: true });

    const grid = document.querySelector('.form-grid')!;
    const cells = [...grid.children].map((cell) => cell.textContent ?? '');
    expect(cells[0]).toContain(t.fields.countType);
    expect(cells[1]).toContain(t.fields.blindCount);
    expect(cells[2]).toContain(t.fields.warehouse);
    expect(cells[3]).toContain(t.fields.plannedDate);
  });
});
