import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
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
  it('줄마다 품목코드 · 품목명 · 공정 · 상태 · 달성률을 보이고 W/O 번호 열은 없다(사용자 지시 2026-12-03)', () => {
    const { line, region } = renderTimeline();

    for (const text of ['SYN-ITEM-5001', '합성 품목', '합성 공정', '진행중', '65%']) {
      expect(within(line()).getByText(text)).toBeInTheDocument();
    }
    expect(within(region).getByRole('columnheader', { name: list.columns.itemId })).toBeVisible();
    expect(within(region).getAllByRole('columnheader')[0]).toHaveTextContent(t.rowNo);
    expect(
      within(region)
        .getAllByRole('columnheader')
        .slice(0, 9)
        .map((cell) => cell.textContent),
    ).toEqual([
      t.rowNo,
      list.columns.productionLine,
      list.columns.itemId,
      list.columns.process,
      t.shift,
      list.columns.statusCode,
      t.qty,
      list.columns.defectQty,
      list.columns.achievementRate,
    ]);
    const cells = within(line()).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent(/^합성 라인$/);
    expect(cells[2]).toHaveTextContent('SYN-ITEM-5001');
    expect(cells[2]).toHaveTextContent('합성 품목');
    expect(cells[4]).toHaveTextContent('주간');
    expect(cells[6]).toHaveTextContent('3,000');
    expect(cells[7]).toHaveTextContent('10');
    expect(within(line()).getAllByRole('cell')[0]).toHaveTextContent(/^1$/);
    expect(
      within(region).queryByRole('columnheader', { name: list.columns.workOrderNo }),
    ).toBeNull();
    expect(within(line()).getByRole('button', { name: list.select('SYN-WO-0007') })).toBeVisible();
  });

  it('교대가 정해지지 않은 W/O 는 교대 칸이 「—」', () => {
    const { line } = renderTimeline({ rows: [row({ shiftIdText: null })] });

    expect(within(line()).getAllByRole('cell')[4]).toHaveTextContent(list.blank);
  });

  it('생산라인이 정해지지 않은 W/O 는 생산라인 칸이 「—」', () => {
    const { line } = renderTimeline({ rows: [row({ productionLineIdText: null })] });

    expect(within(line()).getAllByRole('cell')[1]).toHaveTextContent(list.blank);
  });

  it('행번호는 앞 쪽까지의 줄 수부터 잇는다', () => {
    const { line } = renderTimeline({ rowOffset: 20 });

    expect(within(line()).getAllByRole('cell')[0]).toHaveTextContent(/^21$/);
  });

  it('조회 기간의 날을 축 머리에 달 위 · 날 아래 두 줄로 적는다(사용자 지시 2026-12-03)', () => {
    const { container } = renderTimeline();

    const days = [...container.querySelectorAll('.work-order-progress-tl-day')].map((day) =>
      [...day.children].map((part) => part.textContent),
    );
    expect(days).toEqual([
      ['08', '01'],
      ['08', '02'],
      ['08', '03'],
      ['08', '04'],
    ]);
  });

  it('계획 구간을 글로도 읽을 수 있게 둔다 — 지연이면 그 사실까지', () => {
    const { line } = renderTimeline();

    expect(
      within(line()).getByText(
        `${t.planned('2026-08-02 00:00', '2026-08-03 00:00')} ${list.delayed}`,
      ),
    ).toBeInTheDocument();
  });

  it('계획 구간을 날짜 축의 제자리에 그리고, 만든 비율만큼 채운다', () => {
    const { container } = renderTimeline();
    const bar = container.querySelector<HTMLElement>('.work-order-progress-tl-bar');

    expect(bar?.style.left).toBe('25%');
    expect(bar?.style.width).toBe('25%');
    expect(bar?.querySelector<HTMLElement>('.work-order-progress-tl-fill')?.style.width).toBe(
      '65%',
    );
  });

  it('넘긴 만큼 지연 구간이 기준 시각까지 이어진다', () => {
    const { container } = renderTimeline();
    const late = container.querySelector<HTMLElement>('.work-order-progress-tl-late');

    expect(late?.style.left).toBe('50%');
    expect(late?.style.width).toBe('12.5%');
    expect(container.querySelector<HTMLElement>('.work-order-progress-tl-now')?.style.left).toBe(
      '62.5%',
    );
  });

  it('지연이 아니면 지연 구간을 그리지 않는다', () => {
    const { container } = renderTimeline({ rows: [row({ delay: 'onTime' })] });

    expect(container.querySelector('.work-order-progress-tl-late')).toBeNull();
  });

  it('배포 전과 끝난 지시는 막대를 달리 그린다', () => {
    const { container } = renderTimeline({
      rows: [
        row({ workOrderId: 1, isReleased: false, delay: 'onTime' }),
        row({ workOrderId: 2, isFinished: true, delay: 'onTime', productionLineIdText: '8' }),
      ],
    });
    const bars = [...container.querySelectorAll('.work-order-progress-tl-bar')];

    expect(bars[0]).toHaveClass('is-waiting');
    expect(bars[1]).toHaveClass('is-finished');
  });

  it('⛔ 계획 시작이 없으면 막대 없이 그 사실을 적는다', () => {
    const { container, line } = renderTimeline({
      rows: [row({ plannedStartAt: undefined, plannedEndAt: undefined, delay: 'unknown' })],
    });

    expect(container.querySelector('.work-order-progress-tl-bar')).toBeNull();
    expect(within(line()).getByText(t.noSchedule)).toBeInTheDocument();
  });

  it('줄의 번호를 눌러 상세를 연다 — 표와 같다', async () => {
    const { onSelect, user } = renderTimeline();

    await user.click(screen.getByRole('button', { name: list.select('SYN-WO-0007') }));

    expect(onSelect).toHaveBeenCalledWith(7001);
  });

  it('고른 줄을 알린다', () => {
    renderTimeline({ selectedWorkOrderId: 7001 });

    expect(screen.getByRole('button', { name: list.select('SYN-WO-0007') })).toHaveAttribute(
      'aria-current',
      'true',
    );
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

    it('한 줄에 이어진 막대 하나를 W/O 마다 구간으로 나눠 그리고 수량 · 불량 · 달성률을 합쳐 적는다', () => {
      const { container, line } = renderTimeline({ rows: run(), shiftLabel });

      expect(screen.getAllByRole('row')).toHaveLength(2);
      const bars = [...container.querySelectorAll<HTMLElement>('.work-order-progress-tl-bar')];
      expect(bars.map((bar) => [bar.style.left, bar.style.width])).toEqual([['0%', '50%']]);
      const segments = [...container.querySelectorAll('.work-order-progress-tl-seg')];
      expect(segments).toHaveLength(2);
      expect(segments[0]).toHaveClass('is-finished');
      expect(segments[1]).not.toHaveClass('is-finished');
      const cells = within(line()).getAllByRole('cell');
      expect(cells[4]).toHaveTextContent('주간/야간');
      expect(cells[5]).toHaveTextContent('진행중');
      expect(cells[6]).toHaveTextContent('4,000');
      expect(cells[7]).toHaveTextContent('15');
      expect(cells[8]).toHaveTextContent('50%');
      expect(
        within(line()).getByText(t.planned('2026-08-01 00:00', '2026-08-03 00:00')),
      ).toBeInTheDocument();
    });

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

    it('고른 W/O 의 막대와 그 줄을 알린다', () => {
      renderTimeline({ rows: run(), shiftLabel, selectedWorkOrderId: 7001 });

      expect(screen.getByRole('button', { name: list.select('SYN-WO-0008') })).toHaveAttribute(
        'aria-current',
        'true',
      );
      expect(
        screen.getByRole('button', {
          name: t.selectBar('SYN-WO-0007', t.planned('2026-08-01 00:00', '2026-08-02 00:00')),
        }),
      ).toHaveAttribute('aria-current', 'true');
      expect(
        screen.getByRole('button', {
          name: t.selectBar('SYN-WO-0008', t.planned('2026-08-02 00:00', '2026-08-03 00:00')),
        }),
      ).not.toHaveAttribute('aria-current');
    });

    it('⛔ 품목이 다르면 줄을 합치지 않는다', () => {
      const [first, second] = run();
      if (first === undefined || second === undefined) throw new Error('줄이 모자랍니다.');
      renderTimeline({ rows: [first, { ...second, itemIdText: '5002' }], shiftLabel });

      expect(screen.getAllByRole('row')).toHaveLength(3);
    });
  });

  describe('휴일', () => {
    const restCells = (container: HTMLElement) =>
      [...container.querySelectorAll('.work-order-progress-tl-cells > span')].map((cell) =>
        cell.classList.contains('is-rest'),
      );
    const restDays = {
      headerDays: new Set(['2026-08-02']),
      lineDays: new Map([['7', new Set(['2026-08-03'])]]),
    };

    it('머리 줄의 휴일 날짜를 표시하고 줄에는 그 라인의 휴일 칸에 빗금을 둔다', () => {
      const { container } = renderTimeline({ restDays });

      const days = [...container.querySelectorAll('.work-order-progress-tl-day')];
      expect(days.map((day) => day.classList.contains('is-rest'))).toEqual([
        false,
        true,
        false,
        false,
      ]);
      expect(restCells(container)).toEqual([false, false, true, false]);
    });

    it('생산라인이 없는 줄은 공장 휴일을 따른다', () => {
      const { container } = renderTimeline({
        restDays,
        rows: [row({ productionLineIdText: null })],
      });

      expect(restCells(container)).toEqual([false, true, false, false]);
    });

    it('막대가 휴일을 지나면 그 구간만 빗금으로 덮는다', () => {
      const { container } = renderTimeline({
        restDays: { headerDays: new Set(), lineDays: new Map([['7', new Set(['2026-08-02'])]]) },
        rows: [
          row({
            workOrderId: 7001,
            delay: 'onTime',
            plannedStartAt: '2026-08-01T12:00:00+07:00',
            plannedEndAt: '2026-08-02T00:00:00+07:00',
          }),
          row({
            workOrderId: 7002,
            delay: 'onTime',
            plannedStartAt: '2026-08-03T00:00:00+07:00',
            plannedEndAt: '2026-08-03T12:00:00+07:00',
          }),
        ],
      });

      expect(container.querySelectorAll('.work-order-progress-tl-bar')).toHaveLength(1);
      const hatch = container.querySelector<HTMLElement>('.work-order-progress-tl-bar-rest');
      expect(hatch?.style.left).toBe('25%');
      expect(hatch?.style.width).toBe('50%');
    });

    it('⛔ 휴일을 모르면 아무것도 표시하지 않는다', () => {
      const { container } = renderTimeline();

      expect(container.querySelector('.is-rest')).toBeNull();
      expect(restCells(container)).toEqual([false, false, false, false]);
    });
  });

  it('범례로 막대의 뜻을 적는다', () => {
    const { region } = renderTimeline();

    for (const label of [t.legendPlan, t.legendDone, t.legendWaiting, t.legendLate, t.legendNow]) {
      expect(within(region).getByText(label)).toBeInTheDocument();
    }
  });

  describe('볼 것이 없을 때', () => {
    it('결과가 0건이면 다음에 할 일을 적는다', () => {
      const { region } = renderTimeline({ rows: [] });

      expect(within(region).getByText(list.empty)).toBeInTheDocument();
    });

    it('⛔ 조회 실패를 「결과 0건」으로 두지 않는다', () => {
      const { region } = renderTimeline({ rows: [], isError: true });

      expect(within(region).getByText(list.loadError)).toBeInTheDocument();
      expect(within(region).queryByText(list.empty)).not.toBeInTheDocument();
    });

    it('받는 중임을 알린다', () => {
      const { region } = renderTimeline({ rows: [], isLoading: true });

      expect(within(region).getByRole('status')).toHaveTextContent(list.loading);
    });
  });

  it('⛔ 고치는 컨트롤을 두지 않는다', () => {
    const { region } = renderTimeline();

    expect(within(region).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(region).queryByRole('slider')).not.toBeInTheDocument();
  });
});
