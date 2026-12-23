import { messages, named } from '@omf-mes/i18n';

import type { EquipmentChoice } from './queries';
import { isOutsideShift, shiftOf, type Shift } from './shift';
import { ShiftChip } from './shift-chip';
import { WorkOrderInfo } from './work-order-info';
import { itemNameText } from './row-view';
import type { WorkOrder } from './types';
import { statusKeyOf, type WorkOrderStatusKey } from './work-order-status';
import { isEmergency, isRework } from './work-order-type';

import { PopItemName } from '../../patterns/pop-lot-no';
import { ListOrderButton, type ListOrder } from '../../patterns/pop-list-order';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuButton,
  PuChip,
  PuCount,
  PuEmpty,
  PuNote,
  PuScrollList,
  PuSection,
  PuSeg,
  type PuChipTone,
} from '../../patterns/pop-uniform';

const t = messages.workStart.list;
const stale = messages.popChrome.staleEquipment;

export const STATUS_CHIP: Readonly<Record<WorkOrderStatusKey, PuChipTone>> = {
  inProgress: 'info',
  suspended: 'warn',
  released: 'idle',
};

export const WorkOrderChips = ({
  workOrder,
  isEquipmentUnassigned,
  shift,
  showShift = true,
}: {
  workOrder: WorkOrder;
  isEquipmentUnassigned: boolean;
  shift?: Shift;
  showShift?: boolean;
}) => {
  const statusKey = statusKeyOf(workOrder);

  return (
    <span className="chips">
      {isEmergency(workOrder) && <PuChip tone="bad">{t.emergencyBadge}</PuChip>}
      {isRework(workOrder) && <PuChip tone="warn">{t.reworkBadge}</PuChip>}
      {isEquipmentUnassigned && <PuChip tone="info">{t.unassignedEquipmentBadge}</PuChip>}
      {showShift && shift !== undefined && <ShiftChip shift={shift} />}
      {isOutsideShift(workOrder, shift) && <PuChip tone="warn">{t.shiftMismatchBadge}</PuChip>}
      {statusKey !== null && <PuChip tone={STATUS_CHIP[statusKey]}>{t.status[statusKey]}</PuChip>}
    </span>
  );
};

export type ListKind = 'all' | 'emergency';

export type ListScope = 'default' | 'all' | number;

const DEFAULT_VALUE = 'default';
const ALL_VALUE = 'all';
const valueOf = (scope: ListScope): string =>
  scope === 'default' ? DEFAULT_VALUE : scope === 'all' ? ALL_VALUE : `equipment-${String(scope)}`;

export interface WorkOrderListProps {
  workOrders: WorkOrder[] | undefined;
  isAsked: boolean;
  isLoading: boolean;
  isError: boolean;
  staleNotice?: string | null;
  onRestart?: () => void;
  total: number | undefined;
  onNearEnd?: () => void;
  scope: ListScope;
  equipmentName: string | null;
  equipmentText?: string | null;
  otherEquipments?: readonly EquipmentChoice[];
  isEquipmentMissing?: boolean;
  isEquipmentUnknown: boolean;
  selectedId: number | null;
  onSelect: (workOrder: WorkOrder) => void;
  onScopeChange: (scope: ListScope) => void;
  onEquipmentPickerOpen?: () => void;
  onRetry: () => void;
  uomCodeOf: (uomId: number | undefined) => string | null;
  terminalEquipmentId?: number | null;
  order?: ListOrder;
  onOrderChange?: (order: ListOrder) => void;
  kind?: ListKind;
  emergencyCount?: number;
  onKindChange?: (kind: ListKind) => void;
  shifts?: ReadonlyMap<number, Shift>;
}

export const WorkOrderList = ({
  workOrders,
  isAsked,
  isLoading,
  isError,
  staleNotice = null,
  onRestart,
  total,
  onNearEnd,
  scope,
  equipmentName,
  equipmentText = null,
  otherEquipments = [],
  isEquipmentMissing = false,
  isEquipmentUnknown,
  selectedId,
  onSelect,
  onScopeChange,
  onEquipmentPickerOpen,
  onRetry,
  uomCodeOf,
  terminalEquipmentId = null,
  order = 'oldest',
  onOrderChange,
  kind = 'all',
  emergencyCount,
  onKindChange,
  shifts,
}: WorkOrderListProps) => {
  const rows = workOrders ?? [];
  const isEmergencyView = kind === 'emergency';
  const scopeEquipment = equipmentName ?? t.scopeEquipmentUnknown;
  const other =
    typeof scope === 'number' ? otherEquipments.find((e) => e.equipmentId === scope) : undefined;
  const otherName =
    typeof scope === 'number' ? ((other?.equipmentName.trim() || other?.equipmentCode) ?? '') : '';
  const current = scope === 'default' ? scopeEquipment : scope === 'all' ? t.allOption : otherName;
  const options = [
    { value: DEFAULT_VALUE, label: t.defaultOption(equipmentText ?? scopeEquipment) },
    { value: ALL_VALUE, label: t.allOption },
    ...otherEquipments.map((equipment) => ({
      value: valueOf(equipment.equipmentId),
      label: named(equipment.equipmentName, equipment.equipmentCode),
    })),
  ];
  const hasRows = !isError && rows.length > 0;

  return (
    <PuSection label={t.title} className="ws-list" bodyClassName="ws-list-body">
      <div className="ws-list-head">
        <PuSeg<ListKind>
          label={t.kindLabel}
          value={kind}
          onChange={(next) => {
            if (next !== kind) onKindChange?.(next);
          }}
          options={[
            { value: 'all', label: t.kindAll },
            {
              value: 'emergency',
              label: (
                <>
                  {t.kindEmergency}
                  {emergencyCount !== undefined && <PuCount>{emergencyCount}</PuCount>}
                </>
              ),
            },
          ]}
        />
        {!isEmergencyView && !isEquipmentMissing && (
          <PopSelect
            aria-label={t.equipmentLabel}
            className="ws-equipment-trigger"
            options={options}
            value={valueOf(scope)}
            actionLabel={current}
            hideValue
            onClick={() => onEquipmentPickerOpen?.()}
            onChange={(value) => {
              if (value === DEFAULT_VALUE) onScopeChange('default');
              else if (value === ALL_VALUE) onScopeChange('all');
              else onScopeChange(Number(value.replace('equipment-', '')));
            }}
          />
        )}
        {!isEmergencyView && !isEquipmentMissing && scope !== 'default' && (
          <PuButton
            className="ws-equipment-reset"
            onClick={() => {
              onScopeChange('default');
            }}
          >
            {t.resetToDefault}
          </PuButton>
        )}
      </div>

      <div className="ws-list-area">
        {isEmergencyView && <PuNote>{t.emergencyScope}</PuNote>}
        {!isEmergencyView && isEquipmentUnknown && scope === 'default' && (
          <PuNote tone="warn">{t.equipmentUnknown}</PuNote>
        )}

        {isError && staleNotice !== null ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={onRestart}>
                {stale.restart}
              </PuButton>
            }
          >
            {staleNotice}
          </PuNote>
        ) : isError ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={onRetry}>
                {t.retry}
              </PuButton>
            }
          >
            {t.loadError}
          </PuNote>
        ) : rows.length === 0 ? (
          isLoading ? (
            <PuEmpty icon="list" title={t.loading} />
          ) : isAsked ? (
            isEmergencyView ? (
              <PuEmpty icon="list" title={t.emergencyEmpty} hint={t.emergencyEmptyHint} />
            ) : scope === 'all' || (scope === 'default' && isEquipmentMissing) ? (
              <PuEmpty icon="list" title={t.emptyAll} />
            ) : scope === 'default' ? (
              <PuEmpty icon="list" title={t.empty(scopeEquipment)} hint={t.emptyHint} />
            ) : (
              <PuEmpty icon="list" title={t.emptyOther(otherName)} />
            )
          ) : null
        ) : null}

        {hasRows && (
          <PuScrollList
            label={t.caption}
            className="ws-list-rows"
            total={total}
            onNearEnd={onNearEnd}
            revealKey={selectedId}
            aside={
              <ListOrderButton
                value={order}
                onChange={(next) => {
                  onOrderChange?.(next);
                }}
              />
            }
          >
            <div className="pu-list" role="list" aria-label={t.caption}>
              {rows.map((row) => {
                const isSelected = selectedId === row.workOrderId;

                return (
                  <div
                    key={String(row.workOrderId)}
                    role="listitem"
                    className="ws-list-cell"
                    data-scroll-row={row.workOrderId}
                  >
                    <button
                      type="button"
                      className={isSelected ? 'pu-item ws-item is-selected' : 'pu-item ws-item'}
                      aria-label={t.select(row.workOrderNo)}
                      aria-pressed={isSelected}
                      onClick={() => {
                        onSelect(row);
                      }}
                    >
                      <span className="pu-item-top">
                        <PopItemName as="span" className="ws-item-name" text={itemNameText(row)} />
                        <WorkOrderChips
                          workOrder={row}
                          isEquipmentUnassigned={row.plannedEquipmentId == null}
                          shift={shiftOf(row, shifts)}
                          showShift={false}
                        />
                      </span>
                      <WorkOrderInfo
                        workOrder={row}
                        uomCodeOf={uomCodeOf}
                        terminalEquipmentId={terminalEquipmentId}
                        shift={shiftOf(row, shifts)}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </PuScrollList>
        )}
      </div>
    </PuSection>
  );
};
