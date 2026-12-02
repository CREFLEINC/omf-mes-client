import type { components } from './generated/api';

export type ErrorItem = components['schemas']['ErrorItem'];

/**
 * 반제품 투입이 남은 수량을 넘은 409 `WIP_QTY_EXCEEDED` 의 `meta`(피처 016 · `WipQtyExceededResponse`).
 * 이미 투입한 양 = `producedQty − remainingQty − chainedQty + adjustedQty`(피처 018 — 옛 자동 연결·조정이 없으면 0).
 */
export interface WipQtyExceeded {
  remainingQty: number;
  producedQty: number;
  /** 옛 자동 연결 양(피처 018 FR-001). 없으면 0 으로 본다. */
  chainedQty?: number;
  /** 반제품 조정 합 — 부호 그대로, 0 이하(피처 018 FR-001). 없으면 0 으로 본다. */
  adjustedQty?: number;
}

/** 입하 받기 거부의 한 줄(005 계약 §3 `InboundLotReceiveRejection.rejectedLots[]`). */
export interface RejectedLot {
  index: number;
  lotId: number;
  lotNo: string;
  reasonCode: string;
  /** `ALREADY_RECEIVED` 일 때 그 LOT 이 들어간 입하 LOT 번호(G1 잔여 · 서버 S8 덧댐), 그 밖 null. */
  inboundLotNo?: string | null;
  /** 그 입하 LOT 의 상태(`RECEIVING` · `RECEIVED` …) — 「입하 중 | 입하 완료」(서버 S8 덧댐). */
  inboundLotStatusCode?: string | null;
}

/**
 * 출하 완료 409 `COMPLETION_BLOCKED` 의 막는 이유 한 줄(`ShipmentCompletionBlocker` — 피처 010).
 * 코드 값 집합은 화면이 계약 타입으로 좁힌다 — 여기서는 모양만 본다.
 */
export interface ConflictBlocker {
  code: string;
  lineNo?: number;
  lotNo?: string;
}

/**
 * 피킹 409 `LOT_NOT_IN_LINE_WAREHOUSE` 의 「LOT 이 있는 창고」 한 줄(피처 012 FR-012 · `ShipmentRequestWarehouse`).
 */
export interface ConflictWarehouse {
  warehouseId: number;
  warehouseName: string;
  plantName: string;
}

/**
 * 생산계획 한 칸(라인 · 계획일 · 교대)에 살아 있는 다른 계획이 있다는 409 `LINE_SHIFT_OCCUPIED` 의 `meta`
 * (사용자 2026-12-02 · 서버 #1210 · #1212). 서버 문장은 사람이 읽는 글이라 화면은 이것으로 안내한다.
 * 계획 제안 확정에서 같은 요청의 다른 계획과 겹쳤으면 `otherField` 만 있고 먼저 있는 계획 칸은 없다.
 */
export interface LineShiftOccupied {
  /** 겹친 칸을 고를 본문 칸 — `plannedShiftId` · 계획 제안 확정은 `plans[i].plannedShiftId`. */
  field: string;
  productionLineId?: number;
  planDate?: string;
  shiftId?: number;
  productionPlanId?: number;
  planNo?: string;
  productionOrderId?: number;
  /** 먼저 있는 계획의 ERP W/O 번호(MES). */
  productionOrderNo?: string;
  /** 먼저 있는 계획의 ERP W/O 번호(ERP). 없으면 키가 없다. */
  erpOrderNo?: string;
  otherField?: string;
}

export const LINE_SHIFT_OCCUPIED_CODE = 'LINE_SHIFT_OCCUPIED';

/**
 * 다시 불러도 안 풀리는 잠김. 봉투를 이 코드로 가른다.
 *
 * 읽는 쪽도 같은 값을 봐야 한다 - 따로 적으면 한쪽만 바뀌었을 때 갈래와 표시가 어긋난다.
 */
export const STATE_LOCKED_CODE = 'STATE_LOCKED';

/**
 * `ConflictResponse.conflictCause`에서 이름을 땄지만 `ShipmentConflictResponse`·
 * `StockReinstatementConflictResponse`의 `conflictCause`도 같은 값 집합이고 이제 셋 다
 * 필수다(통보 221 — 「서버는 공용 충돌 봉투를 사용하므로 항상 이 키를 싣는다」). 세 스키마가
 * 이름만 다른 같은 축이라 아래 `isConflictCause`가 스키마 이름을 가리지 않고 값만 본다.
 */
export type ConflictCause = components['schemas']['ConflictResponse']['conflictCause'];

/**
 * 화면이 분기하는 오류 5갈래 — 공유계약 G-1.
 * conflict(409)는 재로드하면 풀리고, stateLocked는 재로드해도 안 풀린다.
 * 이 구분을 화면마다 다시 판정하지 않도록 여기서 한 번만 정규화한다.
 *
 * network는 응답 자체가 없는 실패라 상태 코드를 갖지 않는다 — 다른 변형과 구분해야
 * 화면이 「연결을 확인하세요」와 「서버가 거부했습니다」를 다르게 안내할 수 있다.
 */
export type ApiError =
  | {
      kind: 'conflict';
      cause: ConflictCause;
      /**
       * 업무 사유 코드 — `ALREADY_REINSTATED` 처럼 **다시 불러도 안 풀리는** 것이 있다.
       *
       * ⭐ `cause` 와 «다른 축»이다. `cause` 는 「누가 먼저 손댔는가」(사용자·ERP·워커)이고
       * 이것은 「무엇이 어긋났는가」다. 서버가 공용 충돌 봉투에 둘을 함께 싣는데(통보 221)
       * 여기서 코드를 버리면 화면은 원인만 보고 「다른 사용자가 먼저 수정했습니다」로 안내한다 —
       * 이미 재등록이 끝난 건에 그 말을 하면 사용자는 새로고침을 되풀이한다.
       */
      code?: string;
      message: string;
      currentLotStatusCode?: string;
      status?: number;
      /**
       * 출하 완료를 막는 이유(`COMPLETION_BLOCKED` 일 때만 서버가 싣는다). 화면은 이것으로 이유를 바로
       * 그린다 — 버리면 같은 값을 다시 조회해야 한다.
       */
      blockers?: ConflictBlocker[];
      /**
       * 거절 문구에 쓸 값 하나(피처 013 생산 LOT 분리 409 — 상태 코드 · 분리 시각 · 지시서 번호 등). 서버가 null 을
       * 실으면 키를 두지 않는다. 버리면 화면이 같은 값을 다시 조회해야 한다(`blockers` 와 같은 까닭).
       */
      detail?: string;
      /**
       * LOT 이 있는 창고들(`LOT_NOT_IN_LINE_WAREHOUSE` 일 때만 서버가 싣는다 · 피처 012). 화면이 「LOT 이 있는 창고: …」를
       * 그 나라 말로 그린다 — 버리면 서버 문장(한국어)만 남는다.
       */
      warehouses?: ConflictWarehouse[];
    }
  /*
   * 상태는 선택이다. 이 두 갈래는 서버 응답에서도 오고 화면이 스스로 만들기도 한다 - 저장을
   * 시작조차 못 한 것처럼 응답이 없는 오류에 상태를 요구하면 지어내야 한다.
   */
  | {
      kind: 'stateLocked';
      errors: ErrorItem[];
      status?: number;
      /**
       * 005 입하 받기 거부(`POST /logistics/inbound-lots:receive` 409 `InboundLotReceiveRejection`)의 줄별 까닭.
       * 그 응답에만 있다 — 다른 잠김에는 칸 자체가 없다. 화면이 「폐기됨」·「이미 입하됨」을 가르는 길이다.
       */
      rejectedLots?: RejectedLot[];
    }
  | {
      kind: 'validation';
      errors: ErrorItem[];
      status?: number;
      /**
       * 반제품 남은 수량 초과(409 `WIP_QTY_EXCEEDED` · 피처 016)의 수량들. 그 응답에만 있다 — 버리면 화면이
       * 「실적 p 중 c 은 이미 투입했습니다」를 말할 값을 다시 조회해야 한다(`rejectedLots` 와 같은 까닭).
       */
      wipQty?: WipQtyExceeded;
    }
  | {
      kind: 'http';
      status: number;
      code?: string;
      message?: string;
      currentLotStatusCode?: string;
      /** 충돌 원인 없이 온 409 의 거절 값(`conflict` 의 `detail` 과 같다). */
      detail?: string;
      /**
       * 생산계획 한 칸 겹침(409 `LINE_SHIFT_OCCUPIED`)의 칸과 먼저 있는 계획. 그 응답에만 있다 — 버리면 화면이
       * 서버 문장만 보이고 어느 칸을 고칠지 짚지 못한다. 다시 불러도 안 풀려 `conflict` 갈래로 접지 않는다.
       */
      lineShift?: LineShiftOccupied;
    }
  | { kind: 'network' };

/**
 * fetch 자체가 실패했을 때(오프라인·DNS·CORS). 응답이 없어 상태 코드가 없다.
 * 값에 변화가 없으므로 매번 만들지 않고 하나를 공유한다.
 */
export const NETWORK_ERROR: ApiError = { kind: 'network' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const CONFLICT_CAUSES: readonly ConflictCause[] = ['user', 'erpSync', 'workerLease'];

const isConflictCause = (value: unknown): value is ConflictCause =>
  typeof value === 'string' && CONFLICT_CAUSES.includes(value as ConflictCause);

/**
 * 로그인 외 API가 「세션이 없다」고 답하는 상태 코드 — README 인증 공통 규칙 · 대응표 P0
 * 「세션 인증」. `POST /app/sessions`가 내린 `omf_session` 쿠키가 없거나 유효하지 않을 때
 * 481건 전부가 이 코드로 답한다.
 */
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

/**
 * **잡은 값이 「세션이 끊겼다」인가** — 이 판정은 여기 한 곳뿐이다.
 *
 * 401은 입력을 고치라는 말이 아니라 「다시 로그인하라」는 말이라 `validation`과는 다른
 * 조치가 필요한데, 몸체 모양만 보면 `errors[]`를 가진 여느 400과 같아 보인다(아래
 * `normalizeApiError`가 몸체보다 상태 코드를 먼저 보는 이유). 화면·패턴마다 `status === 401`을
 * 다시 비교하게 두지 않으려고 그 판정을 여기 하나로 묶는다.
 *
 * ⛔ **로그인 자체의 401은 이 함수가 볼 대상이 아니다.** 그 401은 공용 `ErrorResponse`가
 * 아니라 `LoginFailure`이고(README), 로그인 화면은 `normalizeApiError`를 거치지 않고 상태
 * 코드로 직접 판정한다(`screens/login/login-outcome.ts`) — 여기서 같은 값을 다시 판정하면
 * 두 판정이 어긋날 자리가 생긴다.
 */
export const isUnauthenticated = (error: ApiError): boolean =>
  error.kind === 'http' && error.status === HTTP_UNAUTHORIZED;

/**
 * **권한 없음(403)인가** — 같은 권한으로 다시 불러도 같은 답이 오므로 「다시 시도」를 두지 않는
 * 갈래다(omf-all-around#187).
 *
 * ⭐ **`kind` 로 가르지 않는다.** 서버는 403 을 계약 오류 봉투(`errors[]`)에 담아 보내고, 정규화는
 * 그것을 `validation`·`stateLocked` 로 접는다(봉투를 두는 상태라 갈래를 바꾸지 않는다). 상태 코드는
 * 그 갈래에도 `status` 로 남는다. `kind === 'http'` 로만 보면 실제 서버 응답에서는 한 번도 서지
 * 않는다 — 몸체 없는 403 만 `http` 로 온다.
 */
export const isForbidden = (error: ApiError): boolean =>
  error.kind !== 'network' && error.status === HTTP_FORBIDDEN;

/**
 * **기다리면 풀리는 상태 코드인가** — 408 요청 시간초과 · 429 요청 과다 · 5xx 서버 오류.
 *
 * 서버가 「지금은 못 받는다」고 말한 것이지 「이것은 안 된다」고 판정한 것이 아니다. 이 구분을
 * 오프라인 큐가 쓴다(`patterns/outbox-policy`) — 앞엣것은 큐에 남기고 뒤엣것만 내린다.
 *
 * ⛔ **이 판정을 다른 곳에 다시 쓰지 않는다.** 정규화와 큐가 서로 다른 기준으로 「일시적」을
 * 판정하면 한쪽만 고쳐졌을 때 조용히 어긋난다.
 */
export const isTransientStatus = (status: number): boolean =>
  status >= 500 || status === 429 || status === 408;

const isErrorItem = (value: unknown): value is ErrorItem =>
  isRecord(value) &&
  (value.scope === 'field' || value.scope === 'screen') &&
  typeof value.code === 'string' &&
  typeof value.message === 'string';

const isWipQtyExceeded = (value: unknown): value is WipQtyExceeded =>
  isRecord(value) &&
  typeof value.remainingQty === 'number' &&
  typeof value.producedQty === 'number';

const isRejectedLot = (value: unknown): value is RejectedLot =>
  isRecord(value) &&
  typeof value.index === 'number' &&
  typeof value.lotId === 'number' &&
  typeof value.lotNo === 'string' &&
  typeof value.reasonCode === 'string';

const toConflictBlocker = (value: unknown): ConflictBlocker[] => {
  if (!isRecord(value) || typeof value.code !== 'string') return [];
  return [
    {
      code: value.code,
      ...(typeof value.lineNo === 'number' ? { lineNo: value.lineNo } : {}),
      ...(typeof value.lotNo === 'string' ? { lotNo: value.lotNo } : {}),
    },
  ];
};

const optionalNumber = <K extends string>(record: Record<string, unknown>, key: K) =>
  typeof record[key] === 'number' ? ({ [key]: record[key] } as Record<K, number>) : {};
const optionalString = <K extends string>(record: Record<string, unknown>, key: K) =>
  typeof record[key] === 'string' ? ({ [key]: record[key] } as Record<K, string>) : {};

const toLineShiftOccupied = (meta: unknown): LineShiftOccupied | undefined => {
  if (!isRecord(meta) || typeof meta.field !== 'string') return undefined;
  return {
    field: meta.field,
    ...optionalNumber(meta, 'productionLineId'),
    ...optionalString(meta, 'planDate'),
    ...optionalNumber(meta, 'shiftId'),
    ...optionalNumber(meta, 'productionPlanId'),
    ...optionalString(meta, 'planNo'),
    ...optionalNumber(meta, 'productionOrderId'),
    ...optionalString(meta, 'productionOrderNo'),
    ...optionalString(meta, 'erpOrderNo'),
    ...optionalString(meta, 'otherField'),
  };
};

const toConflictWarehouse = (value: unknown): ConflictWarehouse[] => {
  if (
    !isRecord(value) ||
    typeof value.warehouseId !== 'number' ||
    typeof value.warehouseName !== 'string' ||
    typeof value.plantName !== 'string'
  ) {
    return [];
  }
  return [
    {
      warehouseId: value.warehouseId,
      warehouseName: value.warehouseName,
      plantName: value.plantName,
    },
  ];
};

export const normalizeApiError = (status: number, body: unknown): ApiError => {
  const code = isRecord(body) && typeof body.code === 'string' ? body.code : undefined;
  const detail =
    isRecord(body) && typeof body.detail === 'string' && body.detail.trim() !== ''
      ? body.detail
      : undefined;
  const currentLotStatusCode =
    isRecord(body) &&
    typeof body.currentLotStatusCode === 'string' &&
    body.currentLotStatusCode.trim() !== ''
      ? body.currentLotStatusCode
      : undefined;

  /*
   * ⭐ **한 칸 겹침(409 `LINE_SHIFT_OCCUPIED`)은 충돌 원인보다 먼저 가른다.** 서버가 이 응답에도 `conflictCause: 'user'` 를
   *    싣는데(계약에는 없는 칸 · 2026-12-02 실서버 확인), conflict 로 접으면 화면이 「다른 사용자가 먼저 저장했습니다 ·
   *    최신 불러오기」를 안내한다. 그 칸은 다시 불러도 비지 않는다 — 날짜 · 라인 · 교대를 바꿔야 풀린다. 그래서 칸과 먼저 있는
   *    계획(meta)을 남긴 http 갈래로 둔다. meta 가 없으면 이 가름을 건너뛰고 아래 판정을 따른다.
   */
  const lineShift =
    status === 409 && code === LINE_SHIFT_OCCUPIED_CODE && isRecord(body)
      ? toLineShiftOccupied(body.meta)
      : undefined;
  if (lineShift !== undefined && isRecord(body)) {
    return {
      kind: 'http',
      status,
      code: LINE_SHIFT_OCCUPIED_CODE,
      message: typeof body.message === 'string' ? body.message : '',
      lineShift,
    };
  }

  if (status === 409 && isRecord(body) && isConflictCause(body.conflictCause)) {
    return {
      kind: 'conflict',
      status,
      cause: body.conflictCause,
      /* 원인과 함께 **코드도 남긴다** — 위 `code` 주석 참고. 화면이 둘 다 보고 갈라야 한다. */
      ...(code === undefined ? {} : { code }),
      message: typeof body.message === 'string' ? body.message : '',
      ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
      ...(Array.isArray(body.blockers)
        ? { blockers: body.blockers.flatMap(toConflictBlocker) }
        : {}),
      ...(detail === undefined ? {} : { detail }),
      ...(Array.isArray(body.warehouses)
        ? { warehouses: body.warehouses.flatMap(toConflictWarehouse) }
        : {}),
    };
  }

  /*
   * ⛔ **401도 몸체 모양과 무관하게 먼저 갈래를 정한다** — 대응표 P0 「세션 인증」.
   *
   * 로그인 외 API는 세션 쿠키가 없거나 유효하지 않으면 401 `ErrorResponse`(`errors[]`)를
   * 반환한다(README 인증 공통 규칙). 그 몸이 우연히 필드 오류 목록과 같은 모양이라 아래
   * `errors[]` 판정에 맡기면 `validation`으로 접히는데, 그러면 화면이 「입력을 고치세요」를
   * 안내한다 — 실제로 고칠 입력은 없고 다시 로그인해야 풀린다. #789가 5xx·429·408에 세운
   * 원칙(봉투보다 상태 코드가 먼저다)과 같은 이유로, 401도 몸체보다 상태 코드를 먼저 본다.
   *
   * `kind: 'http'`로 남기는 것은 기존과 같다 — 여기서 갈래를 새로 만들면(예: `unauthenticated`)
   * 화면마다 있는 `switch (error.kind)`가 전부 새 갈래를 받아야 한다. 상태 코드 판정은
   * `isUnauthenticated`로 이미 한 곳에 있으니 모양은 그대로 두고 분류만 바로잡는다.
   */
  if (status === HTTP_UNAUTHORIZED) {
    const message =
      isRecord(body) && typeof body.message === 'string'
        ? body.message
        : isRecord(body) && Array.isArray(body.errors) && isErrorItem(body.errors[0])
          ? body.errors[0].message
          : undefined;

    return {
      kind: 'http',
      status,
      ...(code === undefined ? {} : { code }),
      ...(message === undefined ? {} : { message }),
      ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
    };
  }

  /*
   * ⛔ **봉투보다 상태 코드가 먼저다** — #789.
   *
   * 서버가 5xx·429·408 을 계약 오류 봉투(`errors[]`)에 담아 보내면, 모양만 보고 `validation`
   * 으로 접는 순간 상태 코드가 버려진다. 그러면 오프라인 큐가 「서버가 거부했다」로 판정해
   * 항목을 내리는데, 그 시점의 화면은 이미 「저장했습니다」를 띄우고 입력을 비운 뒤라
   * **작업자가 친 값을 되돌릴 방법이 없다.**
   *
   * 계약은 오류 봉투를 400·401·403·404·409·413·422·423 에만 두고 **5xx·429·408 응답은 한 건도
   * 정의하지 않았다**(실측 2026-09-04 · 계약 7벌 · 응답 정의 1,305건). 그래서 이 앞세움으로
   * 갈래가 바뀌는 계약 응답은 없다 — 계약 밖의 응답만 `http` 로 남는다.
   */
  if (
    !isTransientStatus(status) &&
    isRecord(body) &&
    Array.isArray(body.errors) &&
    body.errors.every(isErrorItem)
  ) {
    const errors = body.errors;
    if (errors.length > 0) {
      if (!errors.some((error) => error.code === STATE_LOCKED_CODE)) {
        const meta = body.meta;
        return isWipQtyExceeded(meta)
          ? {
              kind: 'validation',
              status,
              errors,
              wipQty: {
                remainingQty: meta.remainingQty,
                producedQty: meta.producedQty,
                ...(typeof meta.chainedQty === 'number' ? { chainedQty: meta.chainedQty } : {}),
                ...(typeof meta.adjustedQty === 'number' ? { adjustedQty: meta.adjustedQty } : {}),
              },
            }
          : { kind: 'validation', status, errors };
      }

      const rejectedLots = Array.isArray(body.rejectedLots)
        ? body.rejectedLots.filter(isRejectedLot)
        : [];

      return rejectedLots.length === 0
        ? { kind: 'stateLocked', status, errors }
        : { kind: 'stateLocked', status, errors, rejectedLots };
    }
  }

  // 계약 형태가 아니어도 서버가 message를 줬다면 그것이 사용자에게 남은 유일한 단서다.
  if (isRecord(body) && typeof body.message === 'string') {
    return {
      kind: 'http',
      status,
      ...(code === undefined ? {} : { code }),
      message: body.message,
      ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
      ...(status === 409 && detail !== undefined ? { detail } : {}),
    };
  }

  return {
    kind: 'http',
    status,
    ...(code === undefined ? {} : { code }),
    ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
  };
};
