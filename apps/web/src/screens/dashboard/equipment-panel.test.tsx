import type { DashboardEquipmentDetail, DashboardEquipmentItem } from '@omf-mes/api-client';
import { ko, messages, vi } from '@omf-mes/i18n';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';

import { toEquipmentView } from './equipment';
import { expectFooterCloseOnly } from './expect-footer-close';
import {
  EquipmentBoard,
  STOPPED_GROUP_SHOWN,
  StoppedPanel,
  formatElapsed,
} from './equipment-panel';

const t = messages.dashboard.equipment;

const H = 3_600_000;
const DETAIL: DashboardEquipmentDetail = {
  equipmentId: 1,
  asOf: '2026-10-16T03:00:00Z',
  mold: { moldCode: 'M-1', moldName: '시험 금형', cavityCount: 4 },
  workOrder: { workOrderNo: 'WO-1', orderQty: 6289, producedQty: 1248, progressRate: 19.8 },
  output: { totalQty: 1248, goodQty: 1196, ngQty: 52, defectRate: 4.2 },
  time: {
    plannedMs: 10 * H,
    runningMs: 7 * H + 50 * 60_000,
    stoppedMs: H,
    noWorkMs: 70 * 60_000,
    availabilityRate: 78.3,
  },
  standardOutput: { expectedQty: 1266, differenceQty: -18, excludedSessionCount: 1 },
  defectTypes: [
    { defectCodeId: 1, defectCode: 'D1', defectName: '찍힘', qty: 30 },
    { defectCodeId: 2, defectCode: 'D2', defectName: '미성형', qty: 12 },
  ],
  untypedNgQty: 10,
  stopReasons: [
    { reasonCode: 'MOLD', reasonName: '금형 고장', durationMs: 40 * 60_000 },
    { reasonCode: null, reasonName: null, durationMs: 20 * 60_000 },
  ],
};

/** 상세 창이 열리면 설비 상세를 부른다(omf-all-around#251) — 모든 시험이 같은 응답을 받는다. */
const render = (ui: ReactElement) =>
  renderWithProviders(ui, {
    fetch: createStubFetch([
      {
        match: (request) =>
          new URL(request.url).pathname.endsWith('/app/dashboard-equipment-detail'),
        respond: () => jsonResponse(DETAIL),
      },
    ]),
  });

const item = (overrides: Partial<DashboardEquipmentItem>): DashboardEquipmentItem => ({
  equipmentId: 1,
  equipmentCode: 'EQ-01',
  equipmentName: '시험 설비 1',
  equipmentTypeCode: 'TYPE-A',
  equipmentTypeName: '100T',
  productionLineId: 10,
  productionLineName: '1라인',
  statusCode: 'RUNNING',
  statusSince: '2026-10-16T01:00:00Z',
  statusReasonCode: null,
  statusReasonName: null,
  todayTotalQty: 1200,
  todayNgQty: 6,
  defectRate: 0.7,
  standardCycleTimeSec: 32,
  currentWorkOrderNo: 'WO-1',
  currentItemCode: 'ITEM-1',
  currentItemName: '시험 품목',
  ...overrides,
});

const view = toEquipmentView({
  asOf: '2026-10-16T03:00:00Z',
  statusCounts: { RUNNING: 1, STOPPED: 1, WAITING: 1, CHANGEOVER: 0, IDLE: 0 },
  items: [
    item({}),
    item({
      equipmentId: 2,
      equipmentCode: 'EQ-02',
      productionLineId: 20,
      productionLineName: '2라인',
      statusCode: 'STOPPED',
      statusSince: '2026-10-16T01:35:00Z',
      statusReasonName: '유압 이상',
    }),
    item({
      equipmentId: 3,
      equipmentCode: 'EQ-03',
      equipmentTypeName: null,
      statusCode: 'WAITING',
      statusSince: '2026-10-16T02:50:00Z',
    }),
  ],
});

const tileOf = (code: string): HTMLElement =>
  screen.getByRole('button', { name: t.openDetail(code) });

describe('EquipmentBoard', () => {
  it('타일 — 호기 · 톤수 / 상태(가동도) / 금일 생산 / 가동이면 NG · 불량률 · C/T, 아니면 사유 · 경과', () => {
    render(<EquipmentBoard view={view} isLoading={false} isFailed={false} />);

    const running = within(tileOf('EQ-01'));
    expect(running.getByText('100T')).toBeInTheDocument();
    expect(running.getByText(t.status.RUNNING)).toBeInTheDocument();
    expect(running.getByText('1,200')).toBeInTheDocument();
    expect(
      running.getByText(`${t.ngLine('6', '0.7%')} · ${t.cycleLine('32초')}`),
    ).toBeInTheDocument();

    const stopped = within(tileOf('EQ-02'));
    expect(stopped.getByText(t.status.STOPPED)).toBeInTheDocument();
    expect(stopped.getByText('유압 이상')).toBeInTheDocument();
    expect(stopped.getByText(formatElapsed(85))).toBeInTheDocument();
    expect(tileOf('EQ-02')).toHaveClass('dash-eq-stopped');

    /* 톤수가 없으면 0이 아니라 「—」, 멈췄는데 사유가 없으면 「미등록」. */
    expect(within(tileOf('EQ-03')).getByText(t.none)).toBeInTheDocument();
    expect(within(tileOf('EQ-03')).getByText(t.reasonUnknown)).toBeInTheDocument();
  });

  it('정렬 — 정지 → 대기 → 교체 → 비가동 → 가동, 같은 상태는 코드 자연 정렬', () => {
    render(<EquipmentBoard view={view} isLoading={false} isFailed={false} />);

    const codes = screen
      .getAllByRole('button', { name: /상세 보기/ })
      .map((button) => button.querySelector('.dash-eq-code')?.textContent);
    expect(codes).toEqual(['EQ-02', 'EQ-03', 'EQ-01']);
  });

  it('라인 구분을 누르면 그 라인 타일만 남고 범례 대수도 그 범위로 바뀐다', async () => {
    const user = userEvent.setup();
    render(<EquipmentBoard view={view} isLoading={false} isFailed={false} />);

    expect(screen.getByRole('button', { name: `${t.allLines} 3` })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '2라인 1' }));

    expect(screen.queryByRole('button', { name: t.openDetail('EQ-01') })).not.toBeInTheDocument();
    expect(tileOf('EQ-02')).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: t.legend });
    expect(within(legend).getByText(t.status.STOPPED).closest('li')).toHaveTextContent('1');
    expect(within(legend).getByText(t.status.RUNNING).closest('li')).toHaveTextContent('0');
  });

  it('상세 — 머리는 코드 + 상태 배지 · 라인 · 설비 종류, 본문은 요약 띠 4칸 + 묶음(현재 작업 · 표준 대비 · 시간 · 정지 사유 · 불량 유형)이고 아래 [닫기]로 닫힌다', async () => {
    const user = userEvent.setup();
    render(<EquipmentBoard view={view} isLoading={false} isFailed={false} />);

    await user.click(tileOf('EQ-02'));
    const dialog = screen.getByRole('dialog');
    /* 머리 — 설비 이름(시험 설비 1)은 코드 · 라인과 달라 보조 줄 앞에 붙는다. 상태는 배지 하나. */
    const heading = within(dialog).getByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent('EQ-02');
    expect(heading).toHaveTextContent(t.status.STOPPED);
    expect(heading).toHaveTextContent('시험 설비 1 · 2라인 · 100T');
    for (const group of [t.groupWork, t.groupStandard, t.groupTime, t.groupStops, t.groupDefects]) {
      expect(within(dialog).getByRole('heading', { name: group })).toBeInTheDocument();
    }
    /* 요약 띠 — 대시보드 KPI 칸과 같은 부품. 멈춘 설비는 상태 지속 칸에 사유 · 시작 시각이 함께 선다. */
    /* 상세를 받으면 오늘 수량은 상세 값(실적에 설비가 비면 세션 설비로 센 수량)이다 — 창 안 막대와 같은 기준. */
    expect(await within(dialog).findByText(t.goodNote('1,196'))).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: t.todayQty })).toHaveTextContent('1,248EA');
    expect(within(dialog).getByRole('group', { name: t.defectRate })).toHaveTextContent(
      t.ngNote('52'),
    );
    const elapsed = within(dialog).getByRole('group', { name: t.elapsed });
    expect(elapsed).toHaveTextContent('유압 이상');
    expect(elapsed).toHaveTextContent(t.sinceNote('2026-10-16 08:35'));
    /* 라인 · 설비 종류 · 상태는 머리로 올려 본문에 되풀이하지 않는다. */
    expect(within(dialog).queryByText(t.line)).not.toBeInTheDocument();
    for (const label of [t.standardCycleTime, t.workOrder, t.item]) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }
    /* 오른쪽 위 X 는 없고 아래 단추 줄의 [닫기] 하나뿐(#378). */
    const close = expectFooterCloseOnly(dialog);

    /* ESC 는 브라우저의 <dialog> cancel 로 오는데 jsdom 에는 없다 — 같은 길(onClose)로 가는 [닫기]로 잰다. ESC 는 브라우저에서 확인. */
    await user.click(close);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('마우스로 연 상세를 닫아 포커스가 타일로 돌아오면 링을 숨기고, 키보드로 연 경우엔 보인다', async () => {
    const user = userEvent.setup();
    render(<EquipmentBoard view={view} isLoading={false} isFailed={false} />);

    await user.click(tileOf('EQ-02'));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: messages.common.close }),
    );
    /* 닫힌 창이 포커스를 돌려주는 길 — jsdom 에는 그 동작이 없어 같은 포커스를 직접 준다. */
    act(() => {
      tileOf('EQ-02').focus();
    });
    expect(tileOf('EQ-02')).toHaveAttribute('data-pointer-focus');

    act(() => {
      tileOf('EQ-02').blur();
    });
    expect(tileOf('EQ-02')).not.toHaveAttribute('data-pointer-focus');

    /* Esc 는 입력 방식을 바꾸지 않는다(창 닫기 키) — 다른 키를 누르면 키보드 입력으로 본다. */
    await user.keyboard('{Escape}');
    act(() => {
      tileOf('EQ-02').focus();
    });
    expect(tileOf('EQ-02')).toHaveAttribute('data-pointer-focus');
    act(() => {
      tileOf('EQ-02').blur();
    });
    await user.keyboard('{Enter}');
    act(() => {
      tileOf('EQ-02').focus();
    });
    expect(tileOf('EQ-02')).not.toHaveAttribute('data-pointer-focus');
  });

  it('호기를 고르면 현재 작업지시 · 품목까지 상세가 열린다', async () => {
    const user = userEvent.setup();
    render(<EquipmentBoard view={view} isLoading={false} isFailed={false} />);

    await user.click(tileOf('EQ-01'));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('WO-1')).toBeInTheDocument();
    expect(within(dialog).getByText('ITEM-1 시험 품목')).toBeInTheDocument();
    /* 가동 중이면 상태 사유 자리를 두지 않는다. */
    expect(within(dialog).queryByText(t.reason)).not.toBeInTheDocument();
  });

  it('상세 창은 금형 · 진도 · 양품 · 가동 시간 · 표준 C/T 기준 생산량 · 불량 유형 · 작업 중 정지 사유를 보인다(#251)', async () => {
    const user = userEvent.setup();
    render(<EquipmentBoard view={view} isLoading={false} isFailed={false} />);

    await user.click(tileOf('EQ-01'));
    const dialog = screen.getByRole('dialog');
    expect(
      await within(dialog).findByText(t.moldValue('M-1', '시험 금형', '4')),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(t.progressValue('1,248', '6,289', '19.8%')),
    ).toBeInTheDocument();
    /* 가동률은 요약 띠, 시간 분포는 100% 누적 막대의 범례(가동 · 작업 중 정지 · 작업 없음). */
    expect(within(dialog).getByRole('group', { name: t.availabilityRate })).toHaveTextContent(
      '78.3%',
    );
    expect(within(dialog).getByRole('group', { name: t.todayQty })).toHaveTextContent(
      t.goodNote('1,196'),
    );
    const time = within(dialog).getByRole('region', { name: t.groupTime });
    expect(time).toHaveTextContent(`${t.runningTime}${formatElapsed(470)}`);
    expect(time).toHaveTextContent(`${t.stoppedInWork}${formatElapsed(60)}`);
    expect(time).toHaveTextContent(`${t.noWorkTime}${formatElapsed(70)}`);
    const standard = within(dialog).getByRole('region', { name: t.groupStandard });
    expect(standard).toHaveTextContent(`${t.standardQty}1,266 EA`);
    expect(standard).toHaveTextContent(`${t.actualQty}1,248 EA`);
    expect(standard).toHaveTextContent(t.differenceLine('-18'));
    expect(standard).toHaveTextContent(t.excludedSessions('1'));
    const defects = within(dialog).getByRole('region', { name: t.groupDefects });
    expect(defects).toHaveTextContent('찍힘30 EA');
    expect(defects).toHaveTextContent(t.untypedQty('10'));
    /* 설비가 빈 실적이 빠진다는 사실은 제목 옆 ⓘ 의 설명이다(관리웹 정리 시안 A). */
    expect(within(defects).getByRole('button', { name: t.unassignedNote })).toBeInTheDocument();
    expect(within(defects).queryByText(t.unassignedNote)).toBeNull();
    const stops = within(dialog).getByRole('region', { name: t.groupStops });
    expect(stops).toHaveTextContent(`금형 고장${formatElapsed(40)}`);
    /* 사유 없는 정지는 「사유 미등록」. */
    expect(stops).toHaveTextContent(`${t.reasonUnknown}${formatElapsed(20)}`);
  });

  it('작업지시가 없으면 「진행 중인 작업이 없습니다.」 한 줄', async () => {
    const user = userEvent.setup();
    render(
      <EquipmentBoard
        view={toEquipmentView({
          asOf: '2026-10-16T03:00:00Z',
          statusCounts: { RUNNING: 0, STOPPED: 0, WAITING: 0, CHANGEOVER: 0, IDLE: 1 },
          items: [
            item({
              statusCode: 'IDLE',
              currentWorkOrderNo: null,
              currentItemCode: null,
              currentItemName: null,
            }),
          ],
        })}
        isLoading={false}
        isFailed={false}
      />,
    );

    await user.click(tileOf('EQ-01'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(t.noWork)).toBeInTheDocument();
    expect(within(dialog).queryByText(t.workOrder)).not.toBeInTheDocument();
  });

  it('섹션이 오지 않음 · 설비 없음 · 첫 조회 실패를 서로 다른 말로 보인다', () => {
    const { rerender } = render(<EquipmentBoard view={null} isLoading={false} isFailed={false} />);
    expect(screen.getByText(t.absent)).toBeInTheDocument();

    rerender(<EquipmentBoard view={null} isLoading={false} isFailed />);
    expect(screen.getByText(t.failed)).toBeInTheDocument();

    rerender(
      <EquipmentBoard
        view={toEquipmentView({
          asOf: '2026-10-16T03:00:00Z',
          statusCounts: { RUNNING: 0, STOPPED: 0, WAITING: 0, CHANGEOVER: 0, IDLE: 0 },
          items: [],
        })}
        isLoading={false}
        isFailed={false}
      />,
    );
    expect(screen.getByText(t.empty)).toBeInTheDocument();
  });
});

describe('StoppedPanel', () => {
  it('정지 · 대기 · 교체 · 비가동 그룹별 대수, 줄은 호기(톤수) · 사유 · 경과 — 빈 그룹도 「0대」(사용자 지시 2026-10-19)', () => {
    render(<StoppedPanel view={view} isLoading={false} isFailed={false} />);

    const stoppedGroup = screen.getByRole('region', { name: t.status.STOPPED });
    expect(within(stoppedGroup).getByText(t.countOf('1'))).toBeInTheDocument();
    const row = within(stoppedGroup).getByRole('listitem');
    /* 코드 굵게 · 설비 종류는 작은 보조 글로 따로. */
    expect(within(row).getByText('EQ-02')).toHaveClass('dash-stopped-code');
    expect(within(row).getByText('100T')).toHaveClass('dash-stopped-type');
    expect(within(row).getByText('유압 이상')).toBeInTheDocument();
    expect(within(row).getByText(formatElapsed(85))).toBeInTheDocument();

    expect(screen.getByRole('region', { name: t.status.WAITING })).toBeInTheDocument();
    const empty = screen.getByRole('region', { name: t.status.CHANGEOVER });
    expect(within(empty).getByText(t.countOf('0'))).toBeInTheDocument();
    expect(within(empty).queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('제목 · 열 제목, 사유 미등록은 보조 글 · 사유는 말줄임 없이', () => {
    render(<StoppedPanel view={view} isLoading={false} isFailed={false} />);

    expect(screen.getByText(t.stoppedTitle)).toBeInTheDocument();
    expect(t.stoppedTitle).toBe('가동 외 설비 현황');
    expect(screen.getByText(t.stoppedElapsedColumn)).toBeInTheDocument();
    /* 사유는 말줄임 없이 그대로(줄바꿈) — 사용자 지시 2026-10-16. */
    expect(screen.getByText('유압 이상')).toHaveClass('dash-stopped-reason');
    expect(screen.getByText(t.reasonUnknown)).toHaveClass('dash-stopped-reason-none');
  });

  it('줄을 누르면 설비 상세 창이 열린다', async () => {
    const user = userEvent.setup();
    render(<StoppedPanel view={view} isLoading={false} isFailed={false} />);

    await user.click(screen.getByRole('button', { name: new RegExp(`^${t.openDetail('EQ-02')}`) }));
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('EQ-02');
  });

  it(`그룹당 ${String(STOPPED_GROUP_SHOWN)}행 — 넘으면 오래 멈춘 순으로 자르고 「다른 설비 n대 보기」는 숨겨진 설비만 팝업에 보인다(사용자 지시 2026-10-19)`, async () => {
    const user = userEvent.setup();
    const five = toEquipmentView({
      asOf: '2026-10-16T03:00:00Z',
      statusCounts: { RUNNING: 0, STOPPED: 5, WAITING: 0, CHANGEOVER: 0, IDLE: 0 },
      items: [1, 2, 3, 4, 5].map((index) =>
        item({
          equipmentId: index,
          equipmentCode: `S-${String(index)}`,
          statusCode: 'STOPPED',
          /* 번호가 클수록 오래 멈췄다. */
          statusSince: `2026-10-16T0${String(3 - Math.ceil(index / 2))}:${index % 2 === 0 ? '00' : '30'}:00Z`,
          statusReasonName: '합성 사유',
        }),
      ),
    });
    render(<StoppedPanel view={five} isLoading={false} isFailed={false} />);

    const group = screen.getByRole('region', { name: t.status.STOPPED });
    expect(within(group).getByText(t.countOf('5'))).toBeInTheDocument();
    const rows = within(group).getAllByRole('listitem');
    expect(rows).toHaveLength(STOPPED_GROUP_SHOWN);
    expect(rows[0]).toHaveTextContent('S-5');

    await user.click(within(group).getByRole('button', { name: t.stoppedMore('4') }));
    const dialog = screen.getByRole('dialog', {
      name: new RegExp(`^${t.stoppedGroupCaption(t.status.STOPPED)}`),
    });
    expect(dialog).toHaveTextContent(t.stoppedMoreCount('4'));
    expectFooterCloseOnly(dialog);
    const moreRows = within(dialog).getAllByRole('button', { name: /상세 보기/ });
    /* 미리 보인 S-5 는 빠지고 나머지 S-4 · S-3 · S-2 · S-1 만 — 목록 줄, 상태 배지는 되풀이하지 않는다. */
    expect(moreRows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('S-4'),
      expect.stringContaining('S-3'),
      expect.stringContaining('S-2'),
      expect.stringContaining('S-1'),
    ]);
    expect(moreRows[0]).toHaveTextContent('합성 사유');
    expect(within(dialog).queryByText(t.status.STOPPED)).not.toBeInTheDocument();

    await user.click(moreRows[3]!);
    expect(screen.getByRole('heading', { level: 2, name: /S-1/ })).toBeInTheDocument();
  });

  it('마우스로 연 상세를 닫아 줄로 포커스가 돌아오면 링을 숨긴다(설비 타일과 같은 규칙)', async () => {
    const user = userEvent.setup();
    render(<StoppedPanel view={view} isLoading={false} isFailed={false} />);
    const row = screen.getByRole('button', { name: new RegExp(`^${t.openDetail('EQ-02')}`) });

    await user.click(row);
    await user.keyboard('{Escape}');
    act(() => {
      row.focus();
    });
    expect(row).toHaveAttribute('data-pointer-focus');
  });

  it('모두 가동이면 「멈춘 설비 없음」', () => {
    render(
      <StoppedPanel
        view={toEquipmentView({
          asOf: '2026-10-16T03:00:00Z',
          statusCounts: { RUNNING: 1, STOPPED: 0, WAITING: 0, CHANGEOVER: 0, IDLE: 0 },
          items: [item({})],
        })}
        isLoading={false}
        isFailed={false}
      />,
    );

    expect(screen.getByText(t.stoppedEmpty)).toBeInTheDocument();
  });

  it('경과 시간은 시 · 분으로 적는다', () => {
    expect(formatElapsed(85)).toBe('1시간 25분');
    expect(formatElapsed(7)).toBe('7분');
    expect(formatElapsed(null)).toBe(t.none);
  });
});

describe('EquipmentBoard — 8대 표시 · 전체 보기', () => {
  const many = toEquipmentView({
    asOf: '2026-10-16T03:00:00Z',
    statusCounts: { RUNNING: 19, STOPPED: 1, WAITING: 0, CHANGEOVER: 0, IDLE: 0 },
    items: Array.from({ length: 20 }, (_, index) =>
      item({
        equipmentId: index + 1,
        equipmentCode: `E-1-${String(index + 1)}`,
        statusCode: index === 14 ? 'STOPPED' : 'RUNNING',
      }),
    ),
  });

  it('최대 8대(4열 × 2행) — 멈춘 호기가 맨 앞, 코드는 자연 정렬(E-1-2 < E-1-10), 「전체 20대 중 8대 표시」', () => {
    render(<EquipmentBoard view={many} isLoading={false} isFailed={false} />);

    const codes = screen
      .getAllByRole('button', { name: /상세 보기/ })
      .map((button) => button.querySelector('.dash-eq-code')?.textContent);
    expect(codes).toHaveLength(8);
    expect(codes.slice(0, 4)).toEqual(['E-1-15', 'E-1-1', 'E-1-2', 'E-1-3']);
    expect(screen.getByText(t.shownOf('20', '8'))).toBeInTheDocument();
  });

  it('「전체 설비 보기」 — 창에 20대 전부, 타일을 누르면 상세가 그 위에 열린다', async () => {
    const user = userEvent.setup();
    render(<EquipmentBoard view={many} isLoading={false} isFailed={false} />);

    await user.click(screen.getByRole('button', { name: t.showAll }));
    const dialog = screen.getByRole('dialog', { name: t.allTitle('20') });
    expectFooterCloseOnly(dialog);
    const tiles = within(dialog).getAllByRole('button', { name: /상세 보기/ });
    expect(tiles).toHaveLength(20);

    await user.click(within(dialog).getByRole('button', { name: t.openDetail('E-1-20') }));
    expect(
      screen.getByRole('heading', { level: 2, name: new RegExp('^E-1-20') }),
    ).toBeInTheDocument();
  });

  it('같은 이름의 라인이 여럿이면 라인 번호로 가른다', () => {
    const twin = toEquipmentView({
      asOf: '2026-10-16T03:00:00Z',
      statusCounts: { RUNNING: 2, STOPPED: 0, WAITING: 0, CHANGEOVER: 0, IDLE: 0 },
      items: [
        item({ equipmentId: 1, productionLineId: 3, productionLineName: 'PERF' }),
        item({ equipmentId: 2, productionLineId: 7, productionLineName: 'PERF' }),
      ],
    });
    render(<EquipmentBoard view={twin} isLoading={false} isFailed={false} />);

    expect(screen.getByRole('button', { name: 'PERF · 3 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PERF · 7 1' })).toBeInTheDocument();
  });
});

/* omf-all-around#429 — 숫자와 단위: 한국어는 붙여 쓰고(「0대」) 베트남어는 띄어 쓴다(「0 máy」). */
describe('숫자 + 단위 띄어쓰기', () => {
  it('설비 대수 · 부적합 건수가 언어마다 맞게 붙는다', () => {
    expect(ko.dashboard.equipment.countOf('0')).toBe('0대');
    expect(vi.dashboard.equipment.countOf('0')).toBe('0 máy');
    expect(ko.dashboard.quality.countOf('3')).toBe('3건');
    expect(vi.dashboard.quality.countOf('3')).toBe('3 yêu cầu');
  });
});
