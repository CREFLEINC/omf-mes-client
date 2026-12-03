import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders } from '../../../test/api-harness';
import { WeeklyPlanCard } from './weekly-plan-card';
describe('주간 편성 요약 카드', () => {
  it('품목코드 · 품목명 · 생산량을 보이고 상태 칩과 번호는 두지 않는다(사용자 지시 2026-12-02)', async () => {
    const pick = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <WeeklyPlanCard
        planNo="PP-20990101-0001"
        orderNo="PD990101000001"
        itemCode="ITEM-001"
        itemName="시험 품목"
        quantity="1,000 EA"
        confirmed
        selected
        label="계획 선택"
        controls="detail"
        onSelect={pick}
      />,
    );
    const card = screen.getByRole('button', { name: '계획 선택' });
    expect(within(card).getByText('ITEM-001')).toBeVisible();
    expect(within(card).getByText('시험 품목')).toBeVisible();
    expect(within(card).getByText('1,000 EA')).toBeVisible();
    expect(within(card).queryByText('확정')).toBeNull();
    expect(within(card).queryByText('미확정')).toBeNull();
    expect(card).toHaveAttribute('data-confirmed', 'true');
    expect(card).not.toHaveTextContent('PP-20990101-0001');
    expect(card).not.toHaveTextContent('PD990101000001');
    await user.click(card);
    expect(pick).toHaveBeenCalledOnce();
  });

  it('품목을 표 제목 아래에 두는 편성은 카드에 수량만 둔다(사용자 지시 2026-12-02)', () => {
    renderWithProviders(
      <WeeklyPlanCard
        planNo="PP-20990101-0001"
        itemCode="ITEM-001"
        itemName="시험 품목"
        showItem={false}
        quantity="390 EA"
        confirmed={false}
        selected={false}
        label="계획 선택"
        controls="detail"
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '계획 선택' })).toHaveTextContent(/^390 EA$/);
  });
});
