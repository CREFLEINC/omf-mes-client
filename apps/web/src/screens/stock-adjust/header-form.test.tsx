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
  it('조정 사유 한 칸만 서고 ERP 송신 스위치는 없다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.reasonCode)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText('ERP 송신')).not.toBeInTheDocument();
  });

  it('조정 사유가 필수로 표시된다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.reasonCode)).toHaveAttribute('aria-required', 'true');
  });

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

describe('HeaderForm — 선택지가 0건일 때', () => {
  it('선택지가 0건이어도 칸은 서고 잠기지 않는다', async () => {
    const { user } = renderForm({}, { reasonOptions: [] });

    const field = screen.getByLabelText(t.fields.reasonCode);

    expect(field).toBeInTheDocument();
    expect(field).toBeEnabled();

    await user.click(field);

    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('값이 오면 그 선택지가 그대로 선다', async () => {
    const { user } = renderForm();

    await user.click(screen.getByLabelText(t.fields.reasonCode));

    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('선택지의 한계는 보조 문구로 밝힌다', () => {
    renderForm({}, { reasonOptions: [], reasonNote: t.lookups.failed });

    expect(screen.getByText(t.lookups.failed)).toBeVisible();
  });
});

describe('HeaderForm — 서버 오류와 잠금', () => {
  it('사유 칸의 서버 오류가 그 칸에 붙는다', () => {
    renderForm({}, { fieldErrors: { reasonCode: '합성 서버 오류' } });

    expect(screen.getByText('합성 서버 오류')).toBeVisible();
    expect(screen.getByLabelText(t.fields.reasonCode)).toHaveAttribute('aria-invalid', 'true');
  });

  it('잠기면 조정 사유 칸이 잠긴다', () => {
    renderForm({}, { isLocked: true });

    expect(screen.getByLabelText(t.fields.reasonCode)).toBeDisabled();
  });

  it('잠기지 않았으면 조정 사유 칸이 열려 있다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.reasonCode)).toBeEnabled();
  });

  it('잠긴 사유를 폼 안에 적지 않는다', () => {
    renderForm({}, { isLocked: true });

    expect(screen.getByLabelText(t.fields.reasonCode)).toBeDisabled();
    expect(screen.queryByText(t.actionReasons.saving)).not.toBeInTheDocument();
    expect(screen.queryByText(t.actionReasons.alreadyRegistered)).not.toBeInTheDocument();
  });
});

describe('HeaderForm — 여기 없는 것', () => {
  it('자유 텍스트 입력칸이 없다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.reasonCode)).toBeInTheDocument();
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('전표번호·상태 칸이 없다', () => {
    renderForm();

    expect(screen.getByLabelText(t.fields.reasonCode)).toBeInTheDocument();
    expect(screen.queryByText(t.result.inventoryAdjustmentNo)).not.toBeInTheDocument();
    expect(screen.queryByText(t.result.statusCode)).not.toBeInTheDocument();
  });
});
