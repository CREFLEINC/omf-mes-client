import type { components, InspectionPlanCreateForward } from '@omf-mes/api-client';

import type { InspectionPlan, PlanFormValues } from './types';

type InspectionPlanUpdateForward = components['schemas']['InspectionPlanUpdate'];

type InspectionPlanCreate = InspectionPlanCreateForward & {
  defaultSkip?: boolean;
};
type InspectionPlanUpdate = InspectionPlanUpdateForward;

/**
 * 계약 표현과 폼 표현 사이의 변환.
 *
 * 폼 값이 전부 문자열인 이유는 DS 입력·선택이 문자열을 다루기 때문이고,
 * 계약은 선택 필드를 널로 표현한다. 그 경계를 여기 한 곳에서 넘는다.
 */

/** 널·없음을 빈 문자열로 모은다 — 입력칸의 「지정하지 않음」이 하나의 값이어야 한다. */
const optionalIdToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

/** 빈 문자열은 「지정하지 않음」이라 계약의 널로 옮긴다. */
const textToOptionalId = (value: string): number | null => (value === '' ? null : Number(value));

export const planToFormValues = (plan: InspectionPlan): PlanFormValues => ({
  inspectionPlanCode: plan.inspectionPlanCode,
  inspectionPlanName: plan.inspectionPlanName,
  inspectionTypeCode: plan.inspectionTypeCode,
  itemId: optionalIdToText(plan.itemId),
  processId: optionalIdToText(plan.processId),
  routingId: optionalIdToText(plan.routingId),
  // 옛 서버는 `defaultSkip` 을 안 싣는다 — 같은 뜻의 호환 칸으로 읽는다(#212).
  defaultSkip: plan.defaultSkip ?? plan.pqcSkipAllowed ?? false,
  /* 마이그레이션 전 서버는 싣지 않는다 — null 로 두고 본문에서 뺀다(#1265). */
  rohsFlag: typeof plan.rohsFlag === 'boolean' ? plan.rohsFlag : null,
});

export const emptyPlanFormValues = (): PlanFormValues => ({
  inspectionPlanCode: '',
  inspectionPlanName: '',
  inspectionTypeCode: '',
  itemId: '',
  processId: '',
  routingId: '',
  defaultSkip: false,
  rohsFlag: null,
});

/**
 * 기준 헤더 수정 요청 본문.
 *
 * **사용 여부(`isActive`)를 싣지 않는다** — 사용 중지는 `:deactivate`가 기록한다.
 * 실어 보내면 계약 위반이다.
 */
export const toPlanUpdate = (values: PlanFormValues): InspectionPlanUpdate => ({
  // 앞뒤 공백이 붙은 코드·이름은 눈으로 구분되지 않는 다른 값이 된다.
  inspectionPlanCode: values.inspectionPlanCode.trim(),
  inspectionPlanName: values.inspectionPlanName.trim(),
  inspectionTypeCode: values.inspectionTypeCode,
  itemId: textToOptionalId(values.itemId),
  processId: textToOptionalId(values.processId),
  routingId: textToOptionalId(values.routingId),
  defaultSkip: values.defaultSkip,
  ...(values.rohsFlag === null ? {} : { rohsFlag: values.rohsFlag }),
});

/**
 * 기준 등록 요청 본문. 계약이 수정 본문과 같은 항목을 받는다 —
 * 승인 정보와 사용 여부는 등록에서도 받지 않는다.
 */
export const toPlanCreate = (values: PlanFormValues): InspectionPlanCreate => {
  /* RoHS 는 등록 창에 칸이 없다 — 싣지 않으면 서버가 Y 로 둔다(복사도 원본 값을 가져오지 않는다 · #1265). */
  const { inspectionPlanCode, rohsFlag: _rohs, ...rest } = toPlanUpdate(values);
  void _rohs;
  /* 비우면 키를 빼 서버가 자동 등록한다(omf-all-around#262). */
  return inspectionPlanCode === '' ? rest : { ...rest, inspectionPlanCode };
};

/** 기준값과 현재 값의 비교. 「고친 것이 있는가」의 판정 근거다. */
export const isSamePlanValues = (a: PlanFormValues, b: PlanFormValues): boolean =>
  a.inspectionPlanCode === b.inspectionPlanCode &&
  a.inspectionPlanName === b.inspectionPlanName &&
  a.inspectionTypeCode === b.inspectionTypeCode &&
  a.itemId === b.itemId &&
  a.processId === b.processId &&
  a.routingId === b.routingId &&
  a.defaultSkip === b.defaultSkip &&
  a.rohsFlag === b.rohsFlag;
