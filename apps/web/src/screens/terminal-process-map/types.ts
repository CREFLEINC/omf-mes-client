import type { components, TerminalRegistrationStatusCode } from '@omf-mes/api-client';

import { ALL_CLOSED, FLAG_KEYS, OPEN_BY_DEFAULT, type FlagKey } from './flags';
import { formatPlantDateTime } from '../../patterns/plant-time';

type TerminalProcessForward = components['schemas']['TerminalProcess'];
type TerminalWarehouseForward = Pick<
  components['schemas']['Terminal'],
  'warehouseId' | 'warehouseName'
>;

/**
 * W-CO-06 이 다루는 모양들.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

type Terminal = components['schemas']['Terminal'];
type TerminalProcess = components['schemas']['TerminalProcess'];
type TerminalRegistrationToken = components['schemas']['TerminalRegistrationToken'];

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface TerminalView {
  terminalId: number;
  terminalCode: string;
  plantId: number;
  terminalTypeCode: string;
  statusCode: string;
  /** P-7: 발급/가동 상태와 별도인 기기의 서버 등록 확인 상태. */
  registrationStatusCode: TerminalRegistrationStatusCode | null;
  registrationConfirmedAt: string | null;
  isActive: boolean;
  /** 어디서든 사용 가능한 단말(omf-all-around#402) — 공정을 고르지 않고 모든 공정에서 쓴다. */
  isAnyProcess: boolean;
  equipmentId: number | null;
  /** 설비 코드·이름은 짝이다 — 헤더가 「코드 · 이름」으로 그리므로 함께 내려온다. */
  equipmentLabel: string | null;
  /** 피처 002 — 단말 창고. 없으면 공장 전체 기준이다(FR-016). */
  warehouseId: number | null;
  warehouseName: string | null;
  /**
   * 재발급 세대. 계약이 「재발급마다 서버가 +1 하고 이전 토큰을 거부한다」로 둔다 —
   * 화면은 읽지도 보내지도 않지만, 재발급 경고 문구가 이 사실 위에 서 있다.
   */
  tokenVersion: number | null;
}

/** 기기 등록을 확인하기 전에는 서버의 운영 상태를 가동 중인 것으로 표시하지 않는다. */
export const statusTextOf = (
  terminal: Pick<TerminalView, 'statusCode' | 'registrationStatusCode'>,
  labels: { unregistered: string; unknown: string },
): string => {
  if (terminal.registrationStatusCode === 'REGISTERED') return terminal.statusCode;
  if (terminal.registrationStatusCode === 'UNREGISTERED') return labels.unregistered;
  return labels.unknown;
};

export interface ProcessRowView extends Record<FlagKey, boolean> {
  processId: number;
  processName: string;
}

export interface TerminalListResult {
  items: TerminalView[];
  page: PageMeta;
}

export interface TokenView {
  token: string;
  issuedAt: string;
  expiresAt: string | null;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

const equipmentLabelOf = (source: Terminal): string | null => {
  const code = nullable(source.equipmentCode);
  const name = nullable(source.equipmentName);

  if (code === null && name === null) return null;
  if (code === null) return name;
  if (name === null) return code;

  return `${code} · ${name}`;
};

type TerminalWithRegistration = Terminal &
  TerminalWarehouseForward &
  Partial<{
    registrationStatusCode: TerminalRegistrationStatusCode;
    registrationConfirmedAt: string | null;
  }>;

export const toTerminalView = (source: TerminalWithRegistration): TerminalView => ({
  terminalId: source.terminalId,
  terminalCode: source.terminalCode,
  plantId: source.plantId,
  terminalTypeCode: source.terminalTypeCode,
  statusCode: source.statusCode,
  registrationStatusCode:
    source.registrationStatusCode === 'UNREGISTERED' ||
    source.registrationStatusCode === 'REGISTERED'
      ? source.registrationStatusCode
      : null,
  registrationConfirmedAt: nullable(source.registrationConfirmedAt),
  isActive: source.isActive,
  isAnyProcess: source.isAnyProcess ?? false,
  equipmentId: nullable(source.equipmentId),
  equipmentLabel: equipmentLabelOf(source),
  warehouseId: nullable(source.warehouseId),
  warehouseName: nullable(source.warehouseName),
  tokenVersion: nullable(source.tokenVersion),
});

/**
 * 응답에 없는 플래그는 **닫힘**으로 읽는다 — 없는 것을 열린 것으로 읽지 않는다. 기본이 열림인
 * 플래그만 서버와 같이 열림으로 읽는다.
 */
export const toProcessRowView = (source: TerminalProcess): ProcessRowView => {
  const row = {
    processId: source.processId,
    processName: source.processName ?? String(source.processId),
    ...ALL_CLOSED,
  };

  for (const key of FLAG_KEYS) row[key] = source[key] ?? OPEN_BY_DEFAULT.includes(key);

  return row;
};

export const toTokenView = (source: TerminalRegistrationToken): TokenView => ({
  token: source.token,
  issuedAt: source.issuedAt,
  expiresAt: nullable(source.expiresAt),
});

/** 서버가 준 시각을 공장 시각(`patterns/plant-time`)으로 보인다. 알아볼 수 없으면 원문 그대로 낸다. */
export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
