import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState, type RefObject } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { formatBaseQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import { ListOrderFoot, sortByTime, type ListOrder } from '../../patterns/pop-list-order';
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
  findDirectLot,
  matchesDirectLot,
  needsReissueReason,
  PRINTED_RECENT,
  useDirectRegistrationLots,
  type DirectRegistrationLot,
  type FoundLot,
  type LabelState,
} from './direct-lots';
import { useDirectLabelPrint, type DirectPrintResult } from './direct-print';
import './uniform.css';

const t = messages.popDirectLotLabel;

/** 탭의 처음 정렬 — 종전 서버 차례(발행 대기 = 반영 오래된 순, 재발행 = 최근 발행 순). */
const defaultOrderOf = (state: LabelState): ListOrder =>
  state === 'UNPRINTED' ? 'oldest' : 'newest';

/** 공장 시각 `MM-DD HH:mm`. */
const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

interface ResultView {
  tone: PuToastTone;
  text: string;
}

/** 찍은 뒤 한 줄 — 분할 LOT 라벨과 같은 판정. */
const toResultView = (results: readonly DirectPrintResult[], isReprint: boolean): ResultView => {
  const count = (outcome: DirectPrintResult['outcome']) =>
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
    text: (isReprint ? t.result.reprinted : t.result.printed(printed)) + tail,
  };
};

/**
 * `P-06-03` 직접 등록 LOT 라벨 (POP) — omf-all-around#376. 분할 LOT 라벨(P-01-02)과 같은 모양이다.
 *
 * ```
 * ┌ 위 구획: LOT 번호 스캔 [직접 입력]                                                    ┐
 * ├ 아래 구획: [미출력 N | 출력됨]                          [전체 선택 (N건)] [선택 해제] ┤
 * │ 표: 선택 · LOT 번호 · 종류 · 품목 · 수량 · 위치 · 반영 시각 (출력됨: 출력 횟수 · 최근 발행) │
 * │                                                               총 N건 ‹ 1 / 2 ›        │
 * ├ 작업 줄: [라벨 N장 발행] / [재인쇄] ─────────────────────────────────────────────────┤
 * ```
 *
 * ⭐ 미출력은 여러 줄을 골라 한 장씩 찍고, 출력됨은 한 줄을 골라 사유와 함께 재인쇄한다.
 * ⭐ 스캔은 직접 등록 LOT 만 찾는다 — 입하·생산으로 만든 LOT 은 원래 화면에서 발행한다.
 */
export const PopDirectLotLabelScreen = () => {
  const { client } = useApiClient();
  const { workerNo, plantId = null } = usePopIdentity();
  const printing = useDirectLabelPrint(workerNo);

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [order, setOrder] = useState<ListOrder>(() => defaultOrderOf('UNPRINTED'));
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);
  const [scannedLot, setScannedLot] = useState<FoundLot | null>(null);

  const unprinted = useDirectRegistrationLots(plantId, 'UNPRINTED');
  const printed = useDirectRegistrationLots(tab === 'PRINTED' ? plantId : null, 'PRINTED');
  const current = tab === 'UNPRINTED' ? unprinted : printed;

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

  const unprintedCount = unprinted.data?.unprintedCount ?? null;
  const isPrintedTab = tab === 'PRINTED';

  /*
   * 표 차례 — 왼쪽 아래 [최신순 | 오래된순](사용자 지시 2026-12-02). 처음 값은 종전 서버 차례 그대로다: 발행 대기는 반영
   * 오래된 순, 재발행은 최근 발행 순. 발행 대기는 반영 시각, 재발행은 최근 발행 시각으로 견준다.
   */
  /* 스캔으로 찾은 LOT 이 받은 목록 밖(재발행 보기의 최근 것보다 오래됨)이면 맨 앞에 더한다 — 고르고 찍을 수 있게. */
  const all = useMemo(() => {
    const items = current.data?.items ?? [];
    return scannedLot === null ||
      scannedLot.state !== tab ||
      items.some((lot) => lot.lotId === scannedLot.lot.lotId)
      ? items
      : [scannedLot.lot, ...items];
  }, [current.data, scannedLot, tab]);
  /* 거르기 전의 표 차례 — 스캔으로 고른 줄의 쪽을 찾을 때도 이 차례를 쓴다(찾기 글을 비우면 표가 이 차례다). */
  const ordered = useMemo(
    () =>
      sortByTime(all, order, (lot) =>
        isPrintedTab ? (lot.labelIssue?.lastIssuedAt ?? lot.postedAt) : lot.postedAt,
      ),
    [all, order, isPrintedTab],
  );
  const rows = useMemo(
    () => ordered.filter((lot) => matchesDirectLot(lot, query)),
    [ordered, query],
  );
  const lotById = useMemo(() => new Map(all.map((lot) => [lot.lotId, lot] as const)), [all]);
  /* 찍는 차례도 서버 차례(미출력 = 오래된 순)를 따른다. */
  const chosen = all.filter((lot) => selected.has(lot.lotId));
  const chosenNeedingReason = chosen.filter(needsReissueReason);
  const asksReason = chosenNeedingReason.length > 0;
  const reasons = useReissueReasons(asksReason);
  const isBusy = printing.isRunning;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((lot) => selected.has(lot.lotId));

  const tableFitRef = useRef<HTMLDivElement>(null);
  /*
   * 탭 · 정렬 · 찾기 · 인쇄 중 안내가 바뀌면 진동 막기 천장을 푼다(pager `resetKey`, T054) — 인쇄 중 안내가 잠깐 자리를
   * 차지해 줄 수가 줄었다가, 안내가 사라진 뒤에도 그 줄 수에 묶여 아래가 비던 것을 막는다.
   */
  const pageSize = useFitTableRows(tableFitRef, {
    fallback: 5,
    resetKey: `${tab}|${order}|${query}|${String(printing.isRunning)}`,
  });
  const page = useClientPage(rows, pageSize);

  const chooseTab = (next: LabelState): void => {
    setTab(next);
    setOrder(defaultOrderOf(next));
    setSelected(new Set());
    setScanError(null);
    setQuery('');
    page.setPage(1);
  };

  /* 출력됨은 한 줄만 고른다 — 다시 누르면 푼다. */
  const toggle = (lotId: number): void => {
    setSelected((previous) => {
      if (isPrintedTab) return previous.has(lotId) ? new Set() : new Set([lotId]);

      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);

      return next;
    });
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((lot) => lot.lotId)) : new Set());
  };

  /*
   * 스캐너가 번호를 치고 Enter — 서버에 두 보기를 모두 묻는다. 찾으면 그 보기로 옮겨 고르고, 아니면 칸 아래에
   * 「직접 등록 LOT 이 아니다」를 알린다.
   */
  const submitScan = async (value: string): Promise<void> => {
    const code = value.trim();

    if (code === '' || plantId === null) return;

    const inView = all.find((lot) => lot.lotNo === code);

    if (inView !== undefined) {
      setSelected((previous) =>
        isPrintedTab ? new Set([inView.lotId]) : new Set([...previous, inView.lotId]),
      );
      setQuery('');
      setScanError(null);
      /* 서버 차례가 아니라 표 차례로 — [최신순]으로 바꾼 뒤 스캔해도 고른 줄이 있는 쪽을 보인다(PR #1857 리뷰). */
      page.showIndex(ordered.indexOf(inView));
      return;
    }

    let found;

    try {
      found = await findDirectLot(client, plantId, code);
    } catch {
      setQuery('');
      setScanError(t.search.lookupFailed);
      return;
    }

    if (found === null) {
      setQuery('');
      setScanError(t.search.notDirect);
      return;
    }

    /* 다른 보기에 있거나 아직 목록에 없다 — 그 보기로 옮겨 번호로 거른 뒤 고른다. 차례는 탭을 눌러 옮길 때와 같다. */
    setTab(found.state);
    setScannedLot(found);
    setOrder(defaultOrderOf(found.state));
    setSelected(new Set([found.lot.lotId]));
    setScanError(null);
    setQuery(found.lot.lotNo);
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
          ? t.bar.reprint
          : chosen.length === 0
            ? t.bar.printNone
            : t.bar.print(chosen.length)}
      </PuButton>
    </PuActionBar>
  );

  const list = current.isError ? (
    <PuEmpty icon="bad" title={t.empty.loadFailedTitle} hint={t.empty.loadFailedBody}>
      <PuButton
        onClick={() => {
          void current.refetch();
        }}
      >
        {t.empty.retry}
      </PuButton>
    </PuEmpty>
  ) : current.isPending && plantId !== null ? null : rows.length > 0 ? (
    <DirectLotTable
      lots={page.items}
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
    <main className="pop-ui pdl-screen" aria-label={t.title}>
      <h1 className="pdl-title">{t.title}</h1>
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

      <PuScreen className="pdl-body" actionBar={actionBar}>
        <PuStack fill>
          <PuSection className="pdl-top" grow={false}>
            <div className="pdl-scan">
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
                onSubmit={(value) => {
                  void submitScan(value);
                }}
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
            className="pdl-list"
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
                {isPrintedTab ? null : (
                  <PuButton
                    size="sm"
                    disabled={rows.length === 0 || allOn || isBusy}
                    onClick={() => {
                      selectAll(true);
                    }}
                  >
                    {t.bar.selectAll(rows.length)}
                  </PuButton>
                )}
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
            {isPrintedTab && printed.data?.truncated === true ? (
              <PuNote>{t.search.recentOnly(PRINTED_RECENT)}</PuNote>
            ) : null}
            {list}
            <ListOrderFoot
              className="pdl-foot"
              order={order}
              showOrder={rows.length > 0}
              onOrder={(next) => {
                setOrder(next);
                page.setPage(1);
              }}
            >
              <PuPager
                label={t.table.label}
                total={page.total}
                page={page.page}
                pages={page.pages}
                onPage={page.setPage}
              />
            </ListOrderFoot>
          </PuSection>
        </PuStack>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={reasons}
          count={chosen.length}
          needCount={isPrintedTab ? null : chosenNeedingReason.length}
          isReprint={isPrintedTab}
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

const DirectLotTable = ({
  lots,
  isPrinted,
  selected,
  isLocked,
  onToggle,
  fitRef,
}: {
  lots: readonly DirectRegistrationLot[];
  isPrinted: boolean;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (lotId: number) => void;
  fitRef: RefObject<HTMLDivElement | null>;
}) => (
  <div ref={fitRef} className="pdl-table" role="group" aria-label={t.table.label}>
    <div className="pu-table-wrap">
      <table className="pu-table">
        <thead>
          <tr>
            <th className="fit mid">{t.table.select}</th>
            <th className="fit">{t.table.lotNo}</th>
            {/* 종류 · 수량은 가운데, 품목은 코드 · 품목명 두 칸(사용자 지시 2026-12-02). */}
            <th className="fit mid">{t.table.lotType}</th>
            <th className="fit">{t.table.itemCode}</th>
            <th>{t.table.itemName}</th>
            <th className="fit mid">{t.table.qty}</th>
            <th>{t.table.place}</th>
            <th className="fit mid">{t.table.postedAt}</th>
            {isPrinted ? (
              <>
                <th className="fit mid">{t.table.issueCount}</th>
                <th className="fit mid">{t.table.lastIssuedAt}</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {lots.map((lot) => {
            const isChecked = selected.has(lot.lotId);

            return (
              <tr
                key={lot.lotId}
                className={isChecked ? 'is-on' : undefined}
                onClick={
                  isLocked
                    ? undefined
                    : () => {
                        onToggle(lot.lotId);
                      }
                }
              >
                <td className="fit mid">
                  <button
                    type="button"
                    role="checkbox"
                    className="pdl-box"
                    aria-checked={isChecked}
                    aria-label={t.table.choose(lot.lotNo)}
                    disabled={isLocked}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggle(lot.lotId);
                    }}
                  >
                    {isChecked ? <PuIcon name="check" /> : null}
                  </button>
                </td>
                <td className="fit pdl-lotcol">
                  <span className="pu-mono pdl-lotno" title={lot.lotNo}>
                    {lot.lotNo}
                  </span>
                  {lot.labelQtyChanged ? (
                    <>
                      {' '}
                      <PuChip tone="warn">{t.qtyChanged}</PuChip>
                    </>
                  ) : null}
                </td>
                <td className="fit mid">
                  <PuChip>{t.lotType[lot.lotTypeCode]}</PuChip>
                </td>
                <td className="fit">
                  <b className="pu-mono">{lot.item.itemCode}</b>
                </td>
                <td title={lot.item.itemName}>
                  <span className="pdl-one">{lot.item.itemName}</span>
                </td>
                <td className="fit mid">{formatBaseQty(lot.labelQty, lot.uomCode)}</td>
                <td title={lot.place ?? ''}>
                  <span className="pdl-one">{lot.place ?? '—'}</span>
                </td>
                <td className="fit mid">{shortAt(lot.postedAt)}</td>
                {isPrinted ? (
                  <>
                    <td className="fit mid">
                      {lot.labelIssue === null
                        ? '—'
                        : t.table.issueCountValue(lot.labelIssue.issueCount)}
                    </td>
                    <td className="fit mid">
                      {lot.labelIssue === null ? '—' : shortAt(lot.labelIssue.lastIssuedAt)}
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

/** 재인쇄 사유 창 — 분할 LOT 라벨과 같다. 머리 X 없이 사유 타일 + [취소] · [발행]. 사유를 골라야 켜진다. */
const ReasonDialog = ({
  reasons,
  count,
  needCount,
  isReprint,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  count: number;
  /** 미출력 탭에서 인쇄가 실패한 LOT 수 — 출력됨 탭이면 null. */
  needCount: number | null;
  isReprint: boolean;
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
            {isReprint ? t.bar.reprint : t.reasons.confirm(count)}
          </PuButton>
        </>
      }
    >
      <div className="pdl-reasons">
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={
            code === null ? (
              <PuChip tone="bad">
                {needCount === null ? t.reasons.need : t.reasons.needFailed(needCount)}
              </PuChip>
            ) : undefined
          }
        />
      </div>
    </PuDialog>
  );
};
