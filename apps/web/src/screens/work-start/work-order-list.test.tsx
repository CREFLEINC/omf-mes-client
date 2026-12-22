import { messages, setLocale } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
  it('받는 중에는 받는 중이라고 말한다', () => {
    render(<WorkOrderList {...base} isLoading />);

    expect(screen.getByText(t.loading)).toBeInTheDocument();
    expect(screen.queryByText(t.empty('합성 프레스 1호기'))).not.toBeInTheDocument();
  });

  it('다 받고 나서 비어 있을 때만 「없습니다」로 말한다', () => {
    render(<WorkOrderList {...base} workOrders={[]} />);

    expect(screen.getByText(t.empty('합성 프레스 1호기'))).toBeInTheDocument();
    expect(screen.queryByText(t.loading)).not.toBeInTheDocument();
  });

  it('설비 없는 단말의 빈 목록은 전체 목록 문구로 말하고 설비를 고르라고 하지 않는다', () => {
    render(<WorkOrderList {...base} equipmentName={null} isEquipmentMissing workOrders={[]} />);

    expect(screen.getByText(t.emptyAll)).toBeInTheDocument();
    expect(screen.queryByText(t.emptyHint)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty(t.scopeEquipmentUnknown))).not.toBeInTheDocument();
  });

  it('묻지 않았으면 없다고도 받는 중이라고도 하지 않는다', () => {
    render(<WorkOrderList {...base} isAsked={false} />);

    expect(screen.queryByText(t.loading)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty('합성 프레스 1호기'))).not.toBeInTheDocument();
  });

  it('실패는 사유와 다시 시도할 경로를 함께 준다', () => {
    render(<WorkOrderList {...base} isError />);

    expect(screen.getByText(t.loadError)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.retry })).toBeInTheDocument();
  });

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

describe('P-02-01 작업지시 카드 — T-P-W 카드 정보', () => {
  const row = (workOrderId: number, statusCode: string) => ({
    workOrderId,
    workOrderNo: `SYN-WO-${String(workOrderId)}`,
    productionPlanId: 1,
    routingOperationId: 1,
    itemId: 1,
    itemCode: 'SYN-ITEM-01',
    itemName: '합성 하우징',
    processName: '합성 사출',
    orderQty: 500,
    uomId: 1,
    workOrderTypeCode: 'NORMAL',
    statusCode,
    priorityNo: 100,
    plannedEquipmentId: 1,
    progress: { goodQty: 120, achievementRate: 0.24, completionJudgmentCode: 'UNDER' as const },
  });

  it('상태 이름, 품목, 공정, 실적과 지시를 보이고 코드값은 보이지 않는다', () => {
    render(<WorkOrderList {...base} workOrders={[row(1, 'IN_PROGRESS')]} />);

    expect(screen.getByText(t.status.inProgress)).toBeInTheDocument();
    expect(screen.queryByText('IN_PROGRESS')).not.toBeInTheDocument();
    expect(screen.getByText('SYN-ITEM-01')).toBeInTheDocument();
    expect(screen.getByText('합성 하우징')).toBeInTheDocument();
    expect(screen.getByText('합성 사출')).toBeInTheDocument();
    expect(screen.getByText('120 / 500')).toBeInTheDocument();
  });

  it('품목명을 제목으로 두고 그 아래에 품목코드 · W/O 번호 · 공정 · 설비 · 계획 시작 · 수량을 보인다', () => {
    render(
      <WorkOrderList
        {...base}
        uomCodeOf={() => 'EA'}
        workOrders={[
          {
            ...row(1, 'IN_PROGRESS'),
            plannedEquipmentCode: 'SYN-PRS-01',
            plannedEquipmentName: '합성 프레스 1호기',
            plannedStartAt: '2026-09-02T08:00:00+09:00',
          },
        ]}
      />,
    );

    const card = screen.getByRole('button', { name: t.select('SYN-WO-1') });
    const head = card.querySelector('.pu-item-top') as HTMLElement;
    expect(within(head).getByText('합성 하우징')).toBeInTheDocument();
    expect(within(head).getByText(t.status.inProgress)).toBeInTheDocument();
    [
      'SYN-ITEM-01',
      'SYN-WO-1',
      '합성 사출',
      '합성 프레스 1호기 (SYN-PRS-01)',
      '09-02 06:00',
      '120 / 500 EA',
    ].forEach((text) => {
      expect(within(card).getByText(text)).toBeInTheDocument();
    });
  });

  it('품목명이 없으면 품목코드를 제목으로 쓴다', () => {
    render(
      <WorkOrderList {...base} workOrders={[{ ...row(1, 'RELEASED'), itemName: undefined }]} />,
    );

    const card = screen.getByRole('button', { name: t.select('SYN-WO-1') });
    const head = card.querySelector('.pu-item-top') as HTMLElement;
    expect(within(head).getByText('SYN-ITEM-01')).toBeInTheDocument();
  });

  describe('공정 · 설비의 베트남어 이름', () => {
    afterEach(() => setLocale('ko'));

    const named = {
      ...row(1, 'IN_PROGRESS'),
      processNameVi: 'Ép phun',
      plannedEquipmentCode: 'SYN-PRS-01',
      plannedEquipmentName: '합성 프레스 1호기',
      plannedEquipmentNameVi: 'Máy ép số 1',
    };

    it('베트남어 화면은 베트남어 이름을 보인다', () => {
      setLocale('vi');
      render(<WorkOrderList {...base} workOrders={[named]} />);

      expect(screen.getByText('Ép phun')).toBeInTheDocument();
      expect(screen.getByText('Máy ép số 1 (SYN-PRS-01)')).toBeInTheDocument();
      expect(screen.queryByText('합성 사출')).not.toBeInTheDocument();
    });

    it('한국어 화면은 한국어 이름 그대로다', () => {
      render(<WorkOrderList {...base} workOrders={[named]} />);

      expect(screen.getByText('합성 사출')).toBeInTheDocument();
      expect(screen.getByText('합성 프레스 1호기 (SYN-PRS-01)')).toBeInTheDocument();
    });

    it('베트남어 이름이 없으면 베트남어 화면도 한국어 이름을 보인다', () => {
      setLocale('vi');
      render(
        <WorkOrderList
          {...base}
          workOrders={[{ ...named, processNameVi: null, plannedEquipmentNameVi: null }]}
        />,
      );

      expect(screen.getByText('합성 사출')).toBeInTheDocument();
      expect(screen.getByText('합성 프레스 1호기 (SYN-PRS-01)')).toBeInTheDocument();
    });
  });

  it('실적을 못 받으면 지시 수량만 보인다', () => {
    const { progress: _ignored, ...withoutProgress } = row(1, 'RELEASED');

    render(<WorkOrderList {...base} uomCodeOf={() => 'EA'} workOrders={[withoutProgress]} />);

    const card = screen.getByRole('button', { name: t.select('SYN-WO-1') });
    expect(within(card).getByText('500 EA')).toBeInTheDocument();
  });

  it('서버가 준 계획 시작 일시 순서를 그대로 둔다', () => {
    render(<WorkOrderList {...base} workOrders={[row(1, 'RELEASED'), row(2, 'IN_PROGRESS')]} />);

    const cards = screen.getAllByRole('button', { name: /^SYN-WO-/ });
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      t.select('SYN-WO-1'),
      t.select('SYN-WO-2'),
    ]);
  });
});
