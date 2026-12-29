import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { WorkStartScreen } from './screen';

export const TERMINAL_ID = 9101;
export const PROCESS_ID = 7201;
export const EQUIPMENT_ID = 6301;

export const IDENTITY: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: null,
};

export const TERMINAL = {
  terminalId: TERMINAL_ID,
  terminalCode: 'SYN-TRM-01',
  plantId: 1,
  terminalTypeCode: 'SYN_STATION',
  statusCode: 'SYN_ACTIVE',
  isActive: true,
  equipmentId: EQUIPMENT_ID,
  equipmentCode: 'SYN-PRS-01',
  equipmentName: '합성 프레스 1호기',
};

export const OPEN_PROCESS = { processId: PROCESS_ID, processName: '합성 사출', canStartWork: true };

export const WORK_ORDER = {
  workOrderId: 8101,
  workOrderNo: 'SYN-WO-0101',
  productionPlanId: 4001,
  routingOperationId: 3001,
  itemId: 5001,
  itemCode: 'SYN-ITEM-0101',
  orderQty: 500,
  uomId: 11,
  workOrderTypeCode: 'NORMAL',
  statusCode: 'SYN_UNKNOWN_STATUS',
  priorityNo: 100,
  plannedEquipmentId: EQUIPMENT_ID,
  plannedMoldId: 6401,
  plannedStartAt: '2026-09-02T08:00:00+09:00',
};

export const DAILY_ASSIGNMENT = {
  equipmentInspectionItemId: 5501,
  itemCode: 'SYN-DAILY-01',
  itemName: '합성 일상 점검',
  inspectionTypeCode: 'DAILY',
  judgmentMethodCode: 'VISUAL',
  requiredFlag: true,
  sequenceNo: 1,
  cycleTypeCode: 'DAY',
  cycleInterval: 1,
  cycleBaseDate: '2026-01-01',
  isActive: true,
};

export const PASSED_INSPECTION = {
  inspectionId: 6601,
  equipmentId: EQUIPMENT_ID,
  inspectionTypeCode: 'DAILY',
  overallResultCode: 'PASS',
  inspectedAt: '2026-09-02T08:00:00+09:00',
  inspectorWorkerNo: '3391',
};

export const PQC_REQUEST = {
  inspectionRequestId: 7301,
  inspectionRequestNo: 'SYN-IR-0001',
  inspectionTypeCode: 'PQC',
  targetTypeCode: 'WORK_ORDER',
  workOrderId: WORK_ORDER.workOrderId,
  statusCode: 'REQUESTED',
  requestedAt: '2026-09-02T08:30:00+09:00',
};

export const WORKER = {
  workerId: 2101,
  workerNo: '3391',
  workerName: '합성 작업자',
  businessUnitId: 1,
  plantId: 1,
  statusCode: 'SYN_ACTIVE',
  isActive: true,
};

export interface StubOptions {
  processes?: Record<string, unknown>[];
  processesStatus?: number;
  terminalStatus?: number;
  terminal?: Record<string, unknown>;
  workOrders?: Record<string, unknown>[];
  allWorkOrders?: Record<string, unknown>[];
  workOrdersByEquipment?: Record<number, Record<string, unknown>[]>;
  emergencyWorkOrders?: Record<string, unknown>[];
  equipments?: Record<string, unknown>[];
  equipmentsStatus?: number;
  listStatus?: number;
  consumptionCount?: number;
  resultCount?: number;
  consumptionsStatus?: number;
  consumptionsGate?: Promise<void>;
  openSessions?: Record<string, unknown>[];
  openSessionsStatus?: number;
  openSessionsGate?: Promise<unknown>;
  openSessionsAfterConflict?: Record<string, unknown>[];
  resumeLockedMessage?: string;
  pendingPqc?: Record<string, unknown>[];
  pqcStatus?: number;
  workers?: Record<string, unknown>[];
  workersStatus?: number;
  workersFailFirst?: boolean;
  startStatus?: number;
  startLockedMessage?: string;
  startOpenSessionMessage?: string;

  controlLevel?: string;
  policyUnresolved?: boolean;
  policyStatus?: number;
  assignments?: Record<string, unknown>[];
  resolvedFromLevelCode?: string;
  assignmentsStatus?: number;
  inspections?: Record<string, unknown>[];
  inspectionsStatus?: number;
  openBreakdownCount?: number;
  decisionStatus?: number;
  decisionGate?: Promise<unknown>;
  workOrdersAfter?: Record<string, unknown>[];
  inspectionTypeNames?: Record<string, unknown>[];
  sessionWorkers?: Record<string, unknown>[];
  crewWriteError?: { status: number; body: unknown };
  crewWriteGate?: Promise<unknown>;
  shifts?: Record<string, unknown>[];
  cancelStartLockedMessage?: string;
  screenCodes?: string[];
  /** 작업 시작 전 자재 확인(result-check goodQty=1) 응답의 materialShortage. */
  materialShortage?: Record<string, unknown> | null;
  materialCheckGate?: Promise<void>;
  previousWorkOrders?: Record<string, unknown>[];
  closeStatus?: number;
}

export interface Recorded {
  urls: string[];
  bodies: { url: string; body: unknown; headers: Record<string, string> }[];
}

const stub = (options: StubOptions = {}): { recorded: Recorded; fetch: StubFetch } => {
  const recorded: Recorded = { urls: [], bodies: [] };
  let workerCalls = 0;
  let listCalls = 0;
  let crew = [...(options.sessionWorkers ?? [])];
  let nextCrewId = 8801;
  let isStartConflicted = false;

  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    const path = `${url.pathname}${url.search}`;
    recorded.urls.push(path);

    if (request.method === 'POST') {
      const headers: Record<string, string> = {};
      request.headers.forEach((value, key) => {
        headers[key] = value;
      });
      const text = await request.clone().text();
      recorded.bodies.push({
        url: url.pathname,
        body: text === '' ? undefined : (JSON.parse(text) as unknown),
        headers,
      });
    }

    if (url.pathname === `/mdm/terminals/${String(TERMINAL_ID)}`) {
      if (options.terminalStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.terminalStatus });
      }

      return jsonResponse(options.terminal ?? TERMINAL);
    }

    if (url.pathname === `/mdm/terminals/${String(TERMINAL_ID)}/processes`) {
      if (options.processesStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.processesStatus });
      }

      return jsonResponse({ items: options.processes ?? [OPEN_PROCESS] });
    }

    if (url.pathname === `/mdm/terminals/${String(TERMINAL_ID)}/accessible-screens`) {
      return jsonResponse({
        screenCodes: options.screenCodes ?? ['P-02-01', 'P-02-03', 'P-02-04'],
      });
    }

    if (url.pathname === '/mdm/equipments') {
      if (options.equipmentsStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.equipmentsStatus });
      }
      const items = options.equipments ?? [
        {
          equipmentId: EQUIPMENT_ID,
          equipmentCode: 'SYN-PRS-01',
          equipmentName: '합성 프레스 1호기',
        },
      ];

      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    }

    if (
      url.pathname === '/production/work-orders' &&
      url.searchParams.get('workOrderTypeCode') === 'EMERGENCY'
    ) {
      const items = options.emergencyWorkOrders ?? [];

      return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
    }

    if (
      url.pathname === '/production/work-orders' &&
      url.searchParams.get('statusCode') === 'IN_PROGRESS'
    ) {
      if (url.searchParams.get('open') !== 'true') return jsonResponse({}, { status: 401 });
      const items = options.previousWorkOrders ?? [];

      return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
    }

    const previous = options.previousWorkOrders?.find((row) =>
      url.pathname.startsWith(`/production/work-orders/${String(row.workOrderId)}`),
    );
    if (previous !== undefined) {
      if (url.pathname.endsWith('/issued-lots')) return jsonResponse({ items: [] });
      if (options.closeStatus !== undefined && url.pathname.endsWith(':close')) {
        return jsonResponse({ message: '실패' }, { status: options.closeStatus });
      }

      return jsonResponse(previous, { headers: { ETag: '"3"' } });
    }

    if (url.pathname === '/trace/lots') {
      return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
    }

    if (url.pathname === '/production/work-orders') {
      if (options.listStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.listStatus });
      }

      listCalls += 1;
      const items =
        listCalls > 1 && options.workOrdersAfter !== undefined
          ? options.workOrdersAfter
          : options.allWorkOrders !== undefined && !url.searchParams.has('plannedEquipmentId')
            ? options.allWorkOrders
            : (options.workOrdersByEquipment?.[
                Number(url.searchParams.get('plannedEquipmentId'))
              ] ??
              options.workOrders ?? [WORK_ORDER]);

      return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
    }

    if (
      /^\/production\/work-sessions\/\d+\/events$/.test(url.pathname) &&
      request.method === 'POST' &&
      options.resumeLockedMessage !== undefined
    ) {
      return jsonResponse(
        {
          errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: options.resumeLockedMessage }],
        },
        { status: 400 },
      );
    }

    if (
      /^\/production\/work-sessions\/\d+\/events$/.test(url.pathname) &&
      request.method === 'POST'
    ) {
      return jsonResponse(
        {
          workSessionEventId: 9701,
          eventTypeCode: 'RESUME',
          occurredAt: '2026-09-02T09:00:00+09:00',
        },
        { status: 201 },
      );
    }

    const crewPath = /^\/production\/work-sessions\/\d+\/workers$/;
    const leavePath = /^\/production\/work-sessions\/\d+\/workers\/(\d+):leave$/;
    const pathname = decodeURIComponent(url.pathname);

    if (crewPath.test(pathname) && request.method === 'GET') return jsonResponse(crew);

    if ((crewPath.test(pathname) || leavePath.test(pathname)) && request.method === 'POST') {
      if (options.crewWriteGate !== undefined) await options.crewWriteGate;
    }

    if (
      (crewPath.test(pathname) || leavePath.test(pathname)) &&
      request.method === 'POST' &&
      options.crewWriteError !== undefined
    ) {
      return jsonResponse(options.crewWriteError.body, { status: options.crewWriteError.status });
    }

    if (crewPath.test(pathname) && request.method === 'POST') {
      const body = (await request.clone().json()) as { workerId: number; joinedAt: string };
      const worker = (options.workers ?? [WORKER]).find(
        (item) => (item as { workerId: number }).workerId === body.workerId,
      ) as { workerNo?: string; workerName?: string } | undefined;
      const joined = {
        workSessionWorkerId: nextCrewId,
        workerId: body.workerId,
        workerNo: worker?.workerNo,
        workerName: worker?.workerName,
        workerRoleCode: 'SUB',
        joinedAt: body.joinedAt,
        participatedMinutes: 0,
      };
      nextCrewId += 1;
      crew = [...crew, joined];

      return jsonResponse(joined, { status: 201 });
    }

    const leaving = leavePath.exec(pathname);
    if (leaving !== null && request.method === 'POST') {
      const id = Number(leaving[1]);
      const left = crew.find(
        (item) => (item as { workSessionWorkerId: number }).workSessionWorkerId === id,
      );
      crew = crew.filter((item) => item !== left);

      return jsonResponse({ ...left, leftAt: '2026-09-02T10:00:00+09:00' });
    }

    if (url.pathname === '/production/work-sessions' && request.method === 'GET') {
      if (options.openSessionsGate !== undefined) await options.openSessionsGate;
      if (options.openSessionsStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.openSessionsStatus });
      }

      const items =
        isStartConflicted && options.openSessionsAfterConflict !== undefined
          ? options.openSessionsAfterConflict
          : (options.openSessions ?? []);

      return jsonResponse({ items, page: { page: 1, size: 2, total: items.length } });
    }

    if (url.pathname === '/mdm/shifts') {
      const items = options.shifts ?? [];

      return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
    }

    if (/^\/production\/work-sessions\/\d+:cancel-start$/.test(url.pathname)) {
      if (options.cancelStartLockedMessage !== undefined) {
        return jsonResponse(
          {
            errors: [
              { scope: 'screen', code: 'STATE_LOCKED', message: options.cancelStartLockedMessage },
            ],
          },
          { status: 400 },
        );
      }

      return new Response(null, { status: 204 });
    }

    if (url.pathname === '/production/production-results' && request.method === 'GET') {
      const total = options.resultCount ?? 0;
      const items =
        total > 0 ? [{ productionResultId: 1, workOrderId: WORK_ORDER.workOrderId }] : [];

      return jsonResponse({ items, page: { page: 1, size: 1, total } });
    }

    if (url.pathname === '/production/material-consumptions') {
      if (options.consumptionsGate !== undefined) await options.consumptionsGate;
      if (options.consumptionsStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.consumptionsStatus });
      }

      const total = options.consumptionCount ?? 0;
      const items =
        total > 0 ? [{ materialConsumptionId: 1, workOrderId: WORK_ORDER.workOrderId }] : [];

      return jsonResponse({ items, page: { page: 1, size: 1, total } });
    }

    if (url.pathname === '/quality/inspection-requests') {
      if (options.pqcStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.pqcStatus });
      }

      const items = options.pendingPqc ?? [];

      return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
    }

    if (url.pathname === '/production/work-sessions' && request.method === 'POST') {
      if (options.startStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.startStatus });
      }
      if (options.startLockedMessage !== undefined) {
        return jsonResponse(
          {
            errors: [
              { scope: 'screen', code: 'STATE_LOCKED', message: options.startLockedMessage },
            ],
          },
          { status: 400 },
        );
      }
      if (options.startOpenSessionMessage !== undefined) {
        isStartConflicted = true;

        return jsonResponse(
          {
            conflictCause: 'user',
            code: 'OPEN_SESSION_EXISTS',
            message: options.startOpenSessionMessage,
          },
          { status: 409 },
        );
      }

      return jsonResponse(
        {
          workSessionId: 9901,
          workOrderId: WORK_ORDER.workOrderId,
          sessionNo: 1,
          terminalId: TERMINAL_ID,
          startedAt: '2026-09-02T09:00:00+09:00',
          statusCode: 'SYN_RUNNING',
        },
        { status: 201 },
      );
    }

    if (url.pathname === '/app/operation-policies/effective') {
      if (options.policyStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.policyStatus });
      }

      return jsonResponse({
        policyCode: 'PRECHECK_CONTROL_LEVEL',
        resolved: options.policyUnresolved !== true,
        valueText: options.controlLevel ?? 'BLOCK',
        matchedScopeCode: 'PROCESS',
      });
    }

    if (url.pathname === `/mdm/equipments/${String(EQUIPMENT_ID)}/inspection-items`) {
      if (options.assignmentsStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.assignmentsStatus });
      }

      const effective = options.assignments ?? [DAILY_ASSIGNMENT];

      return jsonResponse({
        assigned: effective,
        effective,
        resolvedFromLevelCode: options.resolvedFromLevelCode ?? 'EQUIPMENT',
      });
    }

    if (url.pathname === '/maintenance/inspections') {
      if (options.inspectionsStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.inspectionsStatus });
      }

      const items = options.inspections ?? [PASSED_INSPECTION];

      return jsonResponse({ items, page: { page: 1, size: 1, total: items.length } });
    }

    if (url.pathname === '/maintenance/breakdowns') {
      const total = options.openBreakdownCount ?? 0;

      return jsonResponse({ items: [], page: { page: 1, size: 1, total } });
    }

    if (url.pathname === '/production/precheck-decisions') {
      if (options.decisionGate !== undefined) await options.decisionGate;

      if (options.decisionStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.decisionStatus });
      }

      return jsonResponse(
        {
          precheckDecisionId: 7701,
          workOrderId: WORK_ORDER.workOrderId,
          equipmentId: EQUIPMENT_ID,
          decidedAt: '2026-09-02T09:00:00+09:00',
          controlLevelCode: options.controlLevel ?? 'BLOCK',
          decisionCode: 'PASSED',
        },
        { status: 201 },
      );
    }

    if (url.pathname === '/mdm/code-values') {
      return jsonResponse({
        items: options.inspectionTypeNames ?? [
          {
            codeValueId: 5901,
            codeGroupId: 5900,
            code: 'DAILY',
            codeName: '일상(Daily)',
            nameKo: '일상(Daily)',
            displayOrder: 1,
            isActive: true,
          },
          {
            codeValueId: 5902,
            codeGroupId: 5900,
            code: 'MONTHLY',
            codeName: '정기(Monthly)',
            nameKo: '정기(Monthly)',
            displayOrder: 2,
            isActive: true,
          },
        ],
        page: { page: 1, size: 20, total: 2 },
      });
    }

    if (url.pathname === '/mdm/workers') {
      if (options.workersFailFirst === true && workerCalls === 0) {
        workerCalls += 1;

        return jsonResponse({ message: '실패' }, { status: 500 });
      }

      workerCalls += 1;

      if (options.workersStatus !== undefined) {
        return jsonResponse({ message: '실패' }, { status: options.workersStatus });
      }

      const items = options.workers ?? [WORKER];

      return jsonResponse({ items, page: { page: 1, size: 2, total: items.length } });
    }

    if (/^\/production\/work-orders\/\d+\/result-check$/u.test(url.pathname)) {
      await options.materialCheckGate;
      return jsonResponse({
        orderQty: 100,
        goodQty: 0,
        projectedGoodQty: 1,
        overQty: 0,
        completionJudgmentCode: 'UNDER',
        wipReconcile: null,
        materialShortage: options.materialShortage ?? null,
      });
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${url.pathname}`);
  };

  return { recorded, fetch };
};

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

export const renderScreen = (
  options: StubOptions & {
    identity?: PopIdentity;
    routeState?: unknown;
    route?: string;
    element?: ReactNode;
  } = {},
) => {
  const {
    identity = IDENTITY,
    routeState,
    route = '/pop/work-start',
    element = <WorkStartScreen />,
    ...stubOptions
  } = options;
  const stubbed = stub(stubOptions);
  const rendered = renderWithProviders(
    <PopIdentityProvider value={identity}>
      {element}
      <LocationProbe />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: stubbed.fetch, route, routeState },
  );

  return { ...rendered, recorded: stubbed.recorded, user: userEvent.setup() };
};

export const listUrls = (urls: string[]): string[] =>
  urls.filter(
    (url) =>
      url.startsWith('/production/work-orders') && !/[?&]workOrderTypeCode=EMERGENCY/u.test(url),
  );

export const emergencyListUrls = (urls: string[]): string[] =>
  urls.filter(
    (url) =>
      url.startsWith('/production/work-orders') && /[?&]workOrderTypeCode=EMERGENCY/u.test(url),
  );
