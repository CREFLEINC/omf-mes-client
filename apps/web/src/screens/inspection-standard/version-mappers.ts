import type {
  InspectionPlanVersionCreateForward,
  InspectionPlanVersionUpdateForward,
} from '@omf-mes/api-client';

import { AQL_SAMPLING, FULL_INSPECTION } from './code-options';
import type { InspectionPlanVersion, VersionFormValues } from './types';

type InspectionPlanVersionCreate = InspectionPlanVersionCreateForward;
type InspectionPlanVersionUpdate = InspectionPlanVersionUpdateForward;

/** 널·없음을 빈 문자열로 모은다. **0은 빈 문자열이 아니다** — 「지정하지 않음」과 구분해야 한다. */
const optionalNumberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

const optionalTextToNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

const optionalText = (value: string): string | null => (value === '' ? null : value);

type AqlInspectionLevelCode = InspectionPlanVersionCreate['aqlInspectionLevelCode'];

export const versionToFormValues = (version: InspectionPlanVersion): VersionFormValues => ({
  effectiveFrom: version.effectiveFrom,
  effectiveTo: version.effectiveTo ?? '',
  samplingMethodCode: version.samplingMethodCode,
  samplingRatio: optionalNumberToText(version.samplingRatio),
  samplingQty: optionalNumberToText(version.samplingQty),
  aqlValue: optionalNumberToText(version.aqlValue),
  aqlInspectionLevelCode: version.aqlInspectionLevelCode ?? '',
  acceptanceNumber: optionalNumberToText(version.acceptanceNumber),
  rejectionNumber: optionalNumberToText(version.rejectionNumber),
  guideText: version.guideText ?? '',
  /* 마이그레이션 전 서버는 싣지 않는다(undefined) — null 로 두고 칸 · 본문에서 뺀다(#1265). */
  inspectionMethodText:
    version.inspectionMethodText === undefined ? null : (version.inspectionMethodText ?? ''),
});

export const emptyVersionFormValues = (): VersionFormValues => ({
  /* 적용 시작일 · 종료일은 서버가 정한다 — 등록한 날 시작, 사용 중지한 날 종료(사용자 지시 2026-11-30 · 서버 #1179). */
  effectiveFrom: '',
  effectiveTo: '',
  /* 새 버전의 검사 방식은 전수검사로 시작한다 — 샘플 비율 · 수량 칸은 잠긴다(사용자 지시 · #208). */
  samplingMethodCode: FULL_INSPECTION,
  samplingRatio: '',
  samplingQty: '',
  aqlValue: '',
  aqlInspectionLevelCode: '',
  /* 합격 허용 불량 수는 0 으로 시작한다 — 두 사업부 기준서가 모두 c=0 이다(사용자 지시 · omf-all-around#264). */
  acceptanceNumber: '0',
  rejectionNumber: '',
  guideText: '',
  /* 첫 버전 등록 창에는 이 칸이 없다 — null 이면 본문에서 빠져 마이그레이션 전 서버에도 그대로 간다. */
  inspectionMethodText: null,
});

/**
 * 버전 수정 요청 본문.
 *
 * **기준 번호·판 번호·상태를 싣지 않는다** — 판 번호는 시스템 채번이고 상태는
 * `:new-revision`·`:confirm`·`:obsolete`로만 전이한다. 실어 보내면 계약 위반이다.
 */
export const toVersionUpdate = (values: VersionFormValues): InspectionPlanVersionUpdate => ({
  /* 적용 시작일 · 종료일은 싣지 않는다 — 서버가 등록 · 사용 중지 때 정한다(서버 #1179). */
  samplingMethodCode: values.samplingMethodCode,
  /*
   * 비율(%)이다. **수량으로 환산하지 않는다** — 환산하려면 로트 크기가 필요하고
   * 그것은 기준을 등록하는 지금이 아니라 검사하는 시점에 정해진다(#201).
   */
  /*
   * ⛔ 전수검사면 비율을 싣지 않는다 — 예전에 「전수검사 + 비율」로 저장된 판을 열면 잠긴 칸에 값이 남아,
   *    다른 칸만 고쳐도 서버가 400 으로 막았다(omf-all-around#103 · P-37).
   */
  samplingRatio:
    values.samplingMethodCode === FULL_INSPECTION
      ? null
      : optionalTextToNumber(values.samplingRatio),
  // 개수도 같은 이유로 전수검사면 싣지 않는다 — 비율과 둘 중 하나만 서버가 받는다(omf-all-around#201).
  samplingQty:
    values.samplingMethodCode === FULL_INSPECTION ? null : optionalTextToNumber(values.samplingQty),
  aqlValue: optionalTextToNumber(values.aqlValue),
  /*
   * 수준은 방식과 상관없이 싣는다 — 고객 기준서가 「AQL GII 0.4 · n=8, C=0」처럼 고정 시료 수와 함께 적는다(사용자 결정 2026-12-07).
   * 서버는 비AQL 방식의 수준 · 값을 참고값으로 저장하고 판정에는 쓰지 않는다(서버 세션 회신 2026-12-07). AQL 샘플링이면 판정 수는
   * 싣지 않는다 — 표가 LOT 수량으로 정한다(omf-all-around#264).
   */
  aqlInspectionLevelCode: optionalText(values.aqlInspectionLevelCode) as AqlInspectionLevelCode,
  acceptanceNumber:
    values.samplingMethodCode === AQL_SAMPLING
      ? null
      : optionalTextToNumber(values.acceptanceNumber),
  /*
   * 불합격 판정 불량 수는 받지 않고 「합격 허용 불량 수 + 1」로 정한다(사용자 지시 2026-11-30) — 1회 샘플링에서는
   * 둘이 늘 한 칸 차이다. 합격 허용 불량 수가 비면 함께 비운다.
   */
  rejectionNumber: (() => {
    if (values.samplingMethodCode === AQL_SAMPLING) return null;
    const acceptance = optionalTextToNumber(values.acceptanceNumber);
    return acceptance === null ? null : acceptance + 1;
  })(),
  /* 검사 주기 · 주기 값 · 주기 단위는 싣지 않는다 — 기록용이라 입력을 걷었고, 빼면 서버가 그대로 둔다(#263). */
  /* 검사 지시문(#252 · 한 칸 #261) — 비우면 null 로 지운다. 앞뒤 공백은 서버가 걷는다. */
  guideText: optionalText(values.guideText.trim()),
  ...(values.inspectionMethodText === null
    ? {}
    : { inspectionMethodText: optionalText(values.inspectionMethodText.trim()) }),
});

/**
 * 첫 버전 등록 요청 본문. 수정 본문에 기준 번호를 더한 것이 전부다 —
 * 판 번호는 서버가 항상 1로, 상태는 항상 작성중으로 채운다(계약).
 */
export const toVersionCreate = (
  values: VersionFormValues,
  inspectionPlanId: number,
): InspectionPlanVersionCreate => ({
  ...toVersionUpdate(values),
  inspectionPlanId,
});

/** 기준값과 현재 값의 비교. 「고친 것이 있는가」의 판정 근거다. */
export const isSameVersionValues = (a: VersionFormValues, b: VersionFormValues): boolean =>
  (Object.keys(a) as (keyof VersionFormValues)[]).every((key) => a[key] === b[key]);
