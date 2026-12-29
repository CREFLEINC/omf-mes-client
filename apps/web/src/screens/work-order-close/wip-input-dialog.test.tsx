import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import { WorkOrderFinalClosePane } from './final-close-pane';
import type {
  WorkOrderCloseDetailFact,
  WorkOrderFinalClosePreview,
  WorkOrderWipReconcile,
} from './queries';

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
  autoFinalizeOn: '2026-12-03',
  materialInputScan: false,
  reconcileTarget: true,
  trackingSystem: false,
  blockers: ['WIP_INPUT_SHORTAGE'],
  issueCancelPendingLotNos: [],
  returnNotReceivedLotNos: [],
  productionLots: [{ lotId: 11, lotNo: 'SYN-P1', producedQty: 75 }],
  materials: [],
  lots: [],
  wipReconcile: wipOf(),
  adjustmentPlan: { fills: [], inputConfirms: [], leftovers: [] },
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

describe('W-02-05 반제품 대조 — 화면(피처 018)', () => {
  it('US2-2·시안 ② [반제품 투입 확인] → 후보(최근 순), 정렬 바꾸기 · 생산일 날짜 칸 하나(처음 비움 = 전체)', async () => {
    const user = userEvent.setup();
    const api = makeApi(previewOf());
    render(api);

    const dialog = await openDialog(user);
    const lots = await within(dialog).findAllByRole('button', { name: / 선택$/ });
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
      expect(within(dialog).getAllByRole('button', { name: / 선택$/ })).toHaveLength(1);
    });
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
      expect(screen.queryByText(f.chips.needsCheck)).not.toBeInTheDocument();
    });
  });
});
