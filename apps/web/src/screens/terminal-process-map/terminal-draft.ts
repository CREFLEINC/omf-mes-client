import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { TerminalView } from './types';

type TerminalCreateForward = components['schemas']['TerminalCreate'];
type TerminalUpdateForward = components['schemas']['TerminalUpdate'];

/**
 * 단말 등록·수정 폼의 편집 상태.
 *
 * ⛔ **단말 코드는 등록한 뒤에 바꾸지 않는다** — 키다. 수정 본문에 아예 실리지 않으므로
 * 화면도 그 칸을 잠근다. 잠그기만 하고 보내지 않는 것이 아니라, **보낼 자리가 없다.**
 *
 * 새 단말의 운영 상태는 화면에서 묻지 않는다. 생성 계약은 필수 `statusCode`를 요구하므로
 * 서버가 허용하는 RUNNING으로 시작하고, 이후 수정에서만 운영 상태를 바꾼다.
 *
 * **순수 함수만 둔다.** 「지금」을 읽지 않는다.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

const t = messages.terminalProcessMap;
const NEW_TERMINAL_STATUS = 'RUNNING';

type TerminalCreate = TerminalCreateForward;
type TerminalUpdate = TerminalUpdateForward;

export interface TerminalDraft {
  terminalCode: string;
  plant: string;
  terminalTypeCode: string;
  statusCode: string;
  /** 빈 문자열이 「설비에 붙이지 않음」이다 — 0을 쓰지 않는다. */
  equipment: string;
  /** 빈 문자열이 「공장 전체」다(피처 002). 공장을 바꾸면 비운다 — 다른 공장 창고는 서버가 막는다. */
  warehouse: string;
  /** 고른 설비 · 창고의 표시 이름(찾기 창에서 고른 줄) — 저장하지 않는다. */
  equipmentLabel: string;
  warehouseLabel: string;
}

export const EMPTY_TERMINAL: TerminalDraft = {
  terminalCode: '',
  plant: '',
  terminalTypeCode: '',
  statusCode: '',
  equipment: '',
  warehouse: '',
  equipmentLabel: '',
  warehouseLabel: '',
};

export const toTerminalDraft = (view: TerminalView): TerminalDraft => ({
  terminalCode: view.terminalCode,
  plant: String(view.plantId),
  terminalTypeCode: view.terminalTypeCode,
  statusCode: view.statusCode,
  equipment: view.equipmentId === null ? '' : String(view.equipmentId),
  warehouse: view.warehouseId === null ? '' : String(view.warehouseId),
  equipmentLabel: view.equipmentLabel ?? '',
  warehouseLabel: view.warehouseName ?? '',
});

/** 공정 기능 · 설치 설비를 쓰는 단말 유형 — 작업장 단말. */
export const POP_TYPE = 'POP';

/**
 * 창고를 고른 POP 은 설비를 고르지 않는다 — 창고에서 쓰는 POP 이다(사용자 지시 2026-12-09).
 * 설비 칸이 잠기고, 저장할 때도 설비를 떼어 보낸다.
 */
export const equipmentLockedByWarehouse = (draft: TerminalDraft): boolean =>
  draft.terminalTypeCode === POP_TYPE && draft.warehouse !== '';

/**
 * 설비를 고른 POP 은 사용 공정이 하나는 있어야 한다 — POP 작업지시 목록은 단말의 사용 공정 안에서만 찾아,
 * 없으면 늘 비어 보인다(omf-all-around#490). 「어디서든 사용 가능한 단말」은 모든 공정을 쓰니 필수가 아니다(사용자 지시 2026-12-11).
 * 창고를 고른 POP 은 설비가 떼어지니 뺀다. 없으면 [등록] · [저장]을 막는다.
 */
export const equipmentNeedsProcess = (draft: TerminalDraft): boolean =>
  draft.terminalTypeCode === POP_TYPE &&
  draft.equipment !== '' &&
  !equipmentLockedByWarehouse(draft);

/** 공정이 필요한데 고른 공정이 없다 — 어디서든 사용 가능한 단말이면 필요 없다. */
export const processRequired = (
  draft: TerminalDraft,
  anyProcess: boolean,
  processCount: number,
): boolean => equipmentNeedsProcess(draft) && !anyProcess && processCount === 0;

/**
 * 단말 추가에서 유형을 고르면 채울 단말 코드 — `접두어-일련번호`(예: POP-003), 쓰이지 않은 다음 번호
 * (사용자 지시 2026-11-20 · #333). 고칠 수 있고, 겹치면 서버가 막는다.
 *
 * 접두어는 유형 코드 그대로이되, 현장이 부르는 이름이 다른 유형은 그 이름을 쓴다 —
 * 손에 드는 기기(MOBILE)는 「PDA」(사용자 지시 2026-11-24). 유형 코드 자체는 서버 공통코드라 바꾸지 않는다.
 */
const CODE_PREFIXES: Readonly<Record<string, string>> = { MOBILE: 'PDA' };

/**
 * 창고를 고른 POP 은 `POP-창고코드`, 번호는 두 자리(`POP-창고코드-01` · 사용자 지시 2026-12-09).
 * 창고를 고른 PDA 도 `PDA-창고코드`, 번호는 두 자리(`PDA-창고코드-01` · 사용자 지시 2026-12-10).
 * 같은 창고에 여럿이면 마지막 번호에 1을 더한다(nextTerminalCode).
 */
export interface CodeRule {
  prefix: string;
  digits: number;
}

/** 창고 코드를 코드에 넣는 유형 — POP · PDA(MOBILE) */
export const codeUsesWarehouse = (typeCode: string): boolean =>
  typeCode === POP_TYPE || typeCode === 'MOBILE';

export const terminalCodeRule = (typeCode: string, warehouseCode = ''): CodeRule => {
  const base = CODE_PREFIXES[typeCode] ?? typeCode;
  if (!codeUsesWarehouse(typeCode) || warehouseCode === '') return { prefix: base, digits: 3 };
  return { prefix: `${base}-${warehouseCode}`, digits: 2 };
};

export const terminalCodePrefix = (typeCode: string): string => terminalCodeRule(typeCode).prefix;

export const nextTerminalCode = (
  typeCode: string,
  codes: readonly string[],
  digits = 3,
): string => {
  const pattern = new RegExp(`^${typeCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`);
  const numbers = codes
    .map((code) => pattern.exec(code)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number);
  const next = numbers.length === 0 ? 1 : Math.max(...numbers) + 1;

  return `${typeCode}-${String(next).padStart(digits, '0')}`;
};

export type TerminalErrors = Partial<Record<keyof TerminalDraft, string>>;

/**
 * @param isNew 등록인가. 코드는 등록할 때만 받으므로 검사도 그때만 한다.
 */
export const validateTerminal = (draft: TerminalDraft, isNew: boolean): TerminalErrors => {
  const errors: TerminalErrors = {};

  if (isNew && draft.terminalCode.trim() === '') errors.terminalCode = t.terminal.requiredCode;
  if (draft.plant === '') errors.plant = t.terminal.requiredPlant;
  if (draft.terminalTypeCode.trim() === '') errors.terminalTypeCode = t.terminal.requiredType;
  if (!isNew && draft.statusCode.trim() === '') errors.statusCode = t.terminal.requiredStatus;

  return errors;
};

export const hasTerminalErrors = (errors: TerminalErrors): boolean =>
  Object.keys(errors).length > 0;

/**
 * ⭐ **설비를 비우면 `null` 을 보낸다.** 칸을 아예 빼면 「고치지 않겠다」로 읽혀, 붙어 있던
 * 설비를 떼는 뜻을 전할 길이 없다 — 계약이 이 칸을 널 허용으로 둔 이유가 그것이다.
 */
const equipmentField = (draft: TerminalDraft): { equipmentId: number | null } => ({
  equipmentId:
    draft.equipment === '' || equipmentLockedByWarehouse(draft) ? null : Number(draft.equipment),
});

export const toCreateBody = (draft: TerminalDraft): TerminalCreate => ({
  terminalCode: draft.terminalCode.trim(),
  plantId: Number(draft.plant),
  terminalTypeCode: draft.terminalTypeCode.trim(),
  statusCode: NEW_TERMINAL_STATUS,
  ...equipmentField(draft),
  /* 새 단말은 비우면 칸을 싣지 않는다 — 생략과 null 이 같은 「공장 전체」다. */
  ...(draft.warehouse === '' ? {} : { warehouseId: Number(draft.warehouse) }),
});

/** ⛔ 단말 코드를 싣지 않는다 — 계약이 받지 않는다. */
export const toUpdateBody = (draft: TerminalDraft): TerminalUpdate => ({
  plantId: Number(draft.plant),
  terminalTypeCode: draft.terminalTypeCode.trim(),
  statusCode: draft.statusCode.trim(),
  ...equipmentField(draft),
  /* ⭐ 수정은 비우면 null 을 싣는다 — 빼면 「고치지 않음」으로 읽혀 지정한 창고를 뗄 수 없다. */
  warehouseId: draft.warehouse === '' ? null : Number(draft.warehouse),
});
