import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { headerText } from '../../test/header-text';
import { listUrl, renderScreen, WORK_ORDER } from './screen-harness';

const t = messages.workOrderProgress;

const ORIENTATION_KEY = 'omf-mes:work-order-progress:split-orientation';

describe('WorkOrderProgressScreen', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('화면 제목과 조회 조건 구획 제목을 세우지 않는다', () => {
    renderScreen();

    expect(screen.queryByRole('heading', { name: t.title })).not.toBeInTheDocument();
    const region = screen.getByRole('region', { name: t.filters.legend });
    expect(within(region).queryByRole('heading')).not.toBeInTheDocument();
  });

  it('화면 위에 탐색 경로를 둔다 — 생산 관리 › W/O 진행현황 조회', () => {
    renderScreen();

    const crumbs = screen.getByRole('navigation', { name: messages.common.shell.breadcrumb });
    expect(within(crumbs).getByText(t.breadcrumbRoot)).toBeInTheDocument();
    expect(within(crumbs).getByText(t.title)).toBeInTheDocument();
  });

  it('⛔ 기간 없이 들어와도 조건 없는 조회를 내지 않는다', async () => {
    const { urls } = renderScreen();

    expect(await listUrl(urls)).toContain('plannedStartFrom=2026-07-01');
  });

  it('⛔ 실적 누계를 함께 받는다 — 양품·달성률이 거기서 온다', async () => {
    const { urls } = renderScreen();

    expect(await listUrl(urls)).toContain('withProgress=true');
  });

  describe('전체 건수', () => {
    it('필터 전체 건수를 서버가 준 값으로 보인다', async () => {
      renderScreen({ total: 128 });

      expect(
        await screen.findByText(messages.screenPatterns.pageNav.total(128)),
      ).toBeInTheDocument();
    });
  });

  describe('목록', () => {
    beforeEach(() => {
      window.localStorage.setItem(ORIENTATION_KEY, 'column');
    });

    it('받은 W/O 를 보인다', async () => {
      renderScreen();

      expect(await screen.findByText(/SYN-WO-0007/)).toBeInTheDocument();
    });

    it('⛔ 품목 식별자 대신 품목코드를 보인다', async () => {
      renderScreen();

      expect(await screen.findByRole('cell', { name: 'SYN-ITEM-0001' })).toBeInTheDocument();
    });

    it('상태를 마스터의 표시명으로 보인다', async () => {
      renderScreen();

      expect(await screen.findByText('진행중')).toBeInTheDocument();
    });

    it('⛔ 계획 종료가 지난 W/O 를 지연으로 판정한다', async () => {
      renderScreen();

      const line = await screen.findByRole('row', { name: /SYN-WO-0007/ });
      expect(within(line).getByText(t.list.delayed)).toBeInTheDocument();
    });

    it('아직 계획 종료가 오지 않았으면 지연이 아니다', async () => {
      renderScreen({
        workOrders: [{ ...WORK_ORDER, plannedEndAt: '2026-12-31T18:00:00+09:00' }],
      });

      const line = await screen.findByRole('row', { name: /SYN-WO-0007/ });
      expect(within(line).queryByText(t.list.delayed)).not.toBeInTheDocument();
    });

    it('목록을 받지 못하면 그 사실을 알린다', async () => {
      renderScreen({ listStatus: 500 });

      expect(await screen.findByText(t.list.loadError)).toBeInTheDocument();
    });

    it('⛔ 목록을 받지 못했으면 쪽 이동을 세우지 않는다', async () => {
      renderScreen({ listStatus: 500 });

      await screen.findByText(t.list.loadError);
      expect(screen.queryByRole('navigation', { name: t.page.label })).not.toBeInTheDocument();
    });

    it('받았으면 쪽 이동을 세운다', async () => {
      renderScreen();

      expect(await screen.findByRole('navigation', { name: t.page.label })).toBeInTheDocument();
    });

    it('저장한 배치가 없으면 위아래로 연다', async () => {
      window.localStorage.removeItem(ORIENTATION_KEY);
      renderScreen();
      await screen.findByText(/SYN-WO-0007/);

      expect(screen.getAllByRole('columnheader').map(headerText)).toContain(t.list.columns.process);
    });

    describe('좁은 목록 — 좌우 배치 · 상세 열림(사용자 결정 2026-12-08 안 A)', () => {
      beforeEach(() => {
        window.localStorage.setItem(ORIENTATION_KEY, 'row');
      });

      it('공정 · 양품 · 불량 열을 걷고 교대는 남긴다 — 걷은 값은 옆 상세 머리 표에 있다', async () => {
        renderScreen();
        await screen.findByText(/SYN-WO-0007/);
        const headers = screen.getAllByRole('columnheader').map(headerText);

        expect(headers).not.toContain(t.list.columns.itemName);
        expect(headers).toContain(t.list.columns.itemSpec);
        for (const name of [
          t.list.columns.process,
          t.list.columns.goodQty,
          t.list.columns.defectQty,
        ]) {
          expect(headers).not.toContain(name);
        }
        expect(headers[1]).toBe(t.list.columns.shift);
        expect(headers.some((header) => header.includes(t.list.columns.statusCode))).toBe(true);
      });

      it('늦은 줄은 상태 칸에 지연 칩을 둔다', async () => {
        renderScreen();

        expect(
          await screen.findByRole('cell', { name: new RegExp(`^진행중\\s*${t.list.delayed}$`) }),
        ).toBeInTheDocument();
      });

      it('상세를 접으면 열을 다 보인다', async () => {
        const { user } = renderScreen();
        await screen.findByText(/SYN-WO-0007/);

        await user.click(
          screen.getByRole('button', { name: messages.common.paneList.detailCollapse }),
        );

        expect(
          await screen.findByRole('columnheader', { name: t.list.columns.itemSpec }),
        ).toBeInTheDocument();
        expect(await screen.findByText('SYN-MODEL EU,BLACK')).toBeInTheDocument();
      });
    });
  });

  describe('요약과 상태 칩', () => {
    const SUMMARY = {
      totalCount: 128,
      statusCounts: { SYN_RUN: 100, SYN_DONE: 28 },
      goodQty: 8050,
      defectQty: 92,
      achievementRate: 0.614,
      delayedCount: 4,
    };

    it('요약 집계를 목록과 함께 받아 표 위에 보인다', async () => {
      const { urls } = renderScreen({ summary: SUMMARY });

      const region = await screen.findByRole('region', { name: t.summary.label });
      expect(within(region).getByText('8,050')).toBeInTheDocument();
      expect(
        within(region).getByText(t.summary.achievementRate).nextElementSibling,
      ).toHaveTextContent('61.4%');
      expect(await listUrl(urls)).toContain('withSummary=true');
    });

    it('요약의 상태별 건수로 상태 라디오를 놓는다 — 이름은 마스터의 표시명이다', async () => {
      renderScreen({ summary: SUMMARY });

      const group = screen.getByRole('radiogroup', { name: t.summary.statusLabel });
      expect(
        await within(group).findByRole('radio', { name: t.summary.statusChip('진행중', 100) }),
      ).toBeInTheDocument();
      expect(
        within(group).getByRole('radio', { name: t.summary.statusChip(t.summary.statusAll, 128) }),
      ).toBeChecked();
    });

    it('상태를 고르면 그 상태로 다시 조회한다', async () => {
      const { urls, user } = renderScreen({ summary: SUMMARY });

      await user.click(
        await screen.findByRole('radio', { name: t.summary.statusChip('진행중', 100) }),
      );

      await waitFor(() => {
        expect(screen.getByTestId('location')).toHaveTextContent('st=SYN_RUN');
      });
      await waitFor(() => {
        expect(urls.some((url) => url.includes('statusCode=SYN_RUN'))).toBe(true);
      });
    });

    it('⛔ 상태를 골라도 다른 상태 칩이 사라지지 않는다 — 상태를 뺀 건수를 따로 받는다', async () => {
      const { urls } = renderScreen({
        route: '/production/work-order-progress?from=2026-07-01&to=2026-07-31&st=SYN_RUN',
        summary: SUMMARY,
      });

      await waitFor(() => {
        expect(
          urls.some(
            (url) =>
              url.startsWith('/production/work-orders?') &&
              url.includes('size=1') &&
              !url.includes('statusCode='),
          ),
        ).toBe(true);
      });
      expect(
        await screen.findByRole('radio', { name: t.summary.statusChip('SYN_DONE', 28) }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('radio', { name: t.summary.statusChip('진행중', 100) }),
      ).toBeChecked();
    });

    it('⛔ 상태를 고르지 않았으면 건수를 따로 묻지 않는다', async () => {
      const { urls } = renderScreen({ summary: SUMMARY });

      await screen.findByRole('radio', { name: t.summary.statusChip('진행중', 100) });
      expect(urls.filter((url) => url.startsWith('/production/work-orders?'))).toHaveLength(1);
    });

    it('⛔ 요약이 오지 않으면 요약 줄을 그리지 않는다', async () => {
      renderScreen();

      await screen.findByText(/SYN-WO-0007/);
      expect(screen.queryByRole('region', { name: t.summary.label })).not.toBeInTheDocument();
    });
  });

  describe('보기 전환', () => {
    const view = () => screen.getByRole('group', { name: t.view.label });

    it('처음에는 표다', async () => {
      renderScreen();

      expect(await screen.findByRole('region', { name: t.list.title })).toBeInTheDocument();
      expect(within(view()).getByRole('button', { name: t.view.table })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('「일정」을 누르면 같은 결과를 날짜 축으로 보이고 주소에 적는다', async () => {
      const { user } = renderScreen();

      await user.click(within(view()).getByRole('button', { name: t.view.timeline }));

      expect(await screen.findByRole('region', { name: t.timeline.title })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: t.list.title })).not.toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('view=timeline');
    });

    it('일정 보기는 계획 시작 순으로 받는다 — 표에서 고른 정렬은 주소에 남는다', async () => {
      const { urls } = renderScreen({
        route:
          '/production/work-order-progress?from=2026-07-01&to=2026-07-31&view=timeline&sort=workOrderNo,desc',
      });

      expect(decodeURIComponent(await listUrl(urls))).toContain('sort=plannedStartAt,asc');
      expect(screen.getByTestId('location')).toHaveTextContent('sort=workOrderNo,desc');
    });

    it('줄을 고르면 옆 상세 칸이 그 W/O 로 바뀐다', async () => {
      const { user } = renderScreen({
        route: '/production/work-order-progress?from=2026-07-01&to=2026-07-31&workOrderId=7001',
        workOrders: [WORK_ORDER, { ...WORK_ORDER, workOrderId: 7002, workOrderNo: 'SYN-WO-0008' }],
      });
      const detail = await screen.findByRole('region', { name: t.detail.title });
      await waitFor(() => {
        expect(detail).toHaveTextContent('SYN-WO-0007');
      });

      await user.click(screen.getByRole('button', { name: t.list.select('SYN-WO-0008') }));

      await waitFor(() => {
        expect(screen.getByTestId('location')).toHaveTextContent('workOrderId=7002');
      });
      await waitFor(() => {
        expect(detail).toHaveTextContent('SYN-WO-0008');
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('일정 보기로 들어오면 상세를 접고 목록만 연다 — 줄을 고르면 편다', async () => {
      const { user } = renderScreen();
      const detailFold = () =>
        screen.getByRole('button', { name: messages.common.paneList.detailCollapse });

      await user.click(within(view()).getByRole('button', { name: t.view.timeline }));
      await waitFor(() => {
        expect(detailFold()).toHaveAttribute('aria-pressed', 'true');
      });

      await user.click(
        await screen.findByRole('button', { name: t.list.select(WORK_ORDER.workOrderNo) }),
      );

      await waitFor(() => {
        expect(detailFold()).toHaveAttribute('aria-pressed', 'false');
      });
    });

    it('일정 보기에서도 줄을 눌러 같은 상세 칸을 연다', async () => {
      const { user } = renderScreen({
        route: '/production/work-order-progress?from=2026-07-01&to=2026-07-31&view=timeline',
      });

      await user.click(
        await screen.findByRole('button', { name: t.list.select(WORK_ORDER.workOrderNo) }),
      );

      await waitFor(() => {
        expect(screen.getByTestId('location')).toHaveTextContent('workOrderId=7001');
      });
    });
  });
});
