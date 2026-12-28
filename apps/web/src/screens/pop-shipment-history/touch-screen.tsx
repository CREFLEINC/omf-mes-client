import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { formatBaseQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import {
  PuButton,
  PuChip,
  PuEmpty,
  PuItemName,
  PuLotNo,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  puCx,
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
import './uniform.css';

const t = messages.popShipmentHistory;
const period = messages.popWorkHistory.period;

export const STATUS_NAMES: Record<string, string> = t.status;

const statusOf = (shipment: Shipment): { text: string; tone: PuChipTone } => ({
  text: STATUS_NAMES[shipment.statusCode] ?? shipment.statusCode,
  tone:
    shipment.statusCode === 'CANCELLED'
      ? 'bad'
      : shipment.statusCode === 'CONFIRMED'
        ? 'ok'
        : 'idle',
});

export const at = (value: string | null | undefined): string => listDateTimeText(value) ?? t.none;

export const customerText = (shipment: Shipment): string =>
  shipment.customer?.partnerName ?? shipment.customer?.partnerCode ?? t.none;

export const TouchShipmentHistory = () => {
  const [periodKind, setPeriodKind] = useState<PeriodKind>('week');
  const [customPeriod, setCustomPeriod] = useState<Period | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const chosenPeriod =
    periodKind === 'custom' && customPeriod !== null
      ? customPeriod
      : periodKind === 'today'
        ? todayPeriod()
        : weekPeriod();
  const q = search.trim();

  const list = useShipmentHistory(chosenPeriod, q);
  const rows = list.data?.items ?? [];
  const selected = rows.find((row) => row.shipmentId === selectedId) ?? null;

  const detail = useShipmentDetail(selected?.shipmentId ?? null);
  const uom = useUomLookup();

  const choosePeriod = (next: PeriodKind): void => {
    if (next === 'custom') {
      setPeriodOpen(true);
      return;
    }
    setPeriodKind(next);
    setSelectedId(null);
  };

  return (
    <main className="pop-ui pu-wh" aria-label={t.title}>
      <h1 className="psh-title">{t.title}</h1>

      <PuScreen>
        <PuStack fill>
          <div className="psh-filter">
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
            <div className="psh-search">
              <PuSearchBox
                bare
                label={t.search}
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setSelectedId(null);
                }}
              />
            </div>
          </div>

          <div className="psh-cols">
            <PuSection bodyClassName="psh-body" title={t.list.label} label={t.list.label}>
              {list.isError ? (
                <PuNote
                  tone="bad"
                  action={
                    <PuButton
                      size="sm"
                      onClick={() => {
                        void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch());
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

              {rows.length > 0 && (
                <PuScrollList
                  key={`${chosenPeriod.from}|${chosenPeriod.to}|${q}`}
                  label={t.list.label}
                  total={list.data?.total ?? 0}
                  onNearEnd={() => {
                    if (list.hasNextPage && !list.isFetching && !list.isError)
                      void list.fetchNextPage();
                  }}
                >
                  <div className="pu-list" role="list" aria-label={t.list.label}>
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
                </PuScrollList>
              )}
            </PuSection>

            {selected === null ? (
              <PuSection bodyClassName="psh-body">
                <PuEmpty icon="list" title={t.detail.awaiting} />
              </PuSection>
            ) : (
              <PuSection
                bodyClassName="psh-body"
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
          </div>
        </PuStack>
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
            setSelectedId(null);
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

  return (
    <div role="listitem" data-scroll-row={shipment.shipmentId}>
      <button
        type="button"
        className={puCx('pu-item psh-item', isSelected && 'is-selected')}
        aria-pressed={isSelected}
        onClick={onSelect}
      >
        <span className="top">
          <b>{customerText(shipment)}</b>
          <PuChip tone={status.tone}>{status.text}</PuChip>
        </span>
        <span className="sub">
          <span>{shipment.shipmentNo}</span>
          <span>{at(shipment.shippedAt)}</span>
        </span>
        <span className="sub">
          <span>{t.list.request}</span>
          <span>{shipment.shipmentRequestNo ?? t.none}</span>
        </span>
      </button>
    </div>
  );
};

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

const ShipmentSummary = ({ shipment }: { shipment: Shipment }) => {
  const worker = workerText(
    shipment.completedWorker?.workerName,
    shipment.completedWorker?.workerNo,
  );

  return (
    <dl className="psh-summary">
      <Fact label={t.detail.shipTo}>
        {shipment.shipTo?.partnerName ?? shipment.shipTo?.partnerCode ?? t.none}
      </Fact>
      <Fact label={t.detail.shippedAt}>
        {worker === null ? at(shipment.shippedAt) : `${at(shipment.shippedAt)} ${worker}`}
      </Fact>
      <Fact label={t.detail.salesOrderNo}>{shipment.salesOrderNo ?? t.none}</Fact>
      <Fact label={t.detail.shipmentNo}>{shipment.shipmentNo}</Fact>
      <Fact label={t.detail.requestNo}>{shipment.shipmentRequestNo ?? t.none}</Fact>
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
  if (isError) return <PuEmpty icon="bad" title={t.detail.loadFailed} />;
  if (rows.length === 0) return isPending ? null : <PuEmpty icon="list" title={t.lots.empty} />;

  return (
    <PuScrollList className="table" label={t.lots.label} total={rows.length}>
      <table className="pu-table lg" aria-label={t.lots.label}>
        <colgroup>
          <col className="psh-col-no" />
          <col />
          <col className="psh-col-lot" />
          <col className="psh-col-qty" />
          <col className="psh-col-inspection" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{t.lots.no}</th>
            <th scope="col">{t.lots.item}</th>
            <th scope="col">{t.lots.lotNo}</th>
            <th scope="col">{t.lots.qty}</th>
            <th scope="col">{t.lots.inspection}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-scroll-row={row.key}>
              <td className="mid">{row.no}</td>
              <td>
                <PuItemName code={row.itemCode} name={row.itemName} />
              </td>
              <td>{row.lotNo === null ? t.none : <PuLotNo lotNo={row.lotNo} />}</td>
              <td className="num">
                <b>{formatBaseQty(row.qty, uomCodeOf(row.uomId))}</b>
              </td>
              <td className="mid">
                {row.oqcPassed ? <PuChip tone="ok">{t.lots.passed}</PuChip> : t.none}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PuScrollList>
  );
};
