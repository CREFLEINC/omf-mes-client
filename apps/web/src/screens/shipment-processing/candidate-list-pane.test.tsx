import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  ShipmentProcessingCandidateListPane,
  type ShipmentProcessingCandidateRow,
} from './candidate-list-pane';
import { toPageView } from './pagination';

const row = (
  overrides: Partial<ShipmentProcessingCandidateRow> = {},
): ShipmentProcessingCandidateRow => ({
  shipmentRequestId: 501,
  shipmentRequestNo: 'SYN-SR-501',
  customerLabel: 'CUS-01 · Synthetic Customer',
  requestedShipDate: '2026-08-28',
  shipmentProgressCode: 'PICKED',
  blockers: [],
  ...overrides,
});

const page = () => toPageView({ page: 1, size: 20, total: 1 }, 1);

describe('ShipmentProcessingCandidateListPane', () => {
  it('행을 클릭하면 onSelect를 부른다', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    render(
      <ShipmentProcessingCandidateListPane
        rows={[row()]}
        selectedShipmentRequestId={null}
        isLoading={false}
        loadError={null}
        page={page()}
        onSelect={onSelect}
        onChangePage={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'SYN-SR-501 선택' }));

    expect(onSelect).toHaveBeenCalledWith(501);
  });
});
