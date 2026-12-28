import { Button, type Column, EmptyState, IconButton, SkeletonText, Table } from '@crefle/web-ui';
import type { ItemResourceMap } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { UsageChip } from '../../patterns/usage-chip';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.itemExtendedAttrs.itemResourceMap;
const shared = messages.itemExtendedAttrs;

export interface ItemResourceMapPaneProps {
  rows: ItemResourceMap[];
  isLoading: boolean;
  plantOptions: SelectOption[];
  plantId: string;
  onChangePlant: (plantId: string) => void;
  optionsNotice: ReactNode;
  loadError: ReactNode;
  banner: ReactNode;
  rowActionsLocked: boolean;
  onAdd: () => void;
  onEdit: (row: ItemResourceMap) => void;
  onSetDefault: (row: ItemResourceMap) => void;
  onToggleActive: (row: ItemResourceMap) => void;
}

const codeName = (code: string | null, name: string | null): string | null =>
  code === null ? null : `${code} · ${name ?? ''}`;

const processLabel = (row: ItemResourceMap): string =>
  codeName(row.processCode, row.processName) ?? t.values.allProcesses;

const equipmentLabel = (row: ItemResourceMap): string =>
  codeName(row.equipmentCode, row.equipmentName) ?? shared.values.empty;

const moldLabel = (row: ItemResourceMap): string =>
  codeName(row.moldCode, row.moldName) ?? shared.values.empty;

export const resourceMapRowName = (row: ItemResourceMap): string =>
  [processLabel(row), row.equipmentCode, row.moldCode]
    .filter((part): part is string => part !== null)
    .join(' / ');

export const ItemResourceMapPane = ({
  rows,
  isLoading,
  plantOptions,
  plantId,
  onChangePlant,
  optionsNotice,
  loadError,
  banner,
  rowActionsLocked,
  onAdd,
  onEdit,
  onSetDefault,
  onToggleActive,
}: ItemResourceMapPaneProps) => {
  const columns: Column<ItemResourceMap>[] = [
    {
      key: 'isDefault',
      header: t.fields.isDefault,
      align: 'center',
      width: '64px',
      render: (row) =>
        row.isDefault ? (
          <>
            <span aria-hidden="true">{t.values.isDefault}</span>
            <span className="work-order-assignment-visually-hidden">{t.fields.isDefault}</span>
          </>
        ) : (
          ''
        ),
    },
    { key: 'process', header: t.fields.process, align: 'center', render: processLabel },
    { key: 'equipment', header: t.fields.equipment, align: 'center', render: equipmentLabel },
    { key: 'mold', header: t.fields.mold, align: 'center', render: moldLabel },
    {
      key: 'cavity',
      header: t.fields.cavity,
      width: '72px',
      align: 'center',
      render: (row) =>
        row.moldCavityCount == null
          ? shared.values.empty
          : row.moldActiveCavityCount != null && row.moldActiveCavityCount < row.moldCavityCount
            ? t.values.cavityOf(row.moldCavityCount, row.moldActiveCavityCount)
            : String(row.moldCavityCount),
    },
    {
      key: 'moldChangeMinutes',
      header: t.fields.moldChange,
      width: '88px',
      align: 'center',
      render: (row) =>
        row.moldChangeMinutes == null
          ? shared.values.empty
          : t.values.minutes(row.moldChangeMinutes),
    },
    {
      key: 'purgeMinutes',
      header: t.fields.purge,
      width: '72px',
      align: 'center',
      render: (row) =>
        row.purgeMinutes == null ? shared.values.empty : t.values.minutes(row.purgeMinutes),
    },
    {
      key: 'priorityNo',
      header: t.fields.priorityNo,
      width: '88px',
      align: 'center',
      render: (row) => String(row.priorityNo),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      width: '88px',
      align: 'center',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
    {
      key: 'remarks',
      header: t.fields.remarks,
      render: (row) => row.remarks ?? shared.values.empty,
    },
    {
      key: 'actions',
      header: t.fields.actions,
      align: 'center',
      width: '240px',
      render: (row) => {
        const name = resourceMapRowName(row);

        return (
          <>
            <IconButton
              icon="edit"
              size="sm"
              disabled={rowActionsLocked}
              aria-label={t.actions.editRow(name)}
              onClick={() => onEdit(row)}
            />
            {row.isActive && !row.isDefault && (
              <Button
                size="sm"
                variant="text"
                disabled={rowActionsLocked}
                aria-label={t.actions.setDefaultRow(name)}
                onClick={() => onSetDefault(row)}
              >
                {t.actions.setDefault}
              </Button>
            )}
            <Button
              size="sm"
              variant="text"
              disabled={rowActionsLocked}
              aria-label={
                row.isActive ? t.actions.deactivateRow(name) : t.actions.reactivateRow(name)
              }
              onClick={() => onToggleActive(row)}
            >
              {row.isActive ? t.actions.deactivate : t.actions.reactivate}
            </Button>
          </>
        );
      },
    },
  ];

  const hasLoadError = loadError !== null && loadError !== undefined;

  const listSlot = (): ReactNode => {
    if (hasLoadError) return loadError;

    if (plantId === '') return <EmptyState size="sm" title={t.empty.noPlant} />;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.list}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="wide-table">
        <Table
          density="compact"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.itemResourceMapId)}
          empty={<EmptyState size="sm" live title={t.empty.noneTitle} />}
        />
      </div>
    );
  };

  return (
    <section className="pane" aria-label={t.paneTitle}>
      {banner}
      {optionsNotice}

      <div className="filter-bar">
        <SelectField
          label={t.fields.plant}
          options={plantOptions}
          value={plantId}
          onChange={onChangePlant}
        />
        <div className="field-cell field-cell-unlabeled">
          <Button
            variant="outlined"
            disabled={plantId === '' || isLoading || hasLoadError}
            onClick={onAdd}
          >
            {t.actions.add}
          </Button>
        </div>
      </div>

      {listSlot()}
    </section>
  );
};
