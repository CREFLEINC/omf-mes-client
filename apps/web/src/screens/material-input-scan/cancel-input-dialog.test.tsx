import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
} from '../../test/api-harness';
import { CancelInputDialog } from './cancel-input-dialog';
import type { RecordedItem } from './queries';

const t = messages.materialInputScan.cancelInput;

const RECORDS: RecordedItem[] = [
  { materialConsumptionId: 31, qty: 20, uomId: 1, occurredAt: '2026-12-08T09:00:00+07:00' },
  { materialConsumptionId: 32, qty: 5, uomId: 1, occurredAt: '2026-12-08T09:10:00+07:00' },
];

interface Sent {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

const render = (
  options: { status?: number; records?: RecordedItem[]; isOnline?: boolean } = {},
) => {
  const sent: Sent[] = [];
  const onCancelled = vi.fn();
  const stub = createStubFetch([
    {
      match: (request) => request.method === 'POST' && request.url.includes(':cancel'),
      respond: () =>
        options.status === undefined
          ? jsonResponse({ materialConsumptionId: 31, statusCode: 'CANCELLED' })
          : jsonResponse(
              {
                errors: [
                  {
                    scope: 'field',
                    field: 'materialConsumptionId',
                    code: 'STATE_LOCKED',
                    message:
                      '이 투입 뒤에 실적이 등록돼 취소할 수 없습니다 — 자재 반납으로 처리하세요.',
                  },
                ],
              },
              { status: options.status },
            ),
    },
  ]);
  const fetch: StubFetch = async (request) => {
    sent.push({
      url: request.url,
      headers: request.headers,
      body: (await request.clone().json()) as Record<string, unknown>,
    });
    return stub(request);
  };
  renderWithProviders(
    <CancelInputDialog
      workOrderId={900}
      workerNo="W-1"
      itemName="합성 자재"
      lotNo="LOT-A"
      records={options.records ?? RECORDS}
      timeOf={(iso) => iso.slice(11, 16)}
      qtyWithUnit={(qty) => `${String(qty)} EA`}
      isOnline={options.isOnline ?? true}
      onCancelled={onCancelled}
      onClose={() => undefined}
    />,
    { fetch },
  );

  return { sent, onCancelled };
};

const submit = () => screen.getByRole('button', { name: t.submit });

describe('투입 취소 창 (omf-all-around#479)', () => {
  it('투입과 사유를 고르기 전에는 [투입 취소]가 잠겨 있다', async () => {
    render();
    expect(submit()).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: t.recordLabel('09:00', '20 EA') }));
    expect(submit()).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.WRONG_LOT }));
    expect(submit()).toBeEnabled();
  });

  it('고른 투입을 사유·작업자·멱등 키와 함께 보내고, 끝나면 알린다', async () => {
    const { sent, onCancelled } = render();
    await userEvent.click(screen.getByRole('radio', { name: t.recordLabel('09:10', '5 EA') }));
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.WRONG_QTY }));
    await userEvent.click(submit());

    await waitFor(() => {
      expect(onCancelled).toHaveBeenCalledWith(RECORDS[1]);
    });
    expect(sent).toHaveLength(1);
    expect(new URL(sent[0]?.url ?? '').pathname).toMatch(
      /\/production\/material-consumptions\/32:cancel$/,
    );
    expect(sent[0]?.headers.get('X-Worker-No')).toBe('W-1');
    expect(sent[0]?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(sent[0]?.body).toMatchObject({ reasonCode: 'WRONG_QTY', remarks: null });
  });

  it('기타는 내용을 넣어야 보낼 수 있다', async () => {
    const { sent } = render({ records: [RECORDS[0] as RecordedItem] });
    /* 투입이 한 건이면 미리 골라 둔다. */
    expect(screen.getByRole('radio', { name: t.recordLabel('09:00', '20 EA') })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.OTHER }));
    expect(submit()).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: t.remarks }), '다른 LOT 스캔');
    await userEvent.click(submit());

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toMatchObject({ reasonCode: 'OTHER', remarks: '다른 LOT 스캔' });
  });

  it('서버가 거절하면 그 문구를 창 안에 보이고 닫지 않는다', async () => {
    const { onCancelled } = render({ status: 400 });
    await userEvent.click(screen.getByRole('radio', { name: t.recordLabel('09:00', '20 EA') }));
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.WRONG_LOT }));
    await userEvent.click(submit());

    expect(
      await screen.findByText(
        '이 투입 뒤에 실적이 등록돼 취소할 수 없습니다 — 자재 반납으로 처리하세요.',
      ),
    ).toBeInTheDocument();
    expect(onCancelled).not.toHaveBeenCalled();
  });

  it('연결이 끊기면 알리고 보내지 않는다', () => {
    render({ isOnline: false });
    expect(screen.getByText(t.offline)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });
});
