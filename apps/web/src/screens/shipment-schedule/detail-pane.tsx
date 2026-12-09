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

/** 고객 · 납품처 — 목록 · 거래처 선택 칸과 같은 「코드 · 이름」(partnerOptionLabel). 상세가 이름을 안 실으면 참조 목록 값. */
const partnerText = (
  partner: { partnerCode: string; partnerName: string } | null | undefined,
  fallback: string,
): string => (partner == null ? fallback : partnerOptionLabel(partner));

/**
 * 머리 「출고 창고」 — 창고(공장)가 하나면 그것만, 둘 이상이면 창고마다 그 라인 번호. 줄 창고가 하나도 없으면 옛 지시서 —
 * 「창고 미지정」과 그 뜻(ⓘ).
 */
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
      /* 출하 완료를 어디서 하는지는 「진행」 옆 ⓘ(관리웹 정리 시안 A). */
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
      /* 한 줄 — 길면 말줄임, 커서를 두면 전체(코드 · 이름이 두 줄로 꺾이던 것). */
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
      /* 사업부 없는 공장의 옛 지시서는 배지(빈 곳 ⑨). */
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
  /** 라인 번호 — 누르면 `tab` 으로 간다. */
  lines: number[];
  tab: DetailTab;
}

/** 라인 번호 모음 — 같은 번호는 한 번, 작은 것부터. */
const lineList = (nos: readonly number[]): string =>
  [...new Set(nos)].sort((a, b) => a - b).join(', ');

/**
 * 남은 일 — 막는 이유를 갈래별 한 항목으로 묶는다(진짜 이슈 먼저, #342). 피킹 부족은 모자란 수량 합, LOT 갈래는 LOT 수.
 * 항목마다 라인 번호를 달아 누르면 그 탭으로 간다.
 */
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
    } else if (code === 'NOT_INSPECTED' || code === 'REJECTED' || code === 'HELD') {
      items.push({ key: code, text: tk.lots[code](entry.count), lines: entry.lines, tab: 'lots' });
    } else if (code === 'SALES_ORDER_LINE_CANCELLED') {
      items.push({ key: code, text: tk.salesOrderCancelled, lines: entry.lines, tab: 'lines' });
    }
  }
  return items;
};

/** 할 일 문장 — 남은 일 줄 끝 ⓘ 에 모은다(종전 「출하 완료까지 남은 일」 띠의 문장). */
const howTo = (detail: ShipmentRequestDetail): string =>
  remainingBlockers(detail.completionBlockers ?? [])
    .map((blocker) =>
      blocker.code === 'ALREADY_COMPLETED'
        ? t.detail.blockers.ALREADY_COMPLETED
        : t.detail.blockers[blocker.code](blockerTarget(blocker)),
    )
    .join(' ');

/**
 * 남은 일 한 줄(입하/입고 작업 기록 상세의 마감 점검 줄 · 검사 판정 띠와 같은 생김새 `.iqc-verdict-band`). 머리 표 바로 아래에서
 * 「무엇이 남았나」를 말한다 — 출하 완료(초록) · 편성 전 · 일부 편성 · 남은 일 n건(진짜 이슈가 있으면 빨강, 정상 진행만이면 회색) ·
 * 출하 완료 준비됨(초록).
 */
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
  /** 고른 지시서. 없으면 「고르세요」 안내. */
  requestId: number | null;
  detail: ShipmentRequestDetail | undefined;
  error: unknown;
  onRetry: () => void;
  /** 상세 응답에 고객 · 납품처가 비어 올 때 쓸 이름(참조 목록). */
  names: { customer: string; shipToPartner: string };
  itemLabel: (itemId: number) => ItemCodeName | null;
  /** 「출하 취소(송신 전)」 권한 — [출하] 탭의 취소 · 확정 단추. */
  canAct: boolean;
  /** 결재함 · 옛 주소로 들어왔을 때 맨 위 띠(FR-021). */
  linkedBanner?: ReactNode;
  onPrint: () => void;
}

/**
 * 출하작업지시 상세(사용자 결정 2026-12-09 안 A) — 오른쪽 구획. 머리 표 → 남은 일 한 줄 → 탭([출하] · [출하 품목] · [피킹 LOT] ·
 * [교체 이력] · [피킹 취소]). 종전 오른쪽 덮개 창(720px · 내용 2,300px)을 대신한다. **보기만 한다** — 출하 완료는 POP 에서만,
 * 취소 · 확정은 [출하] 탭에서(권한이 있을 때).
 */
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
  /* 고른 지시서가 바뀌면 탭도 처음으로 — 앞 지시서에서 고른 탭이 남지 않게. */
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
        {/* [지시서 인쇄] — 완료 뒤에는 다시 찍기용이라 보조 단추(시안 ⑨). */}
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
