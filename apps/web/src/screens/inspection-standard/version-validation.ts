import { messages } from '@omf-mes/i18n';

import { AQL_SAMPLING, FULL_INSPECTION } from './code-options';
import type { VersionFormValues } from './types';

const t = messages.inspectionStandard.validation;

/**
 * 버전 헤더 폼이 소유한 입력칸 이름. 서버가 준 필드 오류를 인라인으로 낼지
 * 배너로 올릴지 가르는 기준이며, 목록에 없는 필드명은 삼키지 않고 배너로 간다.
 */
/* 적용 시작일 · 종료일은 칸이 없어(사용자 지시 2026-11-30) 서버 오류가 오면 배너로 간다 — 목록에서 뺐다. */
export const VERSION_FORM_FIELDS = [
  'samplingMethodCode',
  'samplingRatio',
  'samplingQty',
  'aqlValue',
  'aqlInspectionLevelCode',
  'acceptanceNumber',
  'guideText',
  'inspectionMethodText',
] as const satisfies readonly (keyof VersionFormValues)[];

/** 빈 값은 「지정하지 않음」이라 검사 대상이 아니다. 0과 구분해야 한다. */
const isBlank = (value: string): boolean => value === '';

/**
 * 보내기 전에 화면에서 잡을 수 있는 것만 잡는다.
 *
 * **`rejectionNumber > acceptanceNumber`를 검사하지 않는다** — 계약에 그 CHECK 가 없다.
 * 화면이 흉내 내면 서버와 다른 답을 낸다.
 */
export const validateVersionForm = (values: VersionFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  /* 적용 시작일 · 종료일은 화면이 받지 않는다(사용자 지시 2026-11-30) — 고칠 칸이 없는 값을 화면에서 막지 않는다. */
  if (isBlank(values.samplingMethodCode)) errors.samplingMethodCode = t.required;

  /* 불합격 판정 불량 수는 「합격 허용 불량 수 + 1」로 정해진다(사용자 지시 2026-11-30) — 따로 검사하지 않는다. */
  // 계약 CHECK ≥ 0 — 불합격판정개수와 규칙이 다르다. 하나로 뭉뚱그리면 0이 잘못 막힌다.
  if (!isBlank(values.acceptanceNumber)) {
    const acceptance = Number(values.acceptanceNumber);

    if (!Number.isFinite(acceptance) || acceptance < 0) {
      errors.acceptanceNumber = t.acceptanceNumberInvalid;
    }
  }

  /* AQL 샘플링은 시료 수를 표로 정한다 — AQL 값 · 검사 수준만 받는다(omf-all-around#264). */
  if (values.samplingMethodCode === AQL_SAMPLING) {
    if (isBlank(values.aqlValue)) errors.aqlValue = t.required;
    if (isBlank(values.aqlInspectionLevelCode)) errors.aqlInspectionLevelCode = t.required;
    return errors;
  }

  /*
   * 계약 exclusiveMinimum: 0 · maximum: 100 — **0은 위반이다.** 판정 개수 두 칸과 하한 규칙이 다르다.
   * format 이 double 이라 정수로 좁히지 않는다 — 소수가 정상 입력이다(#201).
   */
  const isSampling =
    !isBlank(values.samplingMethodCode) && values.samplingMethodCode !== FULL_INSPECTION;
  // 샘플 방식은 비율 또는 개수로 검사 수량을 정한다 — 둘 다 없으면 정해지지 않고, 둘 다 있으면 갈린다(#103 · omf-all-around#201).
  if (isSampling && isBlank(values.samplingRatio) && isBlank(values.samplingQty)) {
    errors.samplingRatio = t.samplingRatioRequired;
  }
  if (!isBlank(values.samplingRatio) && !isBlank(values.samplingQty)) {
    errors.samplingQty = t.samplingQtyBoth;
  }
  if (!isBlank(values.samplingQty)) {
    const qty = Number(values.samplingQty);

    if (!Number.isInteger(qty) || qty < 1) errors.samplingQty = t.samplingQtyInvalid;
  }

  if (!isBlank(values.samplingRatio)) {
    const ratio = Number(values.samplingRatio);

    if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) {
      errors.samplingRatio = t.samplingRatioInvalid;
    }
  }

  return errors;
};
