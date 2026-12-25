import { messages } from '@omf-mes/i18n';
import { useMemo, useState, type ReactNode } from 'react';

import { formatBaseQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import {
  PuButton,
  PuChip,
  PuEmpty,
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
  isShipmentRequest,
  lastInspectionOf,
  lotRowsOf,
  requestJudgmentOf,
  type InspectionLotRow,
  type InspectionRequest,
  type JudgmentCode,
} from './history-rows';
import {
  useFinalJudgments,
  useInspectionDetail,
  useInspectionHistory,
  useInspectionRounds,
} from './queries';
import './uniform.css';

const t = messages.popInspectionHistory;
const period = messages.popWorkHistory.period;

const JUDGMENT_TONE: Record<JudgmentCode, PuChipTone> = {
  ACCEPTED: 'ok',
  REJECTED: 'bad',
  HELD: 'warn',
};

export const at = (value: string | null | undefined): string => listDateTimeText(value) ?? t.none;

const JudgmentChip = ({
  judgment,
  pending = t.judgment.notInspected,
}: {
  judgment: JudgmentCode | null;
  pending?: string;
}) =>
  judgment === null ? (
    <PuChip tone="idle">{pending}</PuChip>
  ) : (
    <PuChip tone={JUDGMENT_TONE[judgment]}>{t.judgment[judgment]}</PuChip>
  );

const RequestJudgmentChip = ({
  request,
  finalJudgments,
}: {
  request: InspectionRequest;
  finalJudgments: ReadonlyMap<number, string>;
}) => {
  const judgment = requestJudgmentOf(request, finalJudgments);

  if (judgment === null && request.statusCode === 'COMPLETED') return null;

  return <JudgmentChip judgment={judgment} pending={t.judgment.inProgress} />;
};

const itemText = (request: InspectionRequest): string =>
  request.itemName ?? request.itemCode ?? request.inspectionRequestNo;

export const TouchInspectionHistory = () => {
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

  const list = useInspectionHistory(chosenPeriod, q);
  const rows = list.data?.items ?? [];
  const finalJudgments = useFinalJudgments(
    rows.filter((row) => !isShipmentRequest(row)).map((row) => row.inspectionRequestId),
  );
  const selected = rows.find((row) => row.inspectionRequestId === selectedId) ?? null;

  const detail = useInspectionDetail(selected?.inspectionRequestId ?? null);
  const needsRounds = detail.data !== undefined && !isShipmentRequest(detail.data);
  const rounds = useInspectionRounds(selected?.inspectionRequestId ?? null, needsRounds);
  const lotRows = useMemo(
    () => lotRowsOf(detail.data, rounds.data ?? []),
    [detail.data, rounds.data],
  );
  const uom = useUomLookup();
  const shown = detail.data ?? selected;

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
      <h1 className="pih-title">{t.title}</h1>

      <PuScreen>
        <PuStack fill>
          <div className="pih-filter">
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
            <div className="pih-search">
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

          <div className="pih-cols">
            <PuSection bodyClassName="pih-body" title={t.list.label} label={t.list.label}>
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
                      <InspectionCard
                        key={row.inspectionRequestId}
                        request={row}
                        finalJudgments={finalJudgments}
                        isSelected={row.inspectionRequestId === selectedId}
                        onSelect={() => {
                          setSelectedId(row.inspectionRequestId);
                        }}
                      />
                    ))}
                  </div>
                </PuScrollList>
              )}
            </PuSection>

            {shown === null ? (
              <PuSection bodyClassName="pih-body">
                <PuEmpty icon="list" title={t.detail.awaiting} />
              </PuSection>
            ) : (
              <PuSection
                bodyClassName="pih-body"
                title={itemText(shown)}
                meta={<RequestJudgmentChip request={shown} finalJudgments={finalJudgments} />}
              >
                <InspectionSummary
                  request={shown}
                  last={lastInspectionOf(lotRows)}
                  uomCode={shown.uomCode ?? uom.labelOf(shown.uomId)}
                />
                <LotTable
                  key={shown.inspectionRequestId}
                  rows={lotRows}
                  isPending={detail.isPending || (needsRounds && rounds.isPending)}
                  isError={detail.isError || rounds.isError}
                  uomCode={shown.uomCode ?? uom.labelOf(shown.uomId)}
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

const InspectionCard = ({
  request,
  finalJudgments,
  isSelected,
  onSelect,
}: {
  request: InspectionRequest;
  finalJudgments: ReadonlyMap<number, string>;
  isSelected: boolean;
  onSelect: () => void;
}) => {
  const item = itemText(request);

  return (
    <div role="listitem" data-scroll-row={request.inspectionRequestId}>
      <button
        type="button"
        className={puCx('pu-item pih-item', isSelected && 'is-selected')}
        aria-pressed={isSelected}
        onClick={onSelect}
      >
        <span className="top">
          <b title={item}>{item}</b>
          <RequestJudgmentChip request={request} finalJudgments={finalJudgments} />
        </span>
        <span className="sub">
          <span>{request.shipmentRequestNo ?? request.inspectionRequestNo}</span>
          <span>{at(request.lastInspectedAt ?? request.confirmedAt)}</span>
        </span>
        {request.pickedLotCount === undefined ? null : (
          <span className="sub">
            <span>{t.list.lots}</span>
            <span>{t.list.lotCount(request.pickedLotCount)}</span>
          </span>
        )}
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

const InspectionSummary = ({
  request,
  last,
  uomCode,
}: {
  request: InspectionRequest;
  last: { inspectedAt: string; inspectorName: string | null } | null;
  uomCode: string | null;
}) => {
  const inspectedAt = last?.inspectedAt ?? request.lastInspectedAt ?? request.confirmedAt;
  const inspector = last?.inspectorName ?? null;

  return (
    <dl className="pih-summary">
      <Fact label={t.detail.itemCode}>{request.itemCode ?? t.none}</Fact>
      <Fact label={t.detail.qty}>
        {formatBaseQty(request.pickedQty ?? request.targetQty, uomCode)}
      </Fact>
      <Fact label={t.detail.inspectedAt}>
        {inspector === null ? at(inspectedAt) : `${at(inspectedAt)} ${inspector}`}
      </Fact>
      <Fact label={t.detail.shipmentRequestNo}>{request.shipmentRequestNo ?? t.none}</Fact>
      <Fact label={t.detail.requestNo}>{request.inspectionRequestNo}</Fact>
    </dl>
  );
};

const LotTable = ({
  rows,
  isPending,
  isError,
  uomCode,
}: {
  rows: readonly InspectionLotRow[];
  isPending: boolean;
  isError: boolean;
  uomCode: string | null;
}) => {
  if (isError) return <PuEmpty icon="bad" title={t.detail.loadFailed} />;
  if (isPending) return null;
  if (rows.length === 0) return <PuEmpty icon="list" title={t.lots.empty} />;

  return (
    <PuScrollList className="table" label={t.lots.label} total={rows.length}>
      <table className="pu-table lg" aria-label={t.lots.label}>
        <colgroup>
          <col className="pih-col-no" />
          <col className="pih-col-lot" />
          <col className="pih-col-qty" />
          <col className="pih-col-judgment" />
          <col className="pih-col-at" />
          <col className="pih-col-inspector" />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{t.lots.no}</th>
            <th scope="col">{t.lots.lotNo}</th>
            <th scope="col">{t.lots.qty}</th>
            <th scope="col">{t.lots.judgment}</th>
            <th scope="col">{t.lots.inspectedAt}</th>
            <th scope="col">{t.lots.inspector}</th>
            <th scope="col">{t.lots.defects}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-scroll-row={row.key}>
              <td className="mid">{row.no}</td>
              <td>{row.lotNo === null ? t.none : <PuLotNo lotNo={row.lotNo} />}</td>
              <td className="num">
                <b>{row.qty === null ? t.none : formatBaseQty(row.qty, uomCode)}</b>
              </td>
              <td className="mid">
                <JudgmentChip judgment={row.judgment} />
              </td>
              <td className="mid">{at(row.inspectedAt)}</td>
              <td title={row.inspectorName ?? undefined}>{row.inspectorName ?? t.none}</td>
              <td className="pih-defects">
                {row.defects.length === 0 ? t.none : row.defects.join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PuScrollList>
  );
};
