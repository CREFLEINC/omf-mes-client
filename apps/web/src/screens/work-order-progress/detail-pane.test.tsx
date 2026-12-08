import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { DetailPane, type DetailPaneProps } from './detail-pane';
import type { WorkOrder } from './types';

const t = messages.workOrderProgress.detail;
const blank = messages.workOrderProgress.list.blank;

const workOrder = (overrides: Partial<WorkOrder> = {}): WorkOrder => ({
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  productionPlanId: 31,
  routingOperationId: 901,
  itemId: 5001,
  orderQty: 3000,
  uomId: 11,
  workOrderTypeCode: 'SYN_NORMAL',
  statusCode: 'SYN_RUN',
  priorityNo: 1,
  ...overrides,
});

/* 4M 변경 자재 투입 구획(omf-all-around#63)이 부르는 조회 — 이 시험들은 투입이 없는 W/O 를 본다. */
const EMPTY_PAGE = { items: [], page: { page: 1, size: 200, total: 0 } };
const stubFetch = createStubFetch([
  {
    match: (request) =>
      request.url.includes('/production/material-consumptions') ||
      request.url.includes('/mdm/code-values'),
    respond: () => jsonResponse(EMPTY_PAGE),
  },
]);

/* 화면은 상세 칸을 이름 붙인 구획(section)에 담는다 — 시험도 같게 담아 그 안만 본다. */
const PANE = '상세 칸';

const renderPane = (overrides: Partial<DetailPaneProps> = {}) => {
  renderWithProviders(
    <section aria-label={PANE}>
      <DetailPane
        workOrder={workOrder()}
        isLoading={false}
        isError={false}
        isSelected
        itemLabel={(id) => `품목 ${id}`}
        statusLabel={(code) => `상태 ${code}`}
        lineLabel={(id) => `SYN-LINE-${id} · 라인 ${id}`}
        shiftLabel={(id) => `교대 ${id}`}
        crew={{
          data: {
            sessions: [],
            workerResults: [],
            defectTypes: [],
            sessionsTruncated: false,
            resultsTruncated: false,
          },
          isLoading: false,
          isError: false,
        }}
        {...overrides}
      />
    </section>,
    { fetch: stubFetch, session: null },
  );

  return { user: userEvent.setup() };
};

const pane = (): HTMLElement => screen.getByRole('region', { name: PANE });

/** 머리 표에서 그 이름표의 값 칸. */
const valueOf = (label: string): Element | null =>
  within(pane()).getByText(label).nextElementSibling;

describe('DetailPane', () => {
  /* 상세 칸에는 제목 줄이 없다 — 머리 표 첫 칸이 W/O 번호다(입고 관리와 같다). */
  it('W/O 번호를 머리 표 첫 칸에 적는다', () => {
    renderPane();

    const first = within(pane()).getAllByRole('term')[0];
    expect(first).toHaveTextContent(messages.workOrderProgress.list.columns.workOrderNo);
    expect(first?.nextElementSibling).toHaveTextContent('SYN-WO-0007');
  });

  it('받은 값을 보인다', () => {
    renderPane();
    const panel = pane();

    expect(within(panel).getByText('상태 SYN_RUN')).toBeInTheDocument();
    expect(within(panel).getByText('품목 5001')).toBeInTheDocument();
    expect(within(panel).getByText('3,000')).toBeInTheDocument();
  });

  it('⛔ 식별자를 그대로 보이지 않고 이름으로 바꾼다', () => {
    renderPane();

    expect(within(pane()).queryByText('5001')).not.toBeInTheDocument();
  });

  describe('실적', () => {
    const progress = {
      goodQty: 1950,
      defectQty: 6,
      holdQty: 4,
      scrapQty: 0,
      achievementRate: 0.65,
      completionJudgmentCode: 'UNDER' as const,
      delayStatusCode: 'DELAYED' as const,
    };

    /* 목록의 그 줄과 같은 값이다 — 창을 열고도 양품 · 불량 · 달성률을 볼 수 있어야 한다. */
    it('양품 · 불량 · 달성률을 보인다', () => {
      renderPane({ workOrder: workOrder({ progress }) });
      const panel = pane();

      expect(within(panel).getByText('1,950')).toBeInTheDocument();
      expect(within(panel).getByText('6')).toBeInTheDocument();
      expect(valueOf(t.achievementRate)).toHaveTextContent('65%');
    });

    it('보류 · 스크랩 · 재작업은 값이 있을 때만 연다', () => {
      renderPane({ workOrder: workOrder({ progress }) });
      const panel = pane();

      expect(within(panel).getByText(t.holdQty)).toBeInTheDocument();
      expect(within(panel).queryByText(t.scrapQty)).not.toBeInTheDocument();
      expect(within(panel).queryByText(t.reworkQty)).not.toBeInTheDocument();
    });

    it('지연이면 상태 칩 옆에 지연 칩을 둔다', () => {
      renderPane({ workOrder: workOrder({ progress }) });

      expect(within(pane()).getByText(messages.workOrderProgress.list.delayed)).toBeVisible();
    });

    it('정상이면 지연 칩을 두지 않는다', () => {
      renderPane({
        workOrder: workOrder({ progress: { ...progress, delayStatusCode: 'ON_TIME' } }),
      });

      expect(
        within(pane()).queryByText(messages.workOrderProgress.list.delayed),
      ).not.toBeInTheDocument();
    });

    /* ⛔ 실적 누계를 못 받은 것을 「0개 만듦」으로 그리지 않는다. */
    it('⛔ 실적 누계를 받지 못했으면 실적 줄을 그리지 않는다', () => {
      renderPane();
      const panel = pane();

      expect(within(panel).queryByText(t.achievementRate)).not.toBeInTheDocument();
      expect(within(panel).queryByText(t.goodQty)).not.toBeInTheDocument();
    });
  });

  it('공정 · 라인 · 설비 · P/O · 교대를 보인다', () => {
    renderPane({
      workOrder: workOrder({
        processName: '합성 공정',
        productionLineId: 7,
        plannedEquipmentName: '합성 설비',
        productionOrderNo: 'SYN-PO-0031',
        plannedShiftId: 3,
      }),
    });
    const panel = pane();

    expect(within(panel).getByText('합성 공정')).toBeInTheDocument();
    /* 표의 라인 열과 같이 이름만 적는다. */
    expect(within(panel).getByText('라인 7')).toBeInTheDocument();
    expect(within(panel).getByText('합성 설비')).toBeInTheDocument();
    expect(within(panel).getByText('SYN-PO-0031')).toBeInTheDocument();
    expect(within(panel).getByText('교대 3')).toBeInTheDocument();
  });

  /* 격자 표다 — 값이 없다고 칸을 빼면 칸 짝이 어긋난다. */
  it.each([
    ['공정', t.process],
    ['라인', messages.workOrderProgress.list.columns.productionLine],
    ['교대', messages.workOrderProgress.list.columns.shift],
    ['설비', t.equipment],
    ['P/O', t.productionOrder],
    ['계획 기간', t.plannedPeriod],
  ])('%s 값이 없어도 줄은 두고 「—」로 적는다', (_name, label) => {
    renderPane();

    expect(valueOf(label)).toHaveTextContent(new RegExp(`^${blank}$`));
  });

  /* 입고 관리 · 검사 조회 상세와 같은 머리 격자 표(patterns/detail-head) — 팝업의 큰 실적 줄도 이 칸으로 넣었다. */
  it('상태 · 지시 수량 · 공정을 한 머리 격자 표에 적는다', () => {
    renderPane();
    const grid = within(pane()).getByText(t.process).closest('dl');

    expect(grid).toHaveClass('bom-parent-grid');
    expect(within(grid as HTMLElement).getByText(t.statusCode)).toBeInTheDocument();
    expect(within(grid as HTMLElement).getByText(t.orderQty)).toBeInTheDocument();
    expect(within(pane()).queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('계획 기간은 시작 ~ 종료 한 줄이다', () => {
    renderPane({
      workOrder: workOrder({
        plannedStartAt: '2026-08-04T10:00:00+09:00',
        plannedEndAt: '2026-08-04T18:00:00+09:00',
      }),
    });

    expect(valueOf(t.plannedPeriod)).toHaveTextContent(
      t.period('2026-08-04 08:00', '2026-08-04 16:00'),
    );
  });

  it('지연이면 계획 기간의 종료만 빨갛게 적는다 — 표의 계획 종료 칸과 같다', () => {
    renderPane({
      workOrder: workOrder({
        plannedEndAt: '2026-08-04T18:00:00+09:00',
        progress: {
          goodQty: 0,
          achievementRate: 0,
          completionJudgmentCode: 'UNDER',
          delayStatusCode: 'DELAYED',
        },
      }),
    });

    expect(within(pane()).getByText('2026-08-04 16:00')).toHaveClass('work-order-progress-late');
  });

  describe('진행 단계', () => {
    const steps = () => within(within(pane()).getByRole('list', { name: t.steps }));

    /* 이름은 마스터의 표시명이다 — 표의 상태 칩과 같은 말을 쓴다. */
    it('편성부터 마감까지 여섯 단계를 마스터의 이름으로 놓는다', () => {
      renderPane();

      expect(
        steps()
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual([
        '상태 PLANNED',
        '상태 CONFIRMED',
        '상태 RELEASED',
        '상태 IN_PROGRESS',
        '상태 COMPLETED',
        '상태 CLOSED',
      ]);
    });

    it('지금 단계를 가리키고, 배포 시각을 그 단계 아래에 적는다', () => {
      renderPane({
        workOrder: workOrder({
          statusCode: 'IN_PROGRESS',
          releasedAt: '2026-08-04T09:40:00+09:00',
        }),
      });

      const current = steps()
        .getAllByRole('listitem')
        .filter((item) => item.getAttribute('aria-current') === 'step');
      expect(current).toHaveLength(1);
      expect(current[0]).toHaveTextContent('상태 IN_PROGRESS');
      expect(steps().getByText('2026-08-04 07:40').closest('li')).toHaveTextContent(
        '상태 RELEASED',
      );
    });

    /* 취소처럼 길에서 벗어난 상태는 「지금」 자리가 없다 — 상태 칩이 말한다. */
    it('길 밖의 상태면 지금 단계를 가리키지 않는다', () => {
      renderPane({ workOrder: workOrder({ statusCode: 'CANCELLED' }) });

      expect(
        steps()
          .getAllByRole('listitem')
          .some((item) => item.hasAttribute('aria-current')),
      ).toBe(false);
    });
  });

  describe('기록 구역', () => {
    /* 구역마다 제목과 「없습니다」를 되풀이하면 기록 없는 W/O 가 창 절반을 안내문으로 채운다. */
    it('기록이 하나도 없으면 한 줄만 적는다', async () => {
      renderPane();

      expect(await within(pane()).findByText(t.noRecords)).toBeInTheDocument();
      expect(
        within(pane()).queryByRole('heading', { name: t.sessions.heading }),
      ).not.toBeInTheDocument();
      expect(within(pane()).queryByText(messages.fourMInputs.none)).not.toBeInTheDocument();
    });

    it('하나라도 있으면 구역을 그대로 둔다', async () => {
      renderPane({
        crew: {
          data: {
            sessions: [],
            workerResults: [],
            defectTypes: [{ defectCodeId: 11, label: '외관 › 긁힘', qty: 4 }],
            sessionsTruncated: false,
            resultsTruncated: false,
          },
          isLoading: false,
          isError: false,
        },
      });

      expect(await within(pane()).findByText(messages.fourMInputs.none)).toBeInTheDocument();
      expect(within(pane()).getByText(t.sessions.empty)).toBeInTheDocument();
      expect(within(pane()).queryByText(t.noRecords)).not.toBeInTheDocument();
    });

    /* 구역을 먼저 그리면 4M 제목 · 받는 중 안내가 나타났다 사라진다(사용자 보고 2026-12-08). */
    it('받는 중이면 한 줄만 두고 구역 제목을 먼저 그리지 않는다', () => {
      renderPane({ crew: { data: undefined, isLoading: true, isError: false } });

      expect(within(pane()).getByRole('status')).toHaveTextContent(t.recordsLoading);
      expect(within(pane()).queryByText(messages.fourMInputs.heading)).not.toBeInTheDocument();
      expect(within(pane()).queryByText(t.crewLoading)).not.toBeInTheDocument();
    });

    it('4M 조회만 받는 중이어도 한 줄이다 — 다 받으면 「없습니다」 한 줄로 바뀐다', async () => {
      renderPane();

      expect(within(pane()).getByRole('status')).toHaveTextContent(t.recordsLoading);
      expect(within(pane()).queryByText(messages.fourMInputs.heading)).not.toBeInTheDocument();
      expect(await within(pane()).findByText(t.noRecords)).toBeInTheDocument();
    });

    /* ⛔ 「모른다」를 「없다」로 적지 않는다. */
    it('⛔ 받지 못했으면 「없습니다」로 적지 않는다', async () => {
      renderPane({ crew: { data: undefined, isLoading: false, isError: true } });

      expect(await within(pane()).findByText(t.crewLoadError)).toBeInTheDocument();
      expect(within(pane()).queryByText(t.noRecords)).not.toBeInTheDocument();
    });
  });

  describe('없는 값', () => {
    /* 비고가 비었거나 공백뿐이면 라벨 · 「—」까지 숨긴다(#360). */
    it.each([
      ['없음', undefined],
      ['빈 글', ''],
      ['공백뿐', '  \n '],
    ])('비고가 %s 이면 줄째 숨긴다', (_name, remarks) => {
      renderPane({ workOrder: workOrder({ remarks }) });

      expect(within(pane()).queryByText(t.remarks)).not.toBeInTheDocument();
    });

    it('비고가 있으면 머리 표 마지막 줄에 줄 전체 폭으로, 줄바꿈 그대로 보인다', () => {
      renderPane({ workOrder: workOrder({ remarks: '첫 줄\n둘째 줄' }) });
      const cell = within(pane()).getByText(t.remarks).parentElement;

      expect(cell?.parentElement?.lastElementChild).toBe(cell);
      expect(cell).toHaveStyle({ '--head-span-3': '3', '--head-span-2': '2' });
      expect(cell?.querySelector('.work-order-progress-remarks')?.textContent).toBe(
        '첫 줄\n둘째 줄',
      );
    });

    /* 공장 시각(베트남, UTC+7)으로 옮겨 보인다(omf-all-around#20). */
    it('있으면 공장 시각의 날짜와 시각만 보인다', () => {
      renderPane({ workOrder: workOrder({ plannedEndAt: '2026-08-04T18:00:00+09:00' }) });

      expect(valueOf(t.plannedPeriod)).toHaveTextContent(t.period(blank, '2026-08-04 16:00'));
    });
  });

  describe('고르기 전 · 받는 중', () => {
    /* ⛔ 상세 칸을 비워 두지 않는다 — 무엇을 하면 되는지 적는다(상세 자리 유지). */
    it('고른 것이 없으면 「W/O 를 고르세요」 안내를 둔다', () => {
      renderPane({ isSelected: false, workOrder: null });

      expect(within(pane()).getByText(t.pickTitle)).toBeInTheDocument();
      expect(within(pane()).getByText(t.pickDescription)).toBeInTheDocument();
      expect(within(pane()).queryByText(t.orderQty)).not.toBeInTheDocument();
    });

    /* ⛔ 눌렀는데 아무 일도 없어 보이면 두 번 누르게 된다. */
    it('⛔ 받는 중이면 받는 중이라고 적는다', () => {
      renderPane({ workOrder: null, isLoading: true });

      expect(within(pane()).getByRole('status')).toHaveTextContent(t.loading);
    });

    /* 옆 목록에서 바로 고른다 — 팝업의 [닫기] · [이전/다음 W/O] 는 없앴다(사용자 결정 2026-12-08). */
    it('⛔ 닫기 · 앞뒤로 넘기는 단추를 두지 않는다', () => {
      renderPane();

      expect(within(pane()).queryAllByRole('button')).toHaveLength(0);
    });
  });

  describe('상세를 받지 못했을 때', () => {
    it('⛔ 빈 칸으로 두지 않고 실패를 알린다', () => {
      renderPane({ isError: true, workOrder: null });

      expect(within(pane()).getByText(t.loadError)).toBeInTheDocument();
    });

    it('실패했으면 값 자리를 그리지 않는다 — 옛 값이 남지 않게', () => {
      renderPane({ isError: true, workOrder: null });

      expect(within(pane()).queryByText(t.orderQty)).not.toBeInTheDocument();
    });
  });

  /* 이 화면에는 저장 액션이 없다 — 상세도 읽는 자리다. */
  it('⛔ 고치는 컨트롤을 두지 않는다', () => {
    renderPane();
    const panel = pane();

    for (const role of ['textbox', 'checkbox', 'combobox', 'switch'] as const) {
      expect(within(panel).queryAllByRole(role)).toHaveLength(0);
    }
  });
});
