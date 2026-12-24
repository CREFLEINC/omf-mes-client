import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';

import { inspectionPlanFixtures } from './fixtures';
import { planToFormValues } from './plan-mappers';
import { PlanPane } from './plan-pane';
import type { PlanFormValues } from './types';

const ITEM_OPTIONS = [
  { value: '5001', label: 'SYN-ITEM-01 · 합성 품목 A' },
  { value: '5002', label: 'SYN-ITEM-02 · 합성 품목 B' },
];
const ROUTING_REVISIONS = [
  { routingId: '7003', routingCode: 'SYN-ROUTE-01', routingVersion: 3, statusCode: 'DRAFT' },
];

const renderPane = (overrides: Partial<Parameters<typeof PlanPane>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<PlanFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();

  const { unmount } = renderWithProviders(
    <PlanPane
      mode="edit"
      plan={inspectionPlanFixtures[0]!}
      values={planToFormValues(inspectionPlanFixtures[0]!)}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      optionsNotice={null}
      itemOptions={ITEM_OPTIONS}
      routingRevisions={ROUTING_REVISIONS}
      routingDisabledReason={null}
      codeLockReason={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, unmount, user: userEvent.setup() };
};

describe('PlanPane — 편집', () => {
  it('기준명을 고치면 그 값만 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('기준명'), 'X');

    expect(onChange).toHaveBeenCalledWith({ inspectionPlanName: '합성 검사기준 AX' });
  });

  it('고친 것이 있으면 저장을 누를 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalled();
  });
});

describe('PlanPane — 기본 생략(omf-all-around#212)', () => {
  const t = messages.inspectionStandard;

  it('PQC 기준이면 저장된 값(옛 생략 허용)으로 켜져 있고, 누르면 그 값을 바꾼다', async () => {
    const pqc = inspectionPlanFixtures[1]!;
    const { onChange, user } = renderPane({ plan: pqc, values: planToFormValues(pqc) });

    const box = screen.getByRole('checkbox', { name: t.fields.defaultSkip });
    expect(box).toBeChecked();
    await user.click(box);
    expect(onChange).toHaveBeenCalledWith({ defaultSkip: false });
  });
});
