import type { components } from '@omf-mes/api-client';

type WorkerQualification = components['schemas']['WorkerQualification'];

/**
 * 치환 본문의 항목 하나. **계약의 요청 항목은 다섯뿐이고 식별자가 없다** —
 * `workerQualificationId`도 `workerId`도 담지 않는다(W-06-01·W-06-02의 치환과 반대다).
 */
export interface QualificationItemPayload {
  processId?: number | null;
  certificateNo?: string | null;
  validFrom: string;
  validTo?: string | null;
  /** **기존 행에만 실린다.** 새 행에는 이 키 자체를 두지 않는다 */
  certifiedBy?: number | null;
}

/**
 * 자격 한 줄의 로컬 초안.
 *
 * 값이 문자열인 이유는 디자인 시스템 입력·선택이 문자열을 다루기 때문이다.
 * `certifiedBy`만 예외로 숫자·널을 그대로 들고 다닌다. 선택 컴포넌트 경계에서만 문자열로
 * 바꾸고, 계약 값은 `AppUser.appUserId` 그대로 보존한다.
 */
export interface QualificationDraft {
  /**
   * 초안 안에서 줄을 구분하는 안정된 키. 표의 행 식별자·React key로 쓴다.
   * 아직 저장되지 않은 줄에도 있어야 하므로 서버 식별자와 별개로 둔다.
   * **서버로 나가지 않는다** — 계약의 요청 항목에 식별자가 없다.
   */
  draftId: string;
  /** 비우면 「(전체 공정)」이다 — 계약이 그 뜻을 널로 표현한다(A-7). */
  processId: string;
  certificateNo: string;
  validFrom: string;
  /** 비우면 무기한이다. */
  validTo: string;
  /**
   * 서버가 준 인증자(`AppUser.appUserId`). 기존 값을 보존하면서 사용자가 활성 사용자를
   * 새 인증자로 선택하거나 명시적으로 비울 수 있다.
   */
  certifiedBy: number | null;
}

const optionalText = (value: string | null | undefined): string => value ?? '';

export const toQualificationDrafts = (
  items: readonly WorkerQualification[],
): QualificationDraft[] =>
  items.map((item) => ({
    draftId: `saved:${String(item.workerQualificationId)}`,
    processId:
      item.processId === null || item.processId === undefined ? '' : String(item.processId),
    certificateNo: optionalText(item.certificateNo),
    validFrom: item.validFrom,
    validTo: optionalText(item.validTo),
    certifiedBy: item.certifiedBy ?? null,
  }));

/**
 * 아직 저장되지 않은 줄의 초안 키. 저장된 줄(`saved:<id>`)과 겹치지 않기만 하면 되고,
 * 한 세션 안에서만 유일하면 된다 — 서버로 나가지 않는 값이다.
 */
let newDraftSequence = 0;

/** 브라우저 로컬 달력의 날짜(`YYYY-MM-DD`). `toISOString()`은 UTC라 한국 오전 9시 전엔 어제가 된다. */
const localDate = (now: Date): string =>
  [
    String(now.getFullYear()).padStart(4, '0'),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

/** 새 줄의 유효 시작은 「자격 추가」를 누른 날로 채워 둔다 — 사용자가 고칠 수 있다. */
export const createQualificationDraft = (now: Date = new Date()): QualificationDraft => {
  newDraftSequence += 1;

  return {
    draftId: `new:${String(newDraftSequence)}`,
    processId: '',
    certificateNo: '',
    validFrom: localDate(now),
    validTo: '',
    // 새 줄에서 고르지 않으면 저장 본문에서는 키 자체를 뺀다.
    certifiedBy: null,
  };
};

/**
 * 초안 하나를 더하거나 갈아 끼운다.
 * 이미 있는 키는 **자리를 지킨 채** 값만 바꾼다 — 수정이 순서를 흔들면 사용자가 다시 찾아야 한다.
 */
export const upsertQualificationDraft = (
  drafts: QualificationDraft[],
  draft: QualificationDraft,
): QualificationDraft[] => {
  const index = drafts.findIndex((item) => item.draftId === draft.draftId);

  if (index === -1) return [...drafts, draft];

  const next = [...drafts];
  next[index] = draft;

  return next;
};

export const removeQualificationDraft = (
  drafts: QualificationDraft[],
  draftId: string,
): QualificationDraft[] => drafts.filter((draft) => draft.draftId !== draftId);

/** 빈 문자열은 「지정하지 않음」이라 계약의 널로 옮긴다. */
const textToOptionalNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

const textToOptionalText = (value: string): string | null =>
  value.trim() === '' ? null : value.trim();

/**
 * 전체 치환 요청 본문의 항목 목록.
 *
 * **식별자를 싣지 않는다** — 계약의 요청 항목이 다섯뿐이다(자격 유형은 omf-all-around#373 에서 뺐다).
 * **기존 행은 널도 명시적으로 싣고, 새 행에서 고르지 않았을 때만 키를 뺀다** —
 * 그래야 기존 인증자를 비우는 사용자 선택과 새 행의 미지정을 구분할 수 있다.
 */
export const toQualificationsPayload = (
  drafts: readonly QualificationDraft[],
): QualificationItemPayload[] =>
  drafts.map((draft) => ({
    processId: textToOptionalNumber(draft.processId),
    // 앞뒤 공백이 붙은 인증번호는 눈으로 구분되지 않는 다른 값이 된다.
    certificateNo: textToOptionalText(draft.certificateNo),
    validFrom: draft.validFrom,
    validTo: textToOptionalText(draft.validTo),
    ...(draft.draftId.startsWith('saved:') || draft.certifiedBy !== null
      ? { certifiedBy: draft.certifiedBy }
      : {}),
  }));

/**
 * 유일 제약의 판정 키.
 *
 * 자격 유형이 없으므로(omf-all-around#373) 한 작업자에 같은 공정 자격은 한 줄이다 — 서버와 같은 기준.
 * 공정을 비운 두 줄은 둘 다 (전체 공정)이라 같은 줄로 센다. 화면이 그것을 다르게 세면
 * 사용자가 만든 줄이 저장 시점에야 거부된다.
 */
export const duplicateKeyOf = (draft: QualificationDraft): string =>
  String(draft.processId === '' ? 0 : Number(draft.processId));

const isSameDraft = (a: QualificationDraft, b: QualificationDraft | undefined): boolean =>
  b !== undefined &&
  a.draftId === b.draftId &&
  a.processId === b.processId &&
  a.certificateNo === b.certificateNo &&
  a.validFrom === b.validFrom &&
  a.validTo === b.validTo &&
  a.certifiedBy === b.certifiedBy;

/** 「고친 것이 있는가」의 판정 근거. 순서도 자료의 일부는 아니지만 목록 비교라 위치로 맞춘다. */
export const isSameQualificationDrafts = (
  a: readonly QualificationDraft[],
  b: readonly QualificationDraft[],
): boolean => a.length === b.length && a.every((draft, index) => isSameDraft(draft, b[index]));
