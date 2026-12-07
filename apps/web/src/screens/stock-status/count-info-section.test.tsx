import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { CLOSABLE_SUMMARY, countDetailBody, countLineResponse } from '../stocktaking/fixtures';
import { toCountDetailView } from '../stocktaking/types';
import { CountInfoSection, type CountInfoActions } from './count-info-section';

/*
 * 「실사 정보」 제목 줄의 [재고 조정] · [마감] 과 마감이 막힌 까닭(omf-all-around#393 · PR #1881 리뷰 Major 3).
 */
const ts = messages.stocktaking.inStatus;
const CLOSE = messages.stocktaking.actions.close;

const actions = (): CountInfoActions => ({
  guard: (action) => {
    action();
  },
  onAdjust: vi.fn(),
  onClosed: vi.fn(),
  onReload: vi.fn(),
});

const renderSection = (
  summary: Parameters<typeof countDetailBody>[1],
  options: {
    withActions?: boolean;
    isActive?: boolean;
    blindCount?: boolean;
    given?: CountInfoActions;
    /** 실사 차이 조정 창이 싣는 줄(`varianceOnly`) 수 — 0 이면 남은 차이가 모두 등록 전표에 잡혀 있다. */
    adjustableLines?: number;
  } = {},
) => {
  const {
    withActions = true,
    isActive = true,
    blindCount = false,
    given = actions(),
    adjustableLines = 1,
  } = options;
  const detail = toCountDetailView(countDetailBody({ blindCount }, summary));

  renderWithProviders(
    <CountInfoSection
      detail={detail}
      isActive={isActive}
      isClosed={false}
      warehouseLabel="SAMPLE-WH-01"
      isStacked={false}
      {...(withActions ? { actions: given } : {})}
    />,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).searchParams.get('varianceOnly') === 'true',
          respond: () =>
            jsonResponse({
              items: Array.from({ length: adjustableLines }, (_, index) =>
                countLineResponse({ inventoryCountLineId: 9900 + index }),
              ),
              page: { page: 1, size: 200, total: adjustableLines },
            }),
        },
        {
          match: () => true,
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
        },
      ]),
    },
  );
};

describe('CountInfoSection — [마감] · 막힌 까닭', () => {
  it('마감 조건을 채웠으면 까닭 없이 [마감]이 켜진다', () => {
    renderSection({ ...CLOSABLE_SUMMARY, closeBlockedReasonCode: null });

    expect(screen.getByRole('button', { name: CLOSE })).toBeEnabled();
    expect(screen.queryByText(ts.closeReasons.VARIANCE_UNADJUSTED)).not.toBeInTheDocument();
  });

  /* 조정할 차이가 없으면 [재고 조정]을 잠가 두지 않고 감춘다 — [마감]만(omf-all-around#405). */
  it('조정할 차이가 없으면 [재고 조정]은 없고 [마감]만 있다', () => {
    renderSection({ ...CLOSABLE_SUMMARY, closeBlockedReasonCode: null });

    expect(screen.queryByRole('button', { name: ts.adjustVariance })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: CLOSE })).toBeInTheDocument();
  });

  it('조정이 끝나지 않은 차이가 있으면 까닭을 내고 [마감]은 막히며 [재고 조정]이 켜진다', async () => {
    renderSection({
      closable: false,
      closeBlockedReasonCode: 'VARIANCE_UNADJUSTED',
      uncountedCount: 0,
    });

    expect(screen.getByText(ts.closeReasons.VARIANCE_UNADJUSTED)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: CLOSE })).toBeDisabled();
    expect(await screen.findByRole('button', { name: ts.adjustVariance })).toBeEnabled();
  });

  it('남은 차이가 모두 결재 중 등 등록 전표에 잡혀 있으면 까닭은 그대로, [재고 조정]은 내지 않는다(omf-all-around#451)', async () => {
    renderSection(
      { closable: false, closeBlockedReasonCode: 'VARIANCE_UNADJUSTED', uncountedCount: 0 },
      { adjustableLines: 0 },
    );

    expect(screen.getByText(ts.closeReasons.VARIANCE_UNADJUSTED)).toBeInTheDocument();
    /* 목록을 다 읽은 뒤에도 없다. */
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: ts.adjustVariance })).not.toBeInTheDocument();
  });

  it('실사하지 않은 항목이 남았으면 건수 까닭만 내고 [재고 조정] · [마감]을 내지 않는다', () => {
    renderSection({
      closable: false,
      closeBlockedReasonCode: 'COUNT_REMAINING',
      uncountedCount: 3,
    });

    expect(screen.getByText(ts.closeReasons.COUNT_REMAINING(3))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CLOSE })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ts.adjustVariance })).not.toBeInTheDocument();
  });

  it('권한이 없어 조작을 넘기지 않으면 단추와 까닭을 내지 않는다(QA B4)', () => {
    renderSection(
      { closable: false, closeBlockedReasonCode: 'VARIANCE_UNADJUSTED' },
      { withActions: false },
    );

    expect(screen.queryByRole('button', { name: CLOSE })).not.toBeInTheDocument();
    expect(screen.queryByText(ts.closeReasons.VARIANCE_UNADJUSTED)).not.toBeInTheDocument();
  });

  it('블라인드가 아니면 블라인드 칸에 「—」를 낸다(QA C3)', () => {
    renderSection({ ...CLOSABLE_SUMMARY, closeBlockedReasonCode: null });

    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('블라인드 실사에서도 [재고 조정]을 내고, 창에 블라인드임을 넘긴다(omf-all-around#405)', async () => {
    const given = actions();
    renderSection(
      { closable: false, closeBlockedReasonCode: 'VARIANCE_UNADJUSTED', uncountedCount: 0 },
      { blindCount: true, given },
    );

    await userEvent.setup().click(await screen.findByRole('button', { name: ts.adjustVariance }));

    expect(given.onAdjust).toHaveBeenCalledWith(expect.objectContaining({ isBlind: true }));
  });
});
