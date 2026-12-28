import { Button, Dialog, Skeleton, type ChipStatus } from '@crefle/web-ui';
import type {
  DashboardQualityLotItem,
  DashboardQualityLotStatus,
  DashboardRepeatedItem,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useContext } from 'react';

import { ItemSpecSuffix } from '../../patterns/item-spec';
import { formatPlantDateTime, toPlantDateTimeParts } from '../../patterns/plant-time';
import { FilterQueryContext } from './period';
import { useDashboardQualityLots } from './queries';
import { formatFigure } from './types';

const t = messages.dashboard.quality;

export const QUALITY_LOT_STATUS: Record<
  DashboardQualityLotStatus,
  { label: string; tone: ChipStatus; cases: boolean }
> = {
  INSPECTION_HELD: { label: t.heldLots, tone: 'warning', cases: false },
  RECEIPT_HOLD: { label: t.receiptHold, tone: 'warning', cases: false },
  PQC_PENDING: { label: t.pendingLots, tone: 'idle', cases: false },
  NC_OPEN: { label: t.ncOpen, tone: 'error', cases: true },
  IQC_SORTED: { label: t.sortedLots, tone: 'info', cases: false },
};

export const lotInfoOf = (item: DashboardQualityLotItem): string =>
  [item.inspectionType, item.counterpartName, item.equipmentCode, item.refNo, item.detail]
    .filter((part): part is string => part !== null && part.trim() !== '')
    .join(' · ');

const qtyOf = (item: DashboardQualityLotItem): string =>
  item.qty === null
    ? t.rateNone
    : `${formatFigure(item.qty)}${item.unitCode === null ? '' : ` ${item.unitCode}`}`;

export const QualityLotsDialog = ({
  status,
  inspectionType = null,
  onClose,
}: {
  status: DashboardQualityLotStatus | null;
  inspectionType?: 'IQC' | 'PQC' | 'OQC' | null;
  onClose: () => void;
}) => {
  const query = useContext(FilterQueryContext);
  const lots = useDashboardQualityLots(status, query, inspectionType);
  const meta = status === null ? null : QUALITY_LOT_STATUS[status];
  const data = lots.data;
  const count = (value: number): string =>
    meta?.cases === true
      ? t.lots.countCases(formatFigure(value))
      : t.lots.countLots(formatFigure(value));

  const body = (() => {
    if (lots.isPending) {
      return (
        <div className="dash-lots-state dash-lots-loading" aria-live="polite">
          <span>{t.lots.loading}</span>
          <Skeleton variant="rect" height="6rem" />
        </div>
      );
    }
    if (lots.isError || data === undefined) {
      return (
        <div className="dash-lots-state" role="alert">
          <span>{t.lots.failed}</span>
          <Button
            variant="outlined"
            size="sm"
            onClick={() => {
              void lots.refetch();
            }}
          >
            {messages.common.retry}
          </Button>
        </div>
      );
    }
    if (data.items.length === 0) {
      return <p className="dash-lots-state">{t.lots.empty}</p>;
    }

    return (
      <>
        {data.totalCount > data.items.length && (
          <p className="dash-lots-truncated">
            {t.lots.truncated(formatFigure(data.totalCount), formatFigure(data.items.length))}
          </p>
        )}
        <div className="dash-lots-list">
          <div className="dash-lots-colhead" aria-hidden="true">
            <span>{t.lots.lotColumn}</span>
            <span>{t.lots.infoColumn}</span>
            <span>{t.lots.qtyColumn}</span>
          </div>
          <ul aria-label={meta === null ? undefined : t.lots.listLabel(meta.label)}>
            {data.items.map((item) => (
              <li key={item.key} className="dash-lots-row">
                <span className="dash-lots-name">
                  <span
                    className={
                      item.lotNo === null ? 'dash-lots-lot dash-lots-lot-none' : 'dash-lots-lot'
                    }
                  >
                    {item.lotNo ?? t.lots.noLot}
                  </span>
                  <span className="dash-lots-item">
                    {item.itemCode} {item.itemName}
                    <ItemSpecSuffix of={{ itemCode: item.itemCode }} />
                  </span>
                </span>
                <span className="dash-lots-info">{lotInfoOf(item)}</span>
                <span className="dash-lots-qty">
                  <span className="dash-lots-qty-value">{qtyOf(item)}</span>
                  <time className="dash-lots-time" dateTime={item.occurredAt}>
                    {formatPlantDateTime(item.occurredAt) ?? item.occurredAt}
                  </time>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  })();

  return (
    <Dialog
      open={status !== null}
      onClose={onClose}
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
      title={
        meta === null ? undefined : (
          <span className="dash-detail-head">
            <span className="dash-detail-head-row">
              <span className={`dash-dot dash-dot-${meta.tone}`} aria-hidden="true" />
              {meta.label}
            </span>
            {data !== undefined && (
              <span className="dash-detail-sub">
                {meta?.cases !== true &&
                data.lotCount !== undefined &&
                data.recordCount !== undefined
                  ? t.lots.countLotsRecords(
                      formatFigure(data.lotCount),
                      formatFigure(data.recordCount),
                    )
                  : count(data.totalCount)}
              </span>
            )}
          </span>
        )
      }
      size="md"
      className="dash-detail-dialog dash-lots-dialog"
    >
      {status !== null && body}
    </Dialog>
  );
};

export const RepeatedItemsDialog = ({
  open,
  rows,
  total,
  onClose,
}: {
  open: boolean;
  rows: readonly DashboardRepeatedItem[];
  total: number;
  onClose: () => void;
}) => (
  <Dialog
    open={open}
    onClose={onClose}
    showCloseButton={false}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
    title={
      <span className="dash-detail-head">
        <span className="dash-detail-head-row">
          <span className="dash-dot dash-dot-warning" aria-hidden="true" />
          {t.repeatedItemsLine}
        </span>
        <span className="dash-detail-sub">{t.ncRepeatedCount(formatFigure(total))}</span>
      </span>
    }
    size="md"
    className="dash-detail-dialog dash-lots-dialog"
  >
    {open &&
      (rows.length === 0 ? (
        <p className="dash-lots-state">{t.ncRepeatedEmpty}</p>
      ) : (
        <>
          {total > rows.length && (
            <p className="dash-lots-truncated">
              {t.ncRepeatedTopOf(formatFigure(rows.length), formatFigure(total))}
            </p>
          )}
          <div className="dash-lots-list">
            <div className="dash-lots-colhead" aria-hidden="true">
              <span>{t.column.item}</span>
              <span />
              <span>{t.column.ncCount}</span>
            </div>
            <ul aria-label={t.lots.listLabel(t.repeatedItemsLine)}>
              {rows.map((row) => (
                <li key={row.itemId} className="dash-lots-row">
                  <span className="dash-lots-name">
                    <span className="dash-lots-lot">{row.itemCode}</span>
                    <span className="dash-lots-item">
                      {row.itemName}
                      <ItemSpecSuffix of={{ itemId: row.itemId }} />
                    </span>
                  </span>
                  <span className="dash-lots-info" />
                  <span className="dash-lots-qty">
                    <span className="dash-lots-qty-value">
                      {t.countOf(formatFigure(row.ncCount))}
                    </span>
                    <time className="dash-lots-time" dateTime={row.lastOpenedAt}>
                      {t.lastOpenedOn(
                        toPlantDateTimeParts(row.lastOpenedAt)?.date ?? row.lastOpenedAt,
                      )}
                    </time>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      ))}
  </Dialog>
);
