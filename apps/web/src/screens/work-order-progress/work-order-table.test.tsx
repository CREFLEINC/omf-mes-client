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
const WIDE = { from: '2026-01-01', to: '2026-12-31' };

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
  it('목록을 이름 있는 구획으로 두되 제목을 따로 세우지 않는다', () => {
    const { region } = renderTable();

    expect(within(region).queryByRole('heading', { name: t.title })).not.toBeInTheDocument();
    expect(within(region).getByRole('table', { name: t.title })).toBeInTheDocument();
  });

  it('값이 있으면 수량 다섯을 그대로 보인다 — 셋으로 접지 않는다', () => {
    const { region } = renderTable();

    for (const value of ['2,850', '10', '5', '3', '2']) {
      expect(within(region).getByText(value)).toBeInTheDocument();
    }
  });

  describe('보류 · 스크랩 · 재작업 열', () => {
    const quiet = { hasHoldQty: false, hasScrapQty: false, hasReworkQty: false };

    it('이 쪽에 값이 하나도 없으면 열을 열지 않는다 — 양품 · 불량은 늘 둔다', () => {
      const { region } = renderTable({ rows: [row(quiet)] });

      for (const name of [t.columns.holdQty, t.columns.scrapQty, t.columns.reworkQty]) {
        expect(within(region).queryByRole('columnheader', { name })).not.toBeInTheDocument();
      }
      expect(within(region).getByRole('columnheader', { name: t.columns.goodQty })).toBeVisible();
      expect(within(region).getByRole('columnheader', { name: t.columns.defectQty })).toBeVisible();
    });

    it('한 줄에라도 값이 있으면 그 열만 연다', () => {
      const { region } = renderTable({
        rows: [
          row({ ...quiet, workOrderId: 1 }),
          row({ ...quiet, workOrderId: 2, hasHoldQty: true }),
        ],
      });

      expect(within(region).getByRole('columnheader', { name: t.columns.holdQty })).toBeVisible();
      expect(
        within(region).queryByRole('columnheader', { name: t.columns.scrapQty }),
      ).not.toBeInTheDocument();
    });
  });

  it('0 은 흐리게 적는다 — 값이 있는 칸이 먼저 보인다', () => {
    const { region } = renderTable({ rows: [row({ goodQtyText: '0', defectQtyText: '10' })] });

    expect(within(region).getByText('0')).toHaveClass('work-order-progress-zero');
    expect(within(region).getByText('10')).not.toHaveClass('work-order-progress-zero');
  });

  describe('모델명', () => {
    it('품목명 바로 뒤에 ERP 규격을 보인다', () => {
      const { region } = renderTable({
        itemSpec: (id) => (id === '5001' ? 'TA5610 EU,BLACK' : null),
      });
      const headers = within(region).getAllByRole('columnheader').map(headerText);

      expect(headers[headers.indexOf(t.columns.itemCode) + 1]).toBe(t.columns.itemName);
      expect(headers[headers.indexOf(t.columns.itemCode) + 2]).toBe(t.columns.itemSpec);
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
    it('서버가 준 숫자만 보이고 막대는 그리지 않는다', () => {
      const { region } = renderTable();

      expect(within(region).getByText('95%')).toBeInTheDocument();
      expect(within(region).queryByRole('progressbar')).not.toBeInTheDocument();
    });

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

  it('⛔ 식별자를 그대로 보이지 않고 이름으로 바꾼다', () => {
    const { region } = renderTable();

    expect(within(region).getByText('품목 5001')).toBeInTheDocument();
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

    it('좁은 목록에서는 마감 시각 칸을 걷는다', () => {
      const { region } = renderTable({ compact: true });

      expect(
        within(region).queryByRole('columnheader', { name: t.columns.closedAt }),
      ).not.toBeInTheDocument();
    });
  });

  describe('지연', () => {
    it('늦은 줄은 상태 칸에 지연 칩을 두고, 계획 종료 칸은 없다', () => {
      const { region } = renderTable({ rows: [row({ delay: 'delayed' })] });
      const line = within(region).getByRole('row', { name: /SYN-WO-0007/ });

      expect(within(line).getByText(t.delayed)).toBeInTheDocument();
      expect(within(line).queryByText('26.08.04 18:00')).toBeNull();
      expect(within(region).queryByRole('columnheader', { name: '계획 종료' })).toBeNull();
    });

    it('늦지 않은 줄에는 지연 칩이 없다', () => {
      const { region } = renderTable({ rows: [row({ delay: 'onTime' })] });
      const line = within(region).getByRole('row', { name: /SYN-WO-0007/ });

      expect(within(line).queryByText(t.delayed)).not.toBeInTheDocument();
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

  it('계획일은 공장 현지 날짜다 — 야간조 시작(UTC 로는 전날)도 그날로 보인다', () => {
    const { region } = renderTable({
      rows: [
        row({ plannedStartAt: '2026-08-04T13:00:00Z' }),
        row({
          workOrderId: 7002,
          workOrderNo: 'SYN-WO-0008',
          plannedStartAt: '2026-08-03T20:00:00Z',
        }),
      ],
    });

    expect(
      within(within(region).getByRole('row', { name: /SYN-WO-0007/ })).getByText('26.08.04'),
    ).toBeInTheDocument();
    expect(
      within(within(region).getByRole('row', { name: /SYN-WO-0008/ })).getByText('26.08.04'),
    ).toBeInTheDocument();
  });

  describe('교대 · 정렬', () => {
    it('교대는 계획일 바로 뒤 둘째 칸에 이름으로 가운데, 교대가 없으면 「—」 · 번호 머리는 「MES W/O 번호」', () => {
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
      expect(shiftCell(/SYN-WO-0008/)).toHaveAttribute('data-align', 'center');
      expect(headers).toContain('MES W/O 번호');
      expect(shiftCell(/SYN-WO-0007/)).toHaveTextContent(t.blank);
    });

    it('지시 · 양품 · 불량 · 달성률 칸은 오른쪽 맞춤 표식(data-align end)이다', () => {
      const { region } = renderTable();
      const headers = within(region).getAllByRole('columnheader').map(headerText);
      const cells = within(within(region).getByRole('row', { name: /SYN-WO-0007/ })).getAllByRole(
        'cell',
      );
      for (const name of [
        t.columns.orderQty,
        t.columns.goodQty,
        t.columns.defectQty,
        t.columns.achievementRate,
      ]) {
        const index = headers.findIndex((header) => header?.startsWith(name));
        expect(cells[index]).toHaveAttribute('data-align', 'end');
      }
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

    it('내림차순인 머리를 다시 누르면 그 열을 넘긴다 — 몇 번을 눌러도 정렬이 멎지 않는다', async () => {
      const { onSort, user, region } = renderTable({
        sort: { key: 'plannedStartAt', direction: 'desc' },
      });
      const header = within(region).getByRole('button', {
        name: new RegExp(t.columns.plannedStartAt),
      });

      await user.click(header);
      await user.click(header);

      expect(onSort).toHaveBeenNthCalledWith(1, 'plannedStartAt');
      expect(onSort).toHaveBeenNthCalledWith(2, 'plannedStartAt');
    });

    it('지금 걸린 순서를 표에 알린다', () => {
      const { region } = renderTable({ sort: { key: 'workOrderNo', direction: 'desc' } });

      expect(
        within(region).getByRole('columnheader', { name: new RegExp(t.columns.workOrderNo) }),
      ).toHaveAttribute('aria-sort', 'descending');
    });

    it('⛔ 기간이 넓으면 달성률 머리를 누를 수 없다', () => {
      const { region } = renderTable({ period: WIDE });

      expect(
        within(region).queryByRole('button', { name: new RegExp(t.columns.achievementRate) }),
      ).not.toBeInTheDocument();
    });

    it('기간이 좁으면 달성률로도 정렬한다', () => {
      const { region } = renderTable({ period: NARROW });

      expect(
        within(region).getByRole('button', { name: new RegExp(t.columns.achievementRate) }),
      ).toBeInTheDocument();
    });

    it.each([
      ['품목코드', t.columns.itemCode],
      ['모델명', t.columns.itemSpec],
      ['지시', t.columns.orderQty],
      ['양품', t.columns.goodQty],
      ['교대', t.columns.shift],
    ])('⛔ 지정되지 않은 열(%s)의 머리는 누를 수 없다', (_name, header) => {
      const { region } = renderTable();

      expect(
        within(region).queryByRole('button', { name: new RegExp(header) }),
      ).not.toBeInTheDocument();
    });
  });

  describe('볼 것이 없을 때', () => {
    it('결과가 0건이면 다음에 할 일을 적는다', () => {
      const { region } = renderTable({ rows: [] });

      expect(within(region).getByText(t.empty)).toBeInTheDocument();
    });

    it('받는 중임을 알린다', () => {
      const { region } = renderTable({ isLoading: true });

      expect(within(region).getByRole('status')).toHaveTextContent(t.loading);
    });

    it('⛔ 조회 실패를 「결과 0건」으로 두지 않는다', () => {
      const { region } = renderTable({ isError: true, rows: [] });

      expect(within(region).getByText(t.loadError)).toBeInTheDocument();
      expect(within(region).queryByText(t.empty)).not.toBeInTheDocument();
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

    it('⛔ 이름을 못 찾은 라인은 번호 대신 「이름 확인 중」이다', () => {
      const { region } = renderTable({ rows: [row({ productionLineIdText: '99' })] });

      expect(within(region).getByRole('cell', { name: '이름 확인 중' })).toBeInTheDocument();
      expect(within(region).queryByText('99')).not.toBeInTheDocument();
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

  it('공정 열을 둔다', () => {
    const { region } = renderTable();

    expect(within(region).getByRole('columnheader', { name: t.columns.process })).toBeVisible();
    expect(within(region).getByRole('cell', { name: '합성 공정' })).toBeInTheDocument();
  });
});

describe('상태 열', () => {
  it('마스터의 표시명으로 바꾼다', () => {
    renderTable({ rows: [row({ statusCode: 'SYN_RUN', delay: 'onTime' })] });

    expect(screen.getByRole('cell', { name: '진행중' })).toBeInTheDocument();
  });

  it('표시명을 모르는 코드는 받은 값을 그대로 보인다', () => {
    renderTable({ rows: [row({ statusCode: 'SYN_UNSEEN', delay: 'onTime' })] });

    expect(screen.getByRole('cell', { name: 'SYN_UNSEEN' })).toBeInTheDocument();
  });
});

describe('W/O 번호 열', () => {
  it('⛔ 칸에는 번호만 보인다', () => {
    renderTable({ rows: [row({ workOrderNo: 'SYN-WO-0007' })] });

    expect(screen.getByRole('button', { name: t.select('SYN-WO-0007') })).toHaveTextContent(
      /^SYN-WO-0007$/,
    );
  });
});
