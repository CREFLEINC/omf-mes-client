import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { listDateTimeText } from '../../patterns/pop-list-order';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuEmpty,
  PuIcon,
  PuNote,
  PuPager,
  PuScreen,
  PuSection,
  PuSeg,
  PuStack,
  puCx,
  puToast,
  useFitTableRows,
  type PuChipTone,
  type PuToastTone,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import {
  usePrinters,
  useReissueReasons,
  useShellSelectsPrinter,
} from '../pop-material-lot-label/queries';
import {
  shortDate,
  todayPeriod,
  weekPeriod,
  type Period,
  type PeriodKind,
} from '../pop-work-history/period';
import { PeriodDialog } from '../pop-work-history/period-dialog';
import { ReprintReasonDialog } from '../pop-work-history/reprint-dialog';
import { useUomLookup } from '../production-result/uom-lookup';
import {
  LABEL_TYPES,
  SEARCH_MAX_LENGTH,
  useLabelHistory,
  type DocumentIssue,
  type LabelType,
} from './queries';
import { canReprintIssue, useLabelReprint, type LabelReprintResult } from './reprint';
import './uniform.css';

const t = messages.popLabelHistory;
const period = messages.popWorkHistory.period;
const history = messages.popWorkHistory;

type TypeChoice = 'ALL' | LabelType;
type OutcomeChoice = 'ALL' | 'FAILED';

const OUTCOME_TONE: Record<DocumentIssue['printOutcome'], PuChipTone> = {
  SUCCEEDED: 'ok',
  FAILED: 'bad',
  PENDING: 'idle',
};

const isLabelType = (code: string): code is LabelType =>
  (LABEL_TYPES as readonly string[]).includes(code);

const at = (value: string | null | undefined): string => listDateTimeText(value) ?? t.none;

/** LOT 번호는 `|` 뒤에서만 줄을 바꾼다 — 좁은 화면에서 번호가 아무 데서나 꺾이지 않게. */
const TargetText = ({ text }: { text: string }) => {
  const parts = text.split('|');

  return (
    <span className="plh-target" title={text}>
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < parts.length - 1 ? (
            <>
              |<wbr />
            </>
          ) : null}
        </span>
      ))}
    </span>
  );
};

const resultViewOf = (
  results: readonly LabelReprintResult[],
): { text: string; tone: PuToastTone } => {
  const printed = results.filter((result) => result.outcome === 'printed').length;
  const failed = results.find(
    (result) => result.outcome !== 'printed' && result.outcome !== 'notSent',
  );

  if (failed === undefined) return { text: history.result.printed(printed), tone: 'ok' };

  const reason =
    failed.outcome === 'issueForbidden'
      ? history.result.forbidden
      : failed.outcome === 'printFailed'
        ? history.result.printFailed(failed.message ?? '')
        : history.result.issueFailed(failed.message ?? '');

  return printed === 0
    ? { text: reason, tone: 'bad' }
    : {
        text: `${history.result.partial(printed, results.length - printed)} ${reason}`,
        tone: 'bad',
      };
};

/**
 * P-06-04 라벨 발행 이력 — 이 단말 공장에서 찍은 라벨(자재 LOT · 생산 LOT · 위치)을 기간 · 종류 · 결과로 찾아본다
 * (사용자 결정 2026-12-09).
 *
 * ```
 * ┌ 기간 [오늘 | 최근 7일 | 기간 선택]  라벨 [전체 | 자재 LOT | 생산 LOT | 위치]  결과 [전체 | 실패]  [검색] ┐
 * ├ 표: 발행 일시 · 라벨 · 대상 · 품목 코드 · 품목명 · 발행 회차 · 재발행 사유 · 작업자 · 결과               ┤
 * │                                                                              총 N건 ‹ 1 / 3 ›        │
 * ├─────────────────────────────────────────────────────────────────────────── [라벨 재출력] ┤
 * ```
 *
 * ⭐ 고른 줄은 그 라벨의 원래 화면과 같은 판으로 다시 찍는다 — 사유는 매번 고른다. 다시 찍을 수 없는 줄
 *    (폐번된 LOT 등)에는 선택 칸이 없다. 고른 것은 조건 · 쪽을 바꾸면 풀린다.
 */
export const PopLabelHistoryScreen = () => {
  const { workerNo } = usePopIdentity();
  const uom = useUomLookup();
  const reprint = useLabelReprint(workerNo, uom.labelOf);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);
  const [periodKind, setPeriodKind] = useState<PeriodKind>('week');
  const [customPeriod, setCustomPeriod] = useState<Period | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [type, setType] = useState<TypeChoice>('ALL');
  const [outcome, setOutcome] = useState<OutcomeChoice>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const chosenPeriod =
    periodKind === 'custom' && customPeriod !== null
      ? customPeriod
      : periodKind === 'today'
        ? todayPeriod()
        : weekPeriod();
  const q = search.trim().slice(0, SEARCH_MAX_LENGTH);

  const fitRef = useRef<HTMLDivElement>(null);
  const size = useFitTableRows(fitRef, {
    fallback: 10,
    resetKey: `${chosenPeriod.from}|${chosenPeriod.to}|${type}|${outcome}|${q}`,
  });
  const list = useLabelHistory(
    {
      period: chosenPeriod,
      type: type === 'ALL' ? null : type,
      failedOnly: outcome === 'FAILED',
      q,
    },
    page,
    size,
  );
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));

  const reprintable = useMemo(() => rows.filter(canReprintIssue), [rows]);
  const chosen = reprintable.filter((row) => picked.has(row.documentIssueLogId));
  const allOn = reprintable.length > 0 && chosen.length === reprintable.length;
  const isBusy = reprint.isRunning;
  const reasons = useReissueReasons(isReasonOpen);

  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const headPrinter = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  ).printer;

  /* 조건을 바꾸면 1쪽부터 — 고른 줄은 그 쪽의 것이라 함께 푼다. */
  const goFirst = (): void => {
    setPage(1);
    setPicked(new Set());
  };

  const toggle = (id: number): void => {
    setPicked((previous) => {
      const next = new Set(previous);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  };

  const startReprint = async (reasonCode: string): Promise<void> => {
    const results = await reprint.run(chosen, {
      reissueReasonCode: reasonCode,
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
    });

    if (results.length === 0) return;
    setPicked(new Set());

    const view = resultViewOf(results);

    puToast(view.text, view.tone);
  };

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        reprintable.length === 0 ? undefined : (
          <span className="plh-picked">
            {t.bar.selected} <b>{chosen.length}</b> / {reprintable.length}
          </span>
        )
      }
    >
      <PuButton
        variant="primary"
        icon="print"
        disabled={chosen.length === 0 || workerNo === null || isBusy}
        onClick={() => {
          setReasonOpen(true);
        }}
      >
        {history.bar.reprint}
      </PuButton>
    </PuActionBar>
  );

  const choosePeriod = (next: PeriodKind): void => {
    if (next === 'custom') {
      setPeriodOpen(true);
      return;
    }
    setPeriodKind(next);
    goFirst();
  };

  return (
    <main className="pop-ui plh-screen" aria-label={t.title}>
      <h1 className="plh-title">{t.title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isBusy}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name);
          }}
        />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="plh-body" actionBar={actionBar}>
        <PuStack fill>
          <PuSection className="plh-filter" grow={false} label={t.filter.label}>
            <div className="plh-filter-row">
              <div className="plh-group">
                <span className="plh-name">{t.filter.period}</span>
                <PuSeg<PeriodKind>
                  label={t.filter.period}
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
              </div>
              <div className="plh-group">
                <span className="plh-name">{t.filter.type}</span>
                <PuSeg<TypeChoice>
                  label={t.filter.type}
                  value={type}
                  onChange={(next) => {
                    setType(next);
                    goFirst();
                  }}
                  options={[
                    { value: 'ALL', label: t.filter.all },
                    ...LABEL_TYPES.map((each) => ({ value: each, label: t.types[each] })),
                  ]}
                />
              </div>
              <div className="plh-group">
                <span className="plh-name">{t.filter.outcome}</span>
                <PuSeg<OutcomeChoice>
                  label={t.filter.outcome}
                  value={outcome}
                  onChange={(next) => {
                    setOutcome(next);
                    goFirst();
                  }}
                  options={[
                    { value: 'ALL', label: t.filter.all },
                    { value: 'FAILED', label: t.filter.failedOnly },
                  ]}
                />
              </div>
              <div className="plh-search">
                <PuSearchBox
                  label={t.filter.search}
                  value={search}
                  onChange={(value) => {
                    setSearch(value);
                    goFirst();
                  }}
                />
              </div>
            </div>
          </PuSection>

          <PuSection className="plh-list" bodyClassName="plh-list-body" label={t.table.label}>
            {list.isError ? (
              <PuEmpty icon="bad" title={t.empty.loadFailed}>
                <PuButton
                  onClick={() => {
                    void list.refetch();
                  }}
                >
                  {t.empty.retry}
                </PuButton>
              </PuEmpty>
            ) : rows.length === 0 && !list.isPending ? (
              <PuEmpty icon="print" title={q === '' ? t.empty.title : t.empty.searchTitle} />
            ) : null}

            {reprint.progress === null ? null : (
              <PuNote live>
                {history.bar.running(reprint.progress.done + 1, reprint.progress.total)}
              </PuNote>
            )}

            {/* 쪽당 줄 수를 재는 칸 — 늘 그려 두고 줄이 없을 때만 감춘다. */}
            <div
              ref={fitRef}
              className="plh-table"
              role="group"
              aria-label={t.table.label}
              style={rows.length > 0 && !list.isError ? undefined : { display: 'none' }}
            >
              <div className="pu-table-wrap">
                <table className="pu-table">
                  <thead>
                    <tr>
                      <th className="fit mid">
                        <button
                          type="button"
                          role="checkbox"
                          className="plh-box"
                          aria-checked={allOn}
                          aria-label={t.table.selectAll}
                          disabled={isBusy || reprintable.length === 0}
                          onClick={() => {
                            setPicked(
                              allOn
                                ? new Set()
                                : new Set(reprintable.map((row) => row.documentIssueLogId)),
                            );
                          }}
                        >
                          {allOn ? <PuIcon name="check" /> : null}
                        </button>
                      </th>
                      <th className="fit">{t.table.issuedAt}</th>
                      <th className="fit">{t.table.type}</th>
                      <th>{t.table.target}</th>
                      <th className="fit">{t.table.itemCode}</th>
                      <th className="plh-wide">{t.table.itemName}</th>
                      <th className="fit">{t.table.issueSeq}</th>
                      <th className="fit plh-wide">{t.table.reason}</th>
                      <th>{t.table.worker}</th>
                      <th className="fit">{t.table.outcome}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const isPickable = canReprintIssue(row);
                      const isChecked = picked.has(row.documentIssueLogId);
                      const target = row.lotNo ?? row.target.displayName;

                      return (
                        <tr
                          key={row.documentIssueLogId}
                          className={puCx(isPickable && 'is-pick', isChecked && 'is-selected')}
                          onClick={
                            isBusy || !isPickable
                              ? undefined
                              : () => {
                                  toggle(row.documentIssueLogId);
                                }
                          }
                        >
                          <td className="fit mid">
                            {isPickable ? (
                              <button
                                type="button"
                                role="checkbox"
                                className="plh-box"
                                aria-checked={isChecked}
                                aria-label={t.table.select(target)}
                                disabled={isBusy}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  toggle(row.documentIssueLogId);
                                }}
                              >
                                {isChecked ? <PuIcon name="check" /> : null}
                              </button>
                            ) : null}
                          </td>
                          <td className="fit mid">{at(row.issuedAt)}</td>
                          <td className="fit mid">
                            <PuChip>
                              {isLabelType(row.documentTypeCode)
                                ? t.types[row.documentTypeCode]
                                : row.documentTypeCode}
                            </PuChip>
                          </td>
                          <td className="plh-targetcol">
                            <TargetText text={target} />
                          </td>
                          <td className="fit">
                            <span className="pu-mono">{row.itemCode ?? t.none}</span>
                          </td>
                          <td className="plh-wide" title={row.itemName ?? ''}>
                            <b>{row.itemName ?? t.none}</b>
                          </td>
                          <td className="fit mid">{t.table.issueSeqValue(row.issueSeq)}</td>
                          <td className="fit mid plh-wide">{row.reissueReasonName ?? t.none}</td>
                          <td title={row.issuedByName}>{row.issuedByName}</td>
                          <td className="fit mid">
                            <PuChip tone={OUTCOME_TONE[row.printOutcome]}>
                              {t.outcome[row.printOutcome]}
                            </PuChip>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="plh-foot">
              <PuPager
                label={t.table.label}
                total={total}
                page={page}
                pages={pages}
                onPage={(next) => {
                  setPage(next);
                  setPicked(new Set());
                }}
              />
            </div>
          </PuSection>
        </PuStack>
      </PuScreen>

      {isReasonOpen ? (
        <ReprintReasonDialog
          reasons={reasons}
          target={t.bar.target(chosen.length)}
          printerName={headPrinter?.printerName ?? null}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startReprint(code);
          }}
        />
      ) : null}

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
            goFirst();
          }}
        />
      ) : null}
    </main>
  );
};
