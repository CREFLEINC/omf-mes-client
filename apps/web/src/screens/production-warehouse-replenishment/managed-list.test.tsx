import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ReplenishmentItem } from './api-types';
import { ManagedList } from './managed-list';

const t = messages.productionWarehouseReplenishment;

const row = (over: Partial<ReplenishmentItem>): ReplenishmentItem => ({
  replenishmentItemId: 1,
  productionWarehouseId: 10,
  productionWarehouseCode: 'PW',
  productionWarehouseName: 'SAMPLE-PW',
  itemId: 100,
  itemCode: 'SAMPLE-ITEM-01',
  itemName: '합성 품목 가',
  sourceWarehouseId: 20,
  sourceWarehouseCode: 'MW',
  sourceWarehouseName: 'SAMPLE-MW',
  reorderPointQty: 50,
  targetQty: 200,
  uomCode: 'EA',
  availableQty: 30,
  plannedQty: 0,
  usableQty: 30,
  inProgressQty: 0,
  belowPoint: true,
  versionNo: 1,
  ...over,
});

describe('ManagedList', () => {
  it('관리 품목을 보이고, 품목코드를 누르면 그 줄로 요청에 더한다', async () => {
    const onToggle = vi.fn();
    const item = row({});
    render(<ManagedList rows={[item]} isPending={false} picked={[]} onToggle={onToggle} />);

    expect(screen.getByRole('table', { name: t.items.listLabel })).toBeInTheDocument();
    expect(screen.getByText(t.items.below)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: t.request.pickLabel('SAMPLE-ITEM-01') }),
    );
    expect(onToggle).toHaveBeenCalledWith(item);
  });

  it('요청 줄에 든 품목은 고른 줄로 보이고 누르면 뺀다는 이름을 갖는다', () => {
    render(<ManagedList rows={[row({})]} isPending={false} picked={['100']} onToggle={vi.fn()} />);

    expect(
      screen.getByRole('button', { name: t.request.unpickLabel('SAMPLE-ITEM-01') }),
    ).toHaveAttribute('aria-current', 'true');
  });

  it('관리 품목이 없으면 [품목 추가]로 넣으라고 말한다', () => {
    render(<ManagedList rows={[]} isPending={false} picked={[]} onToggle={vi.fn()} />);

    expect(screen.getByText(t.request.noManaged)).toBeInTheDocument();
  });
});
