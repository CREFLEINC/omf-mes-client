import { AlertBanner, Button, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { targetTypeLabel, type WorkCalendarApplication } from './application-targets';

const t = messages.workCalendar.applications;

export interface ApplicationPaneProps {
  calendarName: string | null;
  items: readonly WorkCalendarApplication[];
  isLoading: boolean;
  unassignedPlants: number | null;
  onAdd: () => void;
  onRelease: (application: WorkCalendarApplication) => void;
  loadError: ReactNode;
}

export const ApplicationPane = ({
  calendarName,
  items,
  isLoading,
  unassignedPlants,
  onAdd,
  onRelease,
  loadError,
}: ApplicationPaneProps) => {
  const columns: Column<WorkCalendarApplication>[] = [
    {
      key: 'targetTypeCode',
      header: t.targetType,
      align: 'center',
      width: '140px',
      render: (row) => targetTypeLabel(row.targetTypeCode, t.types),
    },
    { key: 'targetName', header: t.target, align: 'center' },
    {
      key: 'release',
      header: t.release,
      align: 'center',
      width: '120px',
      render: (row) => (
        <Button
          variant="outlined"
          size="sm"
          aria-label={t.releaseLabel(row.targetName)}
          onClick={() => onRelease(row)}
        >
          {t.release}
        </Button>
      ),
    },
  ];

  const listSlot = (): ReactNode => {
    if (calendarName === null) {
      return <EmptyState size="sm" live title={t.title} description={t.pickCalendar} />;
    }

    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="wide-table work-calendar-table work-calendar-application-table">
        <Table
          density="compact"
          caption={<span className="work-calendar-table-caption">{t.title}</span>}
          columns={columns}
          rows={[...items]}
          getRowId={(row) => `${row.targetTypeCode}-${String(row.targetId)}`}
          empty={
            <EmptyState size="sm" live title={t.emptyTitle} description={t.emptyDescription} />
          }
        />
      </div>
    );
  };

  return (
    <section className="pane work-calendar-pane" aria-label={t.title}>
      <div className="work-calendar-pane-heading">
        <h2 className="pane-title info-label">
          {t.title}
          <InfoTip text={t.releaseNote} />
        </h2>
        {calendarName !== null && (
          <Button variant="outlined" onClick={onAdd}>
            {t.add}
          </Button>
        )}
      </div>
      {unassignedPlants !== null && unassignedPlants > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.unassignedPlants(unassignedPlants)}</AlertBanner>
        </div>
      )}

      {listSlot()}
    </section>
  );
};
