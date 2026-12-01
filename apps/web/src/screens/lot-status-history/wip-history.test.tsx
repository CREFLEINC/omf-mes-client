import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { LotDetailPane, WIP_ADJUST_PERMISSION } from './lot-detail-pane';
import { signedQtyText } from './wip-history';

/*
 * 피처 018 W-03-01 반제품 LOT 상세 — 수량 내역 상자(FR-019) · 「수량 이력」 탭(계약 §9) · [조정](FR-010~013 · FR-020 · 계약
 * §10). 숫자는 명세 이야기 2 · 3 그대로(S2 실적 40, 관리자 확인 15, 남은 25 → 폐기 5 → 남은 20). 값은 모두 합성값이다.
 */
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

describe('W-03-01 반제품 수량 상자 · 수량 이력(피처 018)', () => {
  it('US1-4·FR-019 실적 · 투입(길별) · 옛 자동 연결 · 조정 · 남은, 생산 공정에 W/O 번호(LOT 상세가 실음)', async () => {
    const api = render();

    const region = await box();
    expect(valueOf(region, q.produced)).toBe('40 EA');
    expect(valueOf(region, q.input)).toBe('− 15 EA');
    expect(within(region).getByText(q.byPath('0', '0', '15'))).toBeVisible();
    expect(valueOf(region, q.chained)).toBe('0 EA');
    expect(valueOf(region, q.adjusted)).toBe('0 EA');
    expect(valueOf(region, q.remaining)).toBe('25 EA');
    expect(within(region).getByText(`${q.producedOn} 2026-11-29`)).toBeVisible();
    expect(await screen.findByText('공정 10 · P10 가공 (WO-SYN-P10)')).toBeVisible();
    /* 016 「남은 투입 가능」 한 줄은 상자로 바뀌었다. W/O 를 따로 묻지 않는다. */
    expect(screen.queryByText(t.detail.wip.remaining)).toBeNull();
    expect(api.paths).not.toContain('/production/work-orders/9401');
  });

  it('옛 자동 연결 · 예전 투입이 있으면 그 줄 값과 안내를 보인다', async () => {
    render({
      lot: {
        lotNo: 'SYN-WIP-S0',
        wipProducedQty: 60,
        wipRemainingQty: 12,
        wipInputQty: 0,
        wipInputByPath: { SCAN: 0, LIST: 0, ADMIN_CONFIRM: 0, LEGACY: 0 },
        wipChainedQty: 48,
      },
    });

    const region = await box();
    expect(valueOf(region, q.chained)).toBe('− 48 EA');
    expect(valueOf(region, q.remaining)).toBe('12 EA');
    expect(within(region).getByText(q.chainedNote)).toBeVisible();
  });

  it('반제품에만 「수량 이력」 탭 — 시각 · 구분 · 길 · 수량(+/−) · W/O · 작업자/계정 · 메모(관리자 확인 사유)', async () => {
    const user = userEvent.setup();
    render();

    await user.click(await screen.findByRole('tab', { name: h.tab }));
    const table = await screen.findByRole('table', { name: h.tab });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText(h.kinds.INPUT)).toBeVisible();
    expect(within(rows[0] as HTMLElement).getByText(h.paths.ADMIN_CONFIRM)).toBeVisible();
    expect(within(rows[0] as HTMLElement).getByText('−15 EA')).toBeVisible();
    expect(within(rows[0] as HTMLElement).getByText('WO-SYN-P20')).toBeVisible();
    expect(within(rows[0] as HTMLElement).getByText('합성 관리자')).toBeVisible();
    expect(within(rows[0] as HTMLElement).getByText('라벨 분실 — 현장 확인')).toBeVisible();
    expect(within(rows[1] as HTMLElement).getByText(h.kinds.RESULT)).toBeVisible();
    expect(within(rows[1] as HTMLElement).getByText('+40 EA')).toBeVisible();
  });

  it('부호 글 — 늘면 +, 줄면 −, 0 은 0', () => {
    expect(signedQtyText(40)).toBe('+40');
    expect(signedQtyText(-15)).toBe('−15');
    expect(signedQtyText(0)).toBe('0');
  });
});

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
    /* 등록 뒤 「수량 이력」이 열려 맨 위에 조정 줄. */
    const table = await screen.findByRole('table', { name: h.tab });
    const first = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(within(first).getByText(h.kinds.ADJUST)).toBeVisible();
    expect(within(first).getByText('폐기')).toBeVisible();
    expect(within(first).getByText('포장 중 파손')).toBeVisible();
  });

  it('US3-2 줄이기는 남은까지 · 늘리기는 앞서 줄인 만큼까지 — 넘으면 칸 아래 문구 · 단추 잠김', async () => {
    const user = userEvent.setup();
    render();

    await user.click(within(await box()).getByRole('button', { name: q.adjust }));
    const dialog = await screen.findByRole('dialog', { name: a.title });
    const qty = within(dialog).getByRole('textbox', {
      name: new RegExp(a.qty('EA').replace(/[()]/g, '\\$&')),
    });
    await user.type(qty, '30');
    expect(within(dialog).getAllByText(a.overRemaining('25')).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: a.submit })).toBeDisabled();

    await user.click(within(dialog).getByRole('radio', { name: a.increase }));
    await user.clear(qty);
    await user.type(qty, '5');
    expect(within(dialog).getAllByText(a.overIncrease('0')).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: a.submit })).toBeDisabled();
  });

  it('US3-2 그 사이 서버가 409 「남은 수량을 넘습니다 (남은 n)」로 막으면 수량 칸 아래에 보인다', async () => {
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
              message: '남은 수량을 넘습니다 (남은 10)',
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

    expect(await within(dialog).findByText('남은 수량을 넘습니다 (남은 10)')).toBeVisible();
    expect(api.posts).toHaveLength(1);
  });

  it('US3-3·FR-020 권한(W-03-01-WIP-ADJ)이 없으면 [조정]이 없다(상자 · 이력은 보임)', async () => {
    render({ permissions: ['W-03-01'] });

    const region = await box();
    expect(valueOf(region, q.remaining)).toBe('25 EA');
    expect(within(region).queryByRole('button', { name: q.adjust })).toBeNull();
    expect(screen.getByRole('tab', { name: h.tab })).toBeVisible();
  });

  it('반제품이 아닌 LOT 은 상자 · 「수량 이력」 탭이 없고 지금 탭 그대로', async () => {
    render({ lot: { lotTypeCode: 'PRODUCTION', producedOperation: undefined } });

    await screen.findByLabelText(t.detail.attributes);
    expect(screen.queryByRole('region', { name: q.title })).toBeNull();
    expect(screen.queryByRole('tab', { name: h.tab })).toBeNull();
    expect(screen.getByRole('tab', { name: t.timeline.pane })).toBeVisible();
  });
});
