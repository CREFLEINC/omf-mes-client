import type { components, FourMChangeForward } from '@omf-mes/api-client';

type Lot = components['schemas']['Lot'];

/**
 * 스캔 한 번이 무엇을 낳는가.
 *
 * **칸이 하나다**(스펙 §3) — 자재LOT과 금형을 같은 자리에서 받는다. 작업자가 무엇을 스캔할지
 * 미리 고르지 않는다. 그래서 「어느 쪽인지」는 조회 결과가 정한다.
 *
 * 이 파일은 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

type LotResponse = Lot;
type MoldResponse = components['schemas']['Mold'];

/**
 * 스캔한 코드를 다듬는다. 쓸 수 없으면 `null`.
 *
 * 스캐너는 코드 끝에 개행이나 캐리지리턴을 붙여 보내고, 직접 칠 때는 앞뒤 공백이 섞인다.
 * **다듬지 않은 값을 조회에 실으면 같은 LOT이 매번 다른 검색어가 된다.**
 */
export const normalizeScanCode = (raw: string): string | null => {
  const trimmed = raw.trim();

  return trimmed === '' ? null : trimmed;
};

/**
 * 투입할 수 있는 LOT 상태.
 *
 * ⛔ **막을 값을 나열하지 않는다.** 설계는 「정상만 투입 가능」이고 나머지 셋(불량·검사
 * 대기·폐기)이 차단이다(§5-2). 차단 쪽을 적으면 값이 하나 늘 때 그것만 조용히 통과한다 —
 * 허용 쪽을 적으면 모르는 값은 자동으로 막힌다.
 *
 * 이 값 집합은 고객이 편집할 수 없다(`registry-system` · 2026-08-07 확정).
 */
const INPUT_ALLOWED_STATUS = 'NORMAL';

/**
 * 이 상태의 LOT 을 투입에 담을 수 있는가.
 *
 * 상태를 **받지 못한 경우는 「정상」으로 그리지 않는다** — 모르는 것과 정상인 것은 다르다.
 */
export const isInputAllowedStatus = (statusCode: string): boolean =>
  statusCode.trim() === INPUT_ALLOWED_STATUS;

/**
 * 아직 쓸 수 없는 자재 관리 LOT 의 생애 — 미리 만든 대기(`WAITING`) · 폐기(`VOIDED`)(005 US1-6).
 * 생애가 없거나(이전 LOT · 제품 LOT) 입하(`ACTIVE`)면 지금 그대로다.
 */
export type LotLifecycleBlock = 'WAITING' | 'VOIDED';

export const lifecycleBlockOf = (
  lot: Pick<LotResponse, 'lifecycleStatusCode'>,
): LotLifecycleBlock | null => {
  const code = lot.lifecycleStatusCode;

  return code === 'WAITING' || code === 'VOIDED' ? code : null;
};

/**
 * 공정 반제품 LOT(`lotTypeCode=WIP` · 피처 016)의 근거 — 다음 공정 W/O 에 투입한다. 판정(같은 품목 · 바로 앞
 * 공정 · 남은 수량)은 서버가 하고 화면은 보이기만 한다.
 */
export interface WipLotInfo {
  /** 만든 공정 순번·이름. 받지 못했으면 `null`. */
  operationSeq: number | null;
  processName: string | null;
  /** 실적 배분 합(양품). 받지 못했으면 `null`. */
  producedQty: number | null;
  /** 남은 투입 가능 수량(실적 − 투입) — **조회한 그 순간의 값**이다. 받지 못했으면 `null`. */
  remainingQty: number | null;
  /**
   * 남은 수량을 조회한 시각. 이 뒤에 이 화면이 보낸 투입은 서버 값에 아직 없으므로 화면이 빼서 처음 값을 낸다
   * (같은 LOT 을 다시 스캔하면 조회하지 않고 담긴 값을 쓴다 — `duplicate`).
   */
  lookedUpAt: string;
}

/** LOT 유형 — 공정 반제품(마지막이 아닌 공정 산출, 피처 016). */
const WIP_LOT_TYPE = 'WIP';

/** 공정 반제품 LOT 인가(피처 016). 유형을 받지 못했으면 반제품이 아니다. */
export const isWipLot = (lot: Pick<LotResponse, 'lotTypeCode'>): boolean =>
  lot.lotTypeCode === WIP_LOT_TYPE;

/**
 * 투입 길(피처 018 FR-009c) — 「반제품 목록에서 고르기」로 고른 LOT 이면 `LIST`. 라벨 스캔·직접 입력은 칸이 없다
 * (서버가 `SCAN` 으로 본다). 관리자 확인(`ADMIN_CONFIRM`)은 관리웹만 쓴다.
 */
export type InputPath = 'LIST';

const wipInfoOf = (lot: LotResponse, now: Date): WipLotInfo | null =>
  isWipLot(lot)
    ? {
        operationSeq: lot.producedOperation?.operationSeq ?? null,
        processName: lot.producedOperation?.processName ?? null,
        producedQty: lot.wipProducedQty ?? null,
        remainingQty: lot.wipRemainingQty ?? null,
        lookedUpAt: now.toISOString(),
      }
    : null;

/** 담긴 자재LOT 한 줄. */
export interface ScannedMaterial {
  lotId: number;
  lotNo: string;
  itemId: number;
  uomId: number;
  /**
   * 품질 판정 축.
   *
   * 화면은 이 값으로 **담기 전에** 막는다(스펙 §6 「Hold 자재 스캔 ⛔ 차단 — R37」). 값을
   * 지어내지 않고 서버가 내린 것을 읽을 뿐이며, **최종 판정은 여전히 서버다**(§5-2) — 화면
   * 차단은 다 담고 수량까지 넣은 뒤 거부당하는 헛수고를 막는 앞단 안내다.
   */
  statusCode: string;
  /** 지금 보류 중인지. 역시 표시만 한다. */
  isHeld: boolean;
  /** IQC 에서 적은 4M 변경품(omf-all-around#63) — 투입을 막지 않고 알리기만 한다. 아니면 `null`. */
  fourMChange: FourMChangeForward | null;
  /**
   * 공정 반제품 LOT 이면 그 근거(피처 016), 아니면 `null`. ⛔ 화면은 이것으로 막지 않는다 — 판정은 서버다.
   * 단말에 남은 옛 「미전송」에는 칸이 없을 수 있다(`undefined` = 반제품 아님).
   */
  wip?: WipLotInfo | null;
  /**
   * 목록에서 고른 LOT 이면 `LIST`(피처 018 FR-009c) — 보낼 때·오프라인 대기열에서 다시 보낼 때 본문 `inputPathCode` 로
   * 싣는다. 단말에 남은 「미전송」에 그대로 남는다. 없으면 스캔.
   */
  inputPath?: InputPath;
}

export const toScannedMaterial = (lot: LotResponse, now: Date = new Date()): ScannedMaterial => ({
  lotId: lot.lotId,
  lotNo: lot.lotNo,
  itemId: lot.itemId,
  uomId: lot.uomId,
  statusCode: lot.statusCode,
  isHeld: lot.held ?? false,
  fourMChange: lot.fourMChange ?? null,
  wip: wipInfoOf(lot, now),
});

/** 담긴 금형. **한 번에 하나다**(스펙 §3의 투입 목록에 금형 줄이 하나다). */
export interface ScannedMold {
  moldId: number;
  moldCode: string;
  moldName: string;
  currentShotCount: number;
  /** 적정 타수. 마스터에 없을 수 있다 — 그때 남은 타수는 **산출 불가**이지 0이 아니다. */
  guaranteedShotCount: number | null;
  /** 서버가 계산한 남은 타수. 적정 타수가 없으면 `null`이다. */
  availableShotCount: number | null;
}

export const toScannedMold = (mold: MoldResponse): ScannedMold => ({
  moldId: mold.moldId,
  moldCode: mold.moldCode,
  moldName: mold.moldName,
  currentShotCount: mold.currentShotCount,
  guaranteedShotCount: mold.guaranteedShotCount ?? null,
  availableShotCount: mold.availableShotCount ?? null,
});

/**
 * 스캔 결과.
 *
 * `duplicate`는 실패가 아니다 — 같은 LOT을 두 번 읽는 것은 현장에서 흔하고, 그때 줄을 늘리면
 * **같은 자재가 두 번 투입된 것처럼 보인다.**
 *
 * `ambiguous`는 검색어 하나에 여러 건이 걸린 것이다. 화면이 **고르지 않는다** — 어느 것을
 * 고를지 판단할 근거가 없고, 틀리면 다른 자재가 계보에 들어간다.
 *
 * ⭐ **읽은 코드(`code`)를 함께 들고 다닌다.** 검색이 번호의 일부·외부 식별자로도 걸리므로
 * 읽은 것과 찾은 것이 다를 수 있다 — 화면이 둘을 함께 보여야 작업자가 잘못 걸린 것인지
 * 판단할 수 있다.
 */
export type ScanOutcome =
  | { kind: 'material'; code: string; material: ScannedMaterial }
  | { kind: 'mold'; code: string; mold: ScannedMold }
  | { kind: 'duplicate'; code: string; lotNo: string }
  /**
   * 투입할 수 없는 상태의 LOT 이다. **담지 않는다** — 담아 두면 수량까지 넣은 뒤 확정에서
   * 서버에 거부당한다(스펙 §6 R37).
   *
   * 상태 코드를 함께 들고 다닌다 — 화면이 그 상태의 «표시명»으로 사유를 말한다.
   */
  | { kind: 'blocked-status'; code: string; lotNo: string; statusCode: string }
  /**
   * 대기 · 폐기 자재 관리 LOT 이다(005 US1-6). **담지 않는다** — 대기 LOT 은 품질 상태도 검사 대기라
   * 상태 사유로 막히지만, 작업자가 할 일은 「검사」가 아니라 「입하」다. 그래서 생애를 먼저 본다.
   */
  | { kind: 'blocked-lifecycle'; code: string; lotNo: string; lifecycle: LotLifecycleBlock }
  /**
   * 「자재 투입 스캔」을 끈 공정(반제품 대조 대상 W/O)에서 읽은 자재 LOT 이다(피처 018 FR-015). **담지 않는다** — 서버가
   * 400 으로 거절할 것을 조회 응답의 LOT 유형으로 미리 막고 서버와 같은 문구를 보인다. 집행은 서버다.
   */
  | { kind: 'material-scan-off'; code: string; lotNo: string; itemId: number }
  /**
   * 이 작업지시로 출고되지 않은 자재 LOT 이다(omf-all-around#480). **담지 않는다** — 담아 두면 수량까지 넣은 뒤
   * [투입 등록]에서 서버에 거절당한다. 집행은 서버다.
   */
  | { kind: 'not-issued'; code: string; lotNo: string }
  | { kind: 'ambiguous'; count: number }
  | { kind: 'not-found'; code: string };

/** 화면이 들고 있는 투입 후보. 아직 보내지 않은 것이다. */
export interface ScanDraft {
  materials: ScannedMaterial[];
  mold: ScannedMold | null;
}

export const EMPTY_SCAN_DRAFT: ScanDraft = { materials: [], mold: null };

/**
 * 스캔 결과를 후보에 담는다. **담을 것이 없으면 그대로 돌려준다**(같은 참조).
 *
 * 금형은 **덮어쓴다** — 러닝체인지로 금형을 바꾸면 새로 스캔한 것이 지금 물린 금형이다.
 * 자재는 쌓는다.
 */
export const applyScan = (draft: ScanDraft, outcome: ScanOutcome): ScanDraft => {
  switch (outcome.kind) {
    case 'material':
      return { ...draft, materials: [...draft.materials, outcome.material] };
    case 'mold':
      return { ...draft, mold: outcome.mold };
    case 'duplicate':
    case 'blocked-status':
    case 'blocked-lifecycle':
    case 'material-scan-off':
    case 'not-issued':
    case 'ambiguous':
    case 'not-found':
      return draft;
  }
};

/** 이미 담긴 LOT인가. 번호가 아니라 **`lotId`**로 본다 — 표기는 같아도 다른 LOT일 수 있다. */
export const hasMaterial = (draft: ScanDraft, lotId: number): boolean =>
  draft.materials.some((material) => material.lotId === lotId);

/**
 * 금형 타발수가 한도를 넘었는가.
 *
 * ⚠ **넘어도 막지 않는다.** 스펙 §8 미결 #6이 차단 여부를 정하지 않았고, 착수 이슈가 그 항목을
 * 「만들지 않는다 — 경고만」으로 처리했다. 여기서 차단을 만들면 설계가 정한 적 없는 규칙이
 * 현장에 굳는다.
 *
 * 적정 타수가 없으면 **넘었는지 알 수 없다** — `false`가 아니라 판정 자체가 서지 않으므로
 * 화면은 「산출 불가」로 말한다(`availableShotCount`가 `null`인 것이 그 표현이다).
 */
export const isShotCountExceeded = (mold: ScannedMold): boolean =>
  mold.availableShotCount !== null && mold.availableShotCount <= 0;
