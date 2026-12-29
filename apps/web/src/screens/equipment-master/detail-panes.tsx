import type { ItemProductionLine } from '@omf-mes/api-client';
import { Button, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { UsageChip } from '../../patterns/usage-chip';
import { hasTonnage } from './code-options';
import { flagText, lineNameOf } from './item-line-text';
import type { Equipment, EquipmentGroup, EquipmentInspectionItem } from './types';

const t = messages.equipmentMaster;
const EMPTY = messages.common.reference.empty;

const orEmpty = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? EMPTY : value;

const limitText = (value: number | null | undefined): string =>
  value === null || value === undefined ? EMPTY : String(value);

export const DetailNotSelected = ({ title }: { title: string }) => (
  <EmptyState
    size="sm"
    icon={
      <span className="inspection-standard-empty-icon">
        <Icon name="assignment" size={20} />
      </span>
    }
    title={title}
    description={t.empty.notSelectedDescription}
  />
);

const DetailActions = ({ onEdit }: { onEdit: () => void }) => (
  <div className="equipment-master-detail-actions">
    <Button
      variant="outlined"
      size="sm"
      leadingIcon={<Icon name="edit" size={16} aria-hidden />}
      onClick={onEdit}
    >
      {t.detail.edit}
    </Button>
  </div>
);

export interface LineFactsProps {
  group: EquipmentGroup;
  plantName: string;
  parentName: string | null;
  memberCount: number;
}

export const LineFacts = ({ group, plantName, parentName, memberCount }: LineFactsProps) => {
  const cells: DetailHeadCell[] = [
    { key: 'code', label: t.fields.groupCode, value: group.groupCode, code: true },
    { key: 'name', label: t.fields.groupName, value: group.groupName, size: 'wide' },
    {
      key: 'type',
      label: t.fields.groupType,
      value: t.groupTypes[group.groupTypeCode as keyof typeof t.groupTypes] ?? group.groupTypeCode,
    },
    { key: 'plant', label: t.fields.plant, value: orEmpty(plantName) },
    { key: 'parent', label: t.fields.parentGroup, value: parentName ?? t.values.noParent },
    { key: 'members', label: t.fields.memberCount, value: t.values.memberCount(memberCount) },
    { key: 'active', label: t.fields.isActive, value: <UsageChip isActive={group.isActive} /> },
  ];

  return <DetailHead label={t.panes.groupFacts} cells={cells} />;
};

export interface EquipmentDetailHeadProps {
  equipment: Equipment;
  typeLabel: string;
  lineLabel: string;
  processLabel: string;
  statusLabel: string;
  onEdit: () => void;
}

export const EquipmentDetailHead = ({
  equipment,
  typeLabel,
  lineLabel,
  processLabel,
  statusLabel,
  onEdit,
}: EquipmentDetailHeadProps) => {
  const cells: DetailHeadCell[] = [
    { key: 'code', label: t.fields.equipmentCode, value: equipment.equipmentCode, code: true },
    { key: 'name', label: t.fields.equipmentName, value: equipment.equipmentName, size: 'wide' },
    { key: 'nameVi', label: t.fields.nameVi, value: orEmpty(equipment.nameVi) },
    { key: 'type', label: t.fields.equipmentType, value: typeLabel },
    { key: 'line', label: t.fields.line, value: lineLabel },
    { key: 'process', label: t.fields.process, value: processLabel },
    { key: 'modelName', label: t.fields.modelName, value: orEmpty(equipment.modelName) },
    ...(hasTonnage(equipment.equipmentTypeCode)
      ? [{ key: 'tonnage', label: t.fields.tonnage, value: limitText(equipment.tonnage) }]
      : []),
    { key: 'status', label: t.fields.status, value: statusLabel },
    { key: 'active', label: t.fields.isActive, value: <UsageChip isActive={equipment.isActive} /> },
  ];

  return (
    <div className="equipment-master-detail">
      <DetailActions onEdit={onEdit} />
      <DetailHead label={t.panes.equipmentFacts} cells={cells} />
    </div>
  );
};

export interface InspectionItemDetailHeadProps {
  item: EquipmentInspectionItem;
  plantName: string;
  typeLabel: string;
  methodLabel: string;
  uomLabel: string;
  assignmentCount: number;
  onEdit: () => void;
}

export const InspectionItemDetailHead = ({
  item,
  plantName,
  typeLabel,
  methodLabel,
  uomLabel,
  assignmentCount,
  onEdit,
}: InspectionItemDetailHeadProps) => {
  const f = t.inspectionItem.fields;
  const cells: DetailHeadCell[] = [
    { key: 'code', label: f.itemCode, value: item.itemCode, code: true },
    { key: 'name', label: f.itemName, value: item.itemName, size: 'wide' },
    { key: 'type', label: f.inspectionType, value: typeLabel },
    { key: 'method', label: f.judgmentMethod, value: methodLabel },
    { key: 'uom', label: f.uom, value: uomLabel },
    { key: 'lower', label: f.lowerLimit, value: limitText(item.lowerLimit) },
    { key: 'upper', label: f.upperLimit, value: limitText(item.upperLimit) },
    {
      key: 'required',
      label: f.requiredFlag,
      value: item.requiredFlag
        ? t.inspectionItem.values.requiredYes
        : t.inspectionItem.values.requiredNo,
    },
    { key: 'point', label: f.inspectionPoint, value: orEmpty(item.inspectionPoint) },
    { key: 'sequence', label: f.sequenceNo, value: String(item.sequenceNo) },
    { key: 'plant', label: f.plant, value: orEmpty(plantName) },
    {
      key: 'assigned',
      label: f.assignmentCount,
      value: t.inspectionItem.values.assignmentCount(assignmentCount),
    },
    { key: 'active', label: f.isActive, value: <UsageChip isActive={item.isActive} /> },
  ];

  return (
    <div className="equipment-master-detail">
      <DetailActions onEdit={onEdit} />
      <DetailHead label={t.inspectionItem.factsLabel} cells={cells} />
    </div>
  );
};

export interface ItemLineDetailHeadProps {
  row: ItemProductionLine;
  onEdit: () => void;
}

export const ItemLineDetailHead = ({ row, onEdit }: ItemLineDetailHeadProps) => {
  const f = t.itemLines.fields;
  const cells: DetailHeadCell[] = [
    { key: 'itemCode', label: f.itemCode, value: row.itemCode, code: true },
    { key: 'itemName', label: f.itemName, value: row.itemName, size: 'wide' },
    itemSpecCell({ itemId: row.itemId }),
    { key: 'lineCode', label: f.lineCode, value: row.lineCode, code: true },
    {
      key: 'lineName',
      label: f.lineName,
      value: lineNameOf(row),
      size: 'wide',
    },
    { key: 'isDefault', label: f.isDefault, value: flagText(row.isDefault) },
    { key: 'priorityNo', label: f.priorityNo, value: String(row.priorityNo) },
    { key: 'active', label: f.isActive, value: <UsageChip isActive={row.isActive} /> },
    { key: 'remarks', label: f.remarks, value: orEmpty(row.remarks), size: 'row' },
  ];

  return (
    <div className="equipment-master-detail">
      <DetailActions onEdit={onEdit} />
      <DetailHead label={t.itemLines.factsLabel} cells={cells} />
    </div>
  );
};
