import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { autoFinalize, READY, ROUTE, workRecordStub, type StubOptions } from './fixtures';
import type { WorkRecordLot } from './forward-contract';
import { InboundWorkRecordScreen } from './screen';

const t = messages.inboundWorkRecord;

const setup = (row: WorkRecordLot, options: StubOptions = {}) => {
  const stub = workRecordStub({ rows: [row], ...options });
  renderWithProviders(
    <SessionProvider>
      <InboundWorkRecordScreen />
    </SessionProvider>,
    { session: SYNTHETIC_SESSION, fetch: stub.fetch, route: `${ROUTE}&open=9001` },
  );
  return { ...stub, user: userEvent.setup() };
};

const drawer = async () => {
  const region = await screen.findByRole('region', { name: t.detail.label });
  await within(region).findByText(READY.inboundLotNo);
  return within(region);
};

const UNALLOCATED: WorkRecordLot = {
  ...READY,
  autoFinalize: autoFinalize({
    reasons: [{ reasonCode: 'UNALLOCATED_REMAINS', qty: 175, uomCode: 'EA' }],
  }),
};

const CUSTOMS: WorkRecordLot = {
  ...READY,
  unallocatedQty: 0,
  autoFinalize: autoFinalize({ reasons: [{ reasonCode: 'CUSTOMS_MULTIPLE' }] }),
  customsMissing: [
    {
      purchaseOrderLineId: 501,
      erpPurchaseOrderNo: 'EPO-SYN-0031',
      lineNo: 10,
      itemCode: 'SYN-CAP',
      itemName: '합성 캡',
    },
  ],
};

describe('입고 마감 확인 필요', () => {
  it('기본으로 확인할 건만 조회하고 이유를 보인다', async () => {
    const { recorded } = setup(UNALLOCATED);
    expect(await screen.findByText(t.check.unallocated('175', 'EA'))).toBeInTheDocument();
    const list = recorded.find((call) => call.url.pathname === '/logistics/inbound-lots');
    expect(list?.url.searchParams.get('needsCheck')).toBe('true');
  });

  it('자동 처리 대상이면 최종 마감 대신 초과분 확정을 보내고 화면에 보인 수량을 싣는다', async () => {
    const { user, recorded } = setup(UNALLOCATED);
    const pane = await drawer();
    expect(pane.queryByRole('button', { name: t.detail.finalize })).not.toBeInTheDocument();
    await user.click(pane.getByRole('button', { name: t.detail.confirmExcess }));
    expect(await screen.findByText(t.detail.excessConfirmed('175', 'EA'))).toBeInTheDocument();
    expect(recorded.find((call) => call.method === 'POST')?.body).toEqual({
      versionNo: READY.versionNo,
      unallocatedQty: 175,
    });
  });

  it('자동 처리 대상이 아니면 직접 최종 마감할 수 있다', async () => {
    setup({ ...UNALLOCATED, autoFinalize: autoFinalize({ stateCode: 'OFF' }) });
    const pane = await drawer();
    expect(pane.getByRole('button', { name: t.detail.finalize })).toBeEnabled();
    expect(pane.queryByRole('button', { name: t.detail.confirmExcess })).not.toBeInTheDocument();
    expect(await screen.findByText(t.check.manual)).toBeInTheDocument();
  });

  it('통관번호가 여럿이면 고른 번호를 저장한다', async () => {
    const { user, recorded } = setup(CUSTOMS, {
      customsCandidates: [
        { customsClearanceNo: 'CC2612-0001', customsClearanceSeq: 5 },
        { customsClearanceNo: 'CC2612-0002', customsClearanceSeq: 2 },
      ],
    });
    await user.click(await screen.findByRole('radio', { name: 'CC2612-0002 / 2' }));
    await user.click(screen.getByRole('button', { name: t.customs.save }));
    await waitFor(() =>
      expect(recorded.find((call) => call.method === 'PUT')?.body).toEqual({
        customsClearanceNo: 'CC2612-0002',
        customsClearanceSeq: 2,
      }),
    );
  });
});
