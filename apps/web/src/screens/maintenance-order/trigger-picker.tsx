import { Button, Chip, EmptyState, Skeleton, Table, Tabs, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { lockedEquipmentId } from './order-draft';
import { SelectField } from './select-field';
import {
  BREAKDOWN_TRIGGER,
  formatMoment,
  INSPECTION_NG_TRIGGER,
  PM_DUE_TRIGGER,
  type BreakdownCandidateView,
  type InspectionCandidateView,
  type SelectOption,
  type TriggerDraft,
} from './types';

const t = messages.maintenanceOrder;

const optional = (value: string | null): string =>
  value === null || value.trim() === '' ? t.list.notAvailable : value;

export const triggerKey = (typeCode: string, sourceId: number | null): string =>
  `${typeCode}:${sourceId === null ? 'none' : String(sourceId)}`;

export interface TriggerPickerProps {
  breakdowns: BreakdownCandidateView[];
  inspections: InspectionCandidateView[];
  isLoading: boolean;
  selected: TriggerDraft[];
  equipmentOptions: SelectOption[];
  onToggle: (trigger: TriggerDraft) => void;
  onRemove: (key: string) => void;
}

export const TriggerPicker = ({
  breakdowns,
  inspections,
  isLoading,
  selected,
  equipmentOptions,
  onToggle,
  onRemove,
}: TriggerPickerProps) => {
  const [pmDueEquipment, setPmDueEquipment] = useState('');
  const locked = lockedEquipmentId(selected);

  const isLockedFor = (equipmentId: number): boolean => locked !== null && locked !== equipmentId;

  const isSelected = (key: string): boolean => selected.some((trigger) => trigger.key === key);

  const breakdownColumns: Column<BreakdownCandidateView>[] = [
    {
      key: 'pick',
      header: '',
      align: 'center',
      render: (row) => {
        const key = triggerKey(BREAKDOWN_TRIGGER, row.breakdownId);
        const lockedRow = isLockedFor(row.equipmentId);

        return (
          <Button
            size="sm"
            variant={isSelected(key) ? 'filled' : 'outlined'}
            disabled={lockedRow}
            aria-describedby={lockedRow ? 'trigger-lock-reason' : undefined}
            onClick={() => {
              onToggle({
                key,
                triggerTypeCode: BREAKDOWN_TRIGGER,
                sourceId: row.breakdownId,
                equipmentId: row.equipmentId,
                equipmentCode: row.equipmentCode,
                label: `${t.triggers.breakdownTab} · ${optional(row.breakdownNo)}`,
              });
            }}
          >
            {isSelected(key) ? t.triggers.remove : t.triggers.breakdownTab}
          </Button>
        );
      },
    },
    {
      key: 'breakdown',
      header: t.triggers.breakdownNo,
      align: 'center',
      render: (row) => (
        <span className="stacked-cell">
          <span>{optional(row.breakdownNo)}</span>
          <span>{optional(row.equipmentCode)}</span>
        </span>
      ),
    },
    { key: 'symptom', header: t.triggers.symptom, render: (row) => row.symptom },
    {
      key: 'reportedAt',
      header: t.triggers.reportedAt,
      align: 'center',
      render: (row) => formatMoment(row.reportedAt),
    },
  ];

  const inspectionColumns: Column<InspectionCandidateView>[] = [
    {
      key: 'pick',
      header: '',
      align: 'center',
      render: (row) => {
        const key = triggerKey(INSPECTION_NG_TRIGGER, row.inspectionId);
        const lockedRow = isLockedFor(row.equipmentId);

        return (
          <Button
            size="sm"
            variant={isSelected(key) ? 'filled' : 'outlined'}
            disabled={lockedRow}
            aria-describedby={lockedRow ? 'trigger-lock-reason' : undefined}
            onClick={() => {
              onToggle({
                key,
                triggerTypeCode: INSPECTION_NG_TRIGGER,
                sourceId: row.inspectionId,
                equipmentId: row.equipmentId,
                equipmentCode: row.equipmentCode,
                label: `${t.triggers.inspectionTab} · ${optional(row.inspectionNo)}`,
              });
            }}
          >
            {isSelected(key) ? t.triggers.remove : t.triggers.inspectionTab}
          </Button>
        );
      },
    },
    {
      key: 'inspection',
      header: t.triggers.inspectionNo,
      align: 'center',
      render: (row) => (
        <span className="stacked-cell">
          <span>{optional(row.inspectionNo)}</span>
          <span>{optional(row.equipmentCode)}</span>
        </span>
      ),
    },
    {
      key: 'inspectedAt',
      header: t.triggers.inspectedAt,
      align: 'center',
      render: (row) => formatMoment(row.inspectedAt),
    },
    {
      key: 'inspector',
      header: t.triggers.inspector,
      align: 'center',
      render: (row) => row.inspectorWorkerNo,
    },
  ];

  if (isLoading) return <Skeleton variant="rect" height="14rem" />;

  return (
    <>
      <p className="pane-lead">{t.triggers.sameEquipmentOnly}</p>
      {locked !== null && (
        <p id="trigger-lock-reason" className="pane-lead">
          {t.triggers.lockedOtherEquipment}
        </p>
      )}

      <Tabs
        aria-label={t.panes.triggers}
        items={[
          {
            value: 'breakdown',
            label: t.triggers.breakdownTab,
            content: (
              <Table
                caption={
                  <span className="maintenance-order-table-caption">{t.triggers.breakdownTab}</span>
                }
                columns={breakdownColumns}
                rows={breakdowns}
                getRowId={(row) => String(row.breakdownId)}
                density="compact"
                empty={
                  <EmptyState
                    size="sm"
                    live
                    title={t.triggers.emptyTitle}
                    description={t.triggers.emptyBreakdown}
                  />
                }
              />
            ),
          },
          {
            value: 'inspection',
            label: t.triggers.inspectionTab,
            content: (
              <Table
                caption={
                  <span className="maintenance-order-table-caption">
                    {t.triggers.inspectionTab}
                  </span>
                }
                columns={inspectionColumns}
                rows={inspections}
                getRowId={(row) => String(row.inspectionId)}
                density="compact"
                empty={
                  <EmptyState
                    size="sm"
                    live
                    title={t.triggers.emptyTitle}
                    description={t.triggers.emptyInspection}
                  />
                }
              />
            ),
          },
          {
            value: 'pmDue',
            label: t.triggers.pmDueTab,
            content: (
              <>
                <p className="pane-lead">{t.triggers.pmDueLead}</p>
                <div className="filter-bar maintenance-order-trigger-filter">
                  <SelectField
                    label={t.triggers.equipment}
                    options={equipmentOptions}
                    value={pmDueEquipment}
                    placeholder={t.form.itemPlaceholder}
                    wide
                    onChange={setPmDueEquipment}
                  />
                  <div className="field-cell field-cell-unlabeled maintenance-order-trigger-actions">
                    <div className="filter-actions">
                      <Button
                        variant="outlined"
                        disabled={pmDueEquipment === '' || isLockedFor(Number(pmDueEquipment))}
                        onClick={() => {
                          const equipmentId = Number(pmDueEquipment);
                          const option = equipmentOptions.find(
                            (entry) => entry.value === pmDueEquipment,
                          );

                          onToggle({
                            key: triggerKey(PM_DUE_TRIGGER, equipmentId),
                            triggerTypeCode: PM_DUE_TRIGGER,
                            sourceId: null,
                            equipmentId,
                            equipmentCode: option?.label ?? null,
                            label: `${t.triggers.pmDueAdded} · ${option?.label ?? pmDueEquipment}`,
                          });
                        }}
                      >
                        {t.triggers.addPmDue}
                      </Button>
                    </div>
                  </div>
                </div>
              </>
            ),
          },
        ]}
      />

      <h3>{t.triggers.selected(selected.length)}</h3>
      {selected.length === 0 ? (
        <p className="pane-lead">{t.triggers.none}</p>
      ) : (
        <ul className="alert-list">
          {selected.map((trigger) => (
            <li key={trigger.key}>
              <span className="notification-card-meta">
                <Chip size="sm">{trigger.label}</Chip>
                <Button
                  size="sm"
                  variant="text"
                  onClick={() => {
                    onRemove(trigger.key);
                  }}
                >
                  {t.triggers.remove}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};
