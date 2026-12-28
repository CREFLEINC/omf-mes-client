import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { headerText } from '../../test/header-text';
import type { DelayState } from './delay';
import type { WorkOrderRow } from './row-view';
import { DEFAULT_SORT } from './sort';
import { WorkOrderTable, type WorkOrderTableProps } from './work-order-table';

const t = messages.workOrderProgress.list;
const NARROW = { from: '2026-08-01', to: '2026-08-30' };

const row = (overrides: Partial<WorkOrderRow> = {}): WorkOrderRow => ({
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  itemIdText: '5001',
  productionLineIdText: '7',
  plannedEquipmentIdText: null,
  processKey: 'process:31',
  workOrderTypeCode: 'SYN_TYPE',
  processText: '합성 공정',
  orderQty: 3000,
  goodQty: 2850,
  defectQty: 10,
  orderQtyText: '3,000',
  goodQtyText: '2,850',
  defectQtyText: '10',
  defectRateText: '0.3%',
  holdQtyText: '5',
  scrapQtyText: '3',
  reworkQtyText: '2',
  hasHoldQty: true,
  hasScrapQty: true,
  hasReworkQty: true,
  achievementRateText: '95%',
  achievementPercent: 95,
  statusCode: 'SYN_RUN',
  plannedStartAt: '2026-08-04T08:00:00+07:00',
  plannedEndAt: '2026-08-04T18:00:00+07:00',
  plannedStartAtText: '2026-08-04 08:00',
  plannedEndAtText: '2026-08-04 18:00',
  isReleased: true,
  isFinished: false,
  delay: 'delayed' as DelayState,
  closedAt: undefined,
  ...overrides,
});

const renderTable = (overrides: Partial<WorkOrderTableProps> = {}) => {
  const onSort = vi.fn();
  const onSelect = vi.fn();

  render(
    <WorkOrderTable
      rows={[row()]}
      sort={DEFAULT_SORT}
      period={NARROW}
      isLoading={false}
      isError={false}
      itemLabel={(id) => `품목 ${id}`}
      lineLabel={(id) => (id === '7' ? 'SYN-LINE-A · 합성 라인' : '이름 확인 중')}
      statusLabel={(code) => (code === 'SYN_RUN' ? '진행중' : code)}
      onSort={onSort}
      onSelect={onSelect}
      {...overrides}
    />,
  );

  return {
    onSort,
    onSelect,
    user: userEvent.setup(),
    region: screen.getByRole('region', { name: t.title }),
  };
};

describe('WorkOrderTable', () => {
  describe('모델명', () => {
    it('품목코드 바로 뒤에 ERP 규격을 보이고 품목명은 두지 않는다', () => {
      const { region } = renderTable({
        itemSpec: (id) => (id === '5001' ? 'TA5610 EU,BLACK' : null),
      });
      const headers = within(region).getAllByRole('columnheader').map(headerText);

      expect(headers).not.toContain(t.columns.itemName);
      expect(headers[headers.indexOf(t.columns.itemCode) + 1]).toBe(t.columns.itemSpec);
      expect(within(region).getByText('TA5610 EU,BLACK')).toBeInTheDocument();
    });

    it('규격이 없는 품목은 「—」다', () => {
      const { region } = renderTable({ itemSpec: () => null });
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      const cells = within(within(region).getByRole('row', { name: /SYN-WO-0007/ })).getAllByRole(
        'cell',
      );

      expect(cells[headers.indexOf(t.columns.itemSpec)]).toHaveTextContent(t.blank);
    });
  });

  describe('불량률', () => {
    it('불량 바로 뒤 열에 오른쪽 맞춤으로 보인다', () => {
      const { region } = renderTable();
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      const rateIndex = headers.findIndex((header) => header?.startsWith(t.columns.defectRate));
      const cells = within(within(region).getByRole('row', { name: /SYN-WO-0007/ })).getAllByRole(
        'cell',
      );

      expect(headers[rateIndex - 1]).toBe(t.columns.defectQty);
      expect(cells[rateIndex]).toHaveTextContent('0.3%');
      expect(cells[rateIndex]).toHaveAttribute('data-align', 'end');
    });

    it('좁은 목록에서도 교대는 둘째 칸에 남는다', () => {
      const { region } = renderTable({ compact: true });
      const headers = within(region).getAllByRole('columnheader').map(headerText);

      expect(headers[1]).toBe(t.columns.shift);
    });

    it('상세를 연 좁은 목록에서도 달성률 앞에 남긴다', () => {
      const { region } = renderTable({ compact: true });
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      const rateIndex = headers.findIndex((header) => header?.startsWith(t.columns.defectRate));

      expect(headers[rateIndex + 1]).toMatch(new RegExp(`^${t.columns.achievementRate}`));
      expect(
        within(region).queryByRole('columnheader', { name: t.columns.defectQty }),
      ).not.toBeInTheDocument();
    });
  });

  describe('달성률', () => {
    it('받지 못한 달성률은 「—」다 — 0% 로 읽히지 않게', () => {
      const { region } = renderTable({
        rows: [row({ achievementPercent: null, achievementRateText: t.blank })],
      });
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      const cells = within(within(region).getByRole('row', { name: /SYN-WO-0007/ })).getAllByRole(
        'cell',
      );

      expect(
        cells[headers.findIndex((header) => header?.startsWith(t.columns.achievementRate))],
      ).toHaveTextContent(t.blank);
    });
  });

  it('줄을 눌러 상세를 연다', async () => {
    const { onSelect, user, region } = renderTable();

    await user.click(within(region).getByRole('button', { name: t.select('SYN-WO-0007') }));

    expect(onSelect).toHaveBeenCalledWith(7001);
  });

  describe('마감 시각', () => {
    it('마감한 W/O 는 맨 끝 칸에 공장 현지 「YY.MM.DD HH:mm」, 마감 전이면 「—」', () => {
      const { region } = renderTable({
        rows: [
          row({ closedAt: '2026-08-04T10:40:00Z' }),
          row({ workOrderId: 7002, workOrderNo: 'SYN-WO-0008' }),
        ],
      });
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      const last = headers.length - 1;
      const cellOf = (no: RegExp) =>
        within(within(region).getByRole('row', { name: no })).getAllByRole('cell')[last];

      expect(headers[last]).toBe(t.columns.closedAt);
      expect(cellOf(/SYN-WO-0007/)).toHaveTextContent('26.08.04 17:40');
      expect(cellOf(/SYN-WO-0007/)).toHaveAttribute('data-align', 'center');
      expect(cellOf(/SYN-WO-0008/)).toHaveTextContent(t.blank);
    });
  });

  it('계획일은 첫 열 「YY.MM.DD」 가운데이고, 계획 시작 순서로 오름차순이 걸려 있다', () => {
    const { region } = renderTable();
    const headers = within(region).getAllByRole('columnheader');

    expect(headers[0]).toHaveTextContent(t.columns.plannedStartAt);
    expect(headers[0]).toHaveAttribute('aria-sort', 'ascending');
    const day = within(within(region).getByRole('row', { name: /SYN-WO-0007/ })).getByText(
      '26.08.04',
    );
    expect(day.closest('td')).toHaveAttribute('data-align', 'center');
    expect(within(region).queryByRole('columnheader', { name: '계획 시작' })).toBeNull();
  });

  describe('교대 · 정렬', () => {
    it('교대는 계획일 바로 뒤 둘째 칸에 이름으로 왼쪽, 교대가 없으면 「—」 · 번호 머리는 「MES W/O 번호」', () => {
      const { region } = renderTable({
        rows: [row(), row({ workOrderId: 7002, workOrderNo: 'SYN-WO-0008', shiftIdText: '36' })],
        shiftLabel: (id) => (id === '36' ? '주간' : id),
      });
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      expect(headers.indexOf(t.columns.shift)).toBe(1);
      expect(headers).toContain('생산라인');

      const shiftCell = (no: RegExp) =>
        within(within(region).getByRole('row', { name: no })).getAllByRole('cell')[
          headers.indexOf(t.columns.shift)
        ];
      expect(shiftCell(/SYN-WO-0008/)).toHaveTextContent('주간');
      expect(shiftCell(/SYN-WO-0008/)).not.toHaveAttribute('data-align', 'center');
      expect(headers).toContain('MES W/O 번호');
      expect(shiftCell(/SYN-WO-0007/)).toHaveTextContent(t.blank);
    });
  });

  describe('정렬 — 서버에 맡긴다', () => {
    it('머리를 누르면 밖으로 넘긴다 — 화면이 이 페이지만 늘어놓지 않는다', async () => {
      const { onSort, user, region } = renderTable();

      await user.click(
        within(region).getByRole('button', { name: new RegExp(t.columns.workOrderNo) }),
      );

      expect(onSort).toHaveBeenCalledWith('workOrderNo');
    });
  });

  describe('라인 열', () => {
    it('W/O 번호 바로 뒤에 두고 라인 이름을 적는다', () => {
      const { region } = renderTable();
      const headers = within(region).getAllByRole('columnheader').map(headerText);

      expect(headers.indexOf(t.columns.productionLine)).toBe(
        headers.findIndex((text) => text?.startsWith(t.columns.workOrderNo)) + 1,
      );
      expect(within(region).getByRole('cell', { name: '합성 라인' })).toBeInTheDocument();
    });

    it('라인이 정해지지 않은 지시는 「—」다', () => {
      const { region } = renderTable({ rows: [row({ productionLineIdText: null })] });
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      const line = within(region).getByRole('row', { name: /SYN-WO-0007/ });

      expect(
        within(line).getAllByRole('cell')[headers.indexOf(t.columns.productionLine)],
      ).toHaveTextContent(t.blank);
    });
  });
});
