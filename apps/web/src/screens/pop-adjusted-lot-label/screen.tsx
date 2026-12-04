import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState, type RefObject } from 'react';

import { renderTsplPreview } from '../../patterns/label/tspl-preview';
import { formatBaseQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { useApiClient } from '../../patterns/api-context';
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
import { useWarehouses } from '../pop-stock-inquiry/queries';
import {
  findAdjustedLot,
  matchesAdjustedLot,
  useAdjustedLots,
  type AdjustedLotLabel,
  type LabelState,
} from './adjusted-lots';
import {
  adjustedLabelBytes,
  nextIssueSeqOf,
  useAdjustedLabelPrint,
  type AdjustedPrintResult,
} from './adjusted-print';
import './uniform.css';

const t = messages.popAdjustedLotLabel;

/** 공장 시각 `MM-DD HH:mm`. */
const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

interface ResultView {
  tone: PuToastTone;
  text: string;
}

/** 찍은 뒤 한 줄 — 직접 등록 LOT 라벨과 같은 판정에 「재고 없음」·「수량 바뀜」을 더했다. */
export const toResultView = (
  results: readonly AdjustedPrintResult[],
  isReprint: boolean,
  qtyText: (result: AdjustedPrintResult) => string,
): ResultView => {
  const count = (outcome: AdjustedPrintResult['outcome']) =>
    results.filter((each) => each.outcome === outcome).length;
  const printed = count('printed');
  const failed = count('printFailed');
  const notSent = count('notSent');
  const noStock = count('noStock');
  const issueFailed = results.filter((each) => each.outcome === 'issueFailed');
  const changed = results.filter((each) => each.outcome === 'printed' && each.changedQty !== null);

  if (count('issueForbidden') > 0) {
    return {
      tone: 'bad',
      text:
        results.find((each) => each.outcome === 'issueForbidden')?.message ??
        t.result.issueFailed(1, ''),
    };
  }

  const tail = [
    ...changed.map((each) => t.result.changed(each.lotNo, qtyText(each))),
    noStock > 0 ? t.result.noStock(noStock) : '',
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
 * `P-06-04` 수량 변경 라벨 (창고 POP) — omf-all-around#408.
 *
 * ```
 * ┌ 위: 창고(단말 고정) · LOT 번호 스캔 [직접 입력] ─────────────┬ 오른쪽: 라벨 미리보기 ┐
 * ├ [출력 대기 N | 출력 완료]            [전체 선택] [선택 해제] │  고른 LOT 이 찍힐 모양  │
 * │ 표: 선택 · 구분 · 품목 코드 · LOT 번호 · 라벨 수량(예전→지금) │                        │
 * │     · 위치 · 조정 사유 · 바뀐 시각 (출력 완료: 최근 출력)      │                        │
 * ├ 작업 줄: [라벨 출력 (N)] / [재출력] ─────────────────────────┴───────────────────────┤
 * ```
 *
 * ⭐ 출력 대기는 여러 줄을 골라 사유를 묻지 않고 찍는다 — 서버가 실사·조정 사유로 이력을 남긴다.
 *    출력 완료는 한 줄을 골라 사람이 고른 재출력 사유(훼손·분실 등)로 다시 찍는다.
 * ⭐ 창고는 단말의 것만 본다. 창고가 없는 POP 은 안내만 보이고 목록을 부르지 않는다.
 */
export const PopAdjustedLotLabelScreen = () => {
  const { client } = useApiClient();
  const { workerNo, warehouseId = null } = usePopIdentity();
  const hasWarehouse = warehouseId !== null;
  const warehouses = useWarehouses();
  const warehouse = warehouses.data?.find((each) => each.warehouseId === warehouseId);
  const printing = useAdjustedLabelPrint(workerNo);

  const [tab, setTab] = useState<LabelState>('PENDING');
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [focusId, setFocusId] = useState<number | null>(null);
  const [isReasonOpen, setReasonOpen] = useState(false);

  const pending = useAdjustedLots(hasWarehouse, 'PENDING');
  const done = useAdjustedLots(hasWarehouse && tab === 'DONE', 'DONE');
  const current = tab === 'PENDING' ? pending : done;
  const isDoneTab = tab === 'DONE';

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

  const all = useMemo(() => current.data?.items ?? [], [current.data]);
  const rows = useMemo(() => all.filter((lot) => matchesAdjustedLot(lot, query)), [all, query]);
  const chosen = all.filter((lot) => selected.has(lot.lotId));
  const reasons = useReissueReasons(isDoneTab && chosen.length > 0);
  const isBusy = printing.isRunning;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((lot) => selected.has(lot.lotId));
  /* 미리보기 — 마지막으로 누른 줄, 없으면 고른 첫 줄. */
  const previewLot =
    all.find((lot) => lot.lotId === focusId && selected.has(lot.lotId)) ?? chosen[0] ?? null;

  const tableFitRef = useRef<HTMLDivElement>(null);
  const pageSize = useFitTableRows(tableFitRef, {
    fallback: 5,
    resetKey: `${tab}|${query}|${String(printing.isRunning)}`,
  });
  const page = useClientPage(rows, pageSize);

  const chooseTab = (next: LabelState): void => {
    setTab(next);
    setSelected(new Set());
    setFocusId(null);
    setScanError(null);
    setQuery('');
    page.setPage(1);
  };

  /* 출력 완료는 한 줄만 고른다 — 다시 누르면 푼다. */
  const toggle = (lotId: number): void => {
    setSelected((previous) => {
      if (isDoneTab) return previous.has(lotId) ? new Set() : new Set([lotId]);

      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);

      return next;
    });
    setFocusId(lotId);
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((lot) => lot.lotId)) : new Set());
    setFocusId(null);
  };

  /* 스캐너가 번호를 치고 Enter — 보이는 목록에 있으면 고르고, 아니면 서버에 두 보기를 묻는다. */
  const submitScan = async (value: string): Promise<void> => {
    const code = value.trim();

    if (code === '' || !hasWarehouse) return;

    const inView = all.find((lot) => lot.lotNo === code);

    if (inView !== undefined) {
      setSelected((previous) =>
        isDoneTab ? new Set([inView.lotId]) : new Set([...previous, inView.lotId]),
      );
      setFocusId(inView.lotId);
      setQuery('');
      setScanError(null);
      page.showIndex(all.indexOf(inView));
      return;
    }

    let found;

    try {
      found = await findAdjustedLot(client, code);
    } catch {
      setQuery('');
      setScanError(t.search.lookupFailed);
      return;
    }

    if (found === null) {
      setQuery('');
      setScanError(t.search.notFound);
      return;
    }

    setTab(found.state);
    setSelected(new Set([found.lot.lotId]));
    setFocusId(found.lot.lotId);
    setScanError(null);
    setQuery(found.lot.lotNo);
    page.setPage(1);
  };

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const byId = new Map(chosen.map((lot) => [lot.lotId, lot] as const));
    const results = await printing.run(chosen, {
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    setFocusId(null);
    const view = toResultView(results, isDoneTab, (result) =>
      formatBaseQty(result.changedQty ?? 0, byId.get(result.lotId)?.uomCode ?? ''),
    );

    puToast(view.text, view.tone);
  };

  const actionBar = (
    <PuActionBar label={t.bar.label}>
      <PuButton
        variant="primary"
        icon="print"
        disabled={!canPrint}
        onClick={() => {
          if (isDoneTab) setReasonOpen(true);
          else void startPrint(null);
        }}
      >
        {isDoneTab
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
  ) : current.isPending ? null : rows.length > 0 ? (
    <AdjustedLotTable
      lots={page.items}
      isDone={isDoneTab}
      selected={selected}
      isLocked={isBusy}
      onToggle={toggle}
      fitRef={tableFitRef}
    />
  ) : query.trim() !== '' ? (
    <PuEmpty
      icon="search"
      title={t.empty.searchTitle(isDoneTab ? t.tabs.done : t.tabs.pending)}
      hint={t.empty.searchNone}
    />
  ) : isDoneTab ? (
    <PuEmpty icon="print" title={t.empty.doneTitle} hint={t.empty.doneBody} />
  ) : (
    <PuEmpty icon="box" title={t.empty.pendingTitle} hint={t.empty.pendingBody} />
  );

  const pendingCount = pending.data?.pendingCount ?? null;

  return (
    <main className="pop-ui pal-screen" aria-label={t.title}>
      <h1 className="pal-title">{t.title}</h1>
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

      <PuScreen className="pal-body" actionBar={hasWarehouse ? actionBar : undefined}>
        {hasWarehouse ? (
          <div className="pal-cols">
            <PuStack fill className="pal-main">
              <PuSection className="pal-top" grow={false}>
                <div className="pal-wh" aria-label={t.warehouse.label}>
                  <span className="pu-label">{t.warehouse.label}</span>
                  <span className="pal-wh-value">
                    {warehouse === undefined ? (
                      String(warehouseId)
                    ) : (
                      <>
                        <b className="pu-mono">{warehouse.warehouseCode}</b>{' '}
                        {warehouse.warehouseName}
                      </>
                    )}
                  </span>
                </div>
                <div className="pal-scan">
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
                className="pal-list"
                head={
                  <PuSeg
                    label={t.tabs.label}
                    value={tab}
                    options={(['PENDING', 'DONE'] as const).map((each) => ({
                      value: each,
                      disabled: isBusy,
                      label:
                        each === 'PENDING' ? (
                          <>
                            {t.tabs.pending}
                            <PuCount>{pendingCount === null ? '?' : pendingCount}</PuCount>
                          </>
                        ) : (
                          t.tabs.done
                        ),
                    }))}
                    onChange={(next) => {
                      if (next !== tab) chooseTab(next);
                    }}
                  />
                }
                meta={
                  <>
                    {isDoneTab ? null : (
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
                {list}
                <PuPager
                  label={t.table.label}
                  total={page.total}
                  page={page.page}
                  pages={page.pages}
                  onPage={page.setPage}
                />
              </PuSection>
            </PuStack>

            <PuSection className="pal-preview" title={t.preview.title}>
              {previewLot === null ? (
                <PuEmpty icon="print" title={t.preview.awaiting} />
              ) : (
                <LabelPreviewImage lot={previewLot} />
              )}
            </PuSection>
          </div>
        ) : (
          <PuEmpty icon="bad" title={t.warehouse.missingTitle} hint={t.warehouse.missingBody} />
        )}
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={reasons}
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

/** 고른 LOT 이 찍힐 모양 — 인쇄와 같은 바이트(`adjustedLabelBytes`)를 그린다. 회차는 다음 회차로 어림한다. */
const LabelPreviewImage = ({ lot }: { lot: AdjustedLotLabel }) => {
  const src = useMemo(() => renderTsplPreview(adjustedLabelBytes(lot, nextIssueSeqOf(lot))), [lot]);

  return (
    <div className="pal-preview-body">
      <div className="pal-preview-lot">
        <b className="pu-mono">{lot.lotNo}</b>
        <span>{lot.item.itemCode}</span>
      </div>
      {src === null ? (
        <PuNote>{t.preview.unavailable}</PuNote>
      ) : (
        <img className="pal-preview-img" src={src} alt={lot.lotNo} />
      )}
      <PuNote>{t.preview.note}</PuNote>
    </div>
  );
};

const AdjustedLotTable = ({
  lots,
  isDone,
  selected,
  isLocked,
  onToggle,
  fitRef,
}: {
  lots: readonly AdjustedLotLabel[];
  isDone: boolean;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (lotId: number) => void;
  fitRef: RefObject<HTMLDivElement | null>;
}) => (
  <div ref={fitRef} className="pal-table" role="group" aria-label={t.table.label}>
    <div className="pu-table-wrap">
      <table className="pu-table">
        <thead>
          <tr>
            <th className="fit mid">{t.table.select}</th>
            <th className="fit mid">{t.table.lotType}</th>
            <th className="fit">{t.table.itemCode}</th>
            <th className="fit">{t.table.lotNo}</th>
            <th className="fit mid">{t.table.qty}</th>
            <th className="fit">{t.table.location}</th>
            <th>{t.table.reason}</th>
            <th className="fit mid">{isDone ? t.table.lastIssuedAt : t.table.adjustedAt}</th>
          </tr>
        </thead>
        <tbody>
          {lots.map((lot) => {
            const isChecked = selected.has(lot.lotId);
            const previous =
              !isDone && lot.previousQty !== null && lot.previousQty !== lot.qty
                ? formatBaseQty(lot.previousQty, lot.uomCode)
                : null;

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
                    className="pal-box"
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
                <td className="fit mid">
                  <PuChip>{t.lotType[lot.lotTypeCode]}</PuChip>
                </td>
                <td className="fit">
                  <b className="pu-mono">{lot.item.itemCode}</b>
                </td>
                <td className="fit">
                  <span className="pu-mono pal-lotno" title={lot.lotNo}>
                    {lot.lotNo}
                  </span>
                </td>
                <td className="fit mid pal-qty">
                  {previous === null ? null : (
                    <s className="pal-old" aria-label={t.table.previous(previous)}>
                      {previous}
                    </s>
                  )}
                  <b>{formatBaseQty(lot.qty, lot.uomCode)}</b>
                </td>
                <td className="fit">{lot.locationCode ?? '—'}</td>
                <td title={lot.adjustment.reasonName ?? lot.adjustment.reasonCode}>
                  <span className="pal-one">
                    {lot.adjustment.fromCount ? <PuChip>{t.table.fromCount}</PuChip> : null}
                    {lot.adjustment.reasonName ?? lot.adjustment.reasonCode}
                  </span>
                </td>
                <td className="fit mid">
                  {isDone
                    ? lot.labelIssue === null
                      ? '—'
                      : shortAt(lot.labelIssue.lastIssuedAt)
                    : shortAt(lot.adjustment.adjustedAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

/** 재출력 사유 창 — 직접 등록 LOT 라벨과 같다. 머리 X 없이 사유 타일 + [취소] · [재출력]. 사유를 골라야 켜진다. */
const ReasonDialog = ({
  reasons,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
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
            {t.bar.reprint}
          </PuButton>
        </>
      }
    >
      <div className="pal-reasons">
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
