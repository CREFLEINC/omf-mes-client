import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { StatusWords } from '../../patterns/status-words';

const t = messages.maintenanceOrder;

type MaintenanceOrder = components['schemas']['MaintenanceOrder'];
type Breakdown = components['schemas']['Breakdown'];
type Inspection = components['schemas']['Inspection'];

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

export const BREAKDOWN_TRIGGER = 'BREAKDOWN';
export const INSPECTION_NG_TRIGGER = 'INSPECTION_NG';
export const PM_DUE_TRIGGER = 'PM_DUE';

export const EQUIPMENT_TARGET = 'EQUIPMENT';

export const ISSUED_STATUS = 'ISSUED';
export const DONE_STATUS = 'DONE';
export const CANCELLED_STATUS = 'CANCELLED';

export const ORDER_STATUS_CODES: readonly string[] = [ISSUED_STATUS, DONE_STATUS, CANCELLED_STATUS];

export const ORDER_STATUS_WORDS = {
  [ISSUED_STATUS]: 'Issued',
  [DONE_STATUS]: 'Done',
  [CANCELLED_STATUS]: 'Canceled',
} as const satisfies StatusWords;

export const orderStatusLabel = (code: string): string => {
  switch (code) {
    case ISSUED_STATUS:
      return t.status.issued;
    case DONE_STATUS:
      return t.status.done;
    case CANCELLED_STATUS:
      return t.status.cancelled;
    default:
      return code;
  }
};

export interface TriggerDraft {
  key: string;
  triggerTypeCode: string;
  sourceId: number | null;
  equipmentId: number;
  equipmentCode: string | null;
  label: string;
}

export interface BreakdownCandidateView {
  breakdownId: number;
  breakdownNo: string | null;
  equipmentId: number;
  equipmentCode: string | null;
  symptom: string;
  reportedAt: string;
}

export interface InspectionCandidateView {
  inspectionId: number;
  inspectionNo: string | null;
  equipmentId: number;
  equipmentCode: string | null;
  inspectionTypeCode: string;
  inspectedAt: string;
  inspectorWorkerNo: string;
}

export interface OrderView {
  maintenanceOrderId: number;
  maintenanceOrderNo: string | null;
  targetTypeCode: string;
  targetId: number;
  targetCode: string | null;
  maintenanceTypeCode: string;
  plannedDate: string;
  assigneeUserId: number | null;
  statusCode: string;
  itemCount: number;
  triggerCount: number;
}

export interface OrderListResult {
  items: OrderView[];
  page: PageMeta;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toBreakdownCandidate = (source: Breakdown): BreakdownCandidateView => ({
  breakdownId: source.breakdownId,
  breakdownNo: nullable(source.breakdownNo),
  equipmentId: source.equipmentId,
  equipmentCode: nullable(source.equipmentCode),
  symptom: source.symptom,
  reportedAt: source.reportedAt,
});

export const toInspectionCandidate = (source: Inspection): InspectionCandidateView => ({
  inspectionId: source.inspectionId,
  inspectionNo: nullable(source.inspectionNo),
  equipmentId: source.equipmentId,
  equipmentCode: nullable(source.equipmentCode),
  inspectionTypeCode: source.inspectionTypeCode,
  inspectedAt: source.inspectedAt,
  inspectorWorkerNo: source.inspectorWorkerNo,
});

export const toOrderView = (source: MaintenanceOrder): OrderView => ({
  maintenanceOrderId: source.maintenanceOrderId,
  maintenanceOrderNo: nullable(source.maintenanceOrderNo),
  targetTypeCode: source.targetTypeCode,
  targetId: source.targetId,
  targetCode: nullable(source.targetCode),
  maintenanceTypeCode: source.maintenanceTypeCode,
  plannedDate: source.plannedDate,
  assigneeUserId: nullable(source.assigneeUserId),
  statusCode: source.statusCode,
  itemCount: source.items?.length ?? 0,
  triggerCount: source.triggers?.length ?? 0,
});

export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
