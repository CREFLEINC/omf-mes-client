import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { LotDetailPane, WIP_ADJUST_PERMISSION } from './lot-detail-pane';

const t = messages.lotStatusHistory;
const q = t.detail.wipQty;
const h = t.detail.wipHistory;
const a = t.detail.wipAdjust;

const LOT_TYPES = [
  { value: 'PRODUCTION', label: '생산' },
  { value: 'WIP', label: '반제품' },
];

const wipLot = (extra: Record<string, unknown> = {}) => ({
  lotId: 9101,
  lotNo: 'SYN-WIP-S2',
  itemId: 9201,
  plantId: 1,
  initialQty: 40,
  uomId: 9301,
  sourceTypeCode: 'WORK_ORDER',
  sourceId: 9401,
  statusCode: 'NORMAL',
  lotTypeCode: 'WIP',
  producedOperation: {
    workOrderId: 9401,
    workOrderNo: 'WO-SYN-P10',
    operationSeq: 10,
    processCode: 'P10',
    processName: '가공',
  },
  wipProducedQty: 40,
  wipRemainingQty: 25,
  wipInputQty: 15,
  wipInputByPath: { SCAN: 0, LIST: 0, ADMIN_CONFIRM: 15, LEGACY: 0 },
  wipChainedQty: 0,
  wipAdjustedQty: 0,
  producedOn: '2026-11-29',
  ...extra,
});

const HISTORY = [
  {
    at: '2026-12-01T15:20:00+07:00',
    kind: 'INPUT',
    qty: -15,
    inputPathCode: 'ADMIN_CONFIRM',
    workOrderId: 9501,
    workOrderNo: 'WO-SYN-P20',
    actorName: '합성 관리자',
    reasonCode: null,
    memo: '라벨 분실 — 현장 확인',
  },
  {
    at: '2026-11-29T14:02:00+07:00',
    kind: 'RESULT',
    qty: 40,
    inputPathCode: null,
    workOrderId: 9401,
    workOrderNo: 'WO-SYN-P10',
    actorName: '합성 작업자',
    reasonCode: null,
    memo: null,
  },
];

interface Api {
  paths: string[];
  posts: { key: string | null; body: Record<string, unknown> }[];
}

const render = (
  options: {
    lot?: Record<string, unknown>;
    permissions?: string[];
    reject?: { status: number; body: unknown };
  } = {},
): Api => {
  const api: Api = { paths: [], posts: [] };
  let lot = wipLot(options.lot);
  let history = [...HISTORY];
  let reject = options.reject ?? null;
  const session: Session = {
    ...SYNTHETIC_SESSION,
    permissions: options.permissions ?? ['W-03-01', WIP_ADJUST_PERMISSION],
  };
  renderWithProviders(
    <SessionProvider>
      <LotDetailPane lotId={9101} lotTypeOptions={LOT_TYPES} statusOptions={[]} />
    </SessionProvider>,
    {
      session,
      fetch: async (request) => {
        const url = new URL(request.url);
        const path = url.pathname;
        api.paths.push(path);
        if (path === '/trace/lots/9101')
          return jsonResponse({ lot, externalIdentifiers: [], holds: [] });
        if (path === '/trace/lots/9101/wip-history')
          return jsonResponse({
            items: history,
            page: { page: 1, size: 50, total: history.length },
          });
        if (path === '/trace/lots/9101/wip-adjustments' && request.method === 'POST') {
          const body = (await request.clone().json()) as Record<string, unknown>;
          api.posts.push({ key: request.headers.get('Idempotency-Key'), body });
          if (reject !== null) {
            const answer = reject;
            reject = null;
            return jsonResponse(answer.body, { status: answer.status });
          }
          const adjust = Number(body.adjustQty);
          lot = wipLot({ wipAdjustedQty: adjust, wipRemainingQty: 25 + adjust });
          history = [
            {
              at: '2026-12-01T16:05:00+07:00',
              kind: 'ADJUST',
              qty: adjust,
              inputPathCode: null,
              workOrderId: null,
              workOrderNo: null,
              actorName: '합성 관리자',
              reasonCode: String(body.reasonCode),
              memo: typeof body.memo === 'string' ? body.memo : null,
            } as never,
            ...history,
          ];
          return jsonResponse(
            {
              wipLotAdjustmentId: 1,
              lotId: 9101,
              adjustQty: adjust,
              uomId: 9301,
              reasonCode: body.reasonCode,
              adjustedBy: 8101,
              adjustedAt: '2026-12-01T16:05:00+07:00',
              remainingQty: 25 + adjust,
            },
            { status: 201 },
          );
        }
        if (path === '/mdm/code-values')
          return jsonResponse({
            items:
              url.searchParams.get('codeGroupCode') === 'WIP_ADJUST_REASON'
                ? [
                    { code: 'SCRAP', codeName: '폐기', displayOrder: 1, isActive: true },
                    { code: 'COUNT_DIFF', codeName: '실사 차이', displayOrder: 2, isActive: true },
                    { code: 'OTHER', codeName: '기타', displayOrder: 3, isActive: true },
                  ]
                : [],
            page: { page: 1, size: 100, total: 3 },
          });
        if (path === '/mdm/uoms')
          return jsonResponse({
            items: [{ uomId: 9301, uomCode: 'EA', uomName: '개', isActive: true }],
            page: { page: 1, size: 200, total: 1 },
          });
        return jsonResponse({ message: '없음' }, { status: 404 });
      },
    },
  );
  return api;
};

const box = () => screen.findByRole('region', { name: q.title });

const valueOf = (region: HTMLElement, label: string): string =>
  within(region).getAllByText(label, { selector: 'dt' })[0]?.nextElementSibling?.textContent ?? '';

describe('W-03-01 반제품 조정(피처 018)', () => {
  it('US3-1 사유(공통코드) · 줄이기 · 수량 · 메모 → 등록(멱등 키) → 상세 · 이력을 다시 읽는다', async () => {
    const user = userEvent.setup();
    const api = render();

    await user.click(within(await box()).getByRole('button', { name: q.adjust }));
    const dialog = await screen.findByRole('dialog', { name: a.title });
    expect(within(dialog).getByRole('radio', { name: a.decrease })).toBeChecked();
    expect(await within(dialog).findByRole('radio', { name: '폐기' })).toBeChecked();
    await user.type(
      within(dialog).getByRole('textbox', {
        name: new RegExp(a.qty('EA').replace(/[()]/g, '\\$&')),
      }),
      '5',
    );
    await user.type(within(dialog).getByRole('textbox', { name: a.memo }), '포장 중 파손');
    await user.click(within(dialog).getByRole('button', { name: a.submit }));

    await waitFor(() => {
      expect(api.posts).toHaveLength(1);
    });
    expect(api.posts[0]?.body).toEqual({
      adjustQty: -5,
      reasonCode: 'SCRAP',
      memo: '포장 중 파손',
    });
    expect(api.posts[0]?.key).not.toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: a.title })).toBeNull();
    });
    await waitFor(async () => {
      expect(valueOf(await box(), q.remaining)).toBe('20 EA');
    });
    expect(valueOf(await box(), q.adjusted)).toBe('− 5 EA');
    const table = await screen.findByRole('table', { name: h.tab });
    const first = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(within(first).getByText(h.kinds.ADJUST)).toBeVisible();
    expect(within(first).getByText('폐기')).toBeVisible();
    expect(within(first).getByText('포장 중 파손')).toBeVisible();
  });

  it('US3-2 그 사이 서버가 409 「남은 수량보다 많습니다 (남은 수량 n)」로 막으면 수량 칸 아래에 보인다', async () => {
    const user = userEvent.setup();
    const api = render({
      reject: {
        status: 409,
        body: {
          errors: [
            {
              scope: 'field',
              field: 'adjustQty',
              code: 'WIP_QTY_EXCEEDED',
              message: '남은 수량보다 많습니다 (남은 수량 10)',
            },
          ],
          meta: { limitQty: 10 },
        },
      },
    });

    await user.click(within(await box()).getByRole('button', { name: q.adjust }));
    const dialog = await screen.findByRole('dialog', { name: a.title });
    await within(dialog).findByRole('radio', { name: '폐기' });
    await user.type(
      within(dialog).getByRole('textbox', {
        name: new RegExp(a.qty('EA').replace(/[()]/g, '\\$&')),
      }),
      '20',
    );
    await user.click(within(dialog).getByRole('button', { name: a.submit }));

    expect(await within(dialog).findByText('남은 수량보다 많습니다 (남은 수량 10)')).toBeVisible();
    expect(api.posts).toHaveLength(1);
  });
});
