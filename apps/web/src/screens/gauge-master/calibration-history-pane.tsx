import { AlertBanner, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { ListAddButton } from '../../patterns/po-board';
import type { ActionAvailability } from './asset-actions';
import { byRecentFirst, historyLimitNote } from './calibration-history';
import { type CodeOption, codeLabel } from './code-options';

type Calibration = components['schemas']['Calibration'];

const t = messages.gaugeMaster.history;

export interface CalibrationHistoryPaneProps {
  items: Calibration[];
  totalCount: number | null;
  pageSize: number;
  isLoading: boolean;
  isError: boolean;
  historyTypeOptions: CodeOption[];
  resultOptions: CodeOption[];
  add: ActionAvailability;
  onAdd: () => void;
}

const orNotRecorded = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === ''
    ? messages.gaugeMaster.fields.notRecorded
    : value;

export const CalibrationHistoryPane = ({
  items,
  totalCount,
  pageSize,
  isLoading,
  isError,
  historyTypeOptions,
  resultOptions,
  add,
  onAdd,
}: CalibrationHistoryPaneProps) => {
  const columns: Column<Calibration>[] = [
    { key: 'performedOn', header: t.fields.performedOn, align: 'center' },
    {
      key: 'historyTypeCode',
      header: t.fields.historyType,
      align: 'center',
      render: (row) => codeLabel(row.historyTypeCode, historyTypeOptions),
    },
    {
      key: 'resultCode',
      header: t.fields.result,
      align: 'center',
      render: (row) => codeLabel(row.resultCode, resultOptions),
    },
    {
      key: 'nextDueOn',
      header: t.fields.nextDueOn,
      align: 'center',
      render: (row) => orNotRecorded(row.nextDueOn),
    },
    {
      key: 'agencyName',
      header: t.fields.agency,
      render: (row) => orNotRecorded(row.agencyName),
    },
    {
      key: 'certificateNo',
      header: t.fields.certificateNo,
      align: 'center',
      render: (row) => orNotRecorded(row.certificateNo),
    },
  ];

  const limitNote = historyLimitNote(items.length, totalCount, pageSize);

  const body = () => {
    if (isError) {
      return <AlertBanner variant="error">{t.loadFailed}</AlertBanner>;
    }

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    return (
      <Table
        density="compact"
        columns={columns}
        rows={byRecentFirst(items)}
        getRowId={(row) => String(row.calibrationId)}
        empty={<EmptyState size="sm" live title={t.emptyTitle} description={t.emptyDescription} />}
      />
    );
  };

  return (
    <section className="pane gauge-master-history" aria-label={t.title}>
      <div className="gauge-master-history-head">
        <h3>
          {t.title}
          {totalCount !== null && <span className="gauge-master-history-count">{totalCount}</span>}
        </h3>
        <ListAddButton label={t.add} disabled={!add.enabled} onClick={onAdd} />
      </div>
      {limitNote !== null && <AlertBanner variant="warning">{limitNote}</AlertBanner>}
      {body()}
    </section>
  );
};
