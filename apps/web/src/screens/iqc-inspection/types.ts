import {
  isInboundLotInspection,
  type components,
  type FourMChangeForward,
  type InspectionAqlPlanForward,
} from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type InspectionRequestForward = components['schemas']['InspectionRequest'];
type SkipBasisCode = NonNullable<components['schemas']['InspectionRequest']['skipBasisCode']>;

type InspectionRequest = components['schemas']['InspectionRequest'];

/**
 * W-01-01 의 검사 대기 큐가 그리는 값.
 *
 * **계약 응답을 그대로 그리지 않는다.** 계약의 `InspectionRequest` 는 화면이 쓰지 않는 필드를
 * 함께 싣고(`inspectionPlanVersionId`·`targetTypeCode`·`productionResultId` 등), 표가 그것들을
 * 알면 계약이 필드를 하나 더할 때마다 표가 흔들린다. 뷰 타입이 그 사이를 끊는다.
 *
 * ⚠ **이름이 아니라 번호를 그린다.** 계약은 품목·자재 LOT 을 **식별자(정수)** 로만 준다 —
 * 이름 문자열이 응답에 없다. 참조 조회를 얹어 이름을 채우는 길도 있으나 두지 않는다:
 * 그 조회의 좁힘·잘림·실패 규칙이 이 표에 함께 따라오고, 대기 큐가 그것 때문에 비어 보일 수
 * 있다. 전례가 같은 판단을 적어 두었다(`document-progress/queries.ts` 「참조 조회를 두지 않는다」).
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

export type InspectionRequestResponse = InspectionRequest;
export type InspectionResultResponse = components['schemas']['InspectionResult'];
export type PageMetaResponse = components['schemas']['PageMeta'];

/** 표의 한 줄. 좌측 큐가 약 1/3 폭이라 **고르는 데 필요한 것만** 싣는다(화면 스펙 §3). */
export interface InspectionQueueRow {
  /** 행 선택의 열쇠. 계약이 정수로 준다. */
  inspectionRequestId: number;
  /** 사람이 읽고 부르는 번호. 검색(`q`)도 이 값을 훑는다. */
  inspectionRequestNo: string;
  inspectionTypeCode: string;
  statusCode: string;
  /** 자재 LOT 식별자. **번호 문자열이 아니다** — 계약이 정수만 준다(파일 머리 참조). */
  lotId: number | null;
  itemId: number;
  targetQty: number;
  /** RFC3339. 표시 형식은 그리는 쪽이 정한다 — 여기서 문자열을 깎지 않는다. */
  requestedAt: string;
  /** 의뢰 LOT 이 4M 변경품인가(omf-all-around#63 · 서버 선행 P-86). */
  isFourMChange: boolean;
  /** 생략 근거 — 기본 생략(DEFAULT)·결재 승인(APPROVAL). 생략이 아니면 `null`(omf-all-around#212). */
  skipBasisCode: SkipBasisCode | null;
  /** 수량 단위 — 입하 LOT 행의 「3,000 EA」(005). */
  uomId: number;
  /**
   * 새 흐름(대상 = 입하 LOT) 의뢰의 대기열 값(005 · screens/W-01-01.md). 이전 데이터(대상 LOT)·PQC·OQC 는 `null` —
   * 표가 그 줄을 지금처럼 그린다.
   */
  inbound: InspectionQueueInbound | null;
}

/** 입하 LOT 행의 값. 계약이 비워 보낸 칸은 `null` 로 모은다. */
export interface InspectionQueueInbound {
  inboundLotId: number | null;
  inboundLotNo: string | null;
  lotCount: number | null;
  overallJudgmentCode: string | null;
  confirmedAt: string | null;
  previewJudgmentCode: string | null;
  splitFromInboundLotNo: string | null;
  receivedAt: string | null;
  /** 공급사 이름(C3 정함) — 새 흐름 의뢰는 LOT 이 없어 LOT 으로 공급사를 풀 수 없다. */
  supplierName: string | null;
}

export interface InspectionQueueResult {
  rows: InspectionQueueRow[];
  page: PageMetaResponse;
}

/**
 * 계약 응답 한 건을 표의 한 줄로 옮긴다.
 *
 * **선택 필드는 `null` 로 모은다.** 계약에서 `lotId` 는 없을 수 있고(작업지시 대상 검사 등),
 * `undefined` 와 `null` 이 섞이면 그리는 쪽이 두 가지를 다 다뤄야 한다.
 */
export const toInspectionQueueRow = (item: InspectionRequestResponse): InspectionQueueRow => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  inspectionTypeCode: item.inspectionTypeCode,
  statusCode: item.statusCode,
  lotId: item.lotId ?? null,
  itemId: item.itemId,
  targetQty: item.targetQty,
  requestedAt: item.requestedAt,
  isFourMChange: item.fourMChange !== undefined,
  skipBasisCode: item.skipBasisCode ?? null,
  uomId: item.uomId,
  inbound: isInboundLotInspection(item)
    ? {
        inboundLotId: item.inboundLotId ?? null,
        inboundLotNo: item.inboundLotNo ?? null,
        lotCount: item.lotCount ?? null,
        overallJudgmentCode: item.overallJudgmentCode ?? null,
        confirmedAt: item.confirmedAt ?? null,
        previewJudgmentCode: item.previewJudgmentCode ?? null,
        splitFromInboundLotNo: item.splitFromInboundLotNo ?? null,
        receivedAt: item.receivedAt ?? null,
        supplierName: item.supplierName ?? null,
      }
    : null,
});

export const toInspectionQueueResult = (response: {
  items: InspectionRequestResponse[];
  page: PageMetaResponse;
}): InspectionQueueResult => ({
  rows: response.items.map(toInspectionQueueRow),
  page: response.page,
});

/**
 * 의뢰 일시 표기(`2026-08-18 09:15`).
 *
 * **시각까지 낸다.** 대기 큐에서는 같은 날 올라온 의뢰들의 앞뒤가 곧 처리 차례를 읽는
 * 단서다 — 날짜만 내면 그 순서가 사라진다.
 *
 * **공장 시각으로 보인다**(`patterns/plant-time` · omf-all-around#20). 보는 사람(실행 환경)의
 * 시간대로 옮기지 않는다 — 서버가 UTC 로 보내므로 글자만 자르면 7시간 이르게 찍힌다.
 *
 * **형식이 아니면 원문을 그대로 낸다.** 서버가 보낸 값을 화면이 삼키지 않는다 — 「—」로
 * 바꾸면 값이 없는 것과 못 알아본 것이 구분되지 않는다.
 *
 * **형식을 새로 짓지 않았다.** 이 저장소가 여러 화면에서 쓰는 규칙 그대로다(연·월·일 + 시·분).
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 함수를 참조하지 않는다.
 */
export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

/**
 * 고른 의뢰의 상세 — **스펙 §4-A 의 여섯 항목이다.**
 *
 * ⚠ **검사기준 버전을 반드시 보인다.** 검사 시점의 기준 버전이 그 검사에 **고정되고**,
 * 이후 기준이 바뀌어도 이 검사는 당시 버전으로 남는다(§4-A). 화면이 버전을 감추면 검사자는
 * 자기가 어느 기준으로 재고 있는지 알 수 없고, 나중에 결과를 다시 읽는 사람도 알 수 없다.
 *
 * ⭐ **client#589 — 이 칸이 널일 수 있다**(2026-08-30 계약 required 완화). 이 화면(W-01-01)에서는
 * 실무상 비지 않지만 방어는 한다 — 비면 「기준 없음」으로 그리고 진행을 막지 않는다.
 */
export interface InspectionRequestDetail {
  inspectionRequestId: number;
  inspectionRequestNo: string;
  inspectionTypeCode: string;
  /** ⚠ 검사 시점에 고정되는 기준 버전. 화면 표시 필수(§4-A) — client#589로 널 가능해졌다. */
  inspectionPlanVersionId: number | null;
  lotId: number | null;
  itemId: number;
  /** 입하 등록 수량. 합계 제약의 오른쪽 변이다 */
  targetQty: number;
  uomId: number;
  statusCode: string;
  requestedAt: string;
  /** 의뢰 LOT 의 4M 변경품 기록. 변경품이 아니면 `null`(omf-all-around#63 · 서버 선행 P-86). */
  fourMChange: FourMChangeForward | null;
  /** 생략 근거(omf-all-around#212) — 생략 구획이 「기본 설정」인지 「결재 승인」인지 가른다. */
  skipBasisCode: SkipBasisCode | null;
  /** 의뢰 대상 — 005 새 흐름은 `INBOUND_LOT`(입하 LOT 단위 상세로 연다). */
  targetTypeCode: string;
  /** AQL 샘플링 기준이면 의뢰 수량으로 표에서 낸 시료 계획(omf-all-around#264). 아니면 `null`. */
  aqlPlan: InspectionAqlPlanForward | null;
  /**
   * 지금 판정 확정이 만든 부적합(서버가 확정 시각으로 고정 — 처분이 끝나도 남는다). 확정 전이거나 부적합이 없으면 `null`.
   * 부품 화면 「부적합 처분」 탭이 처분 뒤에도 그 건 이력을 보이게 쓴다(omf-all-around#354).
   */
  nonconformanceId: number | null;
}

export const toInspectionRequestDetail = (
  item: InspectionRequestResponse & { aqlPlan?: InspectionAqlPlanForward },
): InspectionRequestDetail => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  inspectionTypeCode: item.inspectionTypeCode,
  inspectionPlanVersionId: item.inspectionPlanVersionId ?? null,
  lotId: item.lotId ?? null,
  itemId: item.itemId,
  targetQty: item.targetQty,
  uomId: item.uomId,
  statusCode: item.statusCode,
  requestedAt: item.requestedAt,
  fourMChange: item.fourMChange ?? null,
  skipBasisCode: item.skipBasisCode ?? null,
  targetTypeCode: item.targetTypeCode,
  aqlPlan: item.aqlPlan ?? null,
  nonconformanceId: item.nonconformanceId ?? null,
});

/**
 * 검사 결과 한 회차.
 *
 * **회차는 정정하지 않는다** — 재검사는 이전 회차를 고치는 것이 아니라 새 회차를 쌓고
 * `previousResultId` 로 사슬을 잇는다(§5-3). 그래서 이 뷰는 회차를 **읽기 값**으로 나른다.
 */
export interface InspectionResultRound {
  inspectionResultId: number;
  inspectionRound: number;
  inspectedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  heldQty: number;
  overallJudgmentCode: string;
  /** `작성중` · `확정` — 확정된 회차는 더 고치지 않는다 */
  statusCode: string;
  confirmedAt: string | null;
  previousResultId: number | null;
  /** 회차 비고(#247). 없으면 `''` */
  remarks: string;
  /** 검사일시 — 부품 화면이 임시 저장한 회차를 다시 열 때 칸을 채운다(#247). */
  inspectedAt: string;
  /** 판 번호 — 연 회차를 고칠 때 잠금 토큰(`If-Match`). 그사이 다른 사람이 고쳤으면 서버가 막는다(#247). */
  versionNo: number;
  /** 불합격 사유(서버 #1280) — 임시 저장한 회차를 다시 열 때 줄을 채운다. 옛 응답은 싣지 않아 빈 배열. */
  defects: { defectCodeId: number; defectQty: number; defectDescription?: string | null }[];
}

export const toInspectionResultRound = (item: InspectionResultResponse): InspectionResultRound => ({
  inspectionResultId: item.inspectionResultId,
  inspectionRound: item.inspectionRound,
  inspectedQty: item.inspectedQty,
  acceptedQty: item.acceptedQty,
  rejectedQty: item.rejectedQty,
  heldQty: item.heldQty,
  overallJudgmentCode: item.overallJudgmentCode ?? '',
  statusCode: item.statusCode,
  confirmedAt: item.confirmedAt ?? null,
  previousResultId: item.previousResultId ?? null,
  remarks: item.remarks ?? '',
  inspectedAt: item.inspectedAt,
  versionNo: item.versionNo ?? 0,
  defects: (item.defects ?? []).map((defect) => ({
    defectCodeId: defect.defectCodeId,
    defectQty: defect.defectQty,
    defectDescription: defect.defectDescription ?? null,
  })),
});

/**
 * 회차 목록에서 **지금 편집할 회차**를 고른다.
 *
 * ⭐ **가장 큰 회차 하나다.** 그것이 `작성중` 이면 이어서 쓰고, `확정` 이면 이 의뢰는 이미
 * 판정이 끝난 것이라 **새 회차(재검사)** 로 가야 한다 — 이전 회차를 고치지 않는다(§5-3).
 * 회차가 하나도 없으면 아직 아무도 손대지 않은 의뢰다.
 *
 * 서버가 주는 차례를 믿지 않고 **회차 번호로 고른다** — 목록의 정렬이 계약에 적혀 있지 않다.
 */
/**
 * 최신 회차를 뺀 **이전 회차들**. 큰 회차가 앞에 온다.
 *
 * ⛔ **정정할 수 없는 것들이다.** 재검사는 앞 회차를 고치는 것이 아니라 새 회차를 쌓는
 * 것이므로(§5-3), 이 목록은 화면에서 **읽기 값**으로만 쓰인다.
 *
 * ⭐ 최신을 **회차 번호로 고른 뒤 식별자로 뺀다.** 번호로 빼면 같은 번호가 둘 있을 때
 * (서버가 잘못 준 상황) 둘 다 사라져 화면에서 이력이 조용히 짧아진다 — 식별자로 빼면
 * 하나만 빠지고 나머지는 눈에 보인다.
 */
export const previousRounds = (rounds: InspectionResultRound[]): InspectionResultRound[] => {
  const latest = latestRound(rounds);

  return rounds
    .filter((round) => round.inspectionResultId !== latest?.inspectionResultId)
    .slice()
    .sort((left, right) => right.inspectionRound - left.inspectionRound);
};

export const latestRound = (rounds: InspectionResultRound[]): InspectionResultRound | null =>
  rounds.reduce<InspectionResultRound | null>(
    (latest, round) =>
      latest === null || round.inspectionRound > latest.inspectionRound ? round : latest,
    null,
  );
