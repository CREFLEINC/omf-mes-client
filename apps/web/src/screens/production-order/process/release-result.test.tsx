import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ReadinessBanner } from './release-result';
import type { ReadinessNotice, ReadinessRow } from './release-step';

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

const renderBanner = (notice: ReadinessNotice) =>
  render(
    <MemoryRouter>
      <ReadinessBanner notice={notice} />
    </MemoryRouter>,
  );

/* 배포 결과의 자재 준비 안내(사용자 결정 2026-12-09) — 요약만 먼저, W/O · 품목 줄은 누른 뒤에만. */
describe('배포 결과 — 자재 준비 안내', () => {
  it('채울 자재뿐이면 요약 한 줄만 보이고, [자세히]를 눌러야 W/O · 품목 줄이 보인다', async () => {
    const user = userEvent.setup();
    renderBanner({
      counts: { toReplenish: 1, unavailable: 0, semiFinishedPending: 0 },
      passedWorkOrders: 0,
      rows: [row()],
    });

    expect(screen.getByText(tr.summary.toReplenish(1))).toBeInTheDocument();
    expect(screen.queryByText(tr.summary.unavailable(0))).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: tr.tableLabel })).not.toBeInTheDocument();
    /* 평소 흐름이다 — 부족 요청으로 보내는 링크를 두지 않는다. */
    expect(screen.queryByRole('link', { name: tr.openShortage })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: tr.showDetail }));
    const table = within(screen.getByRole('table', { name: tr.tableLabel }));
    expect(table.getByText('SYN-WO-1')).toBeInTheDocument();
    expect(table.getByText(tr.kinds.toReplenish)).toBeInTheDocument();
    expect(table.getByText('20 KG')).toBeInTheDocument();
    expect(table.getByText('12-14')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: tr.hideDetail })).toBeInTheDocument();
  });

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
