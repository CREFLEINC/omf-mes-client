/**
 * 이 화면의 감지기 전용 발판. 런타임 코드는 이 모듈을 참조하지 않는다 — 참조하면 예시 값이
 * 배포 번들에 들어간다.
 *
 * 감지기가 여럿으로 나뉘어도 **한 스텁을 함께 쓴다.** 스텁이 갈리면 두 파일이 다른 서버를
 * 상대로 같은 화면을 검사하게 된다.
 *
 * 여기 있는 값은 전부 지어낸 합성값이다(`SYN-` 접두).
 */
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

/** 이 단말·공정에서 작업 시작이 열린 행. */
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

/** 이 설비에 부여된 일상 점검 — 하루 주기라 창이 오늘 하루다. */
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

/** 오늘 합격한 점검 한 건. ⚠ 시각은 감지기가 `decidedAt` 을 고정해 넣는다. */
export const PASSED_INSPECTION = {
  inspectionId: 6601,
  equipmentId: EQUIPMENT_ID,
  inspectionTypeCode: 'DAILY',
  overallResultCode: 'PASS',
  inspectedAt: '2026-09-02T08:00:00+09:00',
  inspectorWorkerNo: '3391',
};

/** 끝나지 않은 PQC 검사 의뢰 한 건 — 이 지시가 PQC 대상임을 만드는 값이다. */
export const PQC_REQUEST = {
  inspectionRequestId: 7301,
  inspectionRequestNo: 'SYN-IR-0001',
  inspectionTypeCode: 'PQC',
  targetTypeCode: 'WORK_ORDER',
  workOrderId: WORK_ORDER.workOrderId,
  statusCode: 'REQUESTED',
  requestedAt: '2026-09-02T08:30:00+09:00',
};

/** ⚠ `workerNo` 는 숫자 칸이라 `SYN-` 접두를 붙일 수 없다 — **지어낸 값**이다. */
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
  /** 단말 기능 구성 응답의 행들. 기본은 「이 공정이 열림」. */
  processes?: Record<string, unknown>[];
  processesStatus?: number;
  terminalStatus?: number;
  /** 단말 상세 응답을 덮어쓴다 — 설비가 매핑되지 않은 단말을 재려면 필요하다. */
  terminal?: Record<string, unknown>;
  workOrders?: Record<string, unknown>[];
  /**
   * 설비 축 없이(전체 설비) 물었을 때의 줄들. 없으면 `workOrders`와 같다. 기본 목록과 전체 설비
   * 목록이 다를 때 고른 것이 남는지 재려면 필요하다(PG-30).
   */
  allWorkOrders?: Record<string, unknown>[];
  /** 단말 설비가 아닌 설비를 걸어 물었을 때의 줄들(설비 번호별). */
  workOrdersByEquipment?: Record<number, Record<string, unknown>[]>;
  /** 「긴급」 보기(`workOrderTypeCode=EMERGENCY`)의 줄들. 없으면 빈 목록이다(#295). */
  emergencyWorkOrders?: Record<string, unknown>[];
  /** 설비 고르기 팝업의 공장 설비 목록. 없으면 이 단말 설비 하나다. */
  equipments?: Record<string, unknown>[];
  equipmentsStatus?: number;
  listStatus?: number;
  /** 고른 작업지시의 투입 기록 수(omf-all-around#480). 기본 0 — 시작·재개 뒤 자재 투입으로 간다. */
  consumptionCount?: number;
  /** 고른 작업지시의 실적 수(omf-all-around#484). 기본 0. 있으면 투입이 없어도 생산 작업으로 간다. */
  resultCount?: number;
  /** 투입 기록 조회 실패 상태. */
  consumptionsStatus?: number;
  /** 투입 기록 조회를 이 약속이 풀릴 때까지 붙든다 — 묻는 사이의 거듭 누름을 잰다. */
  consumptionsGate?: Promise<void>;
  /** 고른 작업지시의 열린 세션. 기본은 없음. */
  openSessions?: Record<string, unknown>[];
  openSessionsStatus?: number;
  /** 열린 세션 조회를 이 약속이 풀릴 때까지 붙든다 — 조회 중의 화면을 잰다. */
  openSessionsGate?: Promise<unknown>;
  /** 세션 열기가 409 로 거절된 뒤부터 답할 열린 세션 — 그사이 다른 곳에서 열린 경우를 잰다. */
  openSessionsAfterConflict?: Record<string, unknown>[];
  /** 재개 사건을 «더 할 수 없는 상태»(400 STATE_LOCKED)로 거절하며 싣는 서버 문구. */
  resumeLockedMessage?: string;
  /** 고른 작업지시의 끝나지 않은 PQC 검사 의뢰. 기본은 없음 — PQC 대상이 아닌 지시다. */
  pendingPqc?: Record<string, unknown>[];
  pqcStatus?: number;
  workers?: Record<string, unknown>[];
  workersStatus?: number;
  /** 사번 조회를 «첫 번째만» 실패시킨다 — 「다시 시도」가 실제로 푸는지 재려면 필요하다. */
  workersFailFirst?: boolean;
  /** 세션 열기 응답 상태. 기본 201. */
  startStatus?: number;
  /** 세션 열기를 «시작할 수 없는 상태»(400 STATE_LOCKED)로 거절하며 싣는 서버 문구. */
  startLockedMessage?: string;
  /** 세션 열기를 «열린 세션이 이미 있다»(409 OPEN_SESSION_EXISTS)로 거절하며 싣는 서버 문구. */
  startOpenSessionMessage?: string;

  /*
   * 작업 전 점검 통제 게이트(`P-02-02`)가 부르는 것들. **기본은 통과**다 — 게이트를 재는
   * 감지기가 아니면 시작이 그대로 이어져야 한다.
   */
  /** 통제 수준 정책. 기본은 차단(BLOCK)이고, 점검이 합격이라 통과한다. */
  controlLevel?: string;
  /** 적용 정책이 없다고 답한다 — 화면이 경고로 다뤄야 한다. */
  policyUnresolved?: boolean;
  policyStatus?: number;
  /** 이 설비에 부여된 점검 항목. 기본은 일상 점검 하나. */
  assignments?: Record<string, unknown>[];
  /** 부여가 어느 층에서 왔는가. `NONE` 이면 점검 대상이 아니다. */
  resolvedFromLevelCode?: string;
  assignmentsStatus?: number;
  /** 주기 내 점검 이력. 기본은 오늘 합격 한 건. */
  inspections?: Record<string, unknown>[];
  inspectionsStatus?: number;
  /** 열린 고장 건수. 기본 0. */
  openBreakdownCount?: number;
  /** 판정 기록 응답 상태. 기본 201. */
  decisionStatus?: number;
  /**
   * 판정 기록 응답을 **붙들어 둔다.** 감지기가 이 약속을 풀 때까지 응답하지 않는다 —
   * 「누른 뒤 응답이 오기 전」의 화면을 재려면 그 사이가 있어야 한다.
   */
  decisionGate?: Promise<unknown>;
  /** 목록 조회의 **두 번째 응답부터** 쓸 줄들. 조회 사이에 서버가 달라진 상태를 만든다. */
  workOrdersAfter?: Record<string, unknown>[];
  /** 점검 유형의 표시 이름(코드 사전). 기본은 일상·정기 두 값. */
  inspectionTypeNames?: Record<string, unknown>[];
  /** 열린 세션의 지금 참여자. 참여·이탈이 성공하면 이 목록이 따라 바뀐다. */
  sessionWorkers?: Record<string, unknown>[];
  /** 참여·이탈 응답을 실패로 둔다. */
  crewWriteError?: { status: number; body: unknown };
  /** 참여·이탈 응답을 붙들어 둔다 — 「보내는 중」의 화면을 재려면 그 사이가 있어야 한다. */
  crewWriteGate?: Promise<unknown>;
  /** 단말 공장의 교대(omf-all-around#484). 기본은 없음. */
  shifts?: Record<string, unknown>[];
  /** 작업 시작 취소를 «할 수 없는 상태»(400 STATE_LOCKED)로 거절하며 싣는 서버 문구. */
  cancelStartLockedMessage?: string;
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
      /* 본문 없는 쓰기(작업 시작 취소)도 있다. */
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

    /* 「긴급」 보기·「긴급 N」 건수의 조회(#295) — 설비 축 없는 다른 목록이다. 목록 호출 수에 넣지 않는다. */
    if (
      url.pathname === '/production/work-orders' &&
      url.searchParams.get('workOrderTypeCode') === 'EMERGENCY'
    ) {
      const items = options.emergencyWorkOrders ?? [];

      return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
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

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${url.pathname}`);
  };

  return { recorded, fetch };
};

/** 지금 주소를 글로 낸다 — 기억 라우터에는 주소창이 없어 이동을 잴 길이 이것뿐이다. */
const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

export const renderScreen = (
  options: StubOptions & {
    identity?: PopIdentity;
    routeState?: unknown;
    route?: string;
    /** 작업 시작 화면 대신 그릴 것 — 같은 서버 흉내로 이 화면의 부품을 따로 본다. */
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
      {/* 결과 알림 자리 — 실제로는 POP 셸이 하나 둔다(POP 통일 규칙 13). */}
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: stubbed.fetch, route, routeState },
  );

  return { ...rendered, recorded: stubbed.recorded, user: userEvent.setup() };
};

/**
 * 「전체」 목록의 조회 주소 — 「긴급」 보기·건수 조회(`workOrderTypeCode=EMERGENCY`)는 뺀다.
 * ⚠ 「전체」가 싣는 `excludeWorkOrderTypeCode=EMERGENCY` 에도 같은 글자가 들어 있어 칸 이름 앞을 함께 본다.
 */
export const listUrls = (urls: string[]): string[] =>
  urls.filter(
    (url) =>
      url.startsWith('/production/work-orders') && !/[?&]workOrderTypeCode=EMERGENCY/u.test(url),
  );

/** 「긴급」 보기·건수 조회 주소(#295). */
export const emergencyListUrls = (urls: string[]): string[] =>
  urls.filter(
    (url) =>
      url.startsWith('/production/work-orders') && /[?&]workOrderTypeCode=EMERGENCY/u.test(url),
  );
