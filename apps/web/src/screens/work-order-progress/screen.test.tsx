import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { headerText } from '../../test/header-text';
import { listUrl, renderScreen } from './screen-harness';

const t = messages.workOrderProgress;

const ORIENTATION_KEY = 'omf-mes:work-order-progress:split-orientation';

describe('WorkOrderProgressScreen', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('⛔ 기간 없이 들어와도 조건 없는 조회를 내지 않는다', async () => {
    const { urls } = renderScreen();

    expect(await listUrl(urls)).toContain('plannedStartFrom=2026-07-01');
  });

  it('⛔ 실적 누계를 함께 받는다 — 양품·달성률이 거기서 온다', async () => {
    const { urls } = renderScreen();

    expect(await listUrl(urls)).toContain('withProgress=true');
  });

  describe('목록', () => {
    beforeEach(() => {
      window.localStorage.setItem(ORIENTATION_KEY, 'column');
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
  });

  describe('보기 전환', () => {
    const view = () => screen.getByRole('group', { name: t.view.label });

    it('일정 보기는 계획 시작 순으로 받는다 — 표에서 고른 정렬은 주소에 남는다', async () => {
      const { urls } = renderScreen({
        route:
          '/production/work-order-progress?from=2026-07-01&to=2026-07-31&view=timeline&sort=workOrderNo,desc',
      });

      expect(decodeURIComponent(await listUrl(urls))).toContain('sort=plannedStartAt,asc');
      expect(screen.getByTestId('location')).toHaveTextContent('sort=workOrderNo,desc');
    });
  });
});
