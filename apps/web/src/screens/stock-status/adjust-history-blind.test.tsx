import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { AdjustmentDetail } from './adjust-history-pane';
import type { ApprovalState } from './adjust-queries';

const t = messages.stockStatus;
const approved = {
  kind: 'ready',
  detail: { request: { approvalRequestNo: 'AP-SYN-1', statusCode: 'APPROVED' }, steps: [] },
} as unknown as ApprovalState;

const renderDetail = (hideQuantities: boolean) =>
  renderWithProviders(
    <AdjustmentDetail
      adjustment={{
        inventoryAdjustmentId: 1,
        inventoryAdjustmentNo: 'IA-SYN-1',
        inventoryCountId: 77,
        reasonCode: 'COUNT_VARIANCE',
        statusCode: 'REGISTERED',
        approvalRequestId: 601,
        adjustedAt: null,
        erpMessageQueued: false,
      }}
      lines={[
        {
          inventoryAdjustmentLineId: 11,
          inventoryAdjustmentId: 1,
          lineNo: 1,
          locationId: 9201,
          itemId: 9301,
          lotId: null,
          uomId: 9601,
          adjustmentQty: -37,
        },
      ]}
      approval={approved}
      reasonName="사유"
      isMatched={() => false}
      hideQuantities={hideQuantities}
      onRefresh={() => undefined}
    />,
    {
      fetch: createStubFetch([
        {
          match: () => true,
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
        },
      ]),
    },
  );

describe('블라인드 실사 중의 조정 전표(omf-all-around#536)', () => {
  it('수량은 가리고 [재고 반영]은 낸다', () => {
    renderDetail(true);

    expect(screen.getByRole('button', { name: t.adjust.post })).toBeEnabled();
    expect(screen.getByText(messages.stocktaking.inStatus.blindBadge)).toBeInTheDocument();
    expect(screen.queryByText(/37/)).not.toBeInTheDocument();
  });

  it('블라인드가 아니면 수량을 그대로 낸다', () => {
    renderDetail(false);

    expect(screen.getByText(/37/)).toBeInTheDocument();
  });
});
