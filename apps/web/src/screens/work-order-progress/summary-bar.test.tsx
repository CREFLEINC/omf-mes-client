import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SummaryBar } from './summary-bar';
import type { WorkOrderListSummary } from './types';

const t = messages.workOrderProgress.summary;

const summary = (overrides: Partial<WorkOrderListSummary> = {}): WorkOrderListSummary => ({
  totalCount: 128,
  statusCounts: { SYN_RUN: 100, SYN_DONE: 28 },
  goodQty: 8050,
  defectQty: 92,
  holdQty: 0,
  scrapQty: 0,
  reworkQty: 0,
  achievementRate: 0.614,
  delayedCount: 4,
  undeterminableDelayCount: 0,
  ...overrides,
});

const renderBar = (...given: [WorkOrderListSummary | undefined] | []) => {
  render(<SummaryBar summary={given.length === 0 ? summary() : given[0]} />);

  return screen.queryByRole('region', { name: t.label });
};

const valueOf = (label: string): HTMLElement => {
  const value = screen.getByText(label).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`「${label}」 값 칸이 없습니다.`);

  return value;
};

describe('SummaryBar', () => {
  it('서버가 준 전체 건수 · 수량 · 지연 건수를 보인다', () => {
    renderBar();

    expect(valueOf(t.total)).toHaveTextContent('128');
    expect(valueOf(t.goodQty)).toHaveTextContent('8,050');
    expect(valueOf(t.defectQty)).toHaveTextContent('92');
    expect(valueOf(t.delayed)).toHaveTextContent('4');
  });

  it('전체 불량률을 불량 ÷ 생산 수량으로 보인다', () => {
    renderBar(summary({ goodQty: 900, defectQty: 50, holdQty: 20, scrapQty: 20, reworkQty: 10 }));

    expect(valueOf(t.defectRate)).toHaveTextContent('5%');
  });

  it('생산 수량이 0 이면 불량률 칸을 열지 않는다', () => {
    renderBar(summary({ goodQty: 0, defectQty: 0 }));

    expect(screen.queryByText(t.defectRate)).not.toBeInTheDocument();
  });

  it('달성률을 막대 없이 숫자로 보인다', () => {
    renderBar();

    expect(valueOf(t.achievementRate)).toHaveTextContent('61.4%');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('보류 · 스크랩 · 재작업 · 판정 불가는 값이 있을 때만 연다', () => {
    renderBar();
    for (const label of [t.holdQty, t.scrapQty, t.reworkQty, t.undeterminable]) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });

  it('값이 있으면 그 칸을 연다', () => {
    renderBar(summary({ holdQty: 4, undeterminableDelayCount: 2 }));

    expect(valueOf(t.holdQty)).toHaveTextContent('4');
    expect(valueOf(t.undeterminable)).toHaveTextContent('2');
    expect(screen.queryByText(t.scrapQty)).not.toBeInTheDocument();
  });

  it('지연이 있을 때만 빨갛게 적는다', () => {
    const { unmount } = render(<SummaryBar summary={summary()} />);
    expect(valueOf(t.delayed)).toHaveClass('work-order-progress-late');
    expect(valueOf(t.delayed).parentElement).toHaveClass('is-alert');
    expect(valueOf(t.delayed).parentElement?.querySelectorAll('dd')).toHaveLength(1);
    unmount();

    render(<SummaryBar summary={summary({ delayedCount: 0 })} />);
    expect(valueOf(t.delayed)).not.toHaveClass('work-order-progress-late');
    expect(valueOf(t.delayed).parentElement).not.toHaveClass('is-alert');
    expect(valueOf(t.delayed)).toHaveTextContent('0');
  });

  it('⛔ 요약을 받지 못했으면 줄째 그리지 않는다', () => {
    expect(renderBar(undefined)).toBeNull();
  });

  it('서버가 주지 않은 값의 칸은 만들지 않는다 — 0 으로 메우지 않는다', () => {
    render(<SummaryBar summary={{ totalCount: 3, statusCounts: {} }} />);

    expect(valueOf(t.total)).toHaveTextContent('3');
    for (const label of [t.achievementRate, t.goodQty, t.defectQty, t.delayed]) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });
});
