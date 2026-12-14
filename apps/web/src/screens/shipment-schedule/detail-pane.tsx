import { Button, Chip, Icon, SkeletonText, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { ListEmpty } from '../../patterns/list-empty';
import { OneLine } from '../../patterns/po-board';
import { formatQty } from '../../patterns/package-qty';
import { partnerOptionLabel } from '../../patterns/partner-select';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  LinesTable,
  LotsTable,
  ReplacementsTable,
  UnpicksTable,
  pickedLotsOf,
} from './detail-tables';
import { LoadErrorBanner } from './load-error-banner';
import type { ItemCodeName } from './queries';
import {
  blockerTarget,
  linesOf,
  replacementsOf,
  unpicksOf,
  uomOfDetail,
  type ShipmentRequestDetail,
} from './request-detail';
import { ShipmentSection } from './shipment-section';
import { progressLabel } from './status-options';
import { blockerKind, remainingBlockers, tallyBlockers } from './types';

const t = messages.shipmentSchedule;
const tb = t.board;
const tk = tb.check;

type DetailTab = 'shipment' | 'lines' | 'lots' | 'replacements' | 'unpicks';

const dateTime = (value: string): string => formatPlantDateTime(value) ?? value;

const partnerText = (
  partner: { partnerCode: string; partnerName: string } | null | undefined,
  fallback: string,
): string => (partner == null ? fallback : partnerOptionLabel(partner));

const lineWarehouses = (detail: ShipmentRequestDetail): ReactNode => {
  const groups = new Map<number, { label: string; lineNos: number[] }>();
  for (const line of linesOf(detail)) {
    if (line.warehouse === null || line.warehouse === undefined) continue;
    const found = groups.get(line.warehouse.warehouseId);
    if (found === undefined) {
      groups.set(line.warehouse.warehouseId, {
        label: t.bu012.warehouse(line.warehouse.warehouseName, line.warehouse.plantName),
        lineNos: [line.lineNo],
      });
    } else {
      found.lineNos.push(line.lineNo);
    }
  }
  if (groups.size === 0) {
    return (
      <span className="info-label">
        <Chip variant="status" status="idle" size="sm">
          {t.bu012.warehouseUnassigned}
        </Chip>
        <InfoTip text={t.bu012.warehouseUnassignedNote} />
      </span>
    );
  }
  const list = [...groups.values()];
  if (list.length === 1) return list[0]?.label;
  return list
    .map((group) => tb.head.warehouseLines(group.label, group.lineNos.join(', ')))
    .join(', ');
};

const headCells = (
  detail: ShipmentRequestDetail,
  names: { customer: string; shipToPartner: string },
): DetailHeadCell[] => {
  const lines = linesOf(detail);
  const picked = lines.reduce((sum, line) => sum + line.pickedQty, 0);
  const target = lines.reduce((sum, line) => sum + line.allocatedQty, 0);
  const completed = detail.completedShipment;
  const cells: DetailHeadCell[] = [
    { key: 'no', label: t.detail.fields.shipmentRequestNo, value: detail.shipmentRequestNo },
    {
      key: 'progress',
      label: (
        <span className="info-label">
          {t.detail.fields.progress}
          <InfoTip text={t.detail.popOnly} />
        </span>
      ),
      value: (
        <Chip
          variant="status"
          status={detail.shipmentProgressCode === 'SHIPPED' ? 'success' : undefined}
          size="sm"
        >
          {progressLabel(detail.shipmentProgressCode)}
        </Chip>
      ),
    },
    {
      key: 'customer',
      label: t.detail.fields.customer,
      value: <OneLine text={partnerText(detail.customer, names.customer)} />,
    },
    {
      key: 'shipTo',
      label: t.detail.fields.shipToPartner,
      value: <OneLine text={partnerText(detail.shipTo, names.shipToPartner)} />,
    },
    { key: 'shipDate', label: t.detail.fields.shipDate, value: detail.requestedShipDate },
    {
      key: 'salesOrder',
      label: t.detail.fields.salesOrder,
      value: detail.salesOrderNo ?? t.detail.noSalesOrder,
    },
    {
      key: 'businessUnit',
      label: t.bu012.businessUnit,
      value:
        detail.businessUnit == null ? (
          <Chip variant="status" status="warning" size="sm">
            {t.bu012.noBusinessUnit}
          </Chip>
        ) : (
          detail.businessUnit.businessUnitName
        ),
    },
    {
      key: 'warehouse',
      label: t.bu012.lineWarehouse,
      size: 'wide',
      value: ((value) => (typeof value === 'string' ? <OneLine text={value} /> : value))(
        lineWarehouses(detail),
      ),
    },
    {
      key: 'picked',
      label: tb.head.picked,
      size: 'wide',
      value: tb.head.pickedSummary(
        pickedLotsOf(detail).length,
        formatQty(picked),
        formatQty(target),
        uomOfDetail(detail),
      ),
    },
  ];
  if (completed != null) {
    cells.push(
      { key: 'shipmentNo', label: tb.head.shipmentNo, value: completed.shipmentNo },
      {
        key: 'erp',
        label: tb.head.erp,
        value:
          detail.erpSendStatus == null ? t.values.empty : t.bu012.erpStatus[detail.erpSendStatus],
      },
      {
        key: 'completed',
        label: tb.head.completed,
        size: 'wide',
        value: t.detail.completedBy(
          dateTime(completed.completedAt),
          completed.completedTerminal?.terminalCode ?? t.values.empty,
          completed.completedWorker === null
            ? t.values.empty
            : `${completed.completedWorker.workerName} (${completed.completedWorker.workerNo})`,
        ),
      },
    );
  }
  return cells;
};

interface CheckItem {
  key: string;
  text: string;
  lines: number[];
  tab: DetailTab;
}

const lineList = (nos: readonly number[]): string =>
  [...new Set(nos)].sort((a, b) => a - b).join(', ');

const checkItems = (detail: ShipmentRequestDetail): CheckItem[] => {
  const lines = linesOf(detail);
  const lineOfLot = new Map<string, number>();
  for (const line of lines) for (const lot of line.lots) lineOfLot.set(lot.lotNo, line.lineNo);
  const uom = uomOfDetail(detail);
  const byCode = new Map<string, { lines: number[]; count: number }>();
  for (const blocker of remainingBlockers(detail.completionBlockers ?? [])) {
    const entry = byCode.get(blocker.code) ?? { lines: [], count: 0 };
    const lineNo =
      blocker.lineNo ?? (blocker.lotNo === undefined ? undefined : lineOfLot.get(blocker.lotNo));
    if (lineNo !== undefined) entry.lines.push(lineNo);
    entry.count += 1;
    byCode.set(blocker.code, entry);
  }
  const items: CheckItem[] = [];
  for (const [code, entry] of byCode) {
    if (code === 'PICKING_SHORT') {
      const short = lines
        .filter((line) => entry.lines.includes(line.lineNo))
        .reduce((sum, line) => sum + Math.max(0, line.allocatedQty - line.pickedQty), 0);
      items.push({
        key: code,
        text: short > 0 ? tk.shortQty(formatQty(short), uom) : tk.short,
        lines: entry.lines,
        tab: 'lines',
      });
    } else if (
      code === 'NOT_INSPECTED' ||
      code === 'REJECTED' ||
      code === 'HELD' ||
      code === 'LOT_ON_HOLD'
    ) {
      items.push({ key: code, text: tk.lots[code](entry.count), lines: entry.lines, tab: 'lots' });
    } else if (code === 'SALES_ORDER_LINE_CANCELLED') {
      items.push({ key: code, text: tk.salesOrderCancelled, lines: entry.lines, tab: 'lines' });
    }
  }
  return items;
};

const howTo = (detail: ShipmentRequestDetail): string =>
  remainingBlockers(detail.completionBlockers ?? [])
    .map((blocker) =>
      blocker.code === 'ALREADY_COMPLETED'
        ? t.detail.blockers.ALREADY_COMPLETED
        : t.detail.blockers[blocker.code](blockerTarget(blocker)),
    )
    .join(' ');

const CheckLine = ({
  detail,
  onGo,
}: {
  detail: ShipmentRequestDetail;
  onGo: (tab: DetailTab) => void;
}) => {
  const tally = tallyBlockers(detail.completionBlockers ?? []);
  const band = (
    tone: 'success' | 'error' | undefined,
    icon: string,
    state: string,
    body: ReactNode,
  ) => (
    <div
      className="iqc-verdict-band shipment-check"
      data-tone={tone}
      role="group"
      aria-label={state}
    >
      <span className="iqc-verdict-band-state">
        <Icon name={icon} size={20} aria-hidden />
        {state}
      </span>
      {body}
    </div>
  );

  if (detail.completedShipment != null || tally.completed) {
    return band(
      'success',
      'check_circle',
      tk.completed,
      <>
        <span className="iqc-verdict-band-item">{tk.completedItem}</span>
        <span className="iqc-verdict-band-end is-note">{tk.completedNote}</span>
      </>,
    );
  }
  if (detail.shipmentProgressCode === 'NOT_ALLOCATED') {
    return band(
      undefined,
      'schedule',
      tk.notAllocated,
      <span className="iqc-verdict-band-end is-note">{tk.notAllocatedNote}</span>,
    );
  }

  const items = checkItems(detail);
  const lines = linesOf(detail);
  const partial =
    detail.shipmentProgressCode === 'PARTIALLY_ALLOCATED' ? (
      <span className="iqc-verdict-band-item">
        {tk.partialItem(
          formatQty(lines.reduce((sum, line) => sum + line.requestedQty, 0)),
          formatQty(lines.reduce((sum, line) => sum + line.allocatedQty, 0)),
          uomOfDetail(detail),
        )}
      </span>
    ) : null;

  if (items.length === 0) {
    return band(
      partial === null ? 'success' : undefined,
      partial === null ? 'check_circle' : 'schedule',
      partial === null ? tk.ready : tk.partial,
      <>
        {partial}
        {partial === null && <span className="iqc-verdict-band-end is-note">{tk.readyNote}</span>}
      </>,
    );
  }

  const hasIssue = (detail.completionBlockers ?? []).some(
    (blocker) => blockerKind(blocker.code) === 'issue',
  );
  return band(
    hasIssue ? 'error' : undefined,
    hasIssue ? 'error' : 'pending_actions',
    tk.remaining(items.length),
    <>
      {partial}
      {items.map((item) => (
        <span key={item.key} className="iqc-verdict-band-item">
          {item.text}
          {item.lines.length > 0 && (
            <>
              {' '}
              <button
                type="button"
                className="shipment-check-go"
                aria-label={
                  item.tab === 'lots'
                    ? tk.goLots(lineList(item.lines))
                    : tk.goLines(lineList(item.lines))
                }
                onClick={() => {
                  onGo(item.tab);
                }}
              >
                {tk.lines(lineList(item.lines))}
              </button>
            </>
          )}
        </span>
      ))}
      <span className="iqc-verdict-band-end">
        <InfoTip text={howTo(detail)} placement="left" />
      </span>
    </>,
  );
};

export interface ShipmentDetailPaneProps {
  requestId: number | null;
  detail: ShipmentRequestDetail | undefined;
  error: unknown;
  onRetry: () => void;
  names: { customer: string; shipToPartner: string };
  itemLabel: (itemId: number) => ItemCodeName | null;
  canAct: boolean;
  linkedBanner?: ReactNode;
  onPrint: () => void;
}

export const ShipmentDetailPane = (props: ShipmentDetailPaneProps) => {
  const { requestId, detail, error, onRetry } = props;
  if (requestId === null) {
    return <ListEmpty icon="local_shipping" title={tb.pickTitle} description={tb.pickHint} />;
  }
  if (error !== null && error !== undefined) {
    return <LoadErrorBanner error={error} onRetry={onRetry} />;
  }
  if (detail?.shipmentRequestId !== requestId) {
    return (
      <div role="status" aria-label={t.loading.detail}>
        <SkeletonText lines={6} />
      </div>
    );
  }
  return <DetailBody key={requestId} {...props} detail={detail} />;
};

const DetailBody = ({
  detail,
  names,
  itemLabel,
  canAct,
  linkedBanner = null,
  onPrint,
}: ShipmentDetailPaneProps & { detail: ShipmentRequestDetail }) => {
  const hasShipment = (detail.shipments ?? []).length > 0;
  const [tab, setTab] = useState<DetailTab>(hasShipment ? 'shipment' : 'lines');
  const count = (n: number) => <span className="detail-section-count">{n}</span>;
  const items: { value: DetailTab; label: string; badge?: ReactNode; content: ReactNode }[] = [
    ...(hasShipment
      ? [
          {
            value: 'shipment' as const,
            label: tb.tabs.shipment,
            content: tab === 'shipment' && <ShipmentSection request={detail} canAct={canAct} />,
          },
        ]
      : []),
    {
      value: 'lines',
      label: tb.tabs.lines,
      badge: count(linesOf(detail).length),
      content: tab === 'lines' && <LinesTable detail={detail} itemLabel={itemLabel} />,
    },
    {
      value: 'lots',
      label: tb.tabs.lots,
      badge: count(pickedLotsOf(detail).length),
      content: tab === 'lots' && <LotsTable detail={detail} />,
    },
    {
      value: 'replacements',
      label: tb.tabs.replacements,
      badge: count(replacementsOf(detail).length),
      content: tab === 'replacements' && <ReplacementsTable detail={detail} />,
    },
    {
      value: 'unpicks',
      label: tb.tabs.unpicks,
      badge: count(unpicksOf(detail).length),
      content: tab === 'unpicks' && <UnpicksTable detail={detail} />,
    },
  ];

  return (
    <div className="shipment-detail">
      <div className="detail-section-head">
        <h3>{tb.detailTitle}</h3>
        <span className="detail-section-end">
          <Button
            variant={detail.completedShipment == null ? 'filled' : 'outlined'}
            leadingIcon={<Icon name="print" size={18} aria-hidden />}
            onClick={onPrint}
          >
            {t.detail.print}
          </Button>
        </span>
      </div>
      {linkedBanner}
      <DetailHead label={tb.detail} cells={headCells(detail, names)} />
      <CheckLine detail={detail} onGo={setTab} />
      <Tabs
        className="shipment-detail-tabs"
        size="sm"
        aria-label={tb.tabs.label}
        value={tab}
        onChange={(next) => {
          setTab(next as DetailTab);
        }}
        items={items}
      />
    </div>
  );
};
