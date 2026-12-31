import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  {
    materialConsumptionId: 31,
    qty: 20,
    uomId: 1,
    occurredAt: '2026-12-08T09:00:00+07:00',
    isServerMade: false,
  },
  {
    materialConsumptionId: 32,
    qty: 5,
    uomId: 1,
    occurredAt: '2026-12-08T09:10:00+07:00',
    isServerMade: false,
  },
];

interface Sent {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

const render = (
  options: {
    status?: number;
    record?: RecordedItem;
    isOnline?: boolean;
    replies?: (() => Response)[];
  } = {},
) => {
  const sent: Sent[] = [];
  const onCancelled = vi.fn();
  const stub = createStubFetch([
    {
      match: (request) => request.method === 'POST' && request.url.includes(':cancel'),
      respond: () =>
        options.replies?.shift()?.() ??
        (options.status === undefined
          ? jsonResponse({ materialConsumptionId: 31, statusCode: 'CANCELLED' })
          : jsonResponse(
              {
                errors: [
                  {
                    scope: 'field',
                    field: 'materialConsumptionId',
                    code: 'STATE_LOCKED',
                    message: '작업이 진행 중일 때만 투입을 취소할 수 있습니다.',
                  },
                ],
              },
              { status: options.status },
            )),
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
      record={options.record ?? (RECORDS[0] as RecordedItem)}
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
  it('그 투입을 사유·작업자·멱등 키와 함께 보내고, 끝나면 알린다', async () => {
    const { sent, onCancelled } = render({ record: RECORDS[1] as RecordedItem });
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
    const { sent } = render();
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
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.WRONG_LOT }));
    await userEvent.click(submit());

    expect(
      await screen.findByText('작업이 진행 중일 때만 투입을 취소할 수 있습니다.'),
    ).toBeInTheDocument();
    expect(onCancelled).not.toHaveBeenCalled();
  });
});

const START = Date.parse('2026-12-31T01:00:00Z');

const hoursLater = (hours: number): void => {
  vi.setSystemTime(START + hours * 3_600_000);
};

const LOST_BROKEN_REFUSED = [
  (): never => {
    throw new TypeError('Failed to fetch');
  },
  () => jsonResponse({ message: 'x' }, { status: 503 }),
  () => jsonResponse({ message: 'x' }, { status: 400 }),
];

const written = ({ headers, body }: Sent) => ({ key: headers.get('Idempotency-Key'), body });
const occurredAtOf = ({ body }: Sent) => (body as { occurredAt: string }).occurredAt;

const expectFresh = (next: Sent, before: Sent): void => {
  expect(written(next).key).not.toBe(written(before).key);
  expect(occurredAtOf(next)).not.toBe(occurredAtOf(before));
};

describe('투입 취소 다시 보내기', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    hoursLater(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('결과를 모르면 처음 보낸 그대로, 거절되거나 성공한 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const { sent } = render({ replies: [...LOST_BROKEN_REFUSED] });
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.WRONG_LOT }));

    for (let count = 1; count <= 5; count += 1) {
      hoursLater(count);
      await waitFor(() => {
        expect(submit()).toBeEnabled();
      });
      await userEvent.click(submit());
      await waitFor(() => {
        expect(sent).toHaveLength(count);
      });
    }

    const [first, second, third, afterRefusal, afterSuccess] = sent as [
      Sent,
      Sent,
      Sent,
      Sent,
      Sent,
    ];
    expect(written(second)).toEqual(written(first));
    expect(written(third)).toEqual(written(first));
    expectFresh(afterRefusal, third);
    expectFresh(afterSuccess, afterRefusal);
  });

  it('결과를 모르는 채 사유나 비고를 바꾸면 새 키로 보낸다', async () => {
    const [lost] = LOST_BROKEN_REFUSED;
    const { sent } = render({ replies: [lost!, lost!] });
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.WRONG_LOT }));
    await userEvent.click(submit());
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });

    hoursLater(1);
    await userEvent.click(screen.getByRole('radio', { name: t.reasons.OTHER }));
    await userEvent.type(screen.getByRole('textbox', { name: t.remarks }), 'A');
    await userEvent.click(submit());
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });

    hoursLater(2);
    await userEvent.type(screen.getByRole('textbox', { name: t.remarks }), 'B');
    await userEvent.click(submit());
    await waitFor(() => {
      expect(sent).toHaveLength(3);
    });

    const [first, second, third] = sent as [Sent, Sent, Sent];
    expectFresh(second, first);
    expectFresh(third, second);
    expect(third.body.remarks).toBe('AB');
  });
});
