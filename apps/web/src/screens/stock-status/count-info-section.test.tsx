import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { CLOSABLE_SUMMARY, countDetailBody } from '../stocktaking/fixtures';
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
  options: { withActions?: boolean; isActive?: boolean; blindCount?: boolean } = {},
) => {
  const { withActions = true, isActive = true, blindCount = false } = options;
  const detail = toCountDetailView(countDetailBody({ blindCount }, summary));

  renderWithProviders(
    <CountInfoSection
      detail={detail}
      isActive={isActive}
      isClosed={false}
      warehouseLabel="SAMPLE-WH-01"
      isStacked={false}
      {...(withActions ? { actions: actions() } : {})}
    />,
    { fetch: createStubFetch([{ match: () => true, respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }) }]) },
  );
};

describe('CountInfoSection — [마감] · 막힌 까닭', () => {
  it('마감 조건을 채웠으면 까닭 없이 [마감]이 켜진다', () => {
    renderSection({ ...CLOSABLE_SUMMARY, closeBlockedReasonCode: null });

    expect(screen.getByRole('button', { name: CLOSE })).toBeEnabled();
    expect(screen.queryByText(ts.closeReasons.VARIANCE_UNADJUSTED)).not.toBeInTheDocument();
  });

  it('조정이 끝나지 않은 차이가 있으면 까닭을 내고 [마감]은 막히며 [재고 조정]이 켜진다', () => {
    renderSection({ closable: false, closeBlockedReasonCode: 'VARIANCE_UNADJUSTED', uncountedCount: 0 });

    expect(screen.getByText(ts.closeReasons.VARIANCE_UNADJUSTED)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: CLOSE })).toBeDisabled();
    expect(screen.getByRole('button', { name: ts.adjustVariance })).toBeEnabled();
  });

  it('실사하지 않은 항목이 남았으면 건수 까닭만 내고 [재고 조정] · [마감]을 내지 않는다', () => {
    renderSection({ closable: false, closeBlockedReasonCode: 'COUNT_REMAINING', uncountedCount: 3 });

    expect(screen.getByText(ts.closeReasons.COUNT_REMAINING(3))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CLOSE })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ts.adjustVariance })).not.toBeInTheDocument();
  });

  it('권한이 없어 조작을 넘기지 않으면 단추와 까닭을 내지 않는다(QA B4)', () => {
    renderSection({ closable: false, closeBlockedReasonCode: 'VARIANCE_UNADJUSTED' }, { withActions: false });

    expect(screen.queryByRole('button', { name: CLOSE })).not.toBeInTheDocument();
    expect(screen.queryByText(ts.closeReasons.VARIANCE_UNADJUSTED)).not.toBeInTheDocument();
  });

  it('블라인드가 아니면 블라인드 칸에 「—」를 낸다(QA C3)', () => {
    renderSection({ ...CLOSABLE_SUMMARY, closeBlockedReasonCode: null });

    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
