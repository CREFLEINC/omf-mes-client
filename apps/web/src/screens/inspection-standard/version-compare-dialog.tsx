import { Button, Checkbox, Chip, type Column, Dialog, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';

import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import { ListEmpty } from '../../patterns/list-empty';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { resolveVersionStatus } from './plan-version-status';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import {
  useEquipmentNames,
  useInspectionItemSpecs,
  useInspectionPlanVersionDetail,
} from './queries';
import type { InspectionPlanVersion } from './types';
import {
  compareItems,
  compareSettings,
  type CompareLabels,
  type ItemCompareRow,
  type ItemCompareStatus,
  type SettingRow,
} from './version-compare';
import { versionToFormValues } from './version-mappers';

const t = messages.inspectionStandard;

const STATUS_TONE: Record<ItemCompareStatus, 'success' | 'error' | 'info' | 'idle'> = {
  added: 'success',
  removed: 'error',
  changed: 'info',
  same: 'idle',
};

export interface VersionCompareDialogProps {
  versions: InspectionPlanVersion[];
  initialBaseId: number;
  initialTargetId: number;
  labels: Omit<CompareLabels, 'equipment'>;
  onClose: () => void;
}

export const VersionCompareDialog = ({
  versions,
  initialBaseId,
  initialTargetId,
  labels,
  onClose,
}: VersionCompareDialogProps) => {
  const baseSelectId = useId();
  const targetSelectId = useId();
  const [baseId, setBaseId] = useState(initialBaseId);
  const [targetId, setTargetId] = useState(initialTargetId);
  const [hideSame, setHideSame] = useState(true);

  const baseDetail = useInspectionPlanVersionDetail(baseId);
  const targetDetail = useInspectionPlanVersionDetail(targetId);
  const baseItems = useInspectionItemSpecs(baseId);
  const targetItems = useInspectionItemSpecs(targetId);
  const equipmentNames = useEquipmentNames(
    [...(baseItems.data?.items ?? []), ...(targetItems.data?.items ?? [])].flatMap((spec) =>
      spec.defaultInspectionEquipmentId === null || spec.defaultInspectionEquipmentId === undefined
        ? []
        : [spec.defaultInspectionEquipmentId],
    ),
  );
  const compareLabels: CompareLabels = {
    ...labels,
    equipment: (equipmentId) => lookupDisplayLabel(equipmentNames, equipmentId),
  };

  const options = versions.map((version) => ({
    value: String(version.inspectionPlanVersionId),
    label: `${t.values.version(version.planVersion)} · ${resolveVersionStatus(version.statusCode).label}`,
  }));
  const optionsExcept = (id: number) => options.filter((option) => option.value !== String(id));
  const versionLabel = (id: number): string => {
    const version = versions.find((each) => each.inspectionPlanVersionId === id);
    return version === undefined ? '' : t.values.version(version.planVersion);
  };

  const queries = [baseDetail, targetDetail, baseItems, targetItems];
  const failed = queries.find((query) => query.isError);

  const body = (): ReactNode => {
    if (failed !== undefined) {
      return (
        <LoadErrorBanner
          error={failed.error}
          onRetry={() => {
            queries.forEach((query) => {
              if (query.isError) void query.refetch();
            });
          }}
        />
      );
    }
    if (
      baseDetail.data === undefined ||
      targetDetail.data === undefined ||
      baseItems.data === undefined ||
      targetItems.data === undefined ||
      equipmentNames.isLoading
    ) {
      return (
        <div role="status" aria-label={t.compare.loading}>
          <SkeletonText lines={6} />
        </div>
      );
    }

    const settingRows = compareSettings(
      versionToFormValues(baseDetail.data.inspectionPlanVersion),
      versionToFormValues(targetDetail.data.inspectionPlanVersion),
      compareLabels,
    );
    const allItemRows = compareItems(baseItems.data.items, targetItems.data.items, compareLabels);
    const itemRows = hideSame ? allItemRows.filter((row) => row.status !== 'same') : allItemRows;

    const cell = (value: string, tone?: 'changed' | 'added' | 'removed'): ReactNode =>
      tone === undefined ? (
        value
      ) : (
        <span className="inspection-standard-compare-cell" data-tone={tone}>
          {value}
        </span>
      );

    const settingColumns: Column<SettingRow>[] = [
      { key: 'label', header: t.compare.fieldColumn, width: '30%', align: 'center' },
      {
        key: 'base',
        header: versionLabel(baseId),
        align: 'center',
        render: (row) => cell(row.base),
      },
      {
        key: 'target',
        header: versionLabel(targetId),
        align: 'center',
        render: (row) => cell(row.target, row.changed ? 'changed' : undefined),
      },
    ];
    const itemColumns: Column<ItemCompareRow>[] = [
      {
        key: 'code',
        header: t.compare.itemColumn,
        width: '34%',
        render: (row) => t.values.itemLabel(row.code, row.name),
      },
      { key: 'baseValue', header: versionLabel(baseId), width: '22%', align: 'center' },
      { key: 'targetValue', header: versionLabel(targetId), width: '22%', align: 'center' },
      {
        key: 'status',
        header: t.compare.changesColumn,
        align: 'center',
        render: (row) => (
          <span title={row.changes.length === 0 ? undefined : row.changes.join('\n')}>
            <Chip variant="status" size="sm" status={STATUS_TONE[row.status]}>
              {t.compare[row.status]}
            </Chip>
          </span>
        ),
      },
    ];

    return (
      <>
        <section
          className="inspection-standard-compare-section"
          aria-label={t.compare.settingsTitle}
        >
          <div className="inspection-standard-section-head">
            <h3 className="pane-title">{t.compare.settingsTitle}</h3>
            <ul className="inspection-standard-compare-legend">
              <li data-tone="changed">{t.compare.legendChanged}</li>
              <li data-tone="added">{t.compare.legendAdded}</li>
              <li data-tone="removed">{t.compare.legendRemoved}</li>
            </ul>
          </div>
          <div className="inspection-queue-table inspection-standard-table-box inspection-standard-compare-table">
            <Table
              density="compact"
              columns={settingColumns}
              rows={settingRows}
              getRowId={(row) => row.key}
            />
          </div>
        </section>

        <section className="inspection-standard-compare-section" aria-label={t.compare.itemsTitle}>
          <div className="inspection-standard-section-head">
            <div className="inspection-standard-compare-title">
              <h3 className="pane-title">{t.compare.itemsTitle}</h3>
              <Chip variant="status" size="sm" status="idle">
                {t.compare.count(itemRows.length)}
              </Chip>
            </div>
            <Checkbox checked={hideSame} onChange={(event) => setHideSame(event.target.checked)}>
              {t.compare.hideSame}
            </Checkbox>
          </div>
          <div className="inspection-queue-table inspection-standard-table-box inspection-standard-compare-table">
            <Table
              density="compact"
              columns={itemColumns}
              rows={itemRows}
              getRowId={(row) => `${row.status}:${row.code}`}
              empty={
                <ListEmpty
                  title={allItemRows.length === 0 ? t.compare.noItems : t.compare.noItemDiff}
                />
              }
            />
          </div>
        </section>
      </>
    );
  };

  return (
    <Dialog
      className="dialog-icon-compare"
      open
      size="lg"
      showCloseButton={false}
      closeOnBackdropClick={false}
      title={t.compare.title}
      onClose={onClose}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {t.versionBar.close}
        </Button>
      }
    >
      <div className="inspection-standard-compare">
        <div className="form-grid">
          <div className="field-cell">
            <FieldLabel htmlFor={baseSelectId} label={t.compare.base} />
            <Select
              id={baseSelectId}
              options={optionsExcept(targetId)}
              value={String(baseId)}
              onChange={(value) => setBaseId(Number(value))}
            />
          </div>
          <div className="field-cell">
            <FieldLabel htmlFor={targetSelectId} label={t.compare.target} />
            <Select
              id={targetSelectId}
              options={optionsExcept(baseId)}
              value={String(targetId)}
              onChange={(value) => setTargetId(Number(value))}
            />
          </div>
        </div>
        {body()}
      </div>
    </Dialog>
  );
};
