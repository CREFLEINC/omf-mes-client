import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  detailOf,
  READY,
  READY_CANDIDATES,
  ROUTE,
  workRecordStub,
  type StubOptions,
} from './fixtures';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { InboundWorkRecordScreen } from './screen';

const t = messages.inboundWorkRecord;
const te = t.editor;

const setup = (options: StubOptions = {}) => {
  const stub = workRecordStub(options);
  const { queryClient } = renderWithProviders(
    <SessionProvider>
      <InboundWorkRecordScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: stub.fetch,
      route: `${ROUTE}&open=${String(READY.inboundLotId)}`,
    },
  );
  return { ...stub, user: userEvent.setup(), queryClient };
};

const startEdit = async (user: ReturnType<typeof userEvent.setup>) => {
  const dialog = await screen.findByRole('region', { name: t.detail.label });
  await within(dialog).findByText(READY.inboundLotNo);
  await user.click(await within(dialog).findByRole('button', { name: t.detail.editMatch }));
  return dialog;
};

const qtyInput = (dialog: HTMLElement, line: string) =>
  within(dialog).getByRole('textbox', { name: te.qtyLabel(line) });

const typeQty = async (
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  line: string,
  value: string,
) => {
  const input = qtyInput(dialog, line);
  await user.clear(input);
  if (value !== '') await user.type(input, value);
};

describe('W-01-16 매칭 수정', () => {
  it('US8-3 P/O 없음 175 를 마감 뒤 열린 라인으로 옮기면 P/O 없음이 0 이 되고, 0 인 라인 없이 저장한 뒤 받은 양이 표에 반영된다', async () => {
    let saved = false;
    const { user, recorded } = setup({
      candidates: () =>
        saved
          ? READY_CANDIDATES.map((line) =>
              line.purchaseOrderLineId === 503
                ? { ...line, receivedQty: 175, thisLotQty: 175, maxQty: 500 }
                : line,
            )
          : READY_CANDIDATES,
      put: () => {
        saved = true;
        return jsonResponse(
          detailOf({
            ...READY,
            versionNo: 5,
            unallocatedQty: 0,
            poAllocations: [
              ...(READY.poAllocations ?? []),
              {
                purchaseOrderLineId: 503,
                purchaseOrderNo: 'PO-SYN-0077',
                lineNo: 10,
                orderDate: '2026-11-11',
                erpPurchaseOrderNo: null,
                qty: 175,
                excessQty: 0,
              },
            ],
          }),
        );
      },
    });

    const dialog = await startEdit(user);
    expect(within(dialog).getByRole('button', { name: t.detail.finalize })).toBeDisabled();

    await typeQty(user, dialog, '0077/10', '175');

    const match = within(dialog).getByRole('table', { name: t.detail.matchLabel });
    expect(within(match).getByText(t.detail.total('2,050', '2,050', 'EA'))).toBeVisible();
    const noneRow = within(match)
      .getAllByText(t.detail.unallocatedRow)[0]
      ?.closest('tr') as HTMLElement;
    expect(within(noneRow).getByText('0')).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: te.save }));

    expect(await screen.findByText(te.saved(READY.inboundLotNo))).toBeVisible();
    const put = recorded.find((call) => call.method === 'PUT');
    expect(put?.url.pathname).toBe('/logistics/inbound-lots/9001/po-allocations');
    expect(put?.body).toEqual({
      versionNo: READY.versionNo,
      allocations: [
        { purchaseOrderLineId: 501, qty: 300 },
        { purchaseOrderLineId: 502, qty: 1575 },
        { purchaseOrderLineId: 503, qty: 175 },
      ],
    });

    const after = await within(dialog).findByRole('table', { name: t.detail.matchLabel });
    await waitFor(() => {
      const late = within(after).getByText('PO-SYN-0077 · 10').closest('tr') as HTMLElement;
      expect(within(late).getByText('175')).toBeVisible();
    });
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(
      within(after).queryByRole('columnheader', { name: t.detail.matchColumns.remaining }),
    ).toBeNull();
    expect(within(after).queryByText(t.detail.unallocatedRow)).toBeNull();
  });

  it('US8-3 라인 한도를 넘으면 그 줄 문구가 바로 서고 저장할 수 없다', async () => {
    const { user, recorded } = setup();

    const dialog = await startEdit(user);
    await typeQty(user, dialog, '0012/10', '1700');

    expect(within(dialog).getByText(te.errorsTitle)).toBeVisible();
    expect(
      within(dialog).getByText(
        '0012/10: 한도를 초과했습니다. 입력 1,700, 한도 1,600 EA(P/O 1,500 + 허용치 100 − 이전 입하 0)',
      ),
    ).toBeVisible();
    const save = within(dialog).getByRole('button', { name: te.save });
    expect(save).toBeDisabled();
    expect(within(dialog).queryByText('오류를 고쳐야 저장할 수 있습니다')).toBeNull();
    expect(recorded.some((call) => call.method === 'PUT')).toBe(false);
  });
});
