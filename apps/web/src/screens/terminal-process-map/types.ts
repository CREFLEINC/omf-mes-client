import type {
  ManagedWarehouse,
  TerminalRegistrationStatusCode,
  TerminalWithWarehouses,
  components,
} from '@omf-mes/api-client';

import { ALL_CLOSED, FLAG_KEYS, OPEN_BY_DEFAULT, type FlagKey } from './flags';
import { formatPlantDateTime } from '../../patterns/plant-time';

type TerminalProcessForward = components['schemas']['TerminalProcess'];
type TerminalWarehouseForward = Pick<
  components['schemas']['Terminal'],
  'warehouseId' | 'warehouseName'
>;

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
  registrationStatusCode: TerminalRegistrationStatusCode | null;
  registrationConfirmedAt: string | null;
  isActive: boolean;
  isAnyProcess: boolean;
  equipmentId: number | null;
  equipmentLabel: string | null;
  warehouseId: number | null;
  warehouseName: string | null;
  warehouses: readonly ManagedWarehouse[] | null;
  tokenVersion: number | null;
}

export const showsOperatingStatus = (terminal: Pick<TerminalView, 'registrationStatusCode'>) =>
  terminal.registrationStatusCode === 'REGISTERED' ||
  terminal.registrationStatusCode === 'NOT_APPLICABLE';

export const statusTextOf = (
  terminal: Pick<TerminalView, 'statusCode' | 'registrationStatusCode'>,
  labels: { unregistered: string; unknown: string },
): string => {
  if (showsOperatingStatus(terminal)) return terminal.statusCode;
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

const REGISTRATION_STATUS_CODES: readonly TerminalRegistrationStatusCode[] = [
  'UNREGISTERED',
  'REGISTERED',
  'NOT_APPLICABLE',
];

const registrationStatusOf = (value: string | undefined): TerminalRegistrationStatusCode | null =>
  REGISTRATION_STATUS_CODES.find((code) => code === value) ?? null;

type TerminalWithRegistration = Terminal &
  TerminalWarehouseForward &
  Pick<TerminalWithWarehouses, 'warehouses'> &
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
  registrationStatusCode: registrationStatusOf(source.registrationStatusCode),
  registrationConfirmedAt: nullable(source.registrationConfirmedAt),
  isActive: source.isActive,
  isAnyProcess: source.isAnyProcess ?? false,
  equipmentId: nullable(source.equipmentId),
  equipmentLabel: equipmentLabelOf(source),
  warehouseId: nullable(source.warehouseId),
  warehouseName: nullable(source.warehouseName),
  warehouses: nullable(source.warehouses),
  tokenVersion: nullable(source.tokenVersion),
});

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

export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
