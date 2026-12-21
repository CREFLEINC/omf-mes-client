import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import {
  toWorkOrderCloseCandidateSnapshot,
  toWorkOrderCloseDetailScreenState,
  toWorkOrderCloseExecutionRequest,
  toWorkOrderCloseSelectedDraft,
  WorkOrderCloseCandidateScreen,
} from './candidate-screen';
import { erpResultMenuPath } from './close-confirm-dialog';
import { toWorkOrderCloseDetailFact } from './queries';

const t = messages.workOrderClose;
const paths = {
  status: '/mdm/code-values',
  orders: '/planning/production-orders',
  candidates: '/production/work-orders',
  detail: (workOrderId: number) => `/production/work-orders/${String(workOrderId)}`,
  close: (workOrderId: number) => `/production/work-orders/${String(workOrderId)}:close`,
  sessions: '/production/work-sessions',
  lots: '/trace/lots',
  uoms: '/mdm/uoms',
};
const closeSuccessText = messages.workOrderClose.closeSuccess(
  'SYN-WO-DETAIL-701',
  erpResultMenuPath(),
);
type LookupMode = 'ready' | 'pending' | 'pending-error' | 'error' | 'truncated';
type ReasonMode = LookupMode | 'empty' | 'changed';
type Judgment = 'UNDER' | 'NORMAL' | 'OVER' | null;
type CloseMode = 'success' | 'pending' | 'pending-error' | CloseErrorMode;
type CloseErrorMode = 'network' | '403' | '500' | 'conflict' | 'validation' | 'open-session';
type CloseRecord = { path: string; etag: string | null; key: string | null; body: unknown };
const closeFields = ['remainderDispositionCode', 'reasonCode', 'remarks'] as const;
const fieldMessage = (field: string) => `Synthetic ${field} error`;
const issue = (f: string) => ({ scope: 'field', field: f, code: 'X', message: fieldMessage(f) });
const detailEtag = '"synthetic-close-version-7"';
const reasonGroup = 'WORK_ORDER_COMPLETION_VARIANCE_REASON';
const reasonQueryKey = ['work-order-close', 'lookups', 'code-values', reasonGroup] as const;
const emptyDraft = { remainderDisposition: null, varianceReasonCode: '', remarks: '' };
const page = (total = 1, current = 1) => ({ page: current, size: 20, total });
const statusBody = (total = 1, withClosed = false) => ({
  items: [
    { code: 'IN_PROGRESS', codeName: '진행', displayOrder: 1, isActive: true },
    ...(withClosed ? [{ code: 'CLOSED', codeName: '마감', displayOrder: 2, isActive: true }] : []),
  ],
  page: { page: 1, size: 200, total: withClosed ? 2 : total },
});
const dailyBody = {
  uomId: 920001,
  uomCode: 'SYN-EA',
  orderQty: 99,
  items: [
    {
      workDate: '2026-10-20',
      goodQty: 7,
      defectQty: 1,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
      resultCount: 2,
      correctedCount: 0,
      firstAt: '2026-10-20T08:00:00+07:00',
      lastAt: '2026-10-20T09:00:00+07:00',
      byShift: [
        {
          shiftId: 1,
          shiftName: 'Synthetic shift',
          goodQty: 7,
          defectQty: 1,
          holdQty: 0,
          scrapQty: 0,
          reworkQty: 0,
          resultCount: 2,
          correctedCount: 0,
        },
      ],
    },
  ],
  totals: {
    goodQty: 7,
    defectQty: 1,
    holdQty: 0,
    scrapQty: 0,
    reworkQty: 0,
    resultCount: 2,
    correctedCount: 0,
  },
};
const orderBody = (total = 1) => ({
  items: [{ productionOrderId: 501, productionOrderNo: 'SYN-PO-501' }],
  page: { page: 1, size: 200, total },
});
const workOrder = (id: number, itemId = 910001) => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  productionPlanId: 501,
  routingOperationId: 601,
  itemId,
  orderQty: 12.5,
  uomId: 920001,
  workOrderTypeCode: 'NORMAL',
  processId: 901,
  priorityNo: 1,
  statusCode: 'IN_PROGRESS',
});
const detailBody = (
  workOrderId: number,
  judgment: Judgment = 'OVER',
  extra: Record<string, unknown> = {},
) => ({
  ...workOrder(workOrderId),
  workOrderNo: `SYN-WO-DETAIL-${String(workOrderId)}`,
  orderQty: 99,
  progress:
    judgment === null
      ? undefined
      : {
          ...{ goodQty: 1, defectQty: 2, achievementRate: 9.87 },
          ...{ varianceQty: -432, completionJudgmentCode: judgment },
        },
  preIssuedLots: { slotCount: 9, withResultCount: 6, withoutResultCount: 0 },
  ...extra,
});
const detailResponse = (
  workOrderId: number,
  judgment: Judgment,
  etag = detailEtag,
  extra: Record<string, unknown> = {},
) => jsonResponse(detailBody(workOrderId, judgment, extra), { headers: { ETag: etag } });
const errorResponse = (status: number, body: unknown = { message: 'Synthetic HTTP failure' }) =>
  jsonResponse(body, { status });
const reasonValue = (code: string, codeName: string, displayOrder: number, isActive = true) => ({
  code,
  codeName,
  displayOrder,
  isActive,
});
const reasonBody = (mode: ReasonMode = 'ready') => {
  const items =
    mode === 'empty'
      ? []
      : [
          reasonValue('SYN-BLANK-RAW', ' ', 0),
          reasonValue('SYN-FIRST', 'Synthetic first reason', 1, mode !== 'changed'),
          reasonValue('SYN-SECOND', 'Synthetic second reason', 2),
          reasonValue('SYN-INACTIVE', 'Synthetic inactive', 3, false),
        ];
  return { items, page: { page: 1, size: 200, total: items.length } };
};
const sessionItem = Object.assign(
  { workSessionId: 930001, workOrderId: 701, sessionNo: 1, shiftId: 401 },
  { terminalId: 501, versionNo: 1, statusCode: 'SYN-SESSION-RAW' },
  { startedAt: '2026-08-24T09:00:00+09:00' },
);
const sessionBody = (hasOpenSession: boolean) => ({
  items: hasOpenSession ? [sessionItem] : [],
  page: { page: 1, size: 1, total: hasOpenSession ? 1 : 0 },
});
const itemBody = (itemId: number) => ({
  item: {
    itemId,
    itemCode: 'SYN-ITEM',
    itemName: 'Synthetic Item',
    itemTypeCode: 'MATERIAL',
    baseUomId: 920001,
    lotControlled: false,
    serialControlTypeCode: 'NONE',
    inspectionRequired: false,
    fifoPolicyCode: 'FIFO',
    negativeStockAllowed: false,
    isActive: true,
  },
  editability: { codeEditable: false, reason: 'RECEIVED_FROM_ERP', referenceCount: null },
});
const uomBody = {
  items: [
    {
      uomId: 920001,
      uomCode: 'SYN-EA',
      uomName: 'Synthetic Each',
      decimalScale: 0,
      isActive: false,
    },
  ],
  page: { page: 1, size: 20, total: 1 },
};

const makeApi = (
  statusMode: LookupMode = 'ready',
  orderMode: LookupMode = 'ready',
  uoms = uomBody,
) => {
  const urls: URL[] = [];
  let releaseStatus: (() => void) | undefined;
  let releaseOrder: (() => void) | undefined;
  let candidateMode: 'ready' | 'pending' | 'error' = 'ready';
  let releaseCandidate: (() => void) | undefined;
  let detailMode: 'ready' | 'pending-ready' | 'pending-error' | 'error' = 'ready';
  let releaseDetail: (() => void) | undefined;
  let detailJudgment: Judgment = 'OVER';
  let detailExtra: Record<string, unknown> = {};
  let openLotsBody: unknown = { items: [], page: { page: 1, size: 100, total: 0 } };
  let currentDetailEtag = detailEtag;
  let sessionMode: 'ready' | 'pending-ready' | 'pending-error' | 'error' = 'ready';
  let releaseSession: (() => void) | undefined;
  let hasOpenSession = false;
  let reasonMode: ReasonMode = 'ready';
  let releaseReason: (() => void) | undefined;
  let closeMode: CloseMode = 'success';
  let dailyMode: 'ready' | '403' | '403-envelope' = 'ready';
  let withClosed = false;
  let releaseClose: (() => void) | undefined;
  const closeRequests: CloseRecord[] = [];
  const gate = (response: Response, assign: (release: () => void) => void) =>
    new Promise<Response>((resolve) => assign(() => resolve(response)));
  const lookup = (mode: LookupMode, body: unknown, setRelease: (release: () => void) => void) => {
    if (mode === 'pending') return gate(jsonResponse(body), setRelease);
    if (mode === 'pending-error')
      return gate(jsonResponse({ message: 'failure' }, { status: 500 }), setRelease);
    if (mode === 'error') return jsonResponse({ message: 'failure' }, { status: 500 });
    return jsonResponse(
      mode === 'truncated'
        ? { ...(body as object), page: { page: 1, size: 200, total: 201 } }
        : body,
    );
  };
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(url);
    if (url.pathname === paths.status) {
      const group = url.searchParams.get('codeGroupCode');
      if (group === 'WORK_ORDER_STATUS')
        return lookup(
          statusMode,
          statusBody(1, withClosed),
          (release) => (releaseStatus = release),
        );
      if (group === reasonGroup)
        return lookup(
          reasonMode === 'empty' || reasonMode === 'changed' ? 'ready' : reasonMode,
          reasonBody(reasonMode),
          (release) => (releaseReason = release),
        );
    }
    if (url.pathname === paths.orders)
      return lookup(orderMode, orderBody(), (release) => (releaseOrder = release));
    if (url.pathname === paths.candidates) {
      if (candidateMode === 'pending')
        return gate(
          jsonResponse({ message: 'failure' }, { status: 500 }),
          (release) => (releaseCandidate = release),
        );
      if (candidateMode === 'error') return jsonResponse({ message: 'failure' }, { status: 500 });
      const current = Number(url.searchParams.get('page') ?? 1);
      return jsonResponse({
        items: [workOrder(current === 1 ? 701 : 702, 910000 + current)],
        page: page(21, current),
      });
    }
    if (request.method === 'POST' && url.pathname.endsWith(':close')) {
      const body = await request.clone().json();
      closeRequests.push({
        path: url.pathname,
        etag: request.headers.get('If-Match'),
        key: request.headers.get('Idempotency-Key'),
        body,
      });
      if (closeMode.startsWith('pending'))
        return gate(
          closeMode === 'pending-error' ? errorResponse(500) : detailResponse(701, 'NORMAL'),
          (release) => (releaseClose = release),
        );
      if (closeMode === 'network') throw new TypeError('Synthetic offline');
      if (closeMode === 'open-session')
        return errorResponse(409, {
          code: 'OPEN_SESSION_EXISTS',
          message: '열린 작업 세션이 있어 마감할 수 없습니다(단말 POP-SYN-1).',
          openSessions: [],
        });
      if (closeMode === 'conflict')
        return errorResponse(409, { conflictCause: 'user', message: 'Synthetic conflict' });
      if (closeMode === 'validation') return errorResponse(400, { errors: closeFields.map(issue) });
      if (closeMode === '403' || closeMode === '500') return errorResponse(Number(closeMode));
      return jsonResponse(detailBody(701, 'NORMAL'));
    }
    if (url.pathname.endsWith('/daily-results'))
      return dailyMode === '403'
        ? errorResponse(403)
        : dailyMode === '403-envelope'
          ? errorResponse(403, {
              errors: [
                {
                  scope: 'screen',
                  code: 'PERMISSION_DENIED',
                  message: '이 기능을 쓸 권한이 없습니다.',
                },
              ],
            })
          : jsonResponse(dailyBody);
    if (url.pathname.startsWith(`${paths.candidates}/`)) {
      const workOrderId = Number(url.pathname.split('/').at(-1));
      if (detailMode.startsWith('pending'))
        return gate(
          detailMode === 'pending-ready'
            ? detailResponse(workOrderId, detailJudgment, currentDetailEtag, detailExtra)
            : jsonResponse({ message: 'failure' }, { status: 500 }),
          (release) => (releaseDetail = release),
        );
      if (detailMode === 'error') return jsonResponse({ message: 'failure' }, { status: 500 });
      return detailResponse(workOrderId, detailJudgment, currentDetailEtag, detailExtra);
    }
    if (url.pathname === paths.sessions) {
      const response = sessionMode.endsWith('error')
        ? jsonResponse({ message: 'failure' }, { status: 500 })
        : jsonResponse(sessionBody(hasOpenSession));
      return sessionMode.startsWith('pending')
        ? gate(response, (release) => (releaseSession = release))
        : response;
    }
    if (url.pathname === paths.lots)
      return openLotsBody === 'pending'
        ? new Promise<Response>(() => undefined)
        : jsonResponse(openLotsBody);
    if (url.pathname.startsWith('/mdm/items/'))
      return jsonResponse(itemBody(Number(url.pathname.split('/').at(-1))));
    if (url.pathname === '/mdm/production-lines') return jsonResponse({ items: [], page: page(0) });
    if (url.pathname === paths.uoms) return jsonResponse(uoms);
    if (request.method === 'POST' && url.pathname.endsWith(':force-end')) {
      hasOpenSession = false;
      return jsonResponse({ workSessionId: 930001, statusCode: 'ENDED' });
    }
    throw new Error(`Unexpected request: ${url.pathname}`);
  };
  return {
    fetch,
    urls,
    closeRequests,
    releaseStatus: () => releaseStatus?.(),
    releaseOrder: () => releaseOrder?.(),
    releaseCandidate: () => releaseCandidate?.(),
    releaseDetail: () => releaseDetail?.(),
    releaseSession: () => releaseSession?.(),
    releaseReason: () => releaseReason?.(),
    releaseClose: () => releaseClose?.(),
    setCandidateMode: (mode: typeof candidateMode) => (candidateMode = mode),
    setDetailMode: (mode: typeof detailMode) => (detailMode = mode),
    setDetailEtag: (etag: string) => ((detailMode = 'pending-ready'), (currentDetailEtag = etag)),
    setJudgment: (judgment: Judgment) => (detailJudgment = judgment),
    setDetailExtra: (extra: Record<string, unknown>) => (detailExtra = extra),
    setOpenLots: (body: unknown) => (openLotsBody = body),
    setSessionMode: (mode: typeof sessionMode) => (sessionMode = mode),
    setHasOpenSession: (value: boolean) => (hasOpenSession = value),
    setReasonMode: (mode: ReasonMode) => (reasonMode = mode),
    setCloseMode: (mode: CloseMode) => (closeMode = mode),
    setDailyMode: (mode: typeof dailyMode) => (dailyMode = mode),
    setWithClosed: (value: boolean) => (withClosed = value),
  };
};
const candidateUrls = (urls: URL[]) => urls.filter((url) => url.pathname === paths.candidates);
const detailUrls = (urls: URL[]) =>
  urls.filter((url) => /^\/production\/work-orders\/\d+$/.test(url.pathname));
const readCounts = (urls: URL[]) => [candidateUrls(urls).length, detailUrls(urls).length];
const sessionUrls = (urls: URL[]) => urls.filter((url) => url.pathname === paths.sessions);
const reasonUrls = (urls: URL[]) =>
  urls.filter(
    (url) => url.pathname === paths.status && url.searchParams.get('codeGroupCode') === reasonGroup,
  );
const reasonField = (pane: HTMLElement) =>
  within(pane).getByRole('combobox', { name: t.input.reason.label });
const dispositionField = (pane: HTMLElement) =>
  within(pane).getByRole('radio', { name: t.input.remainder.WRITE_OFF });
const expectReasonPlaceholder = (pane: HTMLElement) =>
  expect(reasonField(pane)).toHaveTextContent(t.input.reason.placeholder);
const todoRegion = () => screen.findByRole('region', { name: t.todo.pane });
const blocks = (pane: HTMLElement) =>
  within(pane)
    .queryAllByRole('img', { name: t.todo.pending })
    .map((mark) =>
      mark.parentElement
        ?.querySelector('.work-order-close-todo-title')
        ?.textContent?.replace(' *', ''),
    );
const todoTitles = (pane: HTMLElement) =>
  [...pane.querySelectorAll('.work-order-close-todo-title')].map((title) =>
    title.textContent?.replace(' *', ''),
  );
const hasTodoList = () => document.querySelector('.work-order-close-todo-list') !== null;
const underBlockers = [t.todo.session.title, t.input.remainder.legend, t.input.reason.label];
const View = WorkOrderCloseCandidateScreen;

const reloadAction = messages.conflict.reloadAction;
const executionSource = (judgment: Exclude<Judgment, null> = 'NORMAL') => ({
  selectedWorkOrderId: 701,
  detailState: {
    kind: 'RESOLVED' as const,
    detail: toWorkOrderCloseDetailFact(detailBody(701, judgment)),
    unitLabel: null,
  },
  judgment,
  blockers: [],
  draft: emptyDraft,
});
const selectCloseTarget = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
  return screen.findByRole('button', { name: t.confirm.confirm });
};
const confirmClose = async (user: ReturnType<typeof userEvent.setup>) => {
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: t.confirm.confirm }));
  return dialog;
};
const prepareClose = async (judgment: Exclude<Judgment, null>, mode: CloseMode = 'success') => {
  const user = userEvent.setup();
  const api = makeApi();
  api.setJudgment(judgment);
  api.setCloseMode(mode);
  const rendered = renderWithProviders(<View />, {
    withSessionProvider: true,
    session: null,
    fetch: api.fetch,
  });
  return { ...rendered, user, api, action: await selectCloseTarget(user) };
};
const stale = {
  remainderDisposition: 'CARRY_OVER',
  varianceReasonCode: 'SYN-STALE',
  remarks: '낡은 비고',
} as const;
const requestCases = [
  [
    'UNDER',
    {
      remainderDisposition: 'WRITE_OFF',
      varianceReasonCode: '  SYN-FIRST  ',
      remarks: ' 규격 변경 ',
    },
    { remainderDispositionCode: 'WRITE_OFF', reasonCode: 'SYN-FIRST', remarks: '규격 변경' },
  ],
  [
    'OVER',
    { remainderDisposition: 'CARRY_OVER', varianceReasonCode: '  SYN-SECOND  ', remarks: '' },
    { reasonCode: 'SYN-SECOND' },
  ],
  ['NORMAL', stale, {}],
] as const;
const postCases = [
  ['UNDER', { remainderDispositionCode: 'WRITE_OFF', reasonCode: 'SYN-FIRST' }],
  ['OVER', { reasonCode: 'SYN-FIRST' }],
  ['NORMAL', {}],
] as const;
describe('WorkOrderCloseCandidateScreen', () => {
  it('maps disabled, fetching, error, absent and settled snapshots in strict priority', () => {
    const snapshot = (
      overrides: Partial<Parameters<typeof toWorkOrderCloseCandidateSnapshot>[0]>,
    ) =>
      toWorkOrderCloseCandidateSnapshot({
        enabled: true,
        isFetching: false,
        isError: false,
        candidateIds: [701],
        ...overrides,
      });
    expect(snapshot({ enabled: false, isFetching: true, isError: true })).toEqual({
      kind: 'ABSENT',
    });
    expect(snapshot({ isFetching: true, isError: true })).toEqual({ kind: 'PENDING' });
    expect(snapshot({ isError: true })).toEqual({ kind: 'FAILED' });
    expect(snapshot({ candidateIds: undefined })).toEqual({ kind: 'ABSENT' });
    expect(snapshot({})).toEqual({ kind: 'SETTLED', candidateIds: [701] });
  });

  it('projects an empty draft immediately when the selection differs from its owner', () => {
    const draft = {
      remainderDisposition: 'WRITE_OFF' as const,
      varianceReasonCode: 'SYN-FIRST',
      remarks: '',
    };
    const owned = { workOrderId: 701, draft };
    expect(toWorkOrderCloseSelectedDraft(owned, 702)).toEqual(emptyDraft);
    expect(toWorkOrderCloseSelectedDraft(owned, 701)).toBe(draft);
  });

  it('maps no selection, fetching, error, absent and resolved detail in strict priority', () => {
    const detail = toWorkOrderCloseDetailFact(detailBody(701));
    const state = (
      overrides: Partial<Parameters<typeof toWorkOrderCloseDetailScreenState>[0]> = {},
    ) =>
      toWorkOrderCloseDetailScreenState({
        selectedWorkOrderId: 701,
        isFetching: false,
        isError: false,
        detail,
        unitLabel: 'SYN-EA · Synthetic Each',
        ...overrides,
      });
    expect(state({ selectedWorkOrderId: null, isFetching: true, isError: true })).toEqual({
      kind: 'NOT_SELECTED',
    });
    expect(state({ isFetching: true, isError: true })).toEqual({ kind: 'CHECKING' });
    expect(state({ isError: true })).toEqual({ kind: 'UNAVAILABLE' });
    expect(state({ detail: undefined })).toEqual({ kind: 'UNAVAILABLE' });
    expect(state({})).toEqual({ kind: 'RESOLVED', detail, unitLabel: 'SYN-EA · Synthetic Each' });
  });

  it('fails the close request gate for every unresolved or stale prerequisite', () => {
    const source = executionSource();
    const detail = source.detailState.detail;
    const blocked: Partial<Parameters<typeof toWorkOrderCloseExecutionRequest>[0]>[] = [
      { selectedWorkOrderId: null },
      { detailState: { ...source.detailState, detail: { ...detail, workOrderId: 702 } } },
      { detailState: { kind: 'CHECKING' } },
      { detailState: { kind: 'UNAVAILABLE' } },
      { judgment: null },
      { blockers: ['OPEN_SESSION'] },
    ];
    for (const overrides of blocked)
      expect(toWorkOrderCloseExecutionRequest({ ...source, ...overrides })).toBeNull();
  });
  it.each(requestCases)('builds %s from server facts', (judgment, draft, want) => {
    expect(toWorkOrderCloseExecutionRequest({ ...executionSource(judgment), draft })).toEqual(want);
  });
  it.each(postCases)('posts exact %s body and clears on success', async (judgment, body) => {
    const { user, api, action } = await prepareClose(judgment);
    if (judgment !== 'NORMAL') {
      const input = await todoRegion();
      if (judgment === 'UNDER') await user.click(dispositionField(input));
      await user.click(reasonField(input));
      await user.click(screen.getByRole('option', { name: 'Synthetic first reason' }));
    }
    await waitFor(() => expect(action).toBeEnabled());
    await user.click(action);
    await confirmClose(user);
    await waitFor(() => expect(api.closeRequests).toHaveLength(1));
    const key = expect.stringMatching(/^[0-9a-f-]{36}$/i);
    expect(api.closeRequests[0]).toEqual({ path: paths.close(701), body, etag: detailEtag, key });
    expect(await screen.findByText(closeSuccessText)).toBeVisible();
    expect(screen.getByText(t.detailSummary.selection.title)).toBeVisible();
    expect(document.body).not.toHaveTextContent(/ERP 반영 완료|outbox 적재 완료/);
  });
  it('blocks duplicate confirmation while a close is pending', async () => {
    const { user, api, action } = await prepareClose('NORMAL', 'pending');
    await user.click(action);
    const dialog = await confirmClose(user);
    const buttons = within(dialog).getAllByRole('button');
    await waitFor(() => expect(api.closeRequests).toHaveLength(1));
    for (const button of buttons) expect(button).toBeDisabled();
    await user.click(buttons[1]!);
    expect(api.closeRequests).toHaveLength(1);
    expect(screen.getByRole('dialog')).toBeVisible();
    api.releaseClose();
    expect(await screen.findByText(closeSuccessText)).toBeVisible();
    expect(api.closeRequests).toHaveLength(1);
  });
  it.each(['network', '403', '500'] as const)(
    'retries %s with the same body and key without reload',
    async (mode) => {
      const { user, api, action } = await prepareClose('NORMAL', mode);
      await user.click(action);
      const dialog = await confirmClose(user);
      expect(await within(dialog).findByRole('alert')).toBeVisible();
      expect(within(dialog).queryByRole('button', { name: reloadAction })).not.toBeInTheDocument();
      api.setCloseMode('success');
      await confirmClose(user);
      await waitFor(() => expect(api.closeRequests).toHaveLength(2));
      expect(api.closeRequests[1]).toEqual(api.closeRequests[0]);
    },
  );
  it('requires reconfirmation after the detail ETag changes during a pending failure', async () => {
    const { user, api, action, queryClient } = await prepareClose('NORMAL', 'pending-error');
    await user.click(action);
    await confirmClose(user);
    await waitFor(() => expect(api.closeRequests).toHaveLength(1));
    api.setDetailEtag('"synthetic-close-version-8"');
    void queryClient.invalidateQueries({ queryKey: ['work-order-close', 'detail', 701] });
    await screen.findByRole('status', { name: t.detailSummary.loading });
    api.releaseDetail();
    await screen.findAllByText('SYN-WO-DETAIL-701');
    api.releaseClose();
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toBeVisible();
    api.setCloseMode('success');
    await confirmClose(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.closeRequests).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: t.confirm.confirm }));
    await confirmClose(user);
    await waitFor(() => expect(api.closeRequests).toHaveLength(2));
    expect(api.closeRequests[1]).toEqual({
      ...api.closeRequests[0],
      etag: '"synthetic-close-version-8"',
    });
  });
  it('그사이 세션이 열려 거부되면 서버 문구를 보이고 열린 세션을 다시 읽는다', async () => {
    const { user, api, action } = await prepareClose('NORMAL', 'open-session');
    await user.click(action);
    const before = sessionUrls(api.urls).length;
    const dialog = await confirmClose(user);

    expect(
      await within(dialog).findByText(/열린 작업 세션이 있어 마감할 수 없습니다\(단말 POP-SYN-1\)/),
    ).toBeVisible();
    await waitFor(() => expect(sessionUrls(api.urls).length).toBe(before + 1));
  });
  it('shows all fields and reloads candidate plus exact detail only on 409', async () => {
    const { user, api, action } = await prepareClose('NORMAL', 'validation');
    await user.click(action);
    let dialog = await confirmClose(user);
    const items = await within(dialog).findAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(closeFields.map(fieldMessage));
    expect(within(dialog).queryByRole('button', { name: reloadAction })).not.toBeInTheDocument();
    api.setCloseMode('conflict');
    await confirmClose(user);
    dialog = screen.getByRole('dialog');
    const before = readCounts(api.urls);
    await user.click(await within(dialog).findByRole('button', { name: reloadAction }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText(t.detailSummary.selection.title)).toBeVisible();
    await waitFor(() => expect(readCounts(api.urls)).toEqual(before.map((value) => value + 1)));
  });
  it('마감 대상 W/O 를 고르면 마감 입력 상태 뒤에 일자별 실적 표가 서고, 단위는 요약 구획과 같다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('NORMAL');
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    expect(screen.queryByRole('region', { name: t.dailyResults.pane })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    const daily = await screen.findByRole('region', { name: t.dailyResults.pane });
    expect(await within(daily).findByText('2026-10-20')).toBeVisible();
    expect(within(daily).queryByText(t.dailyResults.values.unit)).toBeNull();
    const status = await todoRegion();
    expect(status.compareDocumentPosition(daily) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(['403', '403-envelope'] as const)(
    '일자별 실적이 %s 이면 권한 안내만 보이고 다시 시도를 두지 않는다',
    async (mode) => {
      const user = userEvent.setup();
      const api = makeApi();
      api.setDailyMode(mode);
      renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
      await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
      const daily = await screen.findByRole('region', { name: t.dailyResults.pane });
      expect(await within(daily).findByText(messages.httpError.forbidden)).toBeVisible();
      expect(within(daily).queryByRole('button', { name: messages.common.retry })).toBeNull();
    },
  );

  it('마감된 W/O 에서도 일자별 실적 표가 서고, 실적 정정 목록·단추는 두지 않는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setWithClosed(true);
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    await user.click(screen.getByRole('checkbox', { name: '진행' }));
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await waitFor(() =>
      expect(candidateUrls(api.urls).at(-1)?.searchParams.get('statusCode')).toBe('CLOSED'),
    );
    expect(candidateUrls(api.urls).at(-1)?.searchParams.get('finalized')).toBe('false');
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    const daily = await screen.findByRole('region', { name: t.dailyResults.pane });
    expect(await within(daily).findByText('2026-10-20')).toBeVisible();
    expect(screen.queryByRole('region', { name: t.detailSummary.pane })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '정정' })).not.toBeInTheDocument();
    expect(api.urls.some((url) => url.pathname === '/production/production-results')).toBe(false);
  });

  it('ERP 송신 항목(전역 설정)은 마감 상세에 두지 않고 읽지도 않는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('NORMAL');
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.confirm.confirm })).toBeEnabled(),
    );
    expect(screen.queryByText('ERP 송신 항목')).not.toBeInTheDocument();
    expect(api.urls.some((url) => url.pathname === '/integration/outbound-item-settings')).toBe(
      false,
    );
  });

  it('keeps detail idle until selection then reads exact server facts with a named unit', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setDetailMode('pending-ready');
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    expect(screen.getByText('마감할 MES W/O를 선택해 주세요.')).toBeVisible();
    expect(screen.getByText('목록에서 MES W/O를 선택하면 마감 내용이 표시됩니다.')).toBeVisible();
    const row = await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    expect(detailUrls(api.urls)).toHaveLength(0);
    await user.click(row);
    expect(screen.getByRole('status', { name: t.detailSummary.loading })).toBeVisible();
    const request = detailUrls(api.urls)[0]!;
    expect(request.pathname).toBe(paths.detail(701));
    expect(Array.from(request.searchParams.entries())).toEqual([
      ['withProgress', 'true'],
      ['withPreIssuedLots', 'true'],
    ]);
    expect(screen.queryByText('마감할 MES W/O를 선택해 주세요.')).not.toBeInTheDocument();
    api.releaseDetail();
    const pane = screen.getByRole('region', { name: t.detailSummary.pane });
    expect(await within(pane).findByText('SYN-WO-DETAIL-701')).toBeVisible();
    expect(pane).toHaveTextContent('99');
    expect(pane).toHaveTextContent('987');
    expect(pane).toHaveTextContent(t.detailSummary.fields.overageQty);
    expect(pane).not.toHaveTextContent('-432');
    expect(pane).toHaveTextContent(t.detailSummary.judgments.OVER);
    expect(pane).toHaveTextContent('9');
    expect(pane).toHaveTextContent('6');
    expect(pane).toHaveTextContent('SYN-EA · Synthetic Each');
    expect(pane).not.toHaveTextContent('920001');
  });

  it('shows an unconfirmed unit without leaking an unknown detail UOM id', async () => {
    const user = userEvent.setup();
    const api = makeApi('ready', 'ready', {
      items: [],
      page: { page: 1, size: 20, total: 0 },
    });
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    const pane = screen.getByRole('region', { name: t.detailSummary.pane });
    expect(
      await within(pane).findAllByText(t.detailSummary.values.unitNotConfirmed, { exact: false }),
    ).not.toHaveLength(0);
    expect(document.body).not.toHaveTextContent('920001');
  });

  it('hides stale detail through refetch failure and retries only its endpoint', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    const { queryClient } = renderWithProviders(<View />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await screen.findByText('SYN-WO-DETAIL-701');
    api.setDetailMode('pending-error');
    void queryClient.invalidateQueries({ queryKey: ['work-order-close', 'detail', 701] });
    expect(await screen.findByRole('status', { name: t.detailSummary.loading })).toBeVisible();
    expect(screen.queryByText('SYN-WO-DETAIL-701')).not.toBeInTheDocument();
    api.releaseDetail();
    const pane = screen.getByRole('region', { name: t.detailSummary.pane });
    expect(await within(pane).findByRole('alert')).toHaveTextContent(messages.httpError.loadTitle);
    expect(within(pane).queryByText('SYN-WO-DETAIL-701')).not.toBeInTheDocument();
    const before = api.urls.length;
    api.setDetailMode('ready');
    await user.click(within(pane).getByRole('button', { name: messages.common.retry }));
    expect(await within(pane).findByText('SYN-WO-DETAIL-701')).toBeVisible();
    expect(api.urls.slice(before).map((url) => url.pathname)).toEqual([paths.detail(701)]);
  });

  it('keeps input reads idle until selected detail and exact open session resolve', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('NORMAL');
    api.setSessionMode('pending-ready');
    const { queryClient } = renderWithProviders(<View />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    expect(detailUrls(api.urls)).toHaveLength(0);
    expect(sessionUrls(api.urls)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: t.todo.pane })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    expect(screen.getByRole('status', { name: t.status.loading })).toBeVisible();
    expect(hasTodoList()).toBe(false);
    expect(sessionUrls(api.urls)[0]!.search).toBe('?open=true&workOrderId=701&page=1&size=20');
    api.releaseSession();
    const status = await todoRegion();
    await waitFor(() => expect(todoTitles(status)).toEqual([t.todo.session.title]));
    expect(within(status).getByRole('status')).toHaveTextContent(t.todo.allDone);
    api.setSessionMode('pending-error');
    void queryClient.invalidateQueries({ queryKey: ['work-order-close', 'open-session', 701] });
    expect(await screen.findByRole('status', { name: t.status.loading })).toBeVisible();
    expect(hasTodoList()).toBe(false);
    api.releaseSession();
    expect(await within(status).findByText(t.readState.openSessionFailed)).toBeVisible();
    const before = api.urls.length;
    api.setSessionMode('ready');
    await user.click(within(status).getByRole('button', { name: messages.common.retry }));
    await waitFor(() => expect(todoTitles(status)).toEqual([t.todo.session.title]));
    expect(api.urls.slice(before).map((url) => url.pathname)).toEqual([paths.sessions]);
    api.setJudgment(null);
    void queryClient.invalidateQueries({ queryKey: ['work-order-close', 'detail', 701] });
    expect(await within(status).findByText(t.readState.progressUnavailable)).toBeVisible();
    expect(hasTodoList()).toBe(false);
    const progressBefore = api.urls.length;
    await user.click(within(status).getByRole('button', { name: messages.common.retry }));
    await waitFor(() => expect(detailUrls(api.urls)).toHaveLength(3));
    expect(api.urls.slice(progressBefore).map((url) => url.pathname)).toEqual([paths.detail(701)]);
  });

  it('확인 창이 고른 내용과 폐번되는 LOT, 남는 LOT 을 되풀이한다 — 화면에는 폐번될 LOT 칸만 둔다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('UNDER');
    api.setDetailExtra({
      preIssuedLots: { slotCount: 9, withResultCount: 6, withoutResultCount: 3 },
    });
    api.setOpenLots({
      items: [
        { lotId: 1, lotNo: 'LOT-SYN-ACTIVE', lifecycleStatusCode: 'ACTIVE' },
        { lotId: 2, lotNo: 'LOT-SYN-WAITING', lifecycleStatusCode: 'WAITING' },
      ],
      page: { page: 1, size: 100, total: 2 },
    });
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    const action = await selectCloseTarget(user);
    const input = await todoRegion();
    await user.click(dispositionField(input));
    await user.click(reasonField(input));
    await user.click(screen.getByRole('option', { name: 'Synthetic second reason' }));

    const voided = t.confirm.voidedSlots(3);
    const remaining = t.confirm.openLots(1, 'LOT-SYN-ACTIVE');
    expect(screen.queryByText(remaining)).not.toBeInTheDocument();
    expect(screen.queryByText(voided)).not.toBeInTheDocument();
    expect(
      screen.getByText(t.detailSummary.fields.voidedLots).nextElementSibling,
    ).toHaveTextContent(`3${t.detailSummary.units.count}`);

    await waitFor(() => expect(action).toBeEnabled());
    await user.click(action);
    const dialog = screen.getByRole('dialog');
    const valueOf = (label: string) => within(dialog).getByText(label).nextElementSibling;
    expect(valueOf(t.confirm.fields.judgment)).toHaveTextContent(t.detailSummary.judgments.UNDER);
    expect(valueOf(t.detailSummary.fields.overageQty)).toHaveTextContent('432');
    expect(valueOf(t.confirm.fields.remainder)).toHaveTextContent(t.input.remainder.WRITE_OFF);
    expect(valueOf(t.confirm.fields.reason)).toHaveTextContent('Synthetic second reason');
    expect(dialog).toHaveTextContent(voided);
    expect(dialog).not.toHaveTextContent(remaining);
    const lots = within(dialog).getByRole('region', { name: t.confirm.openLotsHeading(1) });
    expect(lots).toHaveTextContent(t.confirm.openLotsNote);
    expect(
      within(lots)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['LOT-SYN-ACTIVE']);
    expect(dialog).not.toHaveTextContent('LOT-SYN-WAITING');
  });

  it('진행 중인 LOT 을 확인하는 동안에는 마감을 열지 않고 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('NORMAL');
    api.setOpenLots('pending');
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    const action = await selectCloseTarget(user);

    expect(await screen.findByText(t.actionBar.checking)).toBeVisible();
    expect(action).toBeDisabled();
  });

  it('열린 세션을 강제 종료하면 마감 조건을 다시 읽어 막힘이 풀린다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('NORMAL');
    api.setHasOpenSession(true);
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    const status = await todoRegion();
    await waitFor(() => expect(blocks(status)).toEqual([t.todo.session.title]));

    await user.click(
      within(status).getByRole('button', {
        name: t.status.sessions.forceEndFor(t.status.sessions.unknown),
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.forceEnd.title });
    await user.type(within(dialog).getByLabelText(t.forceEnd.reason), '단말 고장');
    await user.click(within(dialog).getByRole('button', { name: t.forceEnd.confirm }));

    await waitFor(() => expect(blocks(status)).toEqual([]));
    expect(await within(status).findByText(t.todo.allDone)).toBeVisible();
    expect(within(status).getByText(t.todo.session.none)).toBeVisible();
  });

  it('W/O 에 실린 사유를 미리 골라 두고 어디서 온 값인지 ⓘ 로 적는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('UNDER');
    api.setDetailExtra({ completionVarianceReasonCode: 'SYN-SECOND' });
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));

    const input = await todoRegion();
    await waitFor(() => expect(reasonField(input)).toHaveTextContent('Synthetic second reason'));
    expect(within(input).getByRole('button', { name: t.input.reason.prefilled })).toBeVisible();
    expect(blocks(input)).toEqual([t.input.remainder.legend]);

    await user.click(reasonField(input));
    await user.click(screen.getByRole('option', { name: 'Synthetic first reason' }));
    expect(reasonField(input)).toHaveTextContent('Synthetic first reason');
    expect(within(input).queryByRole('button', { name: t.input.reason.prefilled })).toBeNull();
  });

  it('W/O 에 실린 사유가 없으면 서버가 수량과 날짜로 고른 사유를 미리 골라 두고, 실린 사유가 있으면 그것이 먼저다 (사용자 결정 2026-12-21)', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('UNDER');
    const progress = { goodQty: 1, achievementRate: 0.01, completionJudgmentCode: 'UNDER' };
    api.setDetailExtra({ progress: { ...progress, suggestedVarianceReasonCode: 'SYN-SECOND' } });
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));

    const input = await todoRegion();
    await waitFor(() => expect(reasonField(input)).toHaveTextContent('Synthetic second reason'));
    expect(within(input).getByRole('button', { name: t.input.reason.suggested })).toBeVisible();
    expect(within(input).queryByRole('button', { name: t.input.reason.prefilled })).toBeNull();
  });

  it('W/O 에 실린 사유가 있으면 서버 추천보다 먼저 고른다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('UNDER');
    const progress = { goodQty: 1, achievementRate: 0.01, completionJudgmentCode: 'UNDER' };
    api.setDetailExtra({
      completionVarianceReasonCode: 'SYN-FIRST',
      progress: { ...progress, suggestedVarianceReasonCode: 'SYN-SECOND' },
    });
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));

    const input = await todoRegion();
    await waitFor(() => expect(reasonField(input)).toHaveTextContent('Synthetic first reason'));
    expect(within(input).getByRole('button', { name: t.input.reason.prefilled })).toBeVisible();
    expect(within(input).queryByRole('button', { name: t.input.reason.suggested })).toBeNull();
  });

  it('목록에 없는 사유가 실려 있으면 미리 고르지 않는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('UNDER');
    api.setDetailExtra({ completionVarianceReasonCode: 'SYN-INACTIVE' });
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));

    const input = await todoRegion();
    await waitFor(() => expect(hasTodoList()).toBe(true));
    expect(within(input).queryByRole('button', { name: t.input.reason.prefilled })).toBeNull();
    expect(reasonField(input)).not.toHaveTextContent('Synthetic');
  });

  it('uses named reasons and preserves UNDER blocker order without raw session facts', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment('UNDER');
    api.setHasOpenSession(true);
    const { queryClient } = renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      fetch: api.fetch,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    const input = await todoRegion();
    const status = input;
    await waitFor(() => expect(blocks(status)).toEqual(underBlockers));
    const reason = reasonField(input);
    await user.click(reason);
    expect(screen.getAllByRole('option')[0]).toHaveAccessibleName('Synthetic first reason');
    expect(screen.getAllByRole('option')[1]).toHaveAccessibleName('Synthetic second reason');
    await user.click(screen.getByRole('option', { name: 'Synthetic first reason' }));
    await user.click(dispositionField(input));
    await waitFor(() => expect(blocks(status)).toEqual([t.todo.session.title]));
    api.setReasonMode('pending-error');
    void queryClient.invalidateQueries({ queryKey: reasonQueryKey });
    expect(await within(status).findByRole('status', { name: t.status.loading })).toBeVisible();
    expect(hasTodoList()).toBe(false);
    api.releaseReason();
    expect(await within(status).findByText(t.readState.reasonFailed)).toBeVisible();
    const before = api.urls.length;
    api.setReasonMode('ready');
    await user.click(within(status).getByRole('button', { name: messages.common.retry }));
    await waitFor(() => expect(hasTodoList()).toBe(true));
    const restoredInput = await todoRegion();
    expect(dispositionField(restoredInput)).toBeChecked();
    expect(reasonField(restoredInput)).toHaveTextContent('Synthetic first reason');
    expect(reasonUrls(api.urls.slice(before))).toHaveLength(1);
    for (const raw of `UNDER,SYN-FIRST,SYN-BLANK-RAW,${reasonGroup},SYN-SESSION-RAW,930001`.split(
      ',',
    ))
      expect(document.body).not.toHaveTextContent(raw);
    const readCounts = [detailUrls(api.urls).length, sessionUrls(api.urls).length];
    api.setCandidateMode('pending');
    void queryClient.invalidateQueries({ queryKey: ['work-order-close', 'candidates'] });
    expect(await screen.findByRole('status', { name: t.candidateList.loading })).toBeVisible();
    expect(dispositionField(restoredInput)).toBeChecked();
    api.releaseCandidate();
    expect(await screen.findByText(messages.httpError.loadTitle)).toBeVisible();
    expect([detailUrls(api.urls).length, sessionUrls(api.urls).length]).toEqual(readCounts);
    api.setCandidateMode('ready');
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    let nextInput = await todoRegion();
    await waitFor(() => expect(hasTodoList()).toBe(true));
    expect(dispositionField(nextInput)).not.toBeChecked();
    expectReasonPlaceholder(nextInput);
    await user.click(reasonField(nextInput));
    await user.click(screen.getByRole('option', { name: 'Synthetic first reason' }));
    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-702 선택' }));
    await waitFor(() => expect(hasTodoList()).toBe(true));
    nextInput = await todoRegion();
    expectReasonPlaceholder(nextInput);
    await user.click(reasonField(nextInput));
    await user.click(screen.getByRole('option', { name: 'Synthetic second reason' }));
    expect(screen.queryByRole('button', { name: t.filter.reset })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await waitFor(() => expect(hasTodoList()).toBe(true));
    const finalInput = await todoRegion();
    expectReasonPlaceholder(finalInput);
    await user.click(reasonField(finalInput));
    await user.click(screen.getByRole('option', { name: 'Synthetic first reason' }));
    api.setReasonMode('changed');
    void queryClient.invalidateQueries({ queryKey: reasonQueryKey });
    await waitFor(() => expectReasonPlaceholder(finalInput));
    expect(blocks(finalInput)).toEqual(underBlockers);
  });

  it.each(
    (['NORMAL', 'UNDER', 'OVER'] as const).flatMap((judgment) =>
      (['pending', 'error', 'truncated', 'empty'] as const).map(
        (mode) => [judgment, mode] as const,
      ),
    ),
  )('handles %s input while reason lookup is %s', async (judgment, mode) => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setJudgment(judgment);
    api.setReasonMode(mode);
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    if (judgment === 'NORMAL') {
      const todo = await todoRegion();
      await waitFor(() => expect(todoTitles(todo)).toEqual([t.todo.session.title]));
      expect(within(todo).getByRole('status')).toHaveTextContent(t.todo.allDone);
      expect(screen.queryByLabelText(t.input.reason.label)).not.toBeInTheDocument();
      return;
    }
    const status = await todoRegion();
    if (mode === 'pending') expect(within(status).getByRole('status')).toBeVisible();
    else {
      const outcome =
        mode === 'empty'
          ? t.input.reason.empty
          : t.readState[mode === 'error' ? 'reasonFailed' : 'reasonTruncated'];
      expect(await within(status).findByText(outcome)).toBeVisible();
    }
    expect(hasTodoList()).toBe(false);
    expect(screen.queryByText(t.todo.allDone)).not.toBeInTheDocument();
  });

  it('계획 시작 오래된순으로 처음 읽고, 머리를 누르면 최신순으로 다시 읽는다(사용자 결정 2026-12-10)', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    expect(await screen.findByRole('button', { name: 'SYN-WO-701 선택' })).toBeVisible();
    expect(candidateUrls(api.urls).at(-1)?.searchParams.get('sort')).toBe('plannedStartAt,asc');
    await user.click(screen.getByRole('button', { name: t.candidateList.fields.plannedStart }));
    await waitFor(() =>
      expect(candidateUrls(api.urls).at(-1)?.searchParams.get('sort')).toBe('plannedStartAt,desc'),
    );
    expect(candidateUrls(api.urls).at(-1)?.searchParams.get('page')).toBe('1');
    await user.click(screen.getByRole('button', { name: t.candidateList.fields.plannedStart }));
    await waitFor(() =>
      expect(candidateUrls(api.urls).at(-1)?.searchParams.get('sort')).toBe('plannedStartAt,asc'),
    );
  });

  it('holds candidates until exact IN_PROGRESS is ready and resolves only current-page references', async () => {
    const api = makeApi('pending');
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    const status = screen.getByRole('group', { name: t.filter.status });
    expect(within(status).queryAllByRole('checkbox')).toHaveLength(0);
    expect(candidateUrls(api.urls)).toHaveLength(0);
    expect(screen.getByRole('status', { name: t.candidateList.loading })).toBeVisible();
    api.releaseStatus();
    expect(await screen.findByRole('button', { name: 'SYN-WO-701 선택' })).toBeVisible();
    const first = candidateUrls(api.urls)[0]!;
    expect(first.searchParams.get('statusCode')).toBe('IN_PROGRESS,SUSPENDED,CLOSED');
    expect(first.searchParams.get('finalized')).toBe('false');
    expect(first.searchParams.has('completionJudgmentCode')).toBe(false);
    expect(first.searchParams.get('page')).toBe('1');
    expect(api.urls.filter((url) => url.pathname === '/mdm/items/910001')).toHaveLength(2);
    expect(
      api.urls.find((url) => url.pathname === paths.uoms)?.searchParams.get('includeInactive'),
    ).toBe('true');
    expect(await screen.findByText('Synthetic Item')).toBeVisible();
    expect(screen.getByText('SYN-ITEM')).toBeVisible();
    expect(screen.getByText('12.5 SYN-EA · Synthetic Each')).toBeVisible();
    expect(screen.queryByText('910001')).not.toBeInTheDocument();
    expect(screen.queryByText('920001')).not.toBeInTheDocument();
  });

  it.each([
    ['status', 'error', t.filter.statusLookupFailed],
    ['status', 'truncated', t.filter.statusLookupTruncated],
    ['orders', 'pending', null],
    ['orders', 'error', null],
    ['orders', 'truncated', null],
  ] as const)('locks the %s field in %s lookup state', async (kind, mode, reason) => {
    const api = makeApi(kind === 'status' ? mode : 'ready', kind === 'orders' ? mode : 'ready');
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    const select = await screen.findByRole(kind === 'status' ? 'group' : 'combobox', {
      name: kind === 'status' ? t.filter.status : t.filter.productionOrder,
    });
    await waitFor(() =>
      kind === 'status'
        ? within(select)
            .queryAllByRole('checkbox')
            .forEach((box) => expect(box).toBeDisabled())
        : expect(select).toBeDisabled(),
    );
    expect(select).not.toHaveAccessibleDescription();
    for (const note of [
      messages.productionOrder.values.referenceLoading,
      messages.productionOrder.values.referenceFailed,
      messages.productionOrder.values.referenceTruncated,
    ])
      expect(screen.queryByText(note)).not.toBeInTheDocument();
    if (reason !== null) {
      expect(candidateUrls(api.urls)).toHaveLength(0);
      const pane = screen.getByRole('region', { name: t.candidateList.pane });
      expect(pane).toHaveTextContent(reason);
      expect(pane).not.toHaveTextContent(t.candidateList.empty.title);
    } else {
      expect(await screen.findByRole('button', { name: 'SYN-WO-701 선택' })).toBeVisible();
      const request = candidateUrls(api.urls)[0]!;
      expect(request.searchParams.get('statusCode')).toBe('IN_PROGRESS,SUSPENDED,CLOSED');
      expect(request.searchParams.get('finalized')).toBe('false');
    }
  });

  it('applies search, page, selection and reset through recorded candidate requests', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    let row = await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    await user.click(row);
    expect(row).toHaveAttribute('aria-current', 'true');
    await screen.findByText('SYN-WO-DETAIL-701');
    await screen.findByRole('region', { name: t.todo.pane });
    await user.click(screen.getByRole('combobox', { name: t.filter.productionOrder }));
    await user.click(screen.getByRole('option', { name: 'SYN-PO-501' }));
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await waitFor(() =>
      expect(candidateUrls(api.urls).at(-1)?.searchParams.get('productionOrderId')).toBe('501'),
    );
    expect(screen.getByText('마감할 MES W/O를 선택해 주세요.')).toBeVisible();
    expect(screen.queryByRole('region', { name: t.todo.pane })).not.toBeInTheDocument();
    expect(screen.queryByText('SYN-WO-DETAIL-701')).not.toBeInTheDocument();
    row = screen.getByRole('button', { name: 'SYN-WO-701 선택' });
    expect(row).not.toHaveAttribute('aria-current');
    await user.click(row);
    await screen.findByRole('region', { name: t.todo.pane });
    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));
    expect(await screen.findByRole('button', { name: 'SYN-WO-702 선택' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByText('마감할 MES W/O를 선택해 주세요.')).toBeVisible();
    expect(screen.queryByRole('region', { name: t.todo.pane })).not.toBeInTheDocument();
    expect(candidateUrls(api.urls).at(-1)?.searchParams.get('page')).toBe('2');
    await user.click(screen.getByRole('button', { name: t.filter.reset }));
    await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    expect(screen.getByText('마감할 MES W/O를 선택해 주세요.')).toBeVisible();
    expect(screen.queryByRole('region', { name: t.todo.pane })).not.toBeInTheDocument();
    expect(candidateUrls(api.urls).at(-1)?.searchParams.has('productionOrderId')).toBe(false);
    expect(candidateUrls(api.urls).at(-1)?.searchParams.get('page')).toBe('1');
  });

  it('고른 줄을 한 번 더 누르면 선택이 풀린다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      session: null,
      fetch: api.fetch,
    });
    const row = await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    await user.click(row);
    expect(row).toHaveAttribute('aria-current', 'true');
    await screen.findByText('SYN-WO-DETAIL-701');

    await user.click(row);
    expect(row).not.toHaveAttribute('aria-current');
    expect(screen.getByText('마감할 MES W/O를 선택해 주세요.')).toBeVisible();
    expect(screen.queryByText('SYN-WO-DETAIL-701')).not.toBeInTheDocument();
  });

  it('hides stale rows on refetch failure and retries only the candidate request', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    const { queryClient } = renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      withSessionProvider: true,
      fetch: api.fetch,
    });
    const row = await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    await user.click(row);
    await screen.findByText('SYN-WO-DETAIL-701');
    const reason = await screen.findByRole('combobox', { name: t.input.reason.label });
    await user.click(reason);
    await user.click(screen.getByRole('option', { name: 'Synthetic first reason' }));
    const detailRequestCount = detailUrls(api.urls).length;
    api.setCandidateMode('pending');
    void queryClient.invalidateQueries({ queryKey: ['work-order-close', 'candidates'] });
    expect(await screen.findByRole('status', { name: t.candidateList.loading })).toBeVisible();
    expect(reason).toHaveTextContent('Synthetic first reason');
    expect(screen.getByText(t.todo.allDone)).toBeVisible();
    api.releaseCandidate();
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.httpError.loadTitle);
    expect(detailUrls(api.urls)).toHaveLength(detailRequestCount);
    expect(screen.queryByRole('button', { name: 'SYN-WO-701 선택' })).not.toBeInTheDocument();
    const before = api.urls.map((url) => url.pathname);
    api.setCandidateMode('ready');
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByRole('button', { name: 'SYN-WO-701 선택' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(api.urls.slice(before.length).map((url) => url.pathname)).toEqual([paths.candidates]);
  });

  it('목록을 접으면 「목록 N건」 탭이 서고, 펼쳐도 고른 W/O 와 입력이 그대로다(#350)', async () => {
    const storageKey = 'omf-mes:work-order-close:list:collapsed';
    window.localStorage.removeItem(storageKey);
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<View />, { withSessionProvider: true, session: null, fetch: api.fetch });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    const reason = await screen.findByRole('combobox', { name: t.input.reason.label });
    await user.click(reason);
    await user.click(screen.getByRole('option', { name: 'Synthetic first reason' }));
    const content = document.querySelector('.work-order-close-split');

    await user.click(
      screen.getAllByRole('button', { name: messages.common.inspectionHub.listCollapse })[0]!,
    );
    expect(content).toHaveAttribute('data-left-collapsed', 'true');
    const tab = content!.querySelector<HTMLElement>('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록21건');

    await user.click(tab!);
    expect(content).not.toHaveAttribute('data-left-collapsed');
    expect(content!.querySelector('.po-board-list-tab')).toBeNull();
    expect(screen.getByRole('button', { name: 'SYN-WO-701 선택' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('combobox', { name: t.input.reason.label })).toHaveTextContent(
      'Synthetic first reason',
    );
    window.localStorage.removeItem(storageKey);
  });
});
