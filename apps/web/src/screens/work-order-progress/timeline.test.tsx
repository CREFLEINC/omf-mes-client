import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { WorkOrderRow } from './row-view';
import { WorkOrderTimeline, type WorkOrderTimelineProps } from './timeline';
import { toTimelineAxis } from './timeline-model';

vi.mock('../../patterns/item-text');

const t = messages.workOrderProgress.timeline;
const list = messages.workOrderProgress.list;

const AXIS = toTimelineAxis(['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04']);
const BASIS = new Date('2026-08-03T12:00:00+07:00');

const row = (overrides: Partial<WorkOrderRow> = {}): WorkOrderRow => ({
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  itemIdText: '5001',
  productionLineIdText: '7',
  plannedEquipmentIdText: null,
  processKey: 'process:31',
  workOrderTypeCode: 'SYN_TYPE',
  processText: '합성 공정',
  shiftIdText: '41',
  orderQty: 3000,
  goodQty: 1950,
  defectQty: 10,
  orderQtyText: '3,000',
  goodQtyText: '1,950',
  defectQtyText: '10',
  defectRateText: '0.5%',
  holdQtyText: '0',
  scrapQtyText: '0',
  reworkQtyText: '0',
  hasHoldQty: false,
  hasScrapQty: false,
  hasReworkQty: false,
  achievementRateText: '65%',
  achievementPercent: 65,
  statusCode: 'SYN_RUN',
  plannedStartAt: '2026-08-02T00:00:00+07:00',
  plannedEndAt: '2026-08-03T00:00:00+07:00',
  plannedStartAtText: '2026-08-02 00:00',
  plannedEndAtText: '2026-08-03 00:00',
  closedAt: undefined,
  isReleased: true,
  isFinished: false,
  delay: 'delayed',
  ...overrides,
});

const renderTimeline = (overrides: Partial<WorkOrderTimelineProps> = {}) => {
  const onSelect = vi.fn();
  const { container } = render(
    <WorkOrderTimeline
      axis={AXIS}
      basisAt={BASIS}
      isError={false}
      isLoading={false}
      itemLabel={(id) => `SYN-ITEM-${id} · 합성 품목`}
      lineLabel={(id) => (id === '7' ? 'SYN-LINE-7 · 합성 라인' : id)}
      shiftLabel={(id) => (id === '41' ? '주간' : id)}
      rows={[row()]}
      statusLabel={(code) => (code === 'SYN_RUN' ? '진행중' : code)}
      onSelect={onSelect}
      {...overrides}
    />,
  );

  return {
    onSelect,
    container,
    user: userEvent.setup(),
    region: screen.getByRole('region', { name: t.title }),
    line: () => screen.getByRole('row', { name: /SYN-ITEM-5001/ }),
  };
};

describe('WorkOrderTimeline', () => {
  it('줄의 번호를 눌러 상세를 연다 — 표와 같다', async () => {
    const { onSelect, user } = renderTimeline();

    await user.click(screen.getByRole('button', { name: list.select('SYN-WO-0007') }));

    expect(onSelect).toHaveBeenCalledWith(7001);
  });

  describe('같은 라인 · 같은 품목으로 이어지는 W/O', () => {
    const run = () => [
      row({
        workOrderId: 7001,
        workOrderNo: 'SYN-WO-0007',
        statusCode: 'SYN_DONE',
        isFinished: true,
        delay: 'onTime',
        plannedStartAt: '2026-08-01T00:00:00+07:00',
        plannedEndAt: '2026-08-02T00:00:00+07:00',
        plannedStartAtText: '2026-08-01 00:00',
        plannedEndAtText: '2026-08-02 00:00',
      }),
      row({
        workOrderId: 7002,
        workOrderNo: 'SYN-WO-0008',
        shiftIdText: '42',
        orderQty: 1000,
        goodQty: 50,
        defectQty: 5,
        delay: 'onTime',
      }),
    ];
    const shiftLabel = (id: string) => (id === '41' ? '주간' : '야간');

    it('품목코드는 지금 진행할 W/O 를, 막대는 그 W/O 를 연다', async () => {
      const { onSelect, user } = renderTimeline({ rows: run(), shiftLabel });

      await user.click(screen.getByRole('button', { name: list.select('SYN-WO-0008') }));
      expect(onSelect).toHaveBeenLastCalledWith(7002);

      await user.click(
        screen.getByRole('button', {
          name: t.selectBar('SYN-WO-0007', t.planned('2026-08-01 00:00', '2026-08-02 00:00')),
        }),
      );
      expect(onSelect).toHaveBeenLastCalledWith(7001);
      expect(onSelect).toHaveBeenCalledTimes(2);
    });
  });
});
