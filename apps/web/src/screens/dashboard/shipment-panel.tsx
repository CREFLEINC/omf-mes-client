import { Icon, Skeleton } from '@crefle/web-ui';
import type { DashboardShipment } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { formatFigure } from './types';
import { EmptyLine, Panel } from './viz';

const t = messages.dashboard.shipment;

export const SHIPMENT_CONFIRM_PATH = '/shipment/shipment-schedule';
export const SHIPMENT_SCHEDULE_PATH = '/shipment/shipment-schedule';

export interface ShipmentCell {
  key: 'today' | 'waiting' | 'next' | 'overdue';
  label: string;
  value: string;
  unit?: string;
  valueNote?: string;
  sub?: readonly string[];
  tone?: 'warning';
  path: string | null;
}

const schedulePath = (from: string, to: string): string =>
  `${SHIPMENT_SCHEDULE_PATH}?${new URLSearchParams({ shipDateFrom: from, shipDateTo: to }).toString()}`;

export const toShipmentCells = (
  view: DashboardShipment,
  baseDate: string | null,
): ShipmentCell[] => {
  const next = view.nextShipment;
  const oldest = view.oldestWaitingShipDate ?? null;

  return [
    {
      key: 'today',
      label: t.todayShipped,
      value: formatFigure(view.todayShippedQty),
      unit: t.qtyUnit,
      sub: [t.todayShipmentCount(formatFigure(view.todayShipmentCount))],
      path: SHIPMENT_CONFIRM_PATH,
    },
    {
      key: 'waiting',
      label: t.waiting,
      value: formatFigure(view.waitingRequestCount),
      unit: t.countUnit,
      sub: [t.waitingNote],
      path: oldest === null || baseDate === null ? null : schedulePath(oldest, baseDate),
    },
    next === null
      ? { key: 'next', label: t.next, value: t.nextNone, path: null }
      : {
          key: 'next',
          label: t.next,
          value: next.requestedShipDate,
          valueNote: t.remainingQty(`${formatFigure(next.requestedQty)} ${t.qtyUnit}`),
          sub: [next.shipmentRequestNo, next.customerName ?? t.customerUnknown],
          path: schedulePath(next.requestedShipDate, next.requestedShipDate),
        },
    {
      key: 'overdue',
      label: t.overdue,
      value: formatFigure(view.overdueCount),
      unit: t.countUnit,
      sub: [t.overdueNote],
      tone: view.overdueCount > 0 ? 'warning' : undefined,
      path: null,
    },
  ];
};

const CellBody = ({ cell }: { cell: ShipmentCell }) => (
  <>
    <span className="dash-mini-label">{cell.label}</span>
    <span className="dash-mini-value-row">
      <span
        className={
          cell.tone === undefined ? 'dash-mini-value' : 'dash-mini-value dash-tone-warning'
        }
      >
        {cell.value}
      </span>
      {cell.unit !== undefined && <span className="dash-kpi-unit">{cell.unit}</span>}
      {cell.valueNote !== undefined && (
        <span className="dash-mini-value-note">{cell.valueNote}</span>
      )}
    </span>
    {cell.sub !== undefined && (
      <span className="dash-mini-sub">
        {cell.sub.length === 1
          ? cell.sub[0]
          : cell.sub.map((part, index) => (
              <span key={part}>
                {index > 0 && ' · '}
                <span className="dash-nowrap">{part}</span>
              </span>
            ))}
      </span>
    )}
  </>
);

export interface ShipmentPanelProps {
  view: DashboardShipment | null;
  baseDate: string | null;
  isLoading: boolean;
  isFailed: boolean;
  allows: (path: string) => boolean;
}

const screenPathOf = (path: string): string => path.split('?')[0] ?? path;

export const ShipmentPanel = ({
  view,
  baseDate,
  isLoading,
  isFailed,
  allows,
}: ShipmentPanelProps) => (
  <Panel title={messages.dashboard.panes.shipment} tag={t.tagToday}>
    {isLoading ? (
      <Skeleton variant="rect" height="8rem" />
    ) : view === null ? (
      <EmptyLine live text={isFailed ? t.failed : t.absent} />
    ) : (
      <div className="dash-mini-grid">
        {toShipmentCells(view, baseDate).map((cell) => {
          const path = cell.path !== null && allows(screenPathOf(cell.path)) ? cell.path : null;

          return path === null ? (
            <div key={cell.key} className="dash-mini-cell">
              <CellBody cell={cell} />
            </div>
          ) : (
            <Link key={cell.key} className="dash-mini-cell dash-mini-link" to={path}>
              <CellBody cell={cell} />
              <Icon name="chevron_right" size={18} className="dash-mini-arrow" aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    )}
  </Panel>
);
