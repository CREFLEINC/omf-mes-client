import { messages, named } from '@omf-mes/i18n';
import { useId, useState, type RefObject } from 'react';

import type { EquipmentChoice } from './queries';
import { isNightShift, isOutsideShift, shiftOf, type Shift } from './shift';
import { WorkOrderInfo } from './work-order-info';
import type { WorkOrder } from './types';
import { statusKeyOf, type WorkOrderStatusKey } from './work-order-status';
import { isEmergency, isRework } from './work-order-type';

import { type PageMetaLike } from '../../patterns/pop-page-nav';
import { ListOrderFoot, type ListOrder } from '../../patterns/pop-list-order';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuButton,
  PuChip,
  PuCount,
  PuEmpty,
  PuField,
  PuNote,
  PuPager,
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
}: {
  workOrder: WorkOrder;
  isEquipmentUnassigned: boolean;
  shift?: Shift;
}) => {
  const statusKey = statusKeyOf(workOrder);

  return (
    <span className="chips">
      {isEmergency(workOrder) && <PuChip tone="bad">{t.emergencyBadge}</PuChip>}
      {isRework(workOrder) && <PuChip tone="warn">{t.reworkBadge}</PuChip>}
      {isEquipmentUnassigned && <PuChip tone="info">{t.unassignedEquipmentBadge}</PuChip>}
      {shift !== undefined && (
        <span className={isNightShift(shift) ? 'pu-chip ws-shift is-night' : 'pu-chip ws-shift'}>
          {shift.shiftName}
        </span>
      )}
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
  pageMeta: PageMetaLike | undefined;
  onPageChange: (page: number) => void;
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
  fitRef?: RefObject<HTMLDivElement | null>;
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
  pageMeta,
  onPageChange,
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
  fitRef,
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
  const labelId = useId();
  const [folded, setFolded] = useState(false);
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
  const pageTotal = pageMeta?.total ?? total ?? 0;
  const pageSize = Math.max(1, pageMeta?.size ?? 1);
  const pages = Math.max(1, Math.ceil(pageTotal / pageSize));
  const hasRows = !isError && rows.length > 0;

  return (
    <PuSection
      label={t.title}
      head={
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
      }
      className="ws-list"
      bodyClassName="ws-list-body"
      fold={{ label: t.title, folded, onChange: setFolded }}
    >
      {isEmergencyView ? (
        <PuNote>
          <span className="ws-oneline" title={t.emergencyScope}>
            {t.emergencyScope}
          </span>
        </PuNote>
      ) : !isEquipmentMissing ? (
        <PuField label={t.equipmentLabel} labelId={labelId} className="ws-equipment">
          <div className="pu-row ws-equipment-field">
            <PopSelect
              aria-labelledby={labelId}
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
            {scope !== 'default' && (
              <PuButton
                onClick={() => {
                  onScopeChange('default');
                }}
              >
                {t.resetToDefault}
              </PuButton>
            )}
          </div>
        </PuField>
      ) : (
        <span />
      )}

      <div className="ws-list-area">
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

        <div
          ref={fitRef}
          className="pu-list pu-fit ws-list-rows"
          role="list"
          aria-label={t.caption}
          style={hasRows ? undefined : { display: 'none' }}
        >
          {hasRows &&
            rows.map((row) => {
              const isSelected = selectedId === row.workOrderId;

              return (
                <div key={String(row.workOrderId)} role="listitem" className="ws-list-cell">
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
                      <span className="no">{row.workOrderNo}</span>
                      <WorkOrderChips
                        workOrder={row}
                        isEquipmentUnassigned={row.plannedEquipmentId == null}
                        shift={shiftOf(row, shifts)}
                      />
                    </span>
                    <WorkOrderInfo
                      workOrder={row}
                      uomCodeOf={uomCodeOf}
                      terminalEquipmentId={terminalEquipmentId}
                    />
                  </button>
                </div>
              );
            })}
        </div>
      </div>

      <ListOrderFoot
        order={order}
        onOrder={(next) => {
          if (next !== order) onOrderChange?.(next);
        }}
        showOrder={hasRows}
      >
        {!isError && pageMeta !== undefined ? (
          <PuPager
            total={pageTotal}
            page={pageMeta.page}
            pages={pages}
            label={t.pageNav}
            onPage={onPageChange}
          />
        ) : null}
      </ListOrderFoot>
    </PuSection>
  );
};
