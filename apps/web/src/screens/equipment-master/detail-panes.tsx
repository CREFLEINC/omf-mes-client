import { Button, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { UsageChip } from '../../patterns/usage-chip';
import type { Equipment, EquipmentGroup, EquipmentInspectionItem } from './types';

const t = messages.equipmentMaster;
const EMPTY = messages.common.reference.empty;

/** 값이 없는 칸은 비우지 않고 「—」로 — 자료가 없는 것인지 화면이 빠뜨린 것인지 구분되게. */
const orEmpty = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? EMPTY : value;

/**
 * 고르기 전 상세 — 품목 탭 「품목을 선택하세요」와 같은 모양(둥근 바탕 아이콘 · 제목 · 설명, 사용자 지시 2026-12-11
 * 「품목 탭처럼」).
 */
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

/** 상세 머리 오른쪽 끝 [수정] — 고치는 것은 창이 맡는다(등록 창과 같은 칸). */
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

/**
 * 생산라인 상세 머리 — 이름표 | 값 격자 표(품목 탭 사실 칸과 같은 모양). 고치는 칸은 아래 「생산라인 정보」 탭에 있다.
 */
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

/** 설비 상세 머리 — [수정] + 격자 표. 사용 중지 · 폐기 처리는 수정 창 안에 그대로 둔다. */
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
  /** 부여된 곳 수 — 상세 응답이 준다. */
  assignmentCount: number;
  onEdit: () => void;
}

const limitText = (value: number | null | undefined): string =>
  value === null || value === undefined ? EMPTY : String(value);

/** 점검 항목 상세 — [수정] + 격자 표. */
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
