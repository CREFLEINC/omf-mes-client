import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState, type RefObject } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuDialog,
  PuEmpty,
  PuIcon,
  PuNote,
  PuPager,
  PuScanField,
  PuScreen,
  PuSection,
  PuSeg,
  PuStack,
  puToast,
  useClientPage,
  useFitTableRows,
  type PuToastTone,
} from '../../patterns/pop-uniform';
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
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import {
  findByCode,
  matchesTool,
  needsReissueReason,
  useToolLabelList,
  type LabelState,
  type ToolLabelRow,
} from './tool-labels';
import { useToolLabelPrint, type ToolPrintResult } from './tool-print';
import './uniform.css';

const t = messages.popToolLabel;

/** 공장 시각 `MM-DD HH:mm`. */
const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

interface ResultView {
  tone: PuToastTone;
  text: string;
}

/** 찍은 뒤 한 줄 — 직접 등록 LOT 라벨과 같은 판정. */
const toResultView = (results: readonly ToolPrintResult[], isReprint: boolean): ResultView => {
  const count = (outcome: ToolPrintResult['outcome']) =>
    results.filter((each) => each.outcome === outcome).length;
  const printed = count('printed');
  const failed = count('printFailed');
  const notSent = count('notSent');
  const issueFailed = results.filter((each) => each.outcome === 'issueFailed');

  if (count('issueForbidden') > 0) return { tone: 'bad', text: t.result.forbidden };

  const tail = [
    issueFailed.length > 0
      ? t.result.issueFailed(issueFailed.length, issueFailed[0]?.message ?? '')
      : '',
    notSent > 0 ? t.result.notSent(notSent) : '',
  ].join('');

  if (failed > 0) {
    return { tone: 'warn', text: t.result.partial(results.length, printed, failed) + tail };
  }

  if (printed === 0) return { tone: 'bad', text: tail.trim() };

  return {
    tone: tail === '' ? 'ok' : 'warn',
    text: (isReprint ? t.result.reprinted(printed) : t.result.printed(printed)) + tail,
  };
};

/**
 * `P-05-03` 금형 QR 라벨 발행 (POP) — 사용자 지시 2026-12-11. 직접 등록 LOT 라벨(P-06-03)과 같은 모양이다.
 *
 * ```
 * ┌ 위 구획: 툴코드 또는 툴명 스캔 [직접 입력]                                              ┐
 * ├ 아래 구획: [발행 대기 N | 재발행]                           [전체 선택 (N건)] [선택 해제] ┤
 * │ 표: 선택 · 툴코드 · 툴명 · 도구 유형 · 캐비티 수 (재발행: 발행 횟수 · 최근 발행)            │
 * │                                                                  총 N건 ‹ 1 / 2 ›     │
 * ├ 작업 줄: [라벨 N장 발행] / [N장 재인쇄] ─────────────────────────────────────────────────┤
 * ```
 *
 * ⭐ 설계보다 앞선 화면이다(P-06-01 과 같은 길). 서버는 툴 QR 라벨(`TOOL_LABEL` · 대상 `MOLD`) 발행 · 인쇄 결과 보고 ·
 *    발행 요약을 이미 단말에 연다(대상 툴이 단말 공장의 것일 때). 화면 코드는 툴 사용실적(P-05-01) · 비가동(P-05-02)
 *    다음 번호다.
 * ⭐ QR 에는 툴코드만 싣는다 — 툴 사용실적(P-05-01)이 그 QR 을 스캔한다.
 * ⭐ 두 보기 모두 여러 줄을 골라 한 장씩 찍는다. 발행한 적 있는 툴이 섞이면 사유를 받은 뒤에 찍는다.
 */
export const PopToolLabelScreen = () => {
  const { workerNo } = usePopIdentity();
  const printing = useToolLabelPrint(workerNo);
  const list = useToolLabelList();

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);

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

  const isPrintedTab = tab === 'PRINTED';
  const all = useMemo(() => list.data?.rows ?? [], [list.data]);
  const inTab = useMemo(() => all.filter((row) => row.state === tab), [all, tab]);
  const rows = useMemo(() => inTab.filter((row) => matchesTool(row, query)), [inTab, query]);
  const unprintedCount = list.data?.unprintedCount ?? null;

  /* 찍는 차례는 표 차례(툴코드 순)를 따른다. */
  const chosen = inTab.filter((row) => selected.has(row.moldId));
  const asksReason = chosen.some(needsReissueReason);
  const reasons = useReissueReasons(asksReason);
  const isBusy = printing.isRunning;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((row) => selected.has(row.moldId));

  const tableFitRef = useRef<HTMLDivElement>(null);
  const pageSize = useFitTableRows(tableFitRef, {
    fallback: 5,
    resetKey: `${tab}|${query}|${String(printing.isRunning)}`,
  });
  const page = useClientPage(rows, pageSize);

  const chooseTab = (next: LabelState): void => {
    setTab(next);
    setSelected(new Set());
    setScanError(null);
    setQuery('');
    page.setPage(1);
  };

  const toggle = (moldId: number): void => {
    setSelected((previous) => {
      const next = new Set(previous);

      if (next.has(moldId)) next.delete(moldId);
      else next.add(moldId);

      return next;
    });
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((row) => row.moldId)) : new Set());
  };

  /*
   * 스캐너가 툴코드를 치고 Enter — 목록에서 같은 툴코드를 찾는다. 지금 보기에 있으면 고르고 그 줄이 든 쪽을 보인다.
   * 다른 보기에 있으면 그 보기로 옮겨 툴코드로 거른 뒤 고른다. 없으면 칸 아래에 알린다.
   */
  const submitScan = (value: string): void => {
    const code = value.trim();

    if (code === '') return;

    const found = findByCode(all, code);

    if (found === undefined) {
      setQuery('');
      setScanError(t.search.notFound);
      return;
    }

    setScanError(null);

    if (found.state === tab) {
      setSelected((previous) => new Set([...previous, found.moldId]));
      setQuery('');
      page.showIndex(inTab.indexOf(found));
      return;
    }

    setTab(found.state);
    setSelected(new Set([found.moldId]));
    setQuery(found.toolCode);
    page.setPage(1);
  };

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const results = await printing.run(chosen, {
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    const view = toResultView(results, isPrintedTab);

    puToast(view.text, view.tone);
  };

  const actionBar = (
    <PuActionBar label={t.bar.label}>
      <PuButton
        variant="primary"
        icon="print"
        disabled={!canPrint}
        onClick={() => {
          if (asksReason) setReasonOpen(true);
          else void startPrint(null);
        }}
      >
        {isPrintedTab
          ? chosen.length === 0
            ? t.bar.reprintNone
            : t.bar.reprint(chosen.length)
          : chosen.length === 0
            ? t.bar.printNone
            : t.bar.print(chosen.length)}
      </PuButton>
    </PuActionBar>
  );

  const body = list.isError ? (
    <PuEmpty icon="bad" title={t.empty.loadFailedTitle} hint={t.empty.loadFailedBody}>
      <PuButton
        onClick={() => {
          void list.refetch();
        }}
      >
        {t.empty.retry}
      </PuButton>
    </PuEmpty>
  ) : list.isPending ? null : rows.length > 0 ? (
    <ToolTable
      rows={page.items}
      isPrinted={isPrintedTab}
      selected={selected}
      isLocked={isBusy}
      onToggle={toggle}
      fitRef={tableFitRef}
    />
  ) : query.trim() !== '' ? (
    <PuEmpty
      icon="search"
      title={t.empty.searchTitle(isPrintedTab ? t.tabs.printed : t.tabs.unprinted)}
      hint={t.empty.searchNone}
    />
  ) : isPrintedTab ? (
    <PuEmpty icon="print" title={t.empty.printedTitle} hint={t.empty.printedBody} />
  ) : (
    <PuEmpty icon="box" title={t.empty.unprintedTitle} hint={t.empty.unprintedBody} />
  );

  return (
    <main className="pop-ui ptl-screen" aria-label={t.title}>
      <h1 className="ptl-title">{t.title}</h1>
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

      <PuScreen className="ptl-body" actionBar={actionBar}>
        <PuStack fill>
          <PuSection className="ptl-top" grow={false}>
            <div className="ptl-scan">
              <PuScanField
                label={t.search.label}
                value={query}
                disabled={isBusy}
                error={scanError}
                manual={{ search: true }}
                onChange={(value) => {
                  setQuery(value);
                  setScanError(null);
                  page.setPage(1);
                }}
                onSubmit={submitScan}
              >
                {query.trim() === '' ? null : (
                  <PuNote
                    action={
                      <PuButton
                        size="sm"
                        onClick={() => {
                          setQuery('');
                          page.setPage(1);
                        }}
                      >
                        {t.search.clearFilter}
                      </PuButton>
                    }
                  >
                    {t.search.filtered(query.trim())}
                  </PuNote>
                )}
              </PuScanField>
            </div>
          </PuSection>

          <PuSection
            className="ptl-list"
            head={
              <PuSeg
                label={t.tabs.label}
                value={tab}
                options={(['UNPRINTED', 'PRINTED'] as const).map((each) => ({
                  value: each,
                  disabled: isBusy,
                  label:
                    each === 'UNPRINTED' ? (
                      <>
                        {t.tabs.unprinted}
                        <PuCount>{unprintedCount === null ? '?' : unprintedCount}</PuCount>
                      </>
                    ) : (
                      t.tabs.printed
                    ),
                }))}
                onChange={(next) => {
                  if (next !== tab) chooseTab(next);
                }}
              />
            }
            meta={
              <>
                <PuButton
                  size="sm"
                  disabled={rows.length === 0 || allOn || isBusy}
                  onClick={() => {
                    selectAll(true);
                  }}
                >
                  {t.bar.selectAll(rows.length)}
                </PuButton>
                <PuButton
                  size="sm"
                  disabled={chosen.length === 0 || isBusy}
                  onClick={() => {
                    selectAll(false);
                  }}
                >
                  {t.bar.clearSelection}
                </PuButton>
              </>
            }
          >
            {printing.progress === null ? null : (
              <PuNote live>
                {t.bar.running(printing.progress.done + 1, printing.progress.total)}
              </PuNote>
            )}
            {body}
            <PuPager
              label={t.table.label}
              total={page.total}
              page={page.page}
              pages={page.pages}
              onPage={page.setPage}
            />
          </PuSection>
        </PuStack>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={reasons}
          count={chosen.length}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startPrint(code);
          }}
        />
      ) : null}
    </main>
  );
};

const ToolTable = ({
  rows,
  isPrinted,
  selected,
  isLocked,
  onToggle,
  fitRef,
}: {
  rows: readonly ToolLabelRow[];
  isPrinted: boolean;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (moldId: number) => void;
  fitRef: RefObject<HTMLDivElement | null>;
}) => (
  <div ref={fitRef} className="ptl-table" role="group" aria-label={t.table.label}>
    <div className="pu-table-wrap">
      <table className="pu-table">
        <thead>
          <tr>
            <th className="fit mid">{t.table.select}</th>
            <th className="fit">{t.table.toolCode}</th>
            <th>{t.table.toolName}</th>
            <th className="fit mid">{t.table.toolType}</th>
            <th className="fit mid">{t.table.cavityCount}</th>
            {isPrinted ? (
              <>
                <th className="fit mid">{t.table.issueCount}</th>
                <th className="fit mid">{t.table.lastIssuedAt}</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isChecked = selected.has(row.moldId);

            return (
              <tr
                key={row.moldId}
                className={isChecked ? 'is-on' : undefined}
                onClick={
                  isLocked
                    ? undefined
                    : () => {
                        onToggle(row.moldId);
                      }
                }
              >
                <td className="fit mid">
                  <button
                    type="button"
                    role="checkbox"
                    className="ptl-box"
                    aria-checked={isChecked}
                    aria-label={t.table.choose(row.toolCode)}
                    disabled={isLocked}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggle(row.moldId);
                    }}
                  >
                    {isChecked ? <PuIcon name="check" /> : null}
                  </button>
                </td>
                <td className="fit ptl-codecol">
                  <span className="pu-mono ptl-code" title={row.toolCode}>
                    {row.toolCode}
                  </span>
                  {!isPrinted && row.labelIssue !== null ? (
                    <>
                      {' '}
                      <PuChip tone="warn">{t.table.printFailed}</PuChip>
                    </>
                  ) : null}
                </td>
                <td title={row.toolName}>
                  <span className="ptl-one">{row.toolName}</span>
                </td>
                <td className="fit mid">{row.toolTypeName}</td>
                <td className="fit mid">{row.cavityCount}</td>
                {isPrinted ? (
                  <>
                    <td className="fit mid">
                      {row.labelIssue === null
                        ? '–'
                        : t.table.issueCountValue(row.labelIssue.issueCount)}
                    </td>
                    <td className="fit mid">
                      {row.labelIssue?.lastIssuedAt == null
                        ? '–'
                        : shortAt(row.labelIssue.lastIssuedAt)}
                    </td>
                  </>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

/** 재인쇄 사유 창 — 직접 등록 LOT 라벨과 같다. 머리 X 없이 사유 타일 + [취소] · [재인쇄]. 사유를 골라야 켜진다. */
const ReasonDialog = ({
  reasons,
  count,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  count: number;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);

  return (
    <PuDialog
      title={t.reasons.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{messages.popUniform.dialog.cancel}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={code === null}
            onClick={() => {
              if (code !== null) onConfirm(code);
            }}
          >
            {t.reasons.confirm(count)}
          </PuButton>
        </>
      }
    >
      <div className="ptl-reasons">
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={code === null ? <PuChip tone="bad">{t.reasons.need}</PuChip> : undefined}
        />
      </div>
    </PuDialog>
  );
};
