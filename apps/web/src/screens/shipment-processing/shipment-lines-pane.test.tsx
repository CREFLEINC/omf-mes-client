import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  addAllocation,
  createLineAllocationDrafts,
  type LineAllocationDraft,
} from './line-allocation-draft';
import type { LotCandidateResult } from './lot-candidates';
import { ShipmentLinesPane } from './shipment-lines-pane';
import type { ShipmentRequestLineCandidate } from './types';

const sourceLine = (
  overrides: Partial<ShipmentRequestLineCandidate> = {},
): ShipmentRequestLineCandidate => ({
  shipmentRequestLineId: 701,
  lineNo: 1,
  itemId: 910001,
  requestedQty: 100,
  allocatedQty: 100,
  pickedQty: 100,
  shippedQty: 0,
  uomId: 920001,
  shippingInspectionRequired: false,
  pickedLots: [],
  ...overrides,
});

const lotResult = (items: LotCandidateResult['items'] = []): LotCandidateResult => ({
  items,
  isError: false,
  isLoading: false,
});

const baseProps = (lines: LineAllocationDraft[]) => ({
  lines,
  lotCandidates: {
    910001: lotResult([
      { lotId: 1001, lotNo: 'SYN-LOT-1001', held: false, expiryDate: null },
      { lotId: 1002, lotNo: 'SYN-LOT-1002', held: true, expiryDate: null },
    ]),
  },
  onAddAllocation: vi.fn(),
  onRemoveAllocation: vi.fn(),
  onSetAllocationLot: vi.fn(),
  onSetAllocationQty: vi.fn(),
  onSetShippedQty: vi.fn(),
});

describe('ShipmentLinesPane', () => {
  it('LOT 추가를 누르면 onAddAllocation을 부른다', async () => {
    const user = userEvent.setup();
    const props = baseProps(createLineAllocationDrafts([sourceLine()]));

    render(<ShipmentLinesPane {...props} />);

    await user.click(screen.getByRole('button', { name: 'LOT 추가' }));

    expect(props.onAddAllocation).toHaveBeenCalledWith(701);
  });

  it('삭제 버튼을 누르면 onRemoveAllocation을 부른다', async () => {
    const user = userEvent.setup();
    const line = addAllocation(createLineAllocationDrafts([sourceLine()])[0]!);
    const draftId = line.allocations[0]?.draftId ?? '';
    const props = baseProps([line]);

    render(<ShipmentLinesPane {...props} />);

    await user.click(screen.getByRole('button', { name: '이 LOT 배분 삭제' }));

    expect(props.onRemoveAllocation).toHaveBeenCalledWith(701, draftId);
  });

  it('출하수량 칸을 고치면 onSetShippedQty를 부른다', async () => {
    const user = userEvent.setup();
    const props = baseProps(createLineAllocationDrafts([sourceLine()]));

    render(<ShipmentLinesPane {...props} />);

    await user.type(screen.getByLabelText('출하수량'), '5');

    expect(props.onSetShippedQty).toHaveBeenCalled();
  });
});
