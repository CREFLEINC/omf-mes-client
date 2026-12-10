import type { ApiClient } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type {
  InspectionRequest,
  Terminal,
  WorkOrderListResponse,
  WorkSession,
  WorkSessionWorker,
  Worker,
} from './types';
import type { Shift } from './shift';
import { EMERGENCY_WORK_ORDER_TYPE_CODE } from './work-order-type';
import type { ListOrder } from '../../patterns/pop-list-order';
import { localName } from '../../patterns/master-name';

/**
 * 이 화면이 부르는 조회.
 *
 * ```
 * GET /mdm/terminals/{terminalId}                 이 설비가 무엇인가 (equipmentId·Code·Name)
 * GET /production/work-orders                     작업지시 목록 (이 설비 / 전체 · 긴급)
 * GET /production/work-sessions?workOrderId&open  재개할 «열린» 세션 찾기
 * GET /mdm/workers?workerNo                       사번 확인 (공통 계약 · 귀속이지 인증이 아니다)
 * GET /production/work-sessions/{id}/workers      열린 세션의 지금 참여자
 * GET /quality/inspection-requests?workOrderId     끝나지 않은 PQC 검사 의뢰 (진입 단추의 조건)
 * GET /production/material-consumptions?workOrderId  투입 기록이 있는가 (시작·재개 뒤 갈 화면)
 * GET /mdm/shifts                                단말 공장의 교대 (목록의 주간/야간 · 계획 시간 확인)
 * ```
 *
 * 단말 기능 구성(`/mdm/terminals/{terminalId}/processes`)은 판정이 붙어 있어 `gating.ts` 가
 * 따로 소유한다.
 *
 * 경로 리터럴은 이 파일에만 둔다 — `openapi-fetch` 가 경로를 리터럴 타입으로 요구해 문자열
 * 변수로 넘기면 타입 검사가 풀린다.
 *
 * ⛔ **자동 갱신을 두지 않는다**(L-6). 갱신은 사람이 다시 시도할 때만 일어난다.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

type Client = ApiClient['client'];

const ALL_KEY = ['work-start'] as const;

/**
 * 한 쪽 건수를 아직 재지 못했을 때 받는 건수. 목록 구획이 그려지면 구획 높이에 들어가는 만큼으로
 * 바꿔 묻는다(POP 통일 규칙 1 · #295).
 */
export const LIST_SIZE = 20;

/** 목록 정렬 → 서버 정렬 값(계획 시작 일시). */
const sortOf = (order: ListOrder) =>
  order === 'newest' ? ('plannedStartAt,desc' as const) : ('plannedStartAt,asc' as const);

export const workStartKeys = {
  all: ALL_KEY,
  terminal: (terminalId: number) => [...ALL_KEY, 'terminal', terminalId] as const,
  /**
   * 목록. **설비 축까지 키에 넣는다** — 「이 설비」와 「전체」는 다른 목록이고, 한 키로 묶으면
   * 「전체 보기」를 껐을 때 다른 설비의 지시가 그대로 남는다.
   */
  workOrders: (
    equipmentId: number | null,
    includeUnplanned: boolean,
    page: number,
    size: number = LIST_SIZE,
    order: ListOrder = 'oldest',
  ) => [...ALL_KEY, 'work-orders', equipmentId, includeUnplanned, page, size, order] as const,
  /** 「긴급」 보기 — 설비 축이 없는 다른 목록이라 키를 따로 둔다(#295). */
  emergencyWorkOrders: (page: number, size: number = LIST_SIZE, order: ListOrder = 'oldest') =>
    [...ALL_KEY, 'emergency-work-orders', page, size, order] as const,
  /** 설비 고르기 팝업의 공장 설비 목록. */
  equipments: (plantId: number) => [...ALL_KEY, 'equipments', plantId] as const,
  openSession: (workOrderId: number) => [...ALL_KEY, 'open-session', workOrderId] as const,
  worker: (workerNo: string) => [...ALL_KEY, 'worker', workerNo] as const,
  /** 고른 지시의 끝나지 않은 PQC 의뢰. 지시마다 다른 목록이라 키에 지시를 넣는다. */
  pendingPqc: (workOrderId: number) => [...ALL_KEY, 'pending-pqc', workOrderId] as const,
  uoms: () => [...ALL_KEY, 'uoms'] as const,
  shifts: () => [...ALL_KEY, 'shifts'] as const,
  sessionWorkers: (workSessionId: number) =>
    [...ALL_KEY, 'session-workers', workSessionId] as const,
};

/** PQC 대기 조회의 검사 유형. 요구서 §3-12 가 이 값을 그대로 적었다(자매 화면 `P-02-09` 와 같다). */
const PQC_TYPE_CODE = 'PQC';

/**
 * 이 단말 한 건 — **「이 설비」의 출처다**(스펙 §8 미결 8 해소 · omf-mes#262).
 *
 * ⛔ **화면이 설비를 고르지 않는다.** 단말이 어느 설비에 붙어 있는지는 기준정보가 갖고 있고,
 * 계약이 `equipmentCode`·`equipmentName` 까지 함께 내려 준다 — 헤더가 「PRS-01 프레스 1호기」로
 * 그리는 데 왕복이 한 번 더 필요하지 않다.
 */
export const useTerminal = (terminalId: number | null): UseQueryResult<Terminal> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.terminal(terminalId ?? 0),
    enabled: terminalId !== null,
    queryFn: () => {
      if (terminalId === null) throw new Error('단말을 모르면 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId } } }),
      );
    },
  });
};

const fetchWorkOrders = (
  client: Client,
  equipmentId: number | null,
  includeUnplanned: boolean,
  page: number,
  size: number,
  order: ListOrder,
): Promise<WorkOrderListResponse> =>
  runRequest(() =>
    client.GET('/production/work-orders', {
      params: {
        query: {
          /*
           * ⭐ **상태 코드 문자열을 쓰지 않는다.** `open` 은 「배포됐고 아직 완료·마감·취소되지
           *    않음」을 **서버가 시각 필드로** 판정하는 축이라, 값 목록이 확정되지 않은 지금도
           *    선다(요구서 §3-10 · omf-mes#271). 배포 대기와 중단 중이 함께 온다.
           *
           * ⛔ **응답을 화면이 걸러서는 성립하지 않는다** — 목록이 쪽 단위라 쪽 «안에서만»
           *    걸러진다. 두 조건 모두 서버에 싣는다.
           */
          open: true,
          /*
           * ⭐ **누적 양품을 함께 받는다**(omf-all-around#45). 지시 수량을 이미 채운 지시를
           *    고르면 「마감이 남았다」고 알리는데, 그 판정의 근거가 `progress.goodQty` 다.
           *
           * ⛔ **화면이 실적을 세지 않는다.** 실적은 여러 세션·여러 단말에 흩어져 쌓이므로
           *    이 화면이 본 것만 더하면 늘 실제보다 적다 — 서버가 낸 합계만 쓴다.
           */
          withProgress: true,
          /*
           * 「전체 설비」는 이 축만 뺀다 — 다른 조건은 그대로다(§5-5). 단말 설비(기본)는 설비를 아직
           * 정하지 않은 지시도 함께 받는다 — 그 지시를 시작할 단말이 따로 없다. 다른 설비를 골랐을
           * 때는 그 설비의 지시만 받는다(PG-38).
           */
          ...(equipmentId === null
            ? {}
            : {
                plannedEquipmentId: equipmentId,
                ...(includeUnplanned ? { includeUnplannedEquipment: true } : {}),
              }),
          /*
           * 「전체 작업지시」에는 긴급을 싣지 않는다 — 긴급은 「긴급 작업지시」 탭에만(사용자 지시 2026-11-19,
           * omf-all-around#330). 쪽·총 건수가 맞도록 서버가 뺀다. 이 조건을 모르는 옛 서버면 긴급이 그대로 오고,
           * 화면은 따로 거르지 않는다.
           */
          excludeWorkOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
          /* 계획 시작 일시로 [최신순 | 오래된순](사용자 지시 2026-11-19) — 쪽을 나누기 전에 서버가 줄 세운다. */
          sort: sortOf(order),
          page,
          size,
        },
      },
    }),
  );

/**
 * 작업지시 목록. `equipmentId` 가 `null` 이면 **전체 보기**다.
 *
 * ⚠ 설비를 아직 모르는 채로 기본 목록을 열지 않는다 — 축 없이 물으면 「이 설비 배포분」이라고
 * 그린 화면에 다른 설비의 지시가 실린다. 그 상태는 화면이 사유와 함께 말하고, 사용자가
 * 「전체 보기」를 골라야 열린다.
 */
export const useWorkOrders = (
  equipmentId: number | null,
  enabled: boolean,
  page = 1,
  includeUnplanned = equipmentId !== null,
  size = LIST_SIZE,
  order: ListOrder = 'oldest',
): UseQueryResult<WorkOrderListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.workOrders(equipmentId, includeUnplanned, page, size, order),
    enabled,
    /* 쪽 건수·쪽을 바꿔 다시 받는 동안 앞 목록을 그대로 둔다 — 고른 카드가 깜빡 사라지지 않게. */
    placeholderData: keepPreviousData,
    queryFn: () => fetchWorkOrders(client, equipmentId, includeUnplanned, page, size, order),
  });
};

/**
 * 「긴급」 보기의 목록(#295) — 옛 「긴급 작업지시」 화면(P-02-12)을 이 목록에 합쳤다.
 *
 * ⭐ **옛 화면과 같은 조건이다**: 유형 `EMERGENCY` + `open=true`, 설비 축 없음. 단말 설비로 좁히지 않는다 —
 *    다른 설비에 계획된 긴급도 작업자가 집어 진행할 수 있었으므로 그대로 다 보인다.
 * ⭐ `withProgress` 는 «더 받는» 것뿐이다(거르지 않는다) — 고른 W/O 의 마감 안내가 이 값으로 선다.
 * 「긴급 N」 건수도 이 응답의 `page.total` 이다. 「전체」를 보는 동안에는 첫 쪽만 받는다.
 */
export const useEmergencyWorkOrders = (
  page = 1,
  size = LIST_SIZE,
  order: ListOrder = 'oldest',
): UseQueryResult<WorkOrderListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.emergencyWorkOrders(page, size, order),
    placeholderData: keepPreviousData,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: {
              workOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
              open: true,
              withProgress: true,
              sort: sortOf(order),
              page,
              size,
            },
          },
        }),
      ),
  });
};

export interface EquipmentChoice {
  equipmentId: number;
  equipmentCode: string;
  equipmentName: string;
}

/**
 * 설비 고르기 팝업의 공장 설비(운용 중). 팝업을 처음 열 때만 묻는다(`enabled`).
 *
 * ⚠ 2026-10-26 서버는 이 조회를 POP 단말에 열지 않는다(`terminal-read-policy` 의
 *    `GET /mdm/equipments` 가 MOBILE 만). 못 받으면 팝업은 기본 설비와 「전체 설비」만 보인다(PG-38).
 */
export const useEquipmentChoices = (
  plantId: number | null,
  enabled: boolean,
): UseQueryResult<EquipmentChoice[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.equipments(plantId ?? 0),
    enabled: enabled && plantId !== null,
    retry: false,
    queryFn: async () => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { plantId: plantId ?? 0, statusCode: 'IN_SERVICE', page, size } },
          }),
        ),
      );

      return data.items.map((item) => ({
        equipmentId: item.equipmentId,
        equipmentCode: item.equipmentCode,
        equipmentName: localName(item.equipmentName, item.nameVi),
      }));
    },
  });
};

/**
 * 재개할 세션 — **열려 있는 세션 하나**를 찾는다.
 *
 * ⛔ **재개는 새 세션을 열지 않는다**(스펙 §5-4 · 통지 #556). 중단해도 세션은 열려 있고
 * (`endedAt` 이 비어 있다) 재개는 같은 세션 안의 사건이라, 사건을 적재할 `workSessionId` 가
 * 필요하다. 그 식별자를 얻는 축이 `open=true` 다(회신 omf-mes#271).
 *
 * ⚠ **못 찾으면 재개하지 않는다.** 「중단 중인데 열린 세션이 없다」는 화면이 지어낼 수 없는
 * 상태다 — 새 세션을 열어 메우면 중단 구간이 사라진다.
 */
export const useOpenSession = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<WorkSession | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.openSession(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시를 모르면 세션을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/production/work-sessions', {
          params: { query: { workOrderId, open: true, page: 1, size: 2 } },
        }),
      );

      return data.items[0] ?? null;
    },
  });
};

/**
 * 이 작업지시에 투입 기록이 1건이라도 있는가 — 시작·재개 뒤 자재 투입을 건너뛰고 생산 작업으로 갈지 가른다
 * (omf-all-around#480). 한 건만 묻는다.
 */
export const hasMaterialConsumption = async (
  client: Client,
  workOrderId: number,
): Promise<boolean> => {
  const data = await runRequest(() =>
    client.GET('/production/material-consumptions', {
      params: { query: { workOrderId, page: 1, size: 1 } },
    }),
  );

  return data.items.length > 0;
};

/**
 * 이 작업지시에 실적이 1건이라도 있는가 — 있으면 투입이 없어도 자재 투입을 건너뛰고 생산 작업으로 간다
 * (omf-all-around#484 · 사용자 지시 2026-12-10). 한 건만 묻는다.
 */
export const hasProductionResult = async (
  client: Client,
  workOrderId: number,
): Promise<boolean> => {
  const data = await runRequest(() =>
    client.GET('/production/production-results', {
      params: { query: { workOrderId, page: 1, size: 1 } },
    }),
  );

  return data.items.length > 0;
};

/** 사번으로 작업자를 찾는다. 퇴사자도 받아야 「미등록」과 「퇴사」를 가른다. */
export const fetchWorkersByNo = async (client: Client, workerNo: string): Promise<Worker[]> => {
  const data = await runRequest(() =>
    client.GET('/mdm/workers', {
      params: { query: { workerNo: workerNo.trim(), includeInactive: true, page: 1, size: 2 } },
    }),
  );

  return data.items;
};

/** 열린 세션에 아직 남아 있는 참여자 — 참여 순이다. */
export const useSessionWorkers = (
  workSessionId: number | null,
): UseQueryResult<WorkSessionWorker[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.sessionWorkers(workSessionId ?? 0),
    enabled: workSessionId !== null,
    queryFn: () => {
      if (workSessionId === null) throw new Error('세션을 모르면 참여자를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-sessions/{workSessionId}/workers', {
          params: { path: { workSessionId }, query: { active: true } },
        }),
      );
    },
  });
};

/**
 * 사번 확인 — **존재와 재직만 본다.** 이 화면도 인증이 아니라 **귀속**이다(공유계약 D-5).
 *
 * ⭐ `includeInactive` 를 켠다 — 끄면 퇴사자가 「미등록」과 같은 모양(0건)으로 와서 문구가
 * 뒤바뀐다. 둘은 사용자가 할 일이 다르다.
 *
 * ⛔ **누르기 전에는 부르지 않는다** — 치는 동안 매 글자마다 조회하면 아직 다 치지도 않은
 * 사번으로 「등록되지 않았다」가 뜬다.
 */
export const useWorkerLookup = (workerNo: string | null): UseQueryResult<Worker[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.worker(workerNo ?? ''),
    enabled: workerNo !== null,
    queryFn: () => {
      if (workerNo === null) throw new Error('사번 없이 조회하지 않습니다.');

      return fetchWorkersByNo(client, workerNo);
    },
  });
};

/**
 * 단위 이름 — 수량 뒤에 붙일 한 낱말.
 *
 * ⭐ **수량은 단위와 함께 읽는다**(사용자 지시 2026-09-10). 「500」만으로는 개인지 킬로인지
 * 알 수 없고, 작업지시 목록은 그 수량을 보고 고르는 자리다.
 *
 * ⛔ **못 받으면 아무것도 붙이지 않는다.** 잘못된 단위를 보이는 것보다 낫다 — 자매 화면
 * (`P-02-04`)이 같은 근거로 같은 규칙을 쓴다.
 */
export const useUomCodes = (): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.uoms(),
    queryFn: async (): Promise<Map<number, string>> => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
      );

      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });
};

/**
 * 고른 작업지시의 **아직 끝나지 않은 PQC 검사 의뢰**(omf-all-around#42).
 *
 * ⭐ **고르는 자리가 이 화면이다.** PQC 제품 검사(`P-02-13`)는 대상을 주소로 받아 열리고
 *    「화면 안에 목록을 얹지 않는다」가 스펙 §5-10 의 금지다 — 그래서 어느 의뢰로 들어갈지는
 *    여기서 정해져야 한다. 의뢰가 없으면 그 작업지시는 PQC 대상이 아니다.
 *
 * ⛔ **상태 코드 문자열을 화면에 고정하지 않는다**(공유계약 G-6). 「아직 안 끝났다」의 정의는
 *    `pendingOnly` 가 계약 쪽에 들고 있다 — 자매 화면(`P-02-09`)도 같은 축으로 묻는다.
 *
 * ⛔ **의뢰를 만들지 않는다** — 생성 경로가 계약에 없고 서버가 만든다(요구서 §3-12).
 */
export const usePendingPqcRequests = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<InspectionRequest[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.pendingPqc(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async (): Promise<InspectionRequest[]> => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 검사 의뢰를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: { query: { workOrderId, inspectionTypeCode: PQC_TYPE_CODE, pendingOnly: true } },
        }),
      );

      return data.items;
    },
  });
};

/** 한 공장의 교대는 두셋이다. 넉넉히 받는다. */
const SHIFT_PAGE_SIZE = 50;

/**
 * 단말 공장의 교대(omf-all-around#484) — 목록 카드의 주간/야간 표시와 계획 시간 확인에 쓴다. 단말 토큰이면 서버가 그 공장으로
 * 좁혀 답하고, 사용 중인 교대만 준다(비활성 교대로 정한 W/O 는 표시가 빠진다).
 * 못 읽으면 표시만 빠진다(목록·시작은 막지 않는다).
 */
export const useShifts = (): UseQueryResult<ReadonlyMap<number, Shift>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.shifts(),
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/shifts', {
          params: { query: { page: 1, size: SHIFT_PAGE_SIZE } },
        }),
      );

      return new Map(data.items.map((shift) => [shift.shiftId, shift]));
    },
  });
};
