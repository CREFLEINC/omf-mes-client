import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { RejectedAdjustPanel } from './rejected-adjust-panel';

const t = messages.stockStatus.rejected.adjust;

const adjustment = (
  id: number,
  approvalRequestId: number | null,
  inventoryCountId: number | null,
) => ({
  inventoryAdjustmentId: id,
  inventoryAdjustmentNo: `IA-SYN-${String(id)}`,
  inventoryCountId,
  reasonCode: 'OTHER',
  statusCode: 'REGISTERED',
  approvalRequestId,
  adjustedAt: null,
});

/**
 * 1: 반려 · 일반 조정 → 보인다 / 2: 반려 · 실사 차이 조정 → 「실사 차이 조정」으로 보인다 /
 * 3: 결재 중 → 빠진다 / 4: 결재 없음 → 빠진다.
 */
const ADJUSTMENTS = [
  adjustment(1, 601, null),
  adjustment(2, 602, 77),
  adjustment(3, 603, null),
  adjustment(4, null, null),
];
const APPROVAL: Record<string, string> = { '601': 'REJECTED', '602': 'REJECTED', '603': 'PENDING' };

const sent: URL[] = [];
const fetchStub: StubFetch = async (request) => {
  const url = new URL(request.url);
  sent.push(url);
  const approval = /\/app\/approval-requests\/(\d+)$/.exec(url.pathname);
  if (approval?.[1] !== undefined) {
    return jsonResponse({
      request: {
        approvalRequestId: Number(approval[1]),
        approvalRequestNo: `AP-${approval[1]}`,
        statusCode: APPROVAL[approval[1]],
        isMyTurn: false,
      },
      steps: [
        {
          stepNo: 1,
          approverName: '결재자',
          decisionCode: APPROVAL[approval[1]],
          decisionComment: '수량 다시 확인',
        },
      ],
    });
  }
  const detail = /\/inventory\/adjustments\/(\d+)$/.exec(url.pathname);
  if (detail?.[1] !== undefined) {
    return jsonResponse({
      inventoryAdjustment: ADJUSTMENTS.find(
        (one) => String(one.inventoryAdjustmentId) === detail[1],
      ),
      lines: [],
    });
  }
  if (url.pathname === '/inventory/adjustments') {
    return jsonResponse({
      items: ADJUSTMENTS,
      page: { page: 1, size: 200, total: ADJUSTMENTS.length },
    });
  }
  return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
};

describe('[반려 건 재상신] 「재고조정」 탭(omf-all-around#400)', () => {
  it('메뉴 범위의 미반영 전표 중 마지막 결재가 반려인 것만, 실사 차이 조정은 구분해 보인다', async () => {
    renderWithProviders(<RejectedAdjustPanel itemTypeCode={['FINISHED', 'MERCHANDISE']} />, {
      fetch: fetchStub,
    });

    const table = await screen.findByRole('table', { name: t.listLabel });
    const normal = (await within(table).findByText('IA-SYN-1')).closest('tr');
    const counted = within(table).getByText('IA-SYN-2').closest('tr');
    expect(within(table).queryByText('IA-SYN-3')).toBeNull();
    expect(within(table).queryByText('IA-SYN-4')).toBeNull();
    expect(normal).toHaveTextContent(t.kindAdjust);
    expect(counted).toHaveTextContent(t.kindCount);

    const list = sent.find((url) => url.pathname === '/inventory/adjustments');
    expect(list?.searchParams.get('statusCode')).toBe('REGISTERED');
    expect(list?.searchParams.getAll('itemTypeCode').join(',')).toBe('FINISHED,MERCHANDISE');
  });

  it('전표를 고르면 반려 의견과 [조정 상신]이 선다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RejectedAdjustPanel itemTypeCode={['RAW_MATERIAL']} />, {
      fetch: fetchStub,
    });

    const table = await screen.findByRole('table', { name: t.listLabel });
    await user.click(await within(table).findByText('IA-SYN-2'));

    expect(await screen.findByText('수량 다시 확인')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.stockStatus.adjust.submit }),
    ).toBeInTheDocument();
  });

  it('거른 반려 목록 아래에 「재고 직접 등록」 탭과 같은 쪽 넘김 줄(총 건수 · 쪽 크기)이 선다(omf-all-around#405)', async () => {
    renderWithProviders(<RejectedAdjustPanel itemTypeCode={['RAW_MATERIAL']} />, {
      fetch: fetchStub,
    });

    await screen.findByRole('table', { name: t.listLabel });
    expect(screen.getByText(messages.screenPatterns.pageNav.total(2))).toBeInTheDocument();
  });
});
