import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { ReadinessBanner } from './release-result';
import type { ReadinessNotice, ReadinessRow } from './release-step';

vi.mock('../../../patterns/item-text');

const tr = messages.erpWorkOrderFlow.process.release.productionWarehouse.readiness;

const row = (overrides: Partial<ReadinessRow> = {}): ReadinessRow => ({
  key: '1-toReplenish-1',
  workOrderNo: 'SYN-WO-1',
  kind: 'toReplenish',
  itemCode: 'SYN-IT-1',
  itemName: '합성 자재',
  qty: 20,
  uomCode: 'KG',
  readyByDate: '2026-12-14',
  readyByPassed: false,
  ...overrides,
});

const renderBanner = (notice: ReadinessNotice, autoOff = false) =>
  render(
    <MemoryRouter>
      <ReadinessBanner notice={notice} autoOff={autoOff} />
    </MemoryRouter>,
  );

describe('배포 결과 — 자재 준비 안내', () => {
  it('자재 창고에도 없거나 준비 기한이 지났으면 부족 있는 출고 요청으로 가는 링크를 둔다', async () => {
    const user = userEvent.setup();
    renderBanner({
      counts: { toReplenish: 0, unavailable: 1, semiFinishedPending: 1 },
      passedWorkOrders: 1,
      rows: [
        row({
          key: '1-unavailable-2',
          kind: 'unavailable',
          itemCode: 'SYN-IT-2',
          readyByDate: '2026-12-08',
          readyByPassed: true,
        }),
        row({
          key: '1-semiFinishedPending-3',
          kind: 'semiFinishedPending',
          itemCode: 'SYN-IT-3',
          readyByDate: '',
        }),
      ],
    });

    expect(screen.getByText(tr.summary.unavailable(1))).toBeInTheDocument();
    expect(screen.getByText(tr.summary.semiFinishedPending(1))).toBeInTheDocument();
    expect(screen.getByText(tr.passed(1))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tr.openShortage })).toHaveAttribute(
      'href',
      '/production/material-issue-requests?short=1',
    );

    await user.click(screen.getByRole('button', { name: tr.showDetail }));
    expect(screen.getByText(tr.passedChip('12-08'))).toBeInTheDocument();
  });
});
