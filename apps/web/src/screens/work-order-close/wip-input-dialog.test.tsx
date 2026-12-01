import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import { WorkOrderFinalClosePane } from './final-close-pane';
import {
  autoFinalizeBlockedText,
  isFinalCloseBlocked,
  toReconcileBlockerBanners,
  wipDiffOf,
  wipInputDefaultQty,
} from './final-close-model';
import type {
  WorkOrderCloseDetailFact,
  WorkOrderFinalClosePreview,
  WorkOrderWipReconcile,
} from './queries';

/*
 * 피처 018 W-02-05 최종 마감 구역의 「반제품 대조」(FR-008a) · [반제품 투입 확인](FR-008b·c) · 막힘(FR-005). 숫자는 명세
 * 이야기 2 그대로(실적 75, 스캔 60, 부족 15, S2 남은 40 → 15 확인 → S2 남은 25). 값은 모두 합성값이다.
 */
const f = messages.workOrderClose.finalClose;
const w = f.wipReconcile;
const d = w.dialog;
const r = w.recheck;

const wipOf = (extra: Partial<WorkOrderWipReconcile> = {}): WorkOrderWipReconcile => ({
  target: true,
  sourceOperation: { operationSeq: 10, processCode: 'P10', processName: '가공' },
  itemId: 910001,
  itemCode: 'SYN-HA',
  itemName: '합성 하우징',
  uomId: 920001,
  uomCode: 'EA',
  producedQty: 75,
  wipInputQty: 60,
  shortageQty: 15,
  ...extra,
});

const previewOf = (
  extra: Partial<WorkOrderFinalClosePreview> = {},
): WorkOrderFinalClosePreview => ({
  workOrderId: 803,
  closed: true,
  finalized: false,
  openSessionCount: 0,
  pendingCorrectionCount: 0,
  autoFinalizeOn: '2026-12-03',
  materialInputScan: false,
  reconcileTarget: true,
  trackingSystem: false,
  blockers: ['WIP_INPUT_SHORTAGE'],
  productionLots: [{ lotId: 11, lotNo: 'SYN-P1', producedQty: 75 }],
  materials: [],
  lots: [],
  wipReconcile: wipOf(),
  ...extra,
});

const detail = {
  workOrderId: 803,
  workOrderNo: 'SYN-WO-803',
  statusCode: 'CLOSED',
  closedAt: '2026-12-01T17:40:00+07:00',
  finalizedAt: null,
  finalizedByName: null,
  finalizeMethodCode: null,
} as unknown as WorkOrderCloseDetailFact;

const candidate = (lotId: number, lotNo: string, producedOn: string, remainingQty: number) => ({
  lotId,
  lotNo,
  producedOn,
  workOrderId: 802,
  workOrderNo: 'SYN-WO-802',
  productionPlanNo: 'SYN-PP-1',
  remainingQty,
  uomId: 920001,
  uomCode: 'EA',
});

const CANDIDATES = [
  candidate(52, 'SYN-WIP-S2', '2026-11-29', 40),
  candidate(53, 'SYN-WIP-S3', '2026-11-26', 30),
  candidate(50, 'SYN-WIP-S0', '2026-11-20', 12),
];

interface Api {
  fetch: StubFetch;
  urls: URL[];
  posts: { key: string | null; body: Record<string, unknown> }[];
  setReject: (value: { status: number; body: unknown } | null) => void;
}

const makeApi = (first: WorkOrderFinalClosePreview, candidates = CANDIDATES): Api => {
  const urls: URL[] = [];
  const posts: Api['posts'] = [];
  let preview = first;
  let reject: { status: number; body: unknown } | null = null;
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(url);
    const path = url.pathname;
    if (path.endsWith('/final-close-preview')) return jsonResponse(preview);
    if (path.endsWith('/close-adjustments')) return jsonResponse({ items: [] });
    if (path.endsWith('/wip-candidates')) {
      const day = url.searchParams.get('producedOn');
      const filtered =
        day === null ? candidates : candidates.filter((one) => one.producedOn === day);
      return jsonResponse({
        workOrderId: 803,
        sourceOperation: { operationSeq: 10, processCode: 'P10', processName: '가공' },
        items: url.searchParams.get('sort') === 'asc' ? [...filtered].reverse() : filtered,
        truncated: false,
      });
    }
    if (path.endsWith('/wip-inputs') && request.method === 'POST') {
      const body = (await request.clone().json()) as Record<string, unknown>;
      posts.push({ key: request.headers.get('Idempotency-Key'), body });
      if (reject !== null) {
        const answer = reject;
        reject = null;
        return jsonResponse(answer.body, { status: answer.status });
      }
      preview = previewOf({
        blockers: [],
        wipReconcile: wipOf({ wipInputQty: 75, shortageQty: 0 }),
      });
      return jsonResponse(
        {
          materialConsumptionId: 7001,
          consumptionNo: 'SYN-MC-1',
          workOrderId: 803,
          itemId: 910001,
          lotId: body.lotId,
          consumptionTypeCode: 'NORMAL',
          inputQty: body.qty,
          uomId: 920001,
          occurredAt: '2026-12-01T15:20:00+07:00',
          workerId: null,
          inputPathCode: 'ADMIN_CONFIRM',
          statusCode: 'RECORDED',
        },
        { status: 201 },
      );
    }
    throw new Error(`Unexpected request: ${request.method} ${path}`);
  };

  return { fetch, urls, posts, setReject: (value) => (reject = value) };
};

const render = (api: Api, canFinalize = true) =>
  renderWithProviders(<WorkOrderFinalClosePane detail={detail} canFinalize={canFinalize} />, {
    fetch: api.fetch,
  });

const wipSection = () => screen.findByRole('region', { name: w.title });

const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    await within(await wipSection()).findByRole('button', { name: w.confirmAction }),
  );
  return screen.findByRole('dialog', { name: d.title });
};

const candidateUrls = (api: Api): URL[] =>
  api.urls.filter((url) => url.pathname.endsWith('/wip-candidates'));

describe('W-02-05 반제품 대조 — 모델(피처 018)', () => {
  it('시안 ④ LOT 을 고르면 수량 처음 값 = min(부족, 그 LOT 남은), 부족이 없으면 남은 수량', () => {
    expect(wipInputDefaultQty(15, 40)).toBe(15);
    expect(wipInputDefaultQty(15, 12)).toBe(12);
    expect(wipInputDefaultQty(0, 30)).toBe(30);
  });

  it('US2-1·US2-4 부족 칸 — 부족 n(빨강) · 일치 · 투입이 더 많으면 막지 않고 「일치 (투입 +n)」 · 대상 아님은 판정 없음', () => {
    expect(wipDiffOf(wipOf())).toEqual({ text: w.shortage('15'), tone: 'error' });
    expect(wipDiffOf(wipOf({ wipInputQty: 75, shortageQty: 0 }))).toEqual({
      text: w.match,
      tone: 'success',
    });
    expect(wipDiffOf(wipOf({ wipInputQty: 80, shortageQty: 0 }))).toEqual({
      text: w.over('5'),
      tone: 'success',
    });
    expect(wipDiffOf(wipOf({ target: false }))).toBeNull();
  });

  it('FR-005 막힘 — WIP_INPUT_SHORTAGE 는 자재 대조와 따로, 최종 마감을 막고 자동 최종 마감 문구도 넓힌다', () => {
    const banners = toReconcileBlockerBanners(previewOf());
    expect(banners.map((banner) => banner.code)).toEqual(['WIP_INPUT_SHORTAGE']);
    expect(banners[0]?.title).toBe(w.blockerTitle('15 EA'));
    expect(banners[0]?.lines[0]).toBe(
      '반제품 투입이 실적보다 15 EA 부족합니다. 반제품 투입 확인으로 메운 뒤 최종 마감하세요.',
    );
    expect(isFinalCloseBlocked(previewOf())).toBe(true);
    expect(isFinalCloseBlocked(previewOf({ blockers: [] }))).toBe(false);
    expect(autoFinalizeBlockedText('2026-12-03', true)).toBe(
      '소모가 맞지 않거나 반제품 투입이 모자라면 12-03 자동 최종 마감도 이 작업지시를 건너뜁니다.',
    );
  });
});

describe('W-02-05 반제품 대조 — 화면(피처 018)', () => {
  it('US2-1·Q7·시안 ③ 소모 대조표 아래 「반제품 대조」 작은 표 — 실적 75 · 투입 60 · 부족 15, 막힘 문구, 최종 마감 꺼짐', async () => {
    render(makeApi(previewOf()));

    const section = await wipSection();
    const row = within(section).getAllByRole('row')[1] as HTMLElement;
    expect(within(row).getByText('SYN-HA')).toBeVisible();
    expect(within(row).getByText(w.sourceDetail('합성 하우징', '10 P10 가공', 'EA'))).toBeVisible();
    expect(within(row).getByText('75')).toBeVisible();
    expect(within(row).getByText('60')).toBeVisible();
    expect(within(row).getByText(w.shortage('15'))).toBeVisible();
    expect(screen.getByText(w.blockerTitle('15 EA'))).toBeVisible();
    expect(screen.getByRole('button', { name: f.action })).toBeDisabled();
    /* 따로 작은 표 — 자재 대조표(구역 첫 표) 뒤에 선다. */
    const tables = screen.getAllByRole('table');
    expect(tables.at(-1)).toBe(within(section).getByRole('table'));
  });

  it('US2-2·시안 ② [반제품 투입 확인] → 후보(최근 순), 정렬 바꾸기 · 생산일 날짜 칸 하나(처음 비움 = 전체)', async () => {
    const user = userEvent.setup();
    const api = makeApi(previewOf());
    render(api);

    const dialog = await openDialog(user);
    const lots = await within(dialog).findAllByRole('button', { name: /고르기$/ });
    expect(lots.map((one) => one.textContent)).toEqual(['SYN-WIP-S2', 'SYN-WIP-S3', 'SYN-WIP-S0']);
    expect(candidateUrls(api).at(-1)?.searchParams.get('sort')).toBe('desc');
    expect(candidateUrls(api).at(-1)?.searchParams.has('producedOn')).toBe(false);
    expect(within(dialog).getByLabelText(d.producedOn)).toHaveTextContent(d.producedOnAll);

    await user.click(within(dialog).getByRole('combobox', { name: d.sort }));
    await user.click(await screen.findByRole('option', { name: d.sortAsc }));
    await waitFor(() => {
      expect(candidateUrls(api).at(-1)?.searchParams.get('sort')).toBe('asc');
    });

    await pickDate(user, within(dialog).getByLabelText(d.producedOn), '2026-11-26');
    await waitFor(() => {
      expect(candidateUrls(api).at(-1)?.searchParams.get('producedOn')).toBe('2026-11-26');
    });
    await waitFor(() => {
      expect(within(dialog).getAllByRole('button', { name: /고르기$/ })).toHaveLength(1);
    });
  });

  it('US2-2 후보가 없으면 「넣을 수 있는 반제품이 없습니다」', async () => {
    const user = userEvent.setup();
    render(makeApi(previewOf(), []));

    const dialog = await openDialog(user);
    expect(await within(dialog).findByText(d.empty)).toBeVisible();
  });

  it('시안 ④·FR-008c LOT 을 고르면 수량 15(min), 남은 넘으면 칸 아래 문구 · 사유는 [다음] 뒤에만 오류', async () => {
    const user = userEvent.setup();
    render(makeApi(previewOf()));

    const dialog = await openDialog(user);
    await user.click(await within(dialog).findByRole('button', { name: d.pickLot('SYN-WIP-S2') }));
    const qty = within(dialog).getByRole('textbox', {
      name: new RegExp(d.qty('EA').replace(/[()]/g, '\\$&')),
    });
    expect(qty).toHaveValue('15');
    /* 실제 앱 확인 — 사유 칸은 [다음]을 누르기 전에는 오류색이 아니다. 누르면 「사유를 입력하세요」, 다음 단계로 가지 않는다. */
    const dialogEl = dialog.closest('dialog');
    expect(dialogEl?.classList.contains('is-tried')).toBe(false);
    expect(within(dialog).queryByText(d.reasonRequired)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: d.next }));
    expect(within(dialog).getByText(d.reasonRequired)).toBeVisible();
    expect(dialogEl?.classList.contains('is-tried')).toBe(true);
    expect(screen.queryByRole('alertdialog', { name: r.title })).toBeNull();

    await user.clear(qty);
    await user.type(qty, '45');
    expect(within(dialog).getAllByText(d.over('40')).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: d.next })).toBeDisabled();

    await user.clear(qty);
    await user.type(qty, '12');
    await user.type(
      within(dialog).getByRole('textbox', { name: new RegExp(d.reason) }),
      '라벨 분실',
    );
    expect(within(dialog).getByRole('button', { name: d.next })).toBeEnabled();
  });

  it('US2-3·FR-008c·K-1 등록 전 다시 확인(LOT · 수량 · 남은 · 부족 변화 · 사유) → [등록] 한 번, 미리보기를 다시 읽어 막힘이 풀린다', async () => {
    const user = userEvent.setup();
    const api = makeApi(previewOf());
    render(api);

    const dialog = await openDialog(user);
    await user.click(await within(dialog).findByRole('button', { name: d.pickLot('SYN-WIP-S2') }));
    await user.type(
      within(dialog).getByRole('textbox', { name: new RegExp(d.reason) }),
      '라벨 분실 — 현장 확인',
    );
    await user.click(within(dialog).getByRole('button', { name: d.next }));

    const recheck = await screen.findByRole('alertdialog', { name: r.title });
    expect(within(recheck).getByText('SYN-WIP-S2')).toBeVisible();
    expect(within(recheck).getByText(r.qtyValue('15 EA', '40', '25'))).toBeVisible();
    expect(within(recheck).getByText(r.shortageValue('15', '0'))).toBeVisible();
    expect(within(recheck).getByText('라벨 분실 — 현장 확인')).toBeVisible();
    expect(within(recheck).getByText(r.irreversibleTitle)).toBeVisible();
    expect(api.posts).toHaveLength(0);

    await user.click(within(recheck).getByRole('button', { name: r.submit }));
    await waitFor(() => {
      expect(api.posts).toHaveLength(1);
    });
    expect(api.posts[0]?.body).toEqual({ lotId: 52, qty: 15, reason: '라벨 분실 — 현장 확인' });
    expect(api.posts[0]?.key).not.toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog', { name: r.title })).toBeNull();
    });
    expect(await screen.findByText(w.match)).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: f.action })).toBeEnabled();
    });
  });

  it('[뒤로]는 입력을 둔 채 앞 창으로, 서버 409 「남은 수량을 넘습니다 (남은 n)」는 앞 창 수량 칸 아래', async () => {
    const user = userEvent.setup();
    const api = makeApi(previewOf());
    api.setReject({
      status: 409,
      body: {
        errors: [
          {
            scope: 'field',
            field: 'inputQty',
            code: 'WIP_QTY_EXCEEDED',
            message: '남은 수량을 넘습니다 (남은 10)',
          },
        ],
        meta: { remainingQty: 10, producedQty: 40 },
      },
    });
    render(api);

    const dialog = await openDialog(user);
    await user.click(await within(dialog).findByRole('button', { name: d.pickLot('SYN-WIP-S2') }));
    await user.type(within(dialog).getByRole('textbox', { name: new RegExp(d.reason) }), '분실');
    await user.click(within(dialog).getByRole('button', { name: d.next }));
    await user.click(
      within(await screen.findByRole('alertdialog', { name: r.title })).getByRole('button', {
        name: r.back,
      }),
    );
    const back = await screen.findByRole('dialog', { name: d.title });
    expect(within(back).getByRole('textbox', { name: new RegExp(d.reason) })).toHaveValue('분실');

    await user.click(within(back).getByRole('button', { name: d.next }));
    await user.click(
      within(await screen.findByRole('alertdialog', { name: r.title })).getByRole('button', {
        name: r.submit,
      }),
    );
    expect(await screen.findByText('남은 수량을 넘습니다 (남은 10)')).toBeVisible();
    expect(screen.getByRole('dialog', { name: d.title })).toBeVisible();
  });

  it('FR-020 권한(W-02-05-FINAL)이 없으면 표 · 막힘은 보이고 [반제품 투입 확인]이 없다', async () => {
    render(makeApi(previewOf()), false);

    const section = await wipSection();
    expect(within(section).getByText(w.shortage('15'))).toBeVisible();
    expect(within(section).queryByRole('button', { name: w.confirmAction })).toBeNull();
  });

  it('US2-5 첫 공정 W/O(wipReconcile null)는 반제품 대조 표가 없다', async () => {
    render(makeApi(previewOf({ blockers: [], wipReconcile: null })));

    await screen.findByRole('button', { name: f.action });
    expect(screen.queryByRole('region', { name: w.title })).toBeNull();
  });

  it('대상 아닌 W/O(배포 전)는 숫자만 · 「대조 안 함」 · 까닭 한 줄, 막지 않는다', async () => {
    render(makeApi(previewOf({ blockers: [], wipReconcile: wipOf({ target: false }) })));

    const section = await wipSection();
    expect(within(section).getByText(w.notReconciled)).toBeVisible();
    expect(within(section).getByText(w.notTarget.legacy)).toBeVisible();
    expect(within(section).queryByText(w.shortage('15'))).toBeNull();
    expect(within(section).queryByRole('button', { name: w.confirmAction })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: f.action })).toBeEnabled();
    });
  });
});
