import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import type { InspectionRequestDetail } from '../pqc-inspection/types';

import { PqcWebResultDrawer, type SaveIntent } from './web-result-drawer';

const tPqc = messages.pqcInspectionRegister.web;

const TARGET: InspectionRequestDetail = {
  inspectionRequestId: 1001,
  inspectionRequestNo: 'IR-2026-0001',
  inspectionPlanVersionId: 3001,
  workOrderId: null,
  lotId: null,
  itemId: 2001,
  targetQty: 5,
  uomId: 10,
  statusCode: 'REQUESTED',
  requestedAt: '2026-08-18T09:15:00+09:00',
  coverageFromAt: null,
  coverageToAt: null,
} as InspectionRequestDetail;

const ROW: MeasurementRow = {
  key: '1:1',
  inspectionItemSpecId: 1,
  displayNo: 1,
  itemName: '외관',
  itemCode: 'APPEARANCE',
  dataTypeCode: 'BOOLEAN',
  automaticJudgment: false,
  sampleNo: 1,
  sampleCount: 1,
  required: true,
  spec: { target: null, lower: null, upper: null, uomId: null },
  measured: null,
};

const OPTIONS = [
  { value: 'ACCEPTED', label: '합격' },
  { value: 'REJECTED', label: '불합격' },
  { value: 'HELD', label: '보류' },
];

const renderDrawer = (canConfirm = true) => {
  const sent: { intent: SaveIntent; judgment: string | undefined }[] = [];
  const fetch = createStubFetch([
    {
      match: (request) => request.method === 'GET' && request.url.includes('/app/attachments'),
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
    },
    { match: () => true, respond: () => jsonResponse({}, { status: 404 }) },
  ]);
  renderWithProviders(
    <SessionProvider>
      <PqcWebResultDrawer
        target={TARGET}
        planVersion={null}
        editing={null}
        round={1}
        rows={[ROW]}
        itemsLoading={false}
        itemJudgmentOptions={[
          { value: 'ACCEPTED', label: 'OK' },
          { value: 'REJECTED', label: 'NG' },
        ]}
        judgmentOptions={OPTIONS}
        uomCodeOf={() => 'EA'}
        isSending={false}
        fieldErrors={{}}
        saveError={null}
        canConfirm={canConfirm}
        draftSavedSeq={0}
        onSubmit={(body, intent) => sent.push({ intent, judgment: body.overallJudgmentCode })}
        onDirtyChange={() => undefined}
        onClose={() => undefined}
      />
    </SessionProvider>,
    { fetch, session: null },
  );
  return sent;
};

describe('PQC 결과 창 — IQC 와 같은 단추(#493)', () => {
  it('검사 항목이 덜 채워져도 [임시 저장]은 된다 — [제출]·[판정 확정]은 막고 안내를 보인다', async () => {
    const user = userEvent.setup();
    const sent = renderDrawer();
    const dialog = within(await screen.findByRole('dialog'));

    expect(dialog.getByRole('button', { name: messages.iqcInboundLot.drawer.save })).toBeDisabled();
    expect(
      dialog.getByRole('button', { name: messages.iqcInboundLot.confirm.open }),
    ).toBeDisabled();
    expect(dialog.getByText(tPqc.fileRequired)).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: messages.iqcInspection.result.save }));
    expect(sent).toEqual([{ intent: 'draft', judgment: undefined }]);
  });

  it('항목·판정을 다 채우면 [판정 확정]이 저장 뒤 확정 의도로 보낸다', async () => {
    const user = userEvent.setup();
    const sent = renderDrawer();
    const dialog = within(await screen.findByRole('dialog'));

    await user.click(dialog.getByRole('button', { name: 'OK' }));
    await user.click(dialog.getByRole('button', { name: '합격' }));
    await user.click(dialog.getByRole('button', { name: messages.iqcInboundLot.confirm.open }));
    expect(sent).toEqual([{ intent: 'confirm', judgment: 'ACCEPTED' }]);
  });

  it('판정 확정을 못 하면 [판정 확정]이 없고 [제출]이 주 단추다', async () => {
    renderDrawer(false);
    const dialog = within(await screen.findByRole('dialog'));

    expect(dialog.queryByRole('button', { name: messages.iqcInboundLot.confirm.open })).toBeNull();
    expect(dialog.getByRole('button', { name: messages.iqcInboundLot.drawer.save })).toBeVisible();
  });
});
