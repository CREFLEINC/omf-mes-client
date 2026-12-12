import type { components } from '@omf-mes/api-client';

import { formatDateRange, formatTimeOfDay } from '../../patterns/date-display';

type ResourceRecommendationSource = components['schemas']['ResourceRecommendationSource'];
type ResourceRecommendations = components['schemas']['ResourceRecommendations'];

const CHIP_LIMIT = 3;

export type RecommendationChipSource = ResourceRecommendationSource;

export interface ResourceRecommendationChip {
  value: string;
  code: string;
  label: string;
  source: RecommendationChipSource | null;
  productionLineId: string | null;
  warning: 'busy' | 'workerBusy' | 'outOfService' | null;
}

export type ResourceRecommendationChips = Record<
  'plannedEquipmentId' | 'plannedMoldId' | 'plannedShiftId' | 'responsibleWorkerId',
  ResourceRecommendationChip[]
>;

export interface RecommendationChipOptions {
  slotChanged?: boolean;
}

const workerChipText = (
  workers: readonly { workerNo: string; workerName: string }[],
  worker: { workerNo: string; workerName: string },
): string =>
  workers.filter((item) => item.workerName === worker.workerName).length > 1
    ? `${worker.workerName} (${worker.workerNo})`
    : worker.workerName;

export const toRecommendationChips = (
  data: ResourceRecommendations | undefined,
  { slotChanged = false }: RecommendationChipOptions = {},
): ResourceRecommendationChips => ({
  plannedEquipmentId: (data?.equipments ?? []).slice(0, CHIP_LIMIT).map((item) => ({
    value: String(item.equipmentId),
    code: item.equipmentCode,
    label: `${item.equipmentName} (${item.equipmentCode})`,
    source: item.source,
    productionLineId: item.productionLineId === null ? null : String(item.productionLineId),
    warning: !item.inService ? 'outOfService' : item.busy ? 'busy' : null,
  })),
  plannedMoldId: (data?.molds ?? []).slice(0, CHIP_LIMIT).map((item) => ({
    value: String(item.moldId),
    code: item.moldCode,
    label: `${item.moldName} (${item.moldCode})`,
    source: item.source,
    productionLineId: null,
    warning: item.inService ? null : 'outOfService',
  })),
  plannedShiftId: (data?.shifts ?? []).map((item) => ({
    value: String(item.shiftId),
    code: item.shiftName,
    label: `${item.shiftName} (${item.shiftCode}) ${formatDateRange(formatTimeOfDay(item.startTime), formatTimeOfDay(item.endTime))}`,
    source: null,
    productionLineId: null,
    warning: item.busy && !slotChanged ? 'busy' : null,
  })),
  responsibleWorkerId: (data?.workers ?? []).map((item, _index, workers) => ({
    value: String(item.workerId),
    code: workerChipText(workers, item),
    label: `${item.workerName} (${item.workerNo})`,
    source: 'RECENT',
    productionLineId: null,
    warning: item.busy && !slotChanged ? 'workerBusy' : null,
  })),
});
