import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { WorkOrderCloseItemReference } from './candidate-references';
import {
  createWorkOrderCloseCandidateScreenState,
  reduceWorkOrderCloseCandidateScreen,
  toWorkOrderCloseCandidateFilters,
  toWorkOrderCloseCandidateRows,
  type WorkOrderCloseCandidateSnapshot,
  type WorkOrderCloseCandidateScreenState,
} from './candidate-screen-model';
import type { WorkOrderCloseFilterValues } from './filter-bar';
import {
  DEFAULT_STATUS_FILTER,
  type WorkOrderCloseFilterInitialization,
} from './filter-initialization';
import type { WorkOrderCloseCandidateFact } from './queries';

const t = messages.workOrderClose.candidateReferences;
const emptyFilters: WorkOrderCloseFilterValues = {
  productionOrderId: '',
  itemQ: '',
  plannedStartFrom: '',
  plannedStartTo: '',
  statusCode: '',
  judgmentCode: '',
  autoSettle: '',
};
const searchedFilters: WorkOrderCloseFilterValues = {
  productionOrderId: '501',
  itemQ: '',
  plannedStartFrom: '2026-08-23',
  plannedStartTo: '2026-08-24',
  statusCode: 'IN_PROGRESS',
  judgmentCode: '',
  autoSettle: '',
};
const initialization = (
  kind: WorkOrderCloseFilterInitialization['kind'],
): WorkOrderCloseFilterInitialization =>
  kind === 'READY'
    ? {
        kind,
        initialFilters: {
          ...emptyFilters,
          statusCode: 'IN_PROGRESS,SUSPENDED,CLOSED:NOT_FINALIZED',
        },
        canLoadCandidates: true,
        statusUnavailableReason: null,
      }
    : {
        kind,
        initialFilters: { ...emptyFilters, statusCode: '' },
        canLoadCandidates: false,
        statusUnavailableReason: 'SYNTHETIC STATUS UNAVAILABLE',
      };
const readyState = (): WorkOrderCloseCandidateScreenState =>
  createWorkOrderCloseCandidateScreenState(initialization('READY'));
const synchronize = (
  state: WorkOrderCloseCandidateScreenState,
  kind: WorkOrderCloseFilterInitialization['kind'],
): WorkOrderCloseCandidateScreenState =>
  reduceWorkOrderCloseCandidateScreen(state, {
    type: 'SYNCHRONIZE_INITIALIZATION',
    initialization: initialization(kind),
  });
const expectedState = (
  initializationKind: WorkOrderCloseCandidateScreenState['initializationKind'],
  appliedFilters: WorkOrderCloseFilterValues = emptyFilters,
): WorkOrderCloseCandidateScreenState => ({
  initializationKind,
  appliedFilters,
  page: 1,
  pageSize: 100,
  selectedWorkOrderId: null,
});
const clearMissing = (
  state: WorkOrderCloseCandidateScreenState,
  snapshot: WorkOrderCloseCandidateSnapshot,
): WorkOrderCloseCandidateScreenState =>
  reduceWorkOrderCloseCandidateScreen(state, {
    type: 'CLEAR_MISSING_SELECTION',
    snapshot,
  });
const fact = (
  workOrderId: number,
  itemId = 910001,
  uomId = 920001,
): WorkOrderCloseCandidateFact => ({
  workOrderId,
  workOrderNo: `SYN-WO-${String(workOrderId)}`,
  productionPlanId: 501,
  routingOperationId: 601,
  itemId,
  orderQty: 12.5,
  uomId,
  workOrderTypeCode: 'SYN-NORMAL',
  priorityNo: 2,
  statusCode: 'IN_PROGRESS',
  productionLineId: null,
  responsibleWorkerId: null,
  plannedStartAt: null,
  plannedEndAt: null,
  plannedEquipmentId: null,
  plannedMoldId: null,
  plannedShiftId: null,
  remarks: null,
  completedAt: null,
  completionVarianceReasonCode: null,
  closedAt: null,
  closeDispositionCode: null,
  closedWorkerNo: null,
  closedWorkerName: null,
  closedByUserName: null,
  closeJudgmentCode: null,
  voidedLotCount: null,
  progress: null,
  defaultFgLocationId: null,
  defaultScrapLocationId: null,
});

describe('work-order close candidate screen state', () => {
  it('fails closed, preserves READY user state, and reinitializes after a blocked lookup', () => {
    const checking = initialization('CHECKING');
    const checkingSnapshot = structuredClone(checking);
    let state = createWorkOrderCloseCandidateScreenState(checking);
    expect(state).toEqual(expectedState('CHECKING'));
    expect(toWorkOrderCloseCandidateFilters(state, 420).statusCode).toBeNull();
    state = synchronize(state, 'READY');
    state = reduceWorkOrderCloseCandidateScreen(state, {
      type: 'SEARCH',
      filters: searchedFilters,
    });
    state = reduceWorkOrderCloseCandidateScreen(state, { type: 'CHANGE_PAGE', page: 3 });
    state = reduceWorkOrderCloseCandidateScreen(state, { type: 'SELECT', workOrderId: 701 });
    expect(synchronize(state, 'READY')).toBe(state);
    state = synchronize(state, 'UNAVAILABLE');
    expect(state).toEqual(expectedState('UNAVAILABLE'));
    state = synchronize(state, 'READY');
    expect(state).toEqual(
      expectedState('READY', {
        ...emptyFilters,
        statusCode: 'IN_PROGRESS,SUSPENDED,CLOSED:NOT_FINALIZED',
      }),
    );
    expect(checking).toEqual(checkingSnapshot);
  });
  it('ENTER applies the given filters and selection together once READY', () => {
    const entered = reduceWorkOrderCloseCandidateScreen(readyState(), {
      type: 'ENTER',
      workOrderId: 701,
      filters: searchedFilters,
    });
    expect(entered).toMatchObject({
      appliedFilters: searchedFilters,
      page: 1,
      selectedWorkOrderId: 701,
    });

    const checking = createWorkOrderCloseCandidateScreenState(initialization('CHECKING'));
    expect(
      reduceWorkOrderCloseCandidateScreen(checking, {
        type: 'ENTER',
        workOrderId: 701,
        filters: searchedFilters,
      }),
    ).toBe(checking);
  });
  it('owns SEARCH RESET CHANGE_PAGE and SELECT lifetimes without mutating filters', () => {
    const input = { ...searchedFilters };
    let state = reduceWorkOrderCloseCandidateScreen(readyState(), {
      type: 'SEARCH',
      filters: input,
    });
    expect(state).toMatchObject({
      appliedFilters: searchedFilters,
      page: 1,
      selectedWorkOrderId: null,
    });
    state = reduceWorkOrderCloseCandidateScreen(state, { type: 'SELECT', workOrderId: 701 });
    expect(state.selectedWorkOrderId).toBe(701);
    state = reduceWorkOrderCloseCandidateScreen(state, { type: 'CHANGE_PAGE', page: 4 });
    expect(state).toMatchObject({
      appliedFilters: searchedFilters,
      page: 4,
      selectedWorkOrderId: null,
    });
    state = reduceWorkOrderCloseCandidateScreen(state, { type: 'SELECT', workOrderId: 702 });
    state = reduceWorkOrderCloseCandidateScreen(state, { type: 'RESET' });
    expect(state).toEqual(readyState());
    expect(input).toEqual(searchedFilters);
  });
  it('clears only the selection while preserving filters and page', () => {
    const selected = reduceWorkOrderCloseCandidateScreen(
      { ...readyState(), appliedFilters: searchedFilters, page: 4 },
      { type: 'SELECT', workOrderId: 701 },
    );
    const cleared = reduceWorkOrderCloseCandidateScreen(selected, { type: 'CLEAR_SELECTION' });
    expect(cleared).toEqual({ ...selected, selectedWorkOrderId: null });
    expect(cleared.appliedFilters).toBe(selected.appliedFilters);
    expect(reduceWorkOrderCloseCandidateScreen(cleared, { type: 'CLEAR_SELECTION' })).toBe(cleared);
  });
  it('preserves pending failed and absent selection and clears only a settled missing page', () => {
    const candidateIds = [701, 702];
    const selected = reduceWorkOrderCloseCandidateScreen(readyState(), {
      type: 'SELECT',
      workOrderId: 701,
    });
    (['PENDING', 'FAILED', 'ABSENT'] as const).forEach((kind) =>
      expect(clearMissing(selected, { kind })).toBe(selected),
    );
    expect(clearMissing(selected, { kind: 'SETTLED', candidateIds }).selectedWorkOrderId).toBe(701);
    expect(
      clearMissing(selected, { kind: 'SETTLED', candidateIds: [702] }).selectedWorkOrderId,
    ).toBeNull();
    expect(
      clearMissing(selected, { kind: 'SETTLED', candidateIds: [] }).selectedWorkOrderId,
    ).toBeNull();
    expect(candidateIds).toEqual([701, 702]);
  });
});
describe('work-order close candidate projections', () => {
  it('projects valid filters and preserves blank optional fields as null', () => {
    const state = { ...readyState(), appliedFilters: { ...searchedFilters }, page: 3 };
    const snapshot = structuredClone(state);
    expect(toWorkOrderCloseCandidateFilters(state, 420)).toEqual({
      statusCode: 'IN_PROGRESS',
      completionJudgmentCode: null,
      productionOrderId: 501,
      itemQ: null,
      plannedStartFrom: '2026-08-23T00:00:00+07:00',
      plannedStartTo: '2026-08-25T00:00:00+07:00',
      page: 3,
      size: 100,
      plannedStartSort: 'asc',
    });
    expect(
      toWorkOrderCloseCandidateFilters(
        {
          ...state,
          appliedFilters: { ...emptyFilters, statusCode: 'IN_PROGRESS,SUSPENDED' },
        },
        420,
      ),
    ).toMatchObject({ productionOrderId: null, plannedStartFrom: null, plannedStartTo: null });
    expect(state).toEqual(snapshot);
  });

  it('품목코드 검색어는 앞뒤 공백을 떼어 itemQ 로 싣고, 비거나 공백뿐이면 null', () => {
    const state = readyState();
    const project = (itemQ: string) =>
      toWorkOrderCloseCandidateFilters(
        { ...state, appliedFilters: { ...searchedFilters, itemQ } },
        420,
      ).itemQ;
    expect(project('  SYN-ITEM ')).toBe('SYN-ITEM');
    expect(project('')).toBeNull();
    expect(project('   ')).toBeNull();
  });
  it('sends planned-start dates as date-time bounds with a half-open end (server rejects bare dates)', () => {
    const at = (from: string, to: string, offset: number) =>
      toWorkOrderCloseCandidateFilters(
        {
          ...readyState(),
          appliedFilters: { ...searchedFilters, plannedStartFrom: from, plannedStartTo: to },
        },
        offset,
      );
    expect(at('2026-12-02', '2026-12-02', 420)).toMatchObject({
      plannedStartFrom: '2026-12-02T00:00:00+07:00',
      plannedStartTo: '2026-12-03T00:00:00+07:00',
    });
    expect(at('2026-12-31', '2026-12-31', 540)).toMatchObject({
      plannedStartFrom: '2026-12-31T00:00:00+09:00',
      plannedStartTo: '2027-01-01T00:00:00+09:00',
    });
    expect(at('2026-02-28', '', -330)).toMatchObject({
      plannedStartFrom: '2026-02-28T00:00:00-05:30',
      plannedStartTo: null,
    });
  });
  it.each([
    ['blocked lookup', { initializationKind: 'UNAVAILABLE' }],
    ['empty status', { appliedFilters: { ...searchedFilters, statusCode: '' } }],
    ['non-numeric P/O', { appliedFilters: { ...searchedFilters, productionOrderId: 'SYN-PO' } }],
    ['fractional P/O', { appliedFilters: { ...searchedFilters, productionOrderId: '1.5' } }],
    ['zero page', { page: 0 }],
    ['fractional page', { page: 1.5 }],
  ] as const)('fails closed for %s', (_name, overrides) => {
    const state = { ...readyState(), ...overrides } as WorkOrderCloseCandidateScreenState;
    expect(toWorkOrderCloseCandidateFilters(state, 420).statusCode).toBeNull();
  });

  it('preserves candidate order and renders every reference state without raw IDs or mutation', () => {
    const candidates = [fact(702, 910002, 920002), fact(701)];
    const namedReferences: WorkOrderCloseItemReference[] = [
      { itemId: 910001, status: 'named', label: 'SYN-ITEM · Synthetic Item' },
      { itemId: 910002, status: 'named', label: 'SYN-ITEM-2 · Synthetic Item 2' },
    ];
    const source = {
      entries: [
        { uomId: 920001, label: 'SYN-EA · Synthetic Each' },
        { uomId: 920002, label: 'SYN-KG · Synthetic Kilogram' },
      ],
      isLoading: false,
      isError: false,
      truncated: false,
    };
    const snapshot = structuredClone({ candidates, namedReferences, source });
    expect(toWorkOrderCloseCandidateRows(candidates, namedReferences, source)).toEqual([
      {
        workOrderId: 702,
        itemId: 910002,
        workOrderNo: 'SYN-WO-702',
        plannedStartLabel: '',
        itemLabel: 'SYN-ITEM-2 · Synthetic Item 2',
        statusLabel: 'IN_PROGRESS',
        quantityLabel: '12.5 SYN-KG · Synthetic Kilogram',
        goodQtyLabel: '',
        achievementLabel: '',
        judgmentCode: null,
        judgmentLabel: '',
      },
      {
        workOrderId: 701,
        itemId: 910001,
        workOrderNo: 'SYN-WO-701',
        plannedStartLabel: '',
        itemLabel: 'SYN-ITEM · Synthetic Item',
        statusLabel: 'IN_PROGRESS',
        quantityLabel: '12.5 SYN-EA · Synthetic Each',
        goodQtyLabel: '',
        achievementLabel: '',
        judgmentCode: null,
        judgmentLabel: '',
      },
    ]);
    expect({ candidates, namedReferences, source }).toEqual(snapshot);
  });

  it.each([
    ['loading', 'loading', { isLoading: true }, t.item.loading, t.uom.loading],
    ['unknown', 'unknown', {}, t.item.unknown, t.uom.unknown],
    ['failed', 'failed', { isError: true }, t.item.failed, t.uom.failed],
    ['truncated', null, { truncated: true }, t.item.unknown, t.uom.truncated],
  ] as const)(
    'renders %s reference states without ID fallbacks',
    (_name, itemStatus, overrides, itemLabel, uomLabel) => {
      const itemReferences: WorkOrderCloseItemReference[] =
        itemStatus === null ? [] : [{ itemId: 910001, status: itemStatus, label: null }];
      const source = {
        entries: [],
        isLoading: false,
        isError: false,
        truncated: false,
        ...overrides,
      };
      const rows = toWorkOrderCloseCandidateRows([fact(701)], itemReferences, source);
      expect(rows).toEqual([
        {
          workOrderId: 701,
          itemId: 910001,
          workOrderNo: 'SYN-WO-701',
          plannedStartLabel: '',
          itemLabel,
          statusLabel: 'IN_PROGRESS',
          quantityLabel: `12.5 ${uomLabel}`,
          goodQtyLabel: '',
          achievementLabel: '',
          judgmentCode: null,
          judgmentLabel: '',
        },
      ]);
      expect(
        JSON.stringify(rows, (key, value: unknown) => (key === 'itemId' ? undefined : value)),
      ).not.toMatch(/910001|920001/);
    },
  );

  it('목록 줄에 상태 이름, 양품, 달성률, 판정을 한 칸에 하나씩 싣는다', () => {
    const rows = toWorkOrderCloseCandidateRows(
      [
        {
          ...fact(701),
          progress: { goodQty: 4, achievementRate: 0.4, completionJudgmentCode: 'UNDER' },
        },
      ],
      [{ itemId: 910001, status: 'named', label: 'SYN-ITEM' }],
      {
        entries: [{ uomId: 920001, label: 'EA' }],
        isLoading: false,
        isError: false,
        truncated: false,
      },
      (code) => (code === 'IN_PROGRESS' ? '진행' : code),
    );

    expect(rows[0]).toMatchObject({
      statusLabel: '진행',
      goodQtyLabel: '4 EA',
      achievementLabel: '40%',
      judgmentLabel: '미달',
    });
  });

  it('판정은 끝나지 않은 상태로 볼 때만 서버로 보낸다 — 마감이나 취소가 섞이면 서버가 거부한다', () => {
    const state = (statusCode: string) => ({
      ...readyState(),
      appliedFilters: { ...searchedFilters, statusCode, judgmentCode: 'UNDER' },
    });

    expect(
      toWorkOrderCloseCandidateFilters(state('IN_PROGRESS,SUSPENDED'), 420).completionJudgmentCode,
    ).toBe('UNDER');
    expect(
      toWorkOrderCloseCandidateFilters(state('CLOSED'), 420).completionJudgmentCode,
    ).toBeNull();
  });

  it('US4-5 F2 마감 줄 — finalizedAt 키가 없으면(서버가 값 없는 키를 생략) 「최종 마감 전」 칩, 값이 있으면 「최종 마감」', () => {
    const source = { entries: [], isLoading: false, isError: false, truncated: false };
    const closed = { ...fact(801), statusCode: 'CLOSED' };
    const rows = toWorkOrderCloseCandidateRows(
      [
        closed,
        { ...fact(802), statusCode: 'CLOSED', finalizedAt: null },
        { ...fact(803), statusCode: 'CLOSED', finalizedAt: '2026-11-29T10:14:00+07:00' },
        fact(804),
      ],
      [],
      source,
    );
    expect('finalizedAt' in closed).toBe(false);
    expect(rows.map((row) => row.finalizeChip)).toEqual([
      'NOT_FINALIZED',
      'NOT_FINALIZED',
      'FINALIZED',
      undefined,
    ]);
  });

  it('취소된 줄은 정산을 마쳤거나 남은 자재가 있을 때만 칩을 붙인다', () => {
    const source = { entries: [], isLoading: false, isError: false, truncated: false };
    const rows = toWorkOrderCloseCandidateRows(
      [
        { ...fact(801), statusCode: 'CANCELLED' },
        {
          ...fact(802),
          statusCode: 'CANCELLED',
          consumptionBlockCode: 'CONSUMPTION_MISMATCH' as const,
        },
        {
          ...fact(803),
          statusCode: 'CANCELLED',
          consumptionBlockCode: 'RETURN_NOT_RECEIVED' as const,
        },
        { ...fact(804), statusCode: 'CANCELLED', finalizedAt: '2026-12-20T10:14:00+07:00' },
        {
          ...fact(805),
          statusCode: 'CANCELLED',
          consumptionBlockCode: 'ISSUE_CANCEL_PENDING' as const,
        },
      ],
      [],
      source,
    );
    expect(rows.map((row) => [row.finalizeChip, row.consumptionChip])).toEqual([
      [undefined, undefined],
      ['NOT_FINALIZED', 'CONSUMPTION_MISMATCH'],
      ['NOT_FINALIZED', 'RETURN_NOT_RECEIVED'],
      ['FINALIZED', undefined],
      ['NOT_FINALIZED', 'ISSUE_CANCEL_PENDING'],
    ]);
  });

  it('자동 정산 상태를 받으면 이유는 그 열에만 적고 상태 칸은 정산 전으로 둔다', () => {
    const source = { entries: [], isLoading: false, isError: false, truncated: false };
    const [closed] = toWorkOrderCloseCandidateRows(
      [
        {
          ...fact(801),
          statusCode: 'CLOSED',
          consumptionBlockCode: 'INPUT_UNCONFIRMED' as const,
          autoFinalize: {
            stateCode: 'BLOCKED' as const,
            reasons: [{ reasonCode: 'INPUT_UNCONFIRMED' as const, lotNos: ['L-1'] }],
          },
        },
      ],
      [],
      source,
    );
    expect(closed?.finalizeChip).toBe('NOT_FINALIZED');
    expect(closed?.consumptionChip).toBeUndefined();
    expect(closed?.autoSettle?.text).toBe('투입 미확인 LOT 1건');
  });

  it.each([
    ['CLOSED', 'BLOCKED', { autoFinalizeStateCode: 'BLOCKED' }],
    ['CLOSED', 'OPEN_SESSION', { autoFinalizeReasonCode: 'OPEN_SESSION' }],
  ])('자동 정산 조건 %s %s 를 서버 질의로 바꾼다', (statusCode, autoSettle, expected) => {
    const state = createWorkOrderCloseCandidateScreenState({
      kind: 'READY',
      initialFilters: { ...emptyFilters, statusCode: DEFAULT_STATUS_FILTER },
      canLoadCandidates: true,
      statusUnavailableReason: null,
    });
    const applied = { ...emptyFilters, statusCode, autoSettle };
    expect(
      toWorkOrderCloseCandidateFilters({ ...state, appliedFilters: applied }, 420),
    ).toMatchObject(expected);
    const open = toWorkOrderCloseCandidateFilters(
      { ...state, appliedFilters: { ...applied, statusCode: 'IN_PROGRESS' } },
      420,
    );
    expect(open.autoFinalizeStateCode).toBeUndefined();
    expect(open.autoFinalizeReasonCode).toBeUndefined();
  });
});
