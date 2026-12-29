import { messages } from '@omf-mes/i18n';

import type { components } from '@omf-mes/api-client';

import type { WorkOrderLocationLookup } from '../work-order/resource-queries';
import { locationMarkerLabel, type LocationLabelSource } from '../../patterns/location-label';
import {
  lookupDisplayLabel,
  type LookupSource,
  selectableLookupOptions,
} from '../../patterns/lookup-display';
import type { EquipmentFilters, GroupFilters, LookupEntry } from './types';
import { localName } from '../../patterns/master-name';

export type CodeValue = components['schemas']['CodeValue'];

export const CODE_GROUPS = {
  equipmentStatus: 'EQUIPMENT_STATUS',
  cycleType: 'CYCLE_TYPE',
  equipmentType: 'EQUIPMENT_TYPE',
  equipmentInspectionType: 'EQUIPMENT_INSPECTION_TYPE',
  inspectionJudgmentMethod: 'EQUIPMENT_INSPECTION_JUDGMENT_METHOD',
} as const;

export const DISPOSED_STATUS_CODE = 'DISPOSED';

export const IN_SERVICE_STATUS_CODE = 'IN_SERVICE';

const INJECTION_MACHINE_TYPE_CODE = 'INJECTION_MOLDING';

export const hasTonnage = (equipmentTypeCode: string): boolean =>
  equipmentTypeCode === INJECTION_MACHINE_TYPE_CODE;

export const toCodeLabels = (values: readonly CodeValue[]): CodeOption[] =>
  values.map((value) => ({
    value: value.code,
    label: value.codeName.trim() === '' ? value.code : localName(value.codeName, value.nameVi),
  }));

export interface CodeOption {
  value: string;
  label: string;
}

export const defaultGroupFilters: GroupFilters = {
  q: '',
  plantId: '',
  includeInactive: false,
};

export const defaultEquipmentFilters: EquipmentFilters = {
  q: '',
  equipmentTypeCode: '',
  productionLineId: '',
  calibrationRequired: false,
  includeInactive: false,
  includeDisposed: false,
};

export const codeNote = (options: readonly CodeOption[]): string | undefined =>
  options.length === 0 ? messages.pendingCode.note : undefined;

export const GROUP_TYPE_OPTIONS: CodeOption[] = [
  { value: 'LINE', label: messages.equipmentMaster.groupTypes.LINE },
  { value: 'WORK_AREA', label: messages.equipmentMaster.groupTypes.WORK_AREA },
];

export const statusLabel = (code: string, options: readonly CodeOption[]): string =>
  options.find((option) => option.value === code)?.label ?? code;

export const cycleTypeLabel = (code: string, options: readonly CodeOption[]): string =>
  options.find((option) => option.value === code)?.label ?? code;

export const groupTypeLabel = (code: string): string =>
  GROUP_TYPE_OPTIONS.find((option) => option.value === code)?.label ?? code;

export const ensureOption = (options: CodeOption[], value: string): CodeOption[] =>
  value === '' || options.some((option) => option.value === value)
    ? options
    : [...options, { value, label: value }];

export const selectableOptions = (
  source: LookupSource<LookupEntry>,
  selected: string,
  include?: (entry: LookupEntry) => boolean,
): CodeOption[] => selectableLookupOptions(source, selected, include);

export const lookupLabel = (source: LookupSource<LookupEntry>, value: string): string =>
  lookupDisplayLabel(source, value);

export const groupDeactivateImpact = (memberEquipmentCount: number): string =>
  memberEquipmentCount === 0
    ? messages.equipmentMaster.deactivate.membersNone
    : messages.equipmentMaster.deactivate.members(memberEquipmentCount);

export const lineLocationLabel = (
  location: LocationLabelSource & { warehouseCode: string | null; warehouseName: string | null },
): string => {
  const warehouse = location.warehouseName?.trim() || location.warehouseCode?.trim() || '';
  return `[${warehouse}] ${locationMarkerLabel(location)}`;
};

export const lineLocationOptions = (
  lookup: WorkOrderLocationLookup,
  warehouseTypeCode: string,
  selected: string,
): CodeOption[] =>
  selectableOptions(
    {
      entries: lookup.items
        .filter((item) => item.warehouseTypeCode === warehouseTypeCode)
        .map((item) => ({
          value: String(item.locationId),
          label: lineLocationLabel(item),
          isActive: item.isActive,
        })),
      isError: lookup.isError,
      isLoading: lookup.isPending,
    },
    selected,
  );
