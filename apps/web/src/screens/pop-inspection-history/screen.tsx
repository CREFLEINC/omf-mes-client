import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState } from 'react';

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
import { useInspectionDetail, useInspectionHistory, useInspectionRounds } from './queries';
import '../pop-work-history/uniform.css';

const t = messages.popInspectionHistory;
const period = messages.popWorkHistory.period;

const LIST_FALLBACK = 6;

const JUDGMENT_TONE: Record<JudgmentCode, PuChipTone> = {
  ACCEPTED: 'ok',
  REJECTED: 'bad',
  HELD: 'warn',
};

const at = (value: string | null | undefined): string => listDateTimeText(value) ?? t.none;

/** 판정 칩 — 판정이 없을 때의 말은 자리마다 다르다(LOT 줄은 「미검사」, 의뢰는 「검사 중」). */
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

const itemText = (request: InspectionRequest): string =>
  request.itemName ?? request.itemCode ?? request.inspectionRequestNo;

/**
 * P-04-10 검사 이력 — 출하검사(OQC)에서 판정한 의뢰를 기간으로 찾아 LOT 별 판정을 본다(사용자 결정 2026-12-09 · 2차).
 * 짜임은 생산 「작업 이력」(P-02-17)과 같다 — 왼쪽 기간 · 검색 · 목록, 오른쪽 요약 + 표. 조회만 한다.
 *
 * ⚠ 판정은 「OQC 출하검사 판정」(P-04-06)에서 한다 — 이 화면에는 판정 · 재검사 단추를 두지 않는다.
 *
 * ```
 * ┌ [오늘 | 최근 7일 | 기간 선택] ┐┌ 품목명                                        [합격] ┐
 * │ [검색]                        ││ 출하 지시서 · 의뢰 번호 · 품목 코드 · 검사 수량 · 검사 일시 │
 * │ 검사 카드 …                   ││ 표: No. · LOT No. · 수량 · 판정 · 검사 일시 · 검사자 · 불량 유형 │
 * │                 총 N건 ‹ 1/3 ›││                                      총 N건 ‹ 1/2 › │
 * ```
 */
export const PopInspectionHistoryScreen = () => {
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
  const list = useInspectionHistory(chosenPeriod, q, page, size);
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));
  const selected = rows.find((row) => row.inspectionRequestId === selectedId) ?? null;

  const detail = useInspectionDetail(selected?.inspectionRequestId ?? null);
  const needsRounds = detail.data !== undefined && !isShipmentRequest(detail.data);
  const rounds = useInspectionRounds(selected?.inspectionRequestId ?? null, needsRounds);
  const lotRows = useMemo(
    () => lotRowsOf(detail.data, rounds.data ?? []),
    [detail.data, rounds.data],
  );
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
                  <InspectionCard
                    key={row.inspectionRequestId}
                    request={row}
                    isSelected={row.inspectionRequestId === selectedId}
                    onSelect={() => {
                      setSelectedId(row.inspectionRequestId);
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
              title={itemText(detail.data ?? selected)}
              meta={
                <JudgmentChip
                  judgment={requestJudgmentOf(detail.data ?? selected)}
                  pending={t.judgment.inProgress}
                />
              }
            >
              <InspectionSummary
                request={detail.data ?? selected}
                last={lastInspectionOf(lotRows)}
                uomCode={
                  (detail.data ?? selected).uomCode ?? uom.labelOf((detail.data ?? selected).uomId)
                }
              />
              <LotTable
                key={selected.inspectionRequestId}
                rows={lotRows}
                isPending={detail.isPending || (needsRounds && rounds.isPending)}
                isError={detail.isError || rounds.isError}
                uomCode={
                  (detail.data ?? selected).uomCode ?? uom.labelOf((detail.data ?? selected).uomId)
                }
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

const InspectionCard = ({
  request,
  isSelected,
  onSelect,
}: {
  request: InspectionRequest;
  isSelected: boolean;
  onSelect: () => void;
}) => {
  const item = itemText(request);
  const no = request.shipmentRequestNo ?? request.inspectionRequestNo;

  return (
    <div role="listitem" className="pwh-cell">
      <button
        type="button"
        className={puCx('pu-item pwh-item', isSelected && 'is-selected')}
        aria-pressed={isSelected}
        onClick={onSelect}
      >
        <span className="pu-item-top">
          <span className="no">{no}</span>
          <span className="chips">
            <JudgmentChip judgment={requestJudgmentOf(request)} pending={t.judgment.inProgress} />
          </span>
        </span>
        <span className="pu-item-sub pwh-item-sub">
          <span className="pwh-line">
            <b title={item}>{item}</b>
          </span>
          <span className="pwh-line">
            <span>{t.list.inspectedAt}</span>{' '}
            <b>{at(request.lastInspectedAt ?? request.confirmedAt)}</b>
            {request.pickedLotCount === undefined ? null : (
              <>
                <span>{t.list.lots}</span> <b>{t.list.lotCount(request.pickedLotCount)}</b>
              </>
            )}
          </span>
        </span>
      </button>
    </div>
  );
};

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

  /* 1024 단말에서는 품목 코드 · 검사 수량 칸을 접는다(`pwh-wide`). */
  return (
    <dl className="pu-kv pwh-summary">
      <dt>{t.detail.shipmentRequestNo}</dt>
      <dd className="pu-mono">{request.shipmentRequestNo ?? t.none}</dd>
      <dt>{t.detail.requestNo}</dt>
      <dd className="pu-mono">{request.inspectionRequestNo}</dd>
      <dt className="pwh-wide">{t.detail.itemCode}</dt>
      <dd className="pu-mono pwh-wide">{request.itemCode ?? t.none}</dd>
      <dt className="pwh-wide">{t.detail.qty}</dt>
      <dd className="pwh-wide">{formatBaseQty(request.pickedQty ?? request.targetQty, uomCode)}</dd>
      <dt>{t.detail.inspectedAt}</dt>
      <dd className="pwh-span">
        {inspector === null ? at(inspectedAt) : `${at(inspectedAt)} ${inspector}`}
      </dd>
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
                <th className="mid">{t.lots.lotNo}</th>
                <th className="fit mid">{t.lots.qty}</th>
                <th className="fit mid">{t.lots.judgment}</th>
                <th className="fit mid">{t.lots.inspectedAt}</th>
                <th className="mid pwh-wide">{t.lots.inspector}</th>
                <th className="mid pwh-wide">{t.lots.defects}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => {
                const defects = row.defects.length === 0 ? t.none : row.defects.join(', ');

                return (
                  <tr key={row.key}>
                    <td className="fit mid">{row.no}</td>
                    <td className="pwh-lotcol">
                      <span className="pwh-lotno">{row.lotNo ?? t.none}</span>
                    </td>
                    <td className="fit num">
                      {row.qty === null ? t.none : formatBaseQty(row.qty, uomCode)}
                    </td>
                    <td className="fit mid">
                      <JudgmentChip judgment={row.judgment} />
                    </td>
                    <td className="fit mid">{at(row.inspectedAt)}</td>
                    <td className="pwh-wide" title={row.inspectorName ?? ''}>
                      {row.inspectorName ?? t.none}
                    </td>
                    <td className="pwh-wide" title={defects}>
                      {defects}
                    </td>
                  </tr>
                );
              })}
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
