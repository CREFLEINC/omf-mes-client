import { Button, Dialog, EmptyState, Skeleton, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { LoadErrorBanner } from './load-error-banner';
import type { IntervalKind } from './queries';
import { formatCount, formatMoment, type DowntimeIntervalView } from './types';

const t = messages.downtimeSummary;

const columns: Column<DowntimeIntervalView>[] = [
  {
    key: 'equipmentCode',
    header: t.intervals.equipment,
    align: 'center',
    render: (row) => row.equipmentCode ?? t.table.notAvailable,
  },
  {
    key: 'reason',
    header: t.intervals.reason,
    render: (row) =>
      row.reasonName === null || row.reasonName === '' ? row.reasonCode : row.reasonName,
  },
  {
    key: 'startedAt',
    header: t.intervals.startedAt,
    align: 'center',
    render: (row) => formatMoment(row.startedAt),
  },
  {
    key: 'endedAt',
    header: t.intervals.endedAt,
    align: 'center',
    render: (row) => (row.endedAt === null ? t.intervals.ongoing : formatMoment(row.endedAt)),
  },
  {
    key: 'durationMinutes',
    header: t.intervals.duration,
    align: 'center',
    render: (row) =>
      row.durationMinutes === null ? t.table.notAvailable : formatCount(row.durationMinutes),
  },
];

export interface IntervalDialogProps {
  kind: IntervalKind | null;
  isScopeNarrowed: boolean;
  rows: DowntimeIntervalView[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
}

export const IntervalDialog = ({
  kind,
  isScopeNarrowed,
  rows,
  isLoading,
  isError,
  error,
  onRetry,
  onClose,
}: IntervalDialogProps) => (
  <Dialog
    className="dialog-icon-schedule"
    open={kind !== null}
    onClose={onClose}
    title={kind === 'overlapping' ? t.intervals.overlappingTitle : t.intervals.openTitle}
    size="lg"
    footer={
      <Button variant="outlined" onClick={onClose}>
        {t.intervals.close}
      </Button>
    }
  >
    <div className="dialog-scroll">
      {isScopeNarrowed && <p className="dialog-lead">{t.intervals.scopeMismatch}</p>}
      {isError && <LoadErrorBanner error={error} onRetry={onRetry} />}
      {isLoading ? (
        <Skeleton variant="rect" height="10rem" />
      ) : (
        !isError && (
          <div>
            <Table
              columns={columns}
              rows={rows}
              getRowId={(row) => String(row.downtimeId)}
              density="compact"
              empty={
                <EmptyState
                  size="sm"
                  live
                  title={t.intervals.emptyTitle}
                  description={t.intervals.empty}
                />
              }
            />
          </div>
        )
      )}
    </div>
  </Dialog>
);
