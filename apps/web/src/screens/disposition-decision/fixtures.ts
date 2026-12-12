import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import { createStubFetch, jsonResponse, type StubFetch } from '../../test/api-harness';

export interface DispositionStubOptions {
  decidedQty?: number;
  lotStatusCode?: string;
  listStatus?: number;
  detailStatus?: number;
  saveResponse?: () => Response;
  saveThrows?: boolean;
  secondNonconformance?: boolean;
  lots?: unknown[];
  nonconformance?: Record<string, unknown>;
  concessions?: unknown[];
  concessionResponse?: () => Response;
  decision?: Record<string, unknown>;
}

export const saveAndConfirm = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: messages.dispositionDecision.actions.save }));
  if (screen.queryByRole('dialog') === null) return;
  const ok = within(screen.getByRole('dialog')).getByRole('button', {
    name: messages.dispositionDecision.confirm.save,
  });
  await waitFor(() => expect(ok).toBeEnabled());
  await user.click(ok);
};

let sent: Request[] = [];

export const requestsSent = (): Request[] => sent;
export const requestedPaths = (): string[] =>
  sent.map((request) => {
    const url = new URL(request.url);
    return `${url.pathname}${url.search}`;
  });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const affectedQtyTotalOf = (lots: unknown[]): number =>
  lots.reduce<number>(
    (sum, lot) =>
      sum + (isRecord(lot) && typeof lot.affectedQty === 'number' ? lot.affectedQty : 0),
    0,
  );

export const lotFixture = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  nonconformanceLotId: 9001,
  lotId: 8001,
  lotNo: 'LOT-TEST-0088',
  affectedQty: 320,
  uomId: 7001,
  qualityStatusBeforeCode: 'CODE-D',
  qualityStatusAfterCode: 'CODE-E',
  ...overrides,
});

const nonconformanceFixture = (
  lots: unknown[],
  nonconformanceId = 41,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  nonconformanceId,
  nonconformanceNo: `NC-TEST-00${String(nonconformanceId)}`,
  itemId: 5001,
  severityCode: 'CODE-B',
  description: '도장 표면 박리',
  statusCode: 'CODE-C',
  openedAt: '2026-08-12T09:30:00+09:00',
  affectedQtyTotal: affectedQtyTotalOf(lots),
  uomId: 7001,
  dispositionProgressCode: 'NOT_STARTED',
  lots,
  ...overrides,
});

export const conflictResponseFixture = (
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  code: 'INVALID_STATE',
  message: '합성 충돌 문구',
  ...overrides,
});

// prettier-ignore
const itemFixture = {
  itemId: 5001, itemCode: 'SYNTH-ITEM-1', itemName: '합성 품목', itemTypeCode: 'CODE-F',
  baseUomId: 7001, lotControlled: true, serialControlTypeCode: 'CODE-H',
  inspectionRequired: true, fifoPolicyCode: 'CODE-I', negativeStockAllowed: false, isActive: true,
};

const uomFixture = { uomId: 7001, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true };

// prettier-ignore
const decisionFixture = (decisionQty: number): Record<string, unknown> => ({
  dispositionDecisionId: 3001, nonconformanceId: 41, dispositionTypeCode: 'REWORK', decisionQty,
  uomId: 7001, reason: '표면만 손상돼 재작업으로 회복된다', decidedBy: 4001,
  decidedAt: '2026-08-12T14:20:00+09:00',
});

const listBody = (items: unknown[], total = items.length): Record<string, unknown> => ({
  items,
  page: { page: 1, size: 50, total },
});

const pathOf = (request: Request): string => new URL(request.url).pathname;

export const dispositionStub = (options: DispositionStubOptions = {}): StubFetch => {
  sent = [];
  const lots = options.lots ?? [lotFixture()];
  const decisions =
    options.decidedQty === undefined
      ? []
      : [{ ...decisionFixture(options.decidedQty), ...options.decision }];
  const decidedQtyTotal = options.decidedQty ?? 0;
  const affectedQtyTotal = affectedQtyTotalOf(lots);
  const summary = {
    affectedQtyTotal,
    decidedQtyTotal,
    remainingQty: affectedQtyTotal - decidedQtyTotal,
    uomId: 7001,
  };

  const inner = createStubFetch([
    {
      match: (request) => /^\/trace\/lots\/\d+$/.test(pathOf(request)),
      respond: (request) =>
        options.lotStatusCode === undefined
          ? jsonResponse({ message: '' }, { status: 404 })
          : jsonResponse({
              lot: {
                lotId: Number(pathOf(request).split('/').pop()),
                statusCode: options.lotStatusCode,
              },
            }),
    },
    {
      match: (request) => pathOf(request) === '/quality/nonconformances',
      respond: () =>
        options.listStatus === undefined
          ? jsonResponse(
              listBody(
                options.secondNonconformance === true
                  ? [
                      nonconformanceFixture(lots, 41, options.nonconformance),
                      nonconformanceFixture(lots, 42),
                    ]
                  : [nonconformanceFixture(lots, 41, options.nonconformance)],
              ),
            )
          : jsonResponse({ message: '' }, { status: options.listStatus }),
    },
    {
      match: (request) =>
        /^\/quality\/nonconformances\/\d+\/disposition-decisions$/.test(pathOf(request)) &&
        request.method === 'GET',
      respond: () => jsonResponse({ ...listBody(decisions), summary }),
    },
    {
      match: (request) =>
        /^\/quality\/nonconformances\/\d+\/disposition-decisions$/.test(pathOf(request)) &&
        request.method === 'POST',
      respond: () => {
        if (options.saveThrows === true) throw new Error('연결이 끊겼습니다');
        return options.saveResponse?.() ?? jsonResponse({}, { status: 201 });
      },
    },
    {
      match: (request) => /^\/quality\/nonconformances\/\d+$/.test(pathOf(request)),
      respond: (request) =>
        options.detailStatus === undefined
          ? jsonResponse(
              nonconformanceFixture(
                lots,
                Number(pathOf(request).split('/').pop()),
                pathOf(request).endsWith('/41') ? options.nonconformance : {},
              ),
              { headers: { ETag: `W/"${pathOf(request).split('/').pop() ?? '7'}"` } },
            )
          : jsonResponse({ message: '권한이 없습니다' }, { status: options.detailStatus }),
    },
    {
      match: (request) => pathOf(request) === '/mdm/code-values',
      respond: (request) => {
        const group = new URL(request.url).searchParams.get('codeGroupCode');
        const values: [string, string][] =
          group === 'NONCONFORMANCE_SEVERITY'
            ? [['CODE-B', '합성 심각도 B']]
            : group === 'NONCONFORMANCE_STATUS'
              ? [['CODE-C', '합성 상태 C']]
              : [];
        return jsonResponse(
          listBody(
            values.map(([code, codeName], index) => ({
              codeValueId: index + 1,
              codeGroupId: 9,
              code,
              codeName,
              displayOrder: index + 1,
              isActive: true,
            })),
          ),
        );
      },
    },
    ...(options.concessions === undefined
      ? []
      : [
          {
            match: (request: Request) => pathOf(request) === '/quality/concessions',
            respond: (request: Request) =>
              request.method === 'POST'
                ? (options.concessionResponse?.() ?? jsonResponse({}, { status: 201 }))
                : jsonResponse(listBody(options.concessions ?? [])),
          },
          {
            match: (request: Request) =>
              /^\/quality\/concessions\/\d+:apply$/.test(pathOf(request)),
            respond: () => jsonResponse({ concessionId: 61, statusCode: 'APPLIED' }),
          },
        ]),
    {
      match: (request) => pathOf(request) === '/mdm/items',
      respond: () => jsonResponse(listBody([itemFixture])),
    },
    {
      match: (request) => pathOf(request) === '/mdm/uoms',
      respond: () => jsonResponse(listBody([uomFixture])),
    },
  ]);

  return async (request: Request): Promise<Response> => {
    sent.push(request.clone());
    return inner(request);
  };
};
