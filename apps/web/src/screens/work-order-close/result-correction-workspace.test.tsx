import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { WorkOrderResultCorrectionWorkspace } from './result-correction-workspace';

const t = messages.workOrderClose.correction;
const WORK_ORDER_ID = 705;
const RESULT_ID = 901;

const productionResult = {
  productionResultId: RESULT_ID,
  productionResultNo: 'SYN-RESULT-901',
  workOrderId: WORK_ORDER_ID,
  resultSequence: 3,
  goodQty: 90,
  defectQty: 10,
  holdQty: 0,
  scrapQty: 0,
  reworkQty: 0,
  uomId: 801,
  resultSourceCode: 'MANUAL',
  occurredAt: '2026-08-31T14:20:00+09:00',
  workerId: 2001,
  statusCode: 'RECORDED',
};

interface RecordedWrite {
  pathname: string;
  headers: Headers;
  body: unknown;
}

const routes = (correctResponse: () => Response, writes: RecordedWrite[]): StubRoute[] => [
  {
    match: (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname === '/production/production-results',
    respond: (request) => {
      const query = new URL(request.url).searchParams;
      expect(Object.fromEntries(query)).toEqual({
        workOrderId: String(WORK_ORDER_ID),
        page: '1',
        size: '200',
      });
      return jsonResponse({
        items: [productionResult],
        page: { page: 1, size: 200, total: 1 },
      });
    },
  },
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/workers',
    respond: () =>
      jsonResponse({
        items: [
          {
            workerId: 2001,
            workerNo: 'SYN-2001',
            workerName: '합성 작업자',
            businessUnitId: 1,
            plantId: 1,
            statusCode: 'ACTIVE',
            isActive: true,
          },
        ],
        page: { page: 1, size: 200, total: 1 },
      }),
  },
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/code-values',
    respond: (request) => {
      expect(new URL(request.url).searchParams.get('codeGroupCode')).toBe(
        'PRODUCTION_RESULT_CORRECT_REASON',
      );
      return jsonResponse({
        items: [
          {
            codeValueId: 1,
            codeGroupId: 2,
            code: 'RECOUNT',
            codeName: '재집계',
            displayOrder: 1,
            isActive: true,
          },
        ],
        page: { page: 1, size: 200, total: 1 },
      });
    },
  },
  {
    match: (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname ===
        `/production/production-results/${String(RESULT_ID)}:correct`,
    respond: (request) => {
      writes.push({
        pathname: new URL(request.url).pathname,
        headers: request.headers,
        body: undefined,
      });
      return correctResponse();
    },
  },
  {
    match: (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname ===
        `/production/production-results/${String(RESULT_ID)}:request-approval`,
    respond: (request) => {
      writes.push({
        pathname: new URL(request.url).pathname,
        headers: request.headers,
        body: undefined,
      });
      return jsonResponse({ approvalRequestId: 3001, requestNo: 'SYN-APR-3001' }, { status: 202 });
    },
  },
];

const renderWorkspace = (correctResponse: () => Response, writes: RecordedWrite[]) => {
  const stubRoutes = routes(correctResponse, writes).map((route) => ({
    ...route,
    respond: (request: Request) => {
      const response = route.respond(request);
      const recorded = writes.at(-1);
      if (request.method === 'POST' && recorded !== undefined && recorded.body === undefined) {
        void request
          .clone()
          .json()
          .then((body: unknown) => {
            recorded.body = body;
          });
      }
      return response;
    },
  }));

  return renderWithProviders(
    <WorkOrderResultCorrectionWorkspace workOrderId={WORK_ORDER_ID} workOrderNo="SYN-WO-705" />,
    { fetch: createStubFetch(stubRoutes) },
  );
};

const openCorrection = async () => {
  const user = userEvent.setup();
  await screen.findByRole('button', { name: t.actions.select(3) });
  await user.click(screen.getByRole('button', { name: t.actions.select(3) }));
  await user.click(screen.getByRole('button', { name: t.actions.correct }));
  await user.click(screen.getByRole('combobox', { name: t.fields.reason }));
  await user.click(screen.getByRole('option', { name: '재집계' }));
  return user;
};

describe('마감 후 생산실적 정정', () => {
  it('201이면 등급과 작업자 헤더 없이 정정 실적을 추가한다', async () => {
    const writes: RecordedWrite[] = [];
    renderWorkspace(() => jsonResponse(productionResult, { status: 201 }), writes);
    const user = await openCorrection();
    const goodQty = screen.getByLabelText(`${t.fields.goodQty} (90)`);
    await user.clear(goodQty);
    await user.type(goodQty, '80');
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    await waitFor(() => expect(writes[0]?.body).toEqual({ reasonCode: 'RECOUNT', goodQty: 80 }));
    expect(writes[0]?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(writes[0]?.headers.get('If-Match')).toBeNull();
    expect(writes[0]?.headers.get('X-Worker-No')).toBeNull();
    expect(writes[0]?.body).not.toHaveProperty('grade');
  });

  it('고른 실적 줄을 한 번 더 누르면 선택이 풀리고 [정정]이 잠긴다', async () => {
    renderWorkspace(() => jsonResponse(productionResult, { status: 201 }), []);
    const user = userEvent.setup();
    const row = await screen.findByRole('button', { name: t.actions.select(3) });
    await user.click(row);
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: t.actions.correct })).toBeEnabled();

    await user.click(row);
    expect(row).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: t.actions.correct })).toBeDisabled();
  });

  it('화면 단위 400 뒤에만 승인 사유를 받아 별도 상신한다', async () => {
    const writes: RecordedWrite[] = [];
    renderWorkspace(
      () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'APPROVAL_REQUIRED',
                message: '승인이 필요합니다.',
              },
            ],
          },
          { status: 400 },
        ),
      writes,
    );
    const user = await openCorrection();
    await user.click(screen.getByRole('button', { name: t.actions.save }));
    await screen.findByRole('dialog', { name: t.approval.title });
    await user.type(screen.getByLabelText(t.approval.reason), '수량 재집계 승인 요청');
    await user.click(screen.getByRole('button', { name: t.actions.requestApproval }));

    await waitFor(() => expect(writes).toHaveLength(2));
    await waitFor(() => expect(writes[1]?.body).toEqual({ reason: '수량 재집계 승인 요청' }));
    expect(writes[1]?.pathname).toContain(':request-approval');
    expect(writes[1]?.headers.get('If-Match')).toBeNull();
    expect(writes[1]?.headers.get('X-Worker-No')).toBeNull();
    expect(writes[1]?.body).not.toHaveProperty('approvalTypeCode');
    expect(writes[1]?.body).not.toHaveProperty('grade');
  });

  /* 피처 017 FR-012 — 최종 마감된 W/O 의 정정은 서버가 400 STATE_LOCKED 로 거절한다. 문구를 그대로 보인다. */
  it('US3-2 최종 마감된 작업지시 정정 거절(400 STATE_LOCKED)은 서버 문구를 보인다', async () => {
    const writes: RecordedWrite[] = [];
    renderWorkspace(
      () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'workOrderId',
                code: 'STATE_LOCKED',
                message: '최종 마감된 작업지시라 실적을 정정할 수 없습니다',
              },
            ],
          },
          { status: 400 },
        ),
      writes,
    );
    const user = await openCorrection();
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    expect(
      await screen.findByText('최종 마감된 작업지시라 실적을 정정할 수 없습니다', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.approval.title })).not.toBeInTheDocument();
  });

  it('FR-012 최종 마감된 W/O 면 「정정」 단추가 없고 까닭 한 줄을 보인다', async () => {
    renderWithProviders(
      <WorkOrderResultCorrectionWorkspace
        workOrderId={WORK_ORDER_ID}
        workOrderNo="SYN-WO-705"
        finalized
      />,
      { fetch: createStubFetch(routes(() => jsonResponse(productionResult, { status: 201 }), [])) },
    );
    expect(await screen.findByText(t.finalizedLocked)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.correct })).not.toBeInTheDocument();
  });

  it.each([
    ['실적이 없으면', [], false],
    ['실적이 있으면', [productionResult], true],
  ])('등록자 목록을 못 받았을 때 %s 경고 여부가 갈린다', async (_case, items, warns) => {
    renderWithProviders(
      <WorkOrderResultCorrectionWorkspace workOrderId={WORK_ORDER_ID} workOrderNo="SYN-WO" />,
      {
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === '/production/production-results',
            respond: () =>
              jsonResponse({ items, page: { page: 1, size: 200, total: items.length } }),
          },
          {
            match: (request) => new URL(request.url).pathname === '/mdm/workers',
            respond: () => jsonResponse({ message: '합성 실패' }, { status: 500 }),
          },
          {
            match: (request) => new URL(request.url).pathname === '/mdm/code-values',
            respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
          },
        ]),
      },
    );

    await screen.findByRole('table');
    await waitFor(() => expect(screen.queryByText(t.workersUnavailable) !== null).toBe(warns));
  });

  it('등록자 목록이 잘려 왔어도 이 실적의 등록자가 모두 보이면 경고하지 않는다', async () => {
    renderWithProviders(
      <WorkOrderResultCorrectionWorkspace workOrderId={WORK_ORDER_ID} workOrderNo="SYN-WO" />,
      {
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === '/mdm/workers',
            respond: () =>
              jsonResponse({
                items: [
                  {
                    workerId: 2001,
                    workerNo: 'SYN-2001',
                    workerName: '합성 작업자',
                    businessUnitId: 1,
                    plantId: 1,
                    statusCode: 'ACTIVE',
                    isActive: true,
                  },
                ],
                page: { page: 1, size: 200, total: 500 },
              }),
          },
          ...routes(() => jsonResponse({}), []),
        ]),
      },
    );

    expect(await screen.findByText('합성 작업자')).toBeVisible();
    expect(screen.queryByText(t.workersUnavailable)).toBeNull();
  });
});
