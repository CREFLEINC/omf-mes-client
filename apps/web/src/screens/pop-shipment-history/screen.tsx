import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { formatBaseQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import {
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuNote,
  PuPager,
  PuScreen,
  PuSection,
  PuSeg,
  puCx,
  useClientPage,
  useFitCount,
  useFitTableRows,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { workerText } from '../pop-work-history/history-rows';
import {
  shortDate,
  todayPeriod,
  weekPeriod,
  type Period,
  type PeriodKind,
} from '../pop-work-history/period';
import { PeriodDialog } from '../pop-work-history/period-dialog';
import { useUomLookup } from '../production-result/uom-lookup';
import {
  lotRowsOf,
  useShipmentDetail,
  useShipmentHistory,
  type Shipment,
  type ShipmentLotRow,
} from './queries';
import '../pop-work-history/uniform.css';

const t = messages.popShipmentHistory;
const period = messages.popWorkHistory.period;

const LIST_FALLBACK = 6;

const STATUS_NAMES: Record<string, string> = t.status;

const statusOf = (shipment: Shipment): { text: string; tone: PuChipTone } => ({
  text: STATUS_NAMES[shipment.statusCode] ?? shipment.statusCode,
  tone:
    shipment.statusCode === 'CANCELLED'
      ? 'bad'
      : shipment.statusCode === 'CONFIRMED'
        ? 'ok'
        : 'idle',
});

const at = (value: string | null | undefined): string => listDateTimeText(value) ?? t.none;

const customerText = (shipment: Shipment): string =>
  shipment.customer?.partnerName ?? shipment.customer?.partnerCode ?? t.none;

/**
 * P-04-09 출하 이력 — 출하를 마친 전표를 기간으로 찾아 고객 · 품목 · LOT 을 본다(사용자 결정 2026-12-09 · 2차).
 * 짜임은 생산 「작업 이력」(P-02-17)과 같다 — 왼쪽 기간 · 검색 · 목록, 오른쪽 요약 + 표. 조회만 한다.
 *
 * ```
 * ┌ [오늘 | 최근 7일 | 기간 선택] ┐┌ 고객 이름                                   [확정] ┐
 * │ [검색]                        ││ 출하 번호 · 출하 지시서 · S/O · 납품처 · 출하 일시   │
 * │ 출하 카드 …                   ││ 표: No. · 품목 코드 · 품목명 · LOT No. · 수량 · 검사 │
 * │                 총 N건 ‹ 1/3 ›││                                    총 N건 ‹ 1/2 › │
 * ```
 */
export const PopShipmentHistoryScreen = () => {
  const [periodKind, setPeriodKind] = useState<PeriodKind>('week');
  const [customPeriod, setCustomPeriod] = useState<Period | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const chosenPeriod =
    periodKind === 'custom' && customPeriod !== null
      ? customPeriod
      : periodKind === 'today'
        ? todayPeriod()
        : weekPeriod();
  const q = search.trim();

  const listFitRef = useRef<HTMLDivElement>(null);
  const size = useFitCount(listFitRef, { fallback: LIST_FALLBACK });
  const list = useShipmentHistory(chosenPeriod, q, page, size);
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));
  const selected = rows.find((row) => row.shipmentId === selectedId) ?? null;

  const detail = useShipmentDetail(selected?.shipmentId ?? null);
  const uom = useUomLookup();

  const resetList = (): void => {
    setPage(1);
    setSelectedId(null);
  };

  const choosePeriod = (next: PeriodKind): void => {
    if (next === 'custom') {
      setPeriodOpen(true);
      return;
    }
    setPeriodKind(next);
    resetList();
  };

  return (
    <main className="pop-shell pop-ui pwh-root" aria-label={t.title}>
      <h1 className="pwh-title">{t.title}</h1>

      <PuScreen>
        <PuCols variant="list">
          <PuSection
            className="pwh-list"
            bodyClassName="pwh-list-body"
            label={t.list.label}
            head={
              <PuSeg<PeriodKind>
                label={period.label}
                value={periodKind}
                onChange={choosePeriod}
                options={[
                  { value: 'today', label: period.today },
                  { value: 'week', label: period.week },
                  {
                    value: 'custom',
                    label:
                      periodKind === 'custom' && customPeriod !== null
                        ? period.range(shortDate(customPeriod.from), shortDate(customPeriod.to))
                        : period.custom,
                  },
                ]}
              />
            }
          >
            <PuSearchBox
              className="pwh-search"
              label={t.search}
              value={search}
              onChange={(value) => {
                setSearch(value);
                resetList();
              }}
            />

            <div className="pwh-list-area">
              {list.isError ? (
                <PuNote
                  tone="bad"
                  action={
                    <PuButton
                      size="sm"
                      onClick={() => {
                        void list.refetch();
                      }}
                    >
                      {t.list.retry}
                    </PuButton>
                  }
                >
                  {t.list.loadFailed}
                </PuNote>
              ) : rows.length === 0 && !list.isPending ? (
                <PuEmpty
                  icon="list"
                  title={q === '' ? t.list.empty : t.list.emptySearch}
                  {...(q === '' ? {} : { hint: t.list.emptySearchHint })}
                />
              ) : null}

              {/* 한 쪽 건수를 재는 칸 — 늘 그려 두고 줄이 없을 때만 감춘다. */}
              <div
                ref={listFitRef}
                className="pu-list pu-fit pwh-list-rows"
                role="list"
                aria-label={t.list.label}
                style={rows.length > 0 ? undefined : { display: 'none' }}
              >
                {rows.map((row) => (
                  <ShipmentCard
                    key={row.shipmentId}
                    shipment={row}
                    isSelected={row.shipmentId === selectedId}
                    onSelect={() => {
                      setSelectedId(row.shipmentId);
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="pwh-foot">
              <PuPager
                label={t.list.label}
                total={total}
                page={page}
                pages={pages}
                onPage={(next) => {
                  setPage(next);
                  setSelectedId(null);
                }}
              />
            </div>
          </PuSection>

          {selected === null ? (
            <PuSection className="pwh-side">
              <PuEmpty icon="list" title={t.detail.awaiting} />
            </PuSection>
          ) : (
            <PuSection
              className="pwh-side"
              bodyClassName="pwh-body"
              title={customerText(selected)}
              meta={<PuChip tone={statusOf(selected).tone}>{statusOf(selected).text}</PuChip>}
            >
              <ShipmentSummary shipment={detail.data ?? selected} />
              <LotTable
                key={selected.shipmentId}
                rows={lotRowsOf(detail.data)}
                isPending={detail.isPending}
                isError={detail.isError}
                uomCodeOf={uom.labelOf}
              />
            </PuSection>
          )}
        </PuCols>
      </PuScreen>

      {isPeriodOpen ? (
        <PeriodDialog
          initial={customPeriod ?? chosenPeriod}
          onCancel={() => {
            setPeriodOpen(false);
          }}
          onConfirm={(next) => {
            setPeriodOpen(false);
            setCustomPeriod(next);
            setPeriodKind('custom');
            resetList();
          }}
        />
      ) : null}
    </main>
  );
};

const ShipmentCard = ({
  shipment,
  isSelected,
  onSelect,
}: {
  shipment: Shipment;
  isSelected: boolean;
  onSelect: () => void;
}) => {
  const status = statusOf(shipment);
  const customer = customerText(shipment);

  return (
    <div role="listitem" className="pwh-cell">
      <button
        type="button"
        className={puCx('pu-item pwh-item', isSelected && 'is-selected')}
        aria-pressed={isSelected}
        onClick={onSelect}
      >
        <span className="pu-item-top">
          <span className="no">{shipment.shipmentNo}</span>
          <span className="chips">
            <PuChip tone={status.tone}>{status.text}</PuChip>
          </span>
        </span>
        <span className="pu-item-sub pwh-item-sub">
          <span className="pwh-line">
            <b title={customer}>{customer}</b>
          </span>
          <span className="pwh-line">
            <span>{t.list.shippedAt}</span> <b>{at(shipment.shippedAt)}</b>
            <span>{t.list.request}</span> <b>{shipment.shipmentRequestNo ?? t.none}</b>
          </span>
        </span>
      </button>
    </div>
  );
};

const ShipmentSummary = ({ shipment }: { shipment: Shipment }) => {
  const worker = workerText(
    shipment.completedWorker?.workerName,
    shipment.completedWorker?.workerNo,
  );
  const shipTo = shipment.shipTo?.partnerName ?? shipment.shipTo?.partnerCode ?? null;

  /* 1024 단말에서는 S/O · 납품처 칸을 접는다(`pwh-wide`). */
  return (
    <dl className="pu-kv pwh-summary">
      <dt>{t.detail.shipmentNo}</dt>
      <dd className="pu-mono">{shipment.shipmentNo}</dd>
      <dt>{t.detail.requestNo}</dt>
      <dd className="pu-mono">{shipment.shipmentRequestNo ?? t.none}</dd>
      <dt className="pwh-wide">{t.detail.salesOrderNo}</dt>
      <dd className="pu-mono pwh-wide">{shipment.salesOrderNo ?? t.none}</dd>
      <dt className="pwh-wide">{t.detail.shipTo}</dt>
      <dd className="pwh-wide">{shipTo ?? t.none}</dd>
      <dt>{t.detail.shippedAt}</dt>
      <dd className="pwh-span">
        {worker === null ? at(shipment.shippedAt) : `${at(shipment.shippedAt)} ${worker}`}
      </dd>
    </dl>
  );
};

const LotTable = ({
  rows,
  isPending,
  isError,
  uomCodeOf,
}: {
  rows: readonly ShipmentLotRow[];
  isPending: boolean;
  isError: boolean;
  uomCodeOf: (uomId: number | undefined) => string | null;
}) => {
  const fitRef = useRef<HTMLDivElement>(null);
  const size = useFitTableRows(fitRef, { fallback: 6, resetKey: 'lots' });
  const page = useClientPage(rows, size);

  if (isError || isPending || rows.length === 0) {
    return (
      <div className="pwh-table">
        {isError ? (
          <PuEmpty icon="bad" title={t.detail.loadFailed} />
        ) : isPending ? null : (
          <PuEmpty icon="list" title={t.lots.empty} />
        )}
      </div>
    );
  }

  return (
    <>
      <div ref={fitRef} className="pwh-table" role="group" aria-label={t.lots.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit mid">{t.lots.no}</th>
                <th className="fit mid">{t.lots.itemCode}</th>
                <th className="mid pwh-wide">{t.lots.itemName}</th>
                <th className="mid">{t.lots.lotNo}</th>
                <th className="fit mid">{t.lots.qty}</th>
                <th className="fit mid">{t.lots.inspection}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => (
                <tr key={row.key}>
                  <td className="fit mid">{row.no}</td>
                  <td className="fit">
                    <span className="pu-mono">{row.itemCode}</span>
                  </td>
                  <td className="pwh-wide" title={row.itemName}>
                    <b>{row.itemName}</b>
                  </td>
                  <td className="pwh-lotcol">
                    <span className="pwh-lotno">{row.lotNo ?? t.none}</span>
                  </td>
                  <td className="fit num">{formatBaseQty(row.qty, uomCodeOf(row.uomId))}</td>
                  <td className="fit mid">
                    {row.oqcPassed ? <PuChip tone="ok">{t.lots.passed}</PuChip> : t.none}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pwh-foot">
        <PuPager
          label={t.lots.label}
          total={page.total}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </div>
    </>
  );
};
