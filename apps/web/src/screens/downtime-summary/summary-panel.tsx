import { Button, Skeleton, StatCard } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatCount, formatDecimal, formatDuration, type DowntimeSummaryView } from './types';

const t = messages.downtimeSummary;

interface FigureProps {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  action?: ReactNode;
}

const Figure = ({ label, value, unit, note, action }: FigureProps) => (
  <StatCard label={label} value={value} unit={unit} bordered>
    {note === undefined && action === undefined ? null : (
      <span className="kpi-card-note">
        {note === undefined ? null : <span>{note}</span>}
        {action}
      </span>
    )}
  </StatCard>
);

export interface SummaryPanelProps {
  view: DowntimeSummaryView | null;
  isLoading: boolean;
  onOpenIntervals: (kind: 'open' | 'overlapping') => void;
}

export const SummaryPanel = ({ view, isLoading, onOpenIntervals }: SummaryPanelProps) => {
  if (isLoading) {
    return (
      <div className="kpi-grid downtime-summary-kpi-grid" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((slot) => (
          <Skeleton key={slot} variant="rect" height="6.5rem" />
        ))}
      </div>
    );
  }

  if (view === null) return null;

  return (
    <>
      <div className="kpi-grid downtime-summary-kpi-grid">
        <Figure
          label={t.summary.operating}
          value={formatCount(view.operatingMinutes)}
          unit={t.summary.unitMinutes}
          note={formatDuration(view.operatingMinutes)}
        />
        <Figure
          label={t.summary.plannedDowntime}
          value={
            view.plannedDowntimeMinutes === null
              ? t.table.notAvailable
              : formatCount(view.plannedDowntimeMinutes)
          }
          unit={view.plannedDowntimeMinutes === null ? undefined : t.summary.unitMinutes}
          note={
            view.plannedDowntimeMinutes === null
              ? undefined
              : formatDuration(view.plannedDowntimeMinutes)
          }
        />
        <Figure
          label={t.summary.actualDowntime}
          value={formatCount(view.actualDowntimeMinutes)}
          unit={t.summary.unitMinutes}
          note={formatDuration(view.actualDowntimeMinutes)}
        />
        <Figure
          label={t.summary.availability}
          value={
            view.availabilityPercent === null
              ? t.summary.availabilityUnavailable
              : formatDecimal(view.availabilityPercent)
          }
          unit={view.availabilityPercent === null ? undefined : '%'}
          note={
            view.availabilityPercent === null ? t.summary.availabilityUnavailableNote : undefined
          }
        />
        <Figure
          label={t.summary.openIntervals}
          value={formatCount(view.openIntervalCount)}
          unit={t.summary.unitCount}
          note={t.summary.openIntervalsNote}
          action={
            view.openIntervalCount === 0 ? undefined : (
              <Button
                variant="text"
                size="sm"
                onClick={() => {
                  onOpenIntervals('open');
                }}
              >
                {t.summary.openIntervalsOpen}
              </Button>
            )
          }
        />
        <Figure
          label={t.summary.overlappingIntervals}
          value={formatCount(view.overlappingIntervalCount)}
          unit={t.summary.unitCount}
          note={t.summary.overlappingIntervalsNote}
          action={
            view.overlappingIntervalCount === 0 ? undefined : (
              <Button
                variant="text"
                size="sm"
                onClick={() => {
                  onOpenIntervals('overlapping');
                }}
              >
                {t.summary.overlappingIntervalsOpen}
              </Button>
            )
          }
        />
        {view.minorStopCount === null ? null : (
          <Figure
            label={t.summary.minorStops}
            value={formatCount(view.minorStopCount)}
            unit={t.summary.unitCount}
            note={
              view.minorStopThresholdMinutes === null
                ? t.summary.minorStopsThresholdUnknown
                : t.summary.minorStopsNote(view.minorStopThresholdMinutes)
            }
          />
        )}
        {view.sessionsWithoutEquipmentCount === null ? null : (
          <Figure
            label={t.summary.sessionsWithoutEquipment}
            value={formatCount(view.sessionsWithoutEquipmentCount)}
            unit={t.summary.unitCount}
            note={t.summary.sessionsWithoutEquipmentNote}
          />
        )}
        {view.correctiveMaintenanceCount === null ? null : (
          <Figure
            label={t.summary.corrective}
            value={formatCount(view.correctiveMaintenanceCount)}
            unit={t.summary.unitCount}
          />
        )}
        {view.preventiveMaintenanceCount === null ? null : (
          <Figure
            label={t.summary.preventive}
            value={formatCount(view.preventiveMaintenanceCount)}
            unit={t.summary.unitCount}
          />
        )}
        {view.breakdownsClosedWithoutOrderCount === null ? null : (
          <Figure
            label={t.summary.breakdownsWithoutOrder}
            value={formatCount(view.breakdownsClosedWithoutOrderCount)}
            unit={t.summary.unitCount}
            note={t.summary.breakdownsWithoutOrderNote}
          />
        )}
      </div>
      <p className="pane-lead">{t.summary.scopeNote}</p>
    </>
  );
};
