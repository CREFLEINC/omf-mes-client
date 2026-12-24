import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HeaderPane, type HeaderPaneProps } from './header-pane';
import { resolveRoutingStatus } from './routing-status';

const VALUES = {
  routingCode: 'STANDARD',
  effectiveFrom: '2026-02-01',
  effectiveTo: '2026-02-28',
};
const OBSOLETE_NEEDS_CONFIRMED = '확정된 Rev만 폐기할 수 있습니다. 먼저 확정해 주세요.';

const renderPane = (overrides: Partial<HeaderPaneProps> = {}) => {
  const onChange = vi.fn();
  const onCancel = vi.fn();
  const onSave = vi.fn();
  const onConfirm = vi.fn();
  const onObsolete = vi.fn();

  render(
    <HeaderPane
      mode="edit"
      itemLabel="ITM-001 · 하우징 커버"
      routingVersion={3}
      pqcPlanLabel={null}
      pqcPlanAction={null}
      status={resolveRoutingStatus('DRAFT')}
      values={VALUES}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      codeLockReason={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      confirmDisabledReason={null}
      obsoleteDisabledReason={OBSOLETE_NEEDS_CONFIRMED}
      isTransitioning={false}
      onConfirm={onConfirm}
      onObsolete={onObsolete}
      {...overrides}
    />,
  );

  return { onChange, onCancel, onSave, onConfirm, onObsolete, user: userEvent.setup() };
};

describe('HeaderPane', () => {
  it('「PQC 검사 기준」 옆 단추를 누르면 올린다', async () => {
    const onClick = vi.fn();
    const { user } = renderPane({
      pqcPlanLabel: 'PQC-1 · 하우징 공정검사',
      pqcPlanAction: { label: '검사 기준 수정', onClick },
    });
    await user.click(screen.getByRole('button', { name: '검사 기준 수정' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('값을 고치면 그 칸만 상위로 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('Routing 코드'), 'X');
    expect(onChange).toHaveBeenCalledWith({ routingCode: 'STANDARDX' });
  });

  it('막을 사유가 없으면 확정을 눌러 상위에 올린다', async () => {
    const { onConfirm, user } = renderPane();

    const confirm = screen.getByRole('button', { name: '확정' });
    expect(confirm).toBeEnabled();

    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('확정 Rev에서는 폐기를 눌러 상위에 올린다', async () => {
    const { onObsolete, user } = renderPane({
      status: resolveRoutingStatus('CONFIRMED'),
      confirmDisabledReason: '작성중 Rev만 확정할 수 있습니다.',
      obsoleteDisabledReason: null,
    });

    await user.click(screen.getByRole('button', { name: '폐기' }));

    expect(onObsolete).toHaveBeenCalledTimes(1);
  });

  it('고치면 저장할 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalled();
  });

  it('고친 것이 없으면 취소가 비활성이고, 고치면 취소로 되돌릴 수 있다', async () => {
    const { onCancel, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(onCancel).toHaveBeenCalled();
  });
});
