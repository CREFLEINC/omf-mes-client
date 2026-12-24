import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { SessionProvider, type Session } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { InboundDetail } from './inbound-detail';
import type { InboundInspection } from './inbound-queries';

const t = messages.iqcInboundLot;
const tj = messages.judgmentConfirm;
const INSPECTION_REQUEST_NO = 'TST-REQ-0501';

const session = (permissions: string[]): Session => ({
  userId: 8101,
  loginId: 'TST-LOGIN-01',
  userName: '합성 사용자',
  scopes: [{ businessUnitId: 8301 }],
  mustChangePassword: false,
  roles: [],
  permissions,
});

const lot = (lotId: number) => ({
  lotId,
  lotNo: `TST-ITEM|1000|991111|TS01|${String(lotId).padStart(4, '0')}`,
  lotQty: 1000,
  package: null,
  statusCode: 'INSPECTION_PENDING',
  goodsReceived: false,
});

const result = (seqNo: number, judgment: string | null) => ({
  inspectionResultId: 700 + seqNo,
  inspectionResultNo: `TST-IR-${String(seqNo)}`,
  seqNo,
  overallJudgmentCode: judgment,
  inspectedQty: 200,
  rejectedQty: 0,
  defectNames: [],
  matchedLotIds: [],
  inspectorName: '합성 검사자',
  inspectedAt: '2099-11-11T01:00:00Z',
  statusCode: 'DRAFT',
  confirmCycle: null,
  acceptedQty: 0,
  heldQty: 0,
  matchedLotNos: [],
  reinspectionReasonCode: null,
  reinspectionReasonName: null,
  versionNo: 2,
});

const base = (over: Partial<InboundInspection> = {}): InboundInspection =>
  ({
    inspectionRequestId: 501,
    inspectionRequestNo: 'TST-REQ-0501',
    inspectionTypeCode: 'IQC',
    targetTypeCode: 'INBOUND_LOT',
    targetId: 77,
    itemId: 31,
    targetQty: 2000,
    uomId: 1,
    statusCode: 'IN_PROGRESS',
    requestedAt: '2099-11-11T01:00:00Z',
    versionNo: 5,
    inboundLotId: 77,
    inboundLotNo: 'IL-20991111-0003',
    inboundLotVersionNo: 4,
    confirmedAt: null,
    overallJudgmentCode: null,
    previewJudgmentCode: 'ACCEPTED',
    lots: [lot(1), lot(2)],
    results: [result(1, 'ACCEPTED'), result(2, 'ACCEPTED')],
    ...over,
  }) as InboundInspection;

const confirmedOf = (over: Partial<InboundInspection> = {}): InboundInspection =>
  base({
    statusCode: 'COMPLETED',
    confirmedAt: '2099-11-11T03:00:00Z',
    confirmedByName: '합성 확정자',
    overallJudgmentCode: 'ACCEPTED',
    ...over,
  });

interface Options {
  permissions?: string[];
  confirm?: { status: number; body: unknown };
  cancel?: { status: number; body: unknown };
  onConfirmed?: () => void;
}

const mount = (initial: InboundInspection, options: Options = {}) => {
  let current = initial;
  const sent: { path: string; body: unknown }[] = [];
  const path = (request: Request) => new URL(request.url).pathname;
  const fetch = createStubFetch([
    {
      match: (request) => request.method === 'GET' && path(request) === '/app/attachments',
      respond: () => jsonResponse({ items: [] }),
    },
    {
      match: (request) =>
        request.method === 'GET' && path(request) === '/quality/inspection-requests/501',
      respond: () => jsonResponse(current),
    },
    {
      match: (request) => path(request).endsWith(':confirm'),
      respond: async (request) => {
        sent.push({ path: path(request), body: await request.clone().json() });
        if (options.confirm !== undefined) {
          return jsonResponse(options.confirm.body, { status: options.confirm.status });
        }
        current = confirmedOf({
          overallJudgmentCode: current.previewJudgmentCode ?? undefined,
          nonconformanceNo: current.previewJudgmentCode === 'REJECTED' ? 'TST-NC-0009' : null,
        });
        return jsonResponse(current);
      },
    },
    {
      match: (request) => path(request).endsWith(':cancel-confirm'),
      respond: async (request) => {
        sent.push({ path: path(request), body: await request.clone().json() });
        if (options.cancel !== undefined) {
          return jsonResponse(options.cancel.body, { status: options.cancel.status });
        }
        current = base();
        return jsonResponse(current);
      },
    },
  ]);

  renderWithProviders(
    <SessionProvider>
      <InboundDetail
        inspectionRequestId={501}
        itemParts={{ code: 'TST-ITEM', name: '합성 자재' }}
        planText="AQL 1.0"
        uomCode="EA"
        renderForm={() => null}
        onConfirmed={options.onConfirmed}
      />
    </SessionProvider>,
    { fetch, session: session(options.permissions ?? ['W-01-01', 'W-01-15']) },
  );

  return { sent };
};

describe('W-01-01 판정 확정', () => {
  it('US4-5 [판정 확정]은 확인 창 없이 바로 `:confirm` 에 판 번호를 보낸다(사용자 지시 2026-11-30) — 확정 뒤 결과는 「확정됨」으로 잠긴다', async () => {
    const user = userEvent.setup();
    const { sent } = mount(base());

    await user.click(await screen.findByRole('button', { name: t.confirm.open }));
    expect(screen.queryByRole('dialog', { name: tj.title })).toBeNull();

    expect(await screen.findByText(t.confirm.done('합격'))).toBeInTheDocument();
    expect(sent[0]).toEqual({
      path: '/quality/inspection-requests/501:confirm',
      body: { versionNo: 5 },
    });
    expect(await screen.findByRole('button', { name: t.cancel.open })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.results.add })).toBeNull();
  });

  it('#290 확정이 끝나면 `onConfirmed` 를 한 번 부른다 — OA 가 골라 둔 검사 수준을 이때 저장한다', async () => {
    const user = userEvent.setup();
    const onConfirmed = vi.fn();
    mount(base(), { onConfirmed });

    await user.click(await screen.findByRole('button', { name: t.confirm.open }));

    expect(await screen.findByText(t.confirm.done('합격'))).toBeInTheDocument();
    expect(onConfirmed).toHaveBeenCalledTimes(1);
  });

  it('#290 확정이 실패하면 `onConfirmed` 를 부르지 않는다', async () => {
    const user = userEvent.setup();
    const onConfirmed = vi.fn();
    mount(base(), {
      onConfirmed,
      confirm: {
        status: 409,
        body: { errors: [{ scope: 'screen', code: 'VERSION_CONFLICT', message: '판이 다릅니다' }] },
      },
    });

    await user.click(await screen.findByRole('button', { name: t.confirm.open }));

    expect(await screen.findByRole('dialog', { name: t.confirm.errorTitle })).toHaveTextContent(
      t.confirm.conflict,
    );
    expect(onConfirmed).not.toHaveBeenCalled();
  });
});

describe('W-01-01 확정 취소', () => {
  it('US5-1 합격 확정 취소 — 확인 창 · 사유(선택) → `:cancel-confirm`, 뒤에는 결과를 다시 고칠 수 있다(SC-005)', async () => {
    const user = userEvent.setup();
    const { sent } = mount(
      confirmedOf({
        results: [
          { ...result(1, 'ACCEPTED'), matchedLotIds: [1, 2] },
          { ...result(2, 'ACCEPTED'), matchedLotIds: [2], inspectedAt: '2099-11-12T02:30:00Z' },
        ],
      }),
    );

    await user.click(await screen.findByRole('button', { name: t.cancel.open }));
    const dialog = await screen.findByRole('dialog', { name: t.cancel.title });
    expect(dialog).toHaveTextContent(`${t.cancel.targetCaption}IL-20991111-0003`);
    expect(dialog).toHaveTextContent(t.cancel.question);
    expect(dialog).toHaveTextContent(`${t.cancel.lotsLabel}${t.cancel.lotsCount(2)}`);
    expect(dialog).toHaveTextContent(t.cancel.lotsTo);
    expect(dialog).toHaveTextContent(`${t.cancel.resultsLabel}${t.cancel.resultsKept(2)}`);
    expect(dialog).toHaveTextContent(
      t.cancel.appliedValue(1, formatPlantDateTime('2099-11-11T01:00:00Z') ?? ''),
    );
    expect(dialog).toHaveTextContent(
      t.cancel.appliedValue(2, formatPlantDateTime('2099-11-12T02:30:00Z') ?? ''),
    );
    expect(within(dialog).getByText(t.cancel.note)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(t.cancel.reason), '합성 사유');
    await user.click(within(dialog).getByRole('button', { name: t.cancel.proceed }));

    expect(await screen.findByText(t.cancel.done)).toBeInTheDocument();
    expect(sent[0]).toEqual({
      path: '/quality/inspection-requests/501:cancel-confirm',
      body: { versionNo: 5, reason: '합성 사유' },
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.results.add })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('tab', { name: new RegExp(`^${t.results.title}`, 'u') }));
    expect(
      await screen.findByRole('button', { name: `${t.results.seq(1)} ${t.results.edit}` }),
    ).toBeInTheDocument();
  });
});
