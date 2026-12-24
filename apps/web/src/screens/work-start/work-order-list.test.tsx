import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { WorkOrderList } from './work-order-list';

const t = messages.workStart.list;

const base = {
  workOrders: undefined,
  isAsked: true,
  isLoading: false,
  isError: false,
  total: undefined,
  scope: 'default' as const,
  equipmentName: '합성 프레스 1호기',
  isEquipmentUnknown: false,
  selectedId: null,
  onSelect: () => undefined,
  onScopeChange: () => undefined,
  onRetry: () => undefined,
  uomCodeOf: () => null,
};

describe('P-02-01 작업지시 목록 — 「없다」와 「모른다」를 가른다', () => {
  it('옛 설비로 물어 실패하면 서버 문구와 [다시 시작]을 준다', async () => {
    const onRestart = vi.fn();
    const onRetry = vi.fn();
    render(
      <WorkOrderList
        {...base}
        isError
        staleNotice="없는 설비(#24)로 조회했습니다. POP 을 다시 시작하세요."
        onRestart={onRestart}
        onRetry={onRetry}
      />,
    );

    expect(
      screen.getByText('없는 설비(#24)로 조회했습니다. POP 을 다시 시작하세요.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.loadError)).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: messages.popChrome.staleEquipment.restart }),
    );
    expect(onRestart).toHaveBeenCalledOnce();
    expect(onRetry).not.toHaveBeenCalled();
  });
});
