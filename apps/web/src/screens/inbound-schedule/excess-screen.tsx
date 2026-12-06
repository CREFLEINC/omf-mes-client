import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { FormEvent, ReactNode } from 'react';
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { BoardFrame } from '../../patterns/board-frame';
import { BoardTable } from '../../patterns/board-table';
import { InfoCodeName, InfoFacts, InfoLines } from '../../patterns/info-facts';
import { SaveErrorBanner } from '../../patterns/master';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { readExcessEntry } from './excess-entry';
import {
  EXCESS_PAGE_SIZE,
  useExcessCandidates,
  useLinkExcess,
  useUnallocatedLines,
} from './excess-queries';
import type {
  ExcessCandidate,
  InboundAllocation,
  OrderLineRef,
  UnallocatedLine,
} from './excess-types';
import { LoadErrorBanner } from './load-error-banner';
import { formatDate } from './period';
import { formatQty, OneLine, orEmpty } from './receipt-status';

const t = messages.inboundSchedule.excess;

const NO_EXCESSES: UnallocatedLine[] = [];
const NO_CANDIDATES: ExcessCandidate[] = [];

/** 조회 조건 — 공급사(`supplierId` 문자열, 빈 값 = 전체) · 품목코드(일부만 쳐도 걸린다). */
interface ExcessFilters {
  supplier: string;
  itemCode: string;
}

const NO_FILTERS: ExcessFilters = { supplier: '', itemCode: '' };

/** 걸린 조건에 맞는 초과분만 — 목록은 한 번에 다 받으니(최대 200줄) 화면에서 거른다. */
export const filterExcesses = (
  rows: readonly UnallocatedLine[],
  filters: ExcessFilters,
): UnallocatedLine[] => {
  const needle = filters.itemCode.trim().toLocaleLowerCase('ko-KR');

  return rows.filter(
    (row) =>
      (filters.supplier === '' || String(row.supplierId) === filters.supplier) &&
      (needle === '' || row.itemCode.toLocaleLowerCase('ko-KR').includes(needle)),
  );
};

/** 입하 시각(오프셋 있음) → 공장 날짜 `yyyy.mm.dd`. */
const receiptDateOf = (excess: UnallocatedLine): string => {
  const date = toPlantDateTimeParts(excess.receiptDatetime)?.date;

  return date === undefined ? orEmpty(null) : formatDate(date);
};

const qtyWithUom = (qty: number, uomCode: string): string => `${formatQty(qty)} ${uomCode}`;

export const orderLineText = (ref: OrderLineRef | null): string =>
  ref === null ? orEmpty(null) : t.orderLine(ref.purchaseOrderNo, ref.lineNo);

/** 이 줄이 이미 들어간 발주 라인들 — 다 초과분이라 들어간 곳이 없으면 「—」. */
const allocatedOrdersText = (allocations: readonly InboundAllocation[]): string =>
  allocations.length === 0
    ? orEmpty(null)
    : allocations.map((allocation) => orderLineText(allocation.orderLine)).join(', ');

/** 방금 등록한 전표의 초과분을 앞에 세운다 — 나머지 순서는 서버 순서(오래된 것부터) 그대로다. */
export const orderExcesses = (
  rows: readonly UnallocatedLine[],
  focusReceiptNo: string | null,
): UnallocatedLine[] =>
  focusReceiptNo === null
    ? [...rows]
    : [
        ...rows.filter((row) => row.inboundReceiptNo === focusReceiptNo),
        ...rows.filter((row) => row.inboundReceiptNo !== focusReceiptNo),
      ];

/**
 * 「초과분 발주 연결」 탭(서버 장부 P-115 입하 ↔ P/O 배정) — 입고 관리 묶음의 둘째 탭이다(사용자 지시 2026-10-28 · 옛 오른쪽
 * 창을 탭으로 뗐다). 입고 관리와 같은 짜임이다: 왼쪽은 미연결 초과분, 오른쪽은 고른 초과분과 그것을 연결할 발주 라인 후보.
 *
 * 후보는 서버가 정하고(같은 공장·공급사·품목·단위 · 다 받을 수 있는 라인 · 수량 일치가 먼저) 사람이 고른다.
 * 초과분 한 줄은 늘 **전부** 연결한다(서버는 일부도 받지만 화면은 아직 나누지 않는다). 단추 옆에 무엇이 어디로 가는지
 * 요약을 늘 보인다.
 *
 * 시작 상태는 주소가 정한다(`excess-entry.ts`) — 입고 관리 라인 표의 「초과분」 칸이나 입하 등록 결과에서 건너오면
 * 그 초과분 · 라인을 고른 채로 선다. 고르는 것은 이 화면의 상태다(누를 때마다 뒤로가기 기록이 늘지 않게).
 *
 * 연결 해제는 아직 없다 — 「연결한 초과분」 목록이 서버에 없어 해제할 자리를 정하지 못했다(사용자 결정 2026-10-27).
 */
export const InboundExcessScreen = () => {
  const [searchParams] = useSearchParams();
  const entry = readExcessEntry(searchParams);

  /** 고른 초과분 — 입하 줄 번호(`inboundReceiptLineId`)로 가리킨다. */
  const [selectedExcessId, setSelectedExcessId] = useState<number | null>(
    entry.inboundReceiptLineId,
  );
  const [selectedLineId, setSelectedLineId] = useState<number | null>(entry.purchaseOrderLineId);
  const [done, setDone] = useState<string | null>(null);
  /** [연결]을 누르면 확인 팝업이 먼저 뜬다 — 팝업의 [연결]이 기존 연결 호출을 그대로 부른다(사용자 지시 2026-11-27). */
  const [asking, setAsking] = useState(false);
  const confirmId = useId();
  const supplierFieldId = useId();
  const itemCodeFieldId = useId();
  /* 칸에 친 값(draft)과 걸린 조건(applied) — [조회]를 눌러야 걸린다(입하/입고 작업 기록 탭과 같다). */
  const [draft, setDraft] = useState<ExcessFilters>(NO_FILTERS);
  const [applied, setApplied] = useState<ExcessFilters>(NO_FILTERS);

  const unlinked = useUnallocatedLines({ size: EXCESS_PAGE_SIZE });
  const allRows = orderExcesses(unlinked.data?.items ?? NO_EXCESSES, entry.receiptNo);
  const rows = filterExcesses(allRows, applied);
  const isFiltered = applied.supplier !== '' || applied.itemCode.trim() !== '';
  /* 공급사 선택지 — 초과분이 남은 공급사만. */
  const suppliers = [
    ...new Map(allRows.map((row) => [row.supplierId, row] as const)).values(),
  ].sort((left, right) => left.supplierName.localeCompare(right.supplierName, 'ko'));

  const selectedExcess = rows.find((row) => row.inboundReceiptLineId === selectedExcessId) ?? null;
  const candidates = useExcessCandidates(selectedExcess?.inboundReceiptLineId ?? null);
  const candidateRows = candidates.data?.items ?? NO_CANDIDATES;
  /* 고른 줄은 **서버 후보에 있을 때만** 선다 — 화면의 짐작(`excess-match.ts`)이 서버와 다르면 고르지 않는다. */
  const selectedCandidate =
    candidateRows.find((row) => row.purchaseOrderLineId === selectedLineId) ?? null;

  const link = useLinkExcess();
  const isSaving = link.isPending;
  const saveError = link.error;

  /*
   * 고를 것이 하나뿐이면 저절로 고른다 — 방금 등록한 전표의 초과분 하나, 또는 목록 전체가 하나.
   * 사람이 이미 골랐으면 건드리지 않는다.
   */
  const unlinkedItems = unlinked.data?.items;
  useEffect(() => {
    if (unlinkedItems === undefined) return;
    setSelectedExcessId((current) => {
      if (current !== null && unlinkedItems.some((row) => row.inboundReceiptLineId === current)) {
        return current;
      }
      const focused = unlinkedItems.filter((row) => row.inboundReceiptNo === entry.receiptNo);
      const only =
        focused.length === 1
          ? focused[0]
          : unlinkedItems.length === 1
            ? unlinkedItems[0]
            : undefined;

      return only?.inboundReceiptLineId ?? null;
    });
  }, [unlinkedItems, entry.receiptNo]);

  /* 후보가 하나뿐이면 그 라인을 고른다 — 대개 그 초과분 때문에 만든 추가 P/O 다. */
  const candidateItems = candidates.data?.items;
  useEffect(() => {
    if (candidateItems === undefined) return;
    setSelectedLineId((current) => {
      if (current !== null && candidateItems.some((row) => row.purchaseOrderLineId === current)) {
        return current;
      }
      const exact = candidateItems.filter((row) => row.exactMatch);
      const only =
        candidateItems.length === 1 ? candidateItems[0] : exact.length === 1 ? exact[0] : undefined;

      return only?.purchaseOrderLineId ?? null;
    });
  }, [candidateItems]);

  const pickExcess = (row: UnallocatedLine): void => {
    if (isSaving || row.inboundReceiptLineId === selectedExcessId) return;
    setSelectedExcessId(row.inboundReceiptLineId);
    setSelectedLineId(null);
    setDone(null);
    link.reset();
  };

  const unpickExcess = (): void => {
    if (isSaving) return;
    setSelectedExcessId(null);
    setSelectedLineId(null);
    setDone(null);
    link.reset();
  };

  const pickLine = (row: ExcessCandidate): void => {
    if (isSaving) return;
    setSelectedLineId(row.purchaseOrderLineId);
    setDone(null);
    link.reset();
  };

  const unpickLine = (): void => {
    if (isSaving) return;
    setSelectedLineId(null);
    setDone(null);
    link.reset();
  };

  const runLink = (): void => {
    if (selectedExcess === null || selectedCandidate === null) return;
    const qty = qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode);
    const order = t.orderLine(selectedCandidate.purchaseOrderNo, selectedCandidate.lineNo);
    link.mutate(
      {
        inboundReceiptLineId: selectedExcess.inboundReceiptLineId,
        purchaseOrderLineId: selectedCandidate.purchaseOrderLineId,
        qty: selectedExcess.unallocatedQty,
      },
      {
        onSuccess: () => {
          setDone(t.done.linked(qty, order));
          setSelectedExcessId(null);
          setSelectedLineId(null);
        },
      },
    );
  };

  /* ── 단추 옆 문장 — 막힌 사유이거나, 누르면 바뀌는 것 ── */
  const sentence = ((): string => {
    if (selectedExcess === null) return t.blocked.noExcess;
    if (selectedCandidate === null) return t.blocked.noLine;

    return t.confirmLink(
      qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode),
      t.orderLine(selectedCandidate.purchaseOrderNo, selectedCandidate.lineNo),
    );
  })();
  const canRun = !isSaving && selectedExcess !== null && selectedCandidate !== null;

  /* ── 열 ── */
  const excessColumns: Column<UnallocatedLine>[] = [
    {
      key: 'receiptDate',
      header: t.table.receiptDate,
      align: 'center',
      width: '100px',
      render: receiptDateOf,
    },
    {
      key: 'supplier',
      header: t.table.supplier,
      width: '160px',
      render: (row) => <OneLine text={orEmpty(row.supplierName)} />,
    },
    /*
     * 입하번호 열은 두지 않는다 — 고른 초과분의 머리에 선다(사용자 지시 2026-10-28). 품목코드 · 품목명은 열을 나눈다.
     * 고르는 단추와 「방금 등록」 칩은 품목코드 칸이 진다.
     */
    {
      key: 'itemCode',
      header: t.table.itemCode,
      /* 품목코드(10자 안팎) + 「방금 등록」 칩까지 한 줄에. */
      width: '200px',
      render: (row) => (
        <span className="excess-receipt-cell">
          {row.itemCode}
          {row.inboundReceiptNo === entry.receiptNo && (
            <Chip variant="status" status="info" size="sm">
              {t.justRegistered}
            </Chip>
          )}
        </span>
      ),
    },
    {
      key: 'itemName',
      header: t.table.itemName,
      render: (row) => <OneLine text={row.itemName} />,
    },
    {
      key: 'excessQty',
      header: t.table.excessQty,
      width: '104px',
      align: 'end',
      render: (row) => <strong>{qtyWithUom(row.unallocatedQty, row.uomCode)}</strong>,
    },
  ];

  const candidateColumns: Column<ExcessCandidate>[] = [
    {
      key: 'purchaseOrderNo',
      header: t.candidates.purchaseOrderNo,
      /*
       * 발주번호만 — 라인 번호는 싣지 않는다(사용자 지시 2026-10-28). 폭을 정하지 않고 남는 폭을 쓴다 — 표가 상세 구획 안에
       * 들어가게(사용자 지시 2026-12-06, 종전 264px 로 「연결 가능」 열이 구획 밖으로 밀렸다).
       */
      render: (row) => (
        <span className="excess-receipt-cell">
          {row.purchaseOrderNo}
          {row.exactMatch && (
            <Chip variant="status" status="success" size="sm">
              {t.candidates.exact}
            </Chip>
          )}
          {row.purchaseOrderId === entry.purchaseOrderId && (
            <Chip variant="status" status="info" size="sm">
              {t.candidates.current}
            </Chip>
          )}
        </span>
      ),
    },
    /* 품목코드 열은 두지 않는다 — 후보는 모두 고른 초과분과 같은 품목이다(사용자 결정 2026-12-06 안 A). */
    {
      key: 'orderDate',
      header: t.candidates.orderDate,
      align: 'center',
      width: '100px',
      render: (row) => formatDate(row.orderDate),
    },
    {
      key: 'dueDate',
      header: t.candidates.dueDate,
      align: 'center',
      width: '100px',
      render: (row) =>
        row.expectedReceiptDate === null ? orEmpty(null) : formatDate(row.expectedReceiptDate),
    },
    {
      key: 'ordered',
      header: t.candidates.ordered,
      width: '96px',
      align: 'end',
      render: (row) => formatQty(row.orderedQty),
    },
    {
      key: 'received',
      header: t.candidates.received,
      width: '96px',
      align: 'end',
      render: (row) => formatQty(row.receivedQty),
    },
    {
      key: 'room',
      header: t.candidates.room,
      /* 수량 열은 모두 숫자만 — 단위는 머리 표의 초과 수량에 있다(종전 이 열만 단위가 붙었다). */
      width: '96px',
      align: 'end',
      render: (row) => formatQty(row.roomQty),
    },
  ];

  /* [조회] — 친 조건을 걸고 목록을 다시 받는다(그사이 생긴 초과분이 보이게). 고른 초과분이 걸러져 빠지면 고르기를 푼다. */
  const search = (event: FormEvent): void => {
    event.preventDefault();
    setApplied(draft);
    void unlinked.refetch();
    if (selectedExcess !== null && filterExcesses([selectedExcess], draft).length === 0)
      unpickExcess();
  };

  const filters = (
    <form className="filter-bar excess-filter-bar" onSubmit={search}>
      <div className="field-cell excess-filter-supplier">
        <label className="field-label" htmlFor={supplierFieldId}>
          {t.filters.supplier}
        </label>
        <Select
          id={supplierFieldId}
          fitValue
          value={draft.supplier}
          options={[
            { value: '', label: t.filters.supplierAll },
            ...suppliers.map((row) => ({
              value: String(row.supplierId),
              label: `${row.supplierName} ${row.supplierCode}`,
            })),
          ]}
          onChange={(value) => setDraft((prev) => ({ ...prev, supplier: value ?? '' }))}
        />
      </div>
      <div className="field-cell excess-filter-item">
        <label className="field-label" htmlFor={itemCodeFieldId}>
          {t.filters.itemCode}
        </label>
        <TextField
          id={itemCodeFieldId}
          leadingIcon={<Icon name="search" size={18} />}
          fullWidth
          placeholder={t.filters.itemCodePlaceholder}
          type="search"
          value={draft.itemCode}
          onChange={(event) => setDraft((prev) => ({ ...prev, itemCode: event.target.value }))}
        />
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{messages.common.search}</Button>
        </div>
      </div>
    </form>
  );

  const listBody = (): ReactNode => {
    if (unlinked.isError) {
      return (
        <LoadErrorBanner
          error={unlinked.error}
          onRetry={() => {
            void unlinked.refetch();
          }}
        />
      );
    }
    if (unlinked.isPending) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    const total = unlinked.data.page.total;

    return (
      <>
        <BoardTable
          label={t.listTitle}
          /* `:v2` — 열 폭을 값 길이에 맞춰 다시 잡아(사용자 지시 2026-12-06) 앞서 끌어 둔 폭을 버린다. */
          widthKey="omf-mes:inbound-excess:columns:excess:v2"
          minWidth="720px"
          columns={excessColumns}
          rows={rows}
          getRowId={(row) => String(row.inboundReceiptLineId)}
          pick={{
            columnKey: 'itemCode',
            label: (row) => t.pickExcess(row.inboundReceiptNo, row.lineNo),
            currentId: selectedExcessId === null ? null : String(selectedExcessId),
            onPick: pickExcess,
            onUnpick: unpickExcess,
          }}
          empty={<EmptyState size="sm" title={isFiltered ? t.filters.empty : t.emptyTitle} />}
        />
        {total > rows.length && <p className="field-note">{t.truncated(rows.length, total)}</p>}
      </>
    );
  };

  const candidateBody = (): ReactNode => {
    if (candidates.isError) {
      return (
        <LoadErrorBanner
          error={candidates.error}
          onRetry={() => {
            void candidates.refetch();
          }}
        />
      );
    }
    if (candidates.isPending) {
      return (
        <div role="status" aria-label={t.candidates.loading}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    return (
      <BoardTable
        label={t.candidates.title}
        /* `:v4` — 품목코드 열을 빼고 발주번호가 남는 폭을 쓴다(사용자 지시 2026-12-06). 앞서 끌어 둔 폭을 버린다. */
        widthKey="omf-mes:inbound-excess:columns:candidates:v4"
        minWidth="600px"
        columns={candidateColumns}
        rows={candidateRows}
        getRowId={(row) => String(row.purchaseOrderLineId)}
        pick={{
          columnKey: 'purchaseOrderNo',
          label: (row) => t.pickLine(row.purchaseOrderNo, row.lineNo),
          currentId: selectedLineId === null ? null : String(selectedLineId),
          onPick: pickLine,
          onUnpick: unpickLine,
        }}
        empty={
          <EmptyState
            size="sm"
            title={t.candidates.emptyTitle}
            description={t.candidates.emptyDescription}
          />
        }
      />
    );
  };

  /** 오른쪽 — 고른 초과분의 머리(입고 관리 발주 머리와 같은 모양) · 연결 단추 · 후보 라인. */
  const detailBody = (): ReactNode => {
    const feedback = (
      <>
        {done !== null && (
          <div role="status">
            <AlertBanner variant="success">{done}</AlertBanner>
          </div>
        )}
        {saveError !== null && <SaveErrorBanner error={toApiError(saveError)} />}
      </>
    );

    if (selectedExcess === null) {
      return (
        <>
          {feedback}
          <EmptyState size="sm" title={t.blocked.noExcess} />
        </>
      );
    }

    return (
      <>
        {/* 머리 — 이름표 | 값 격자 표(품목·BOM 정보 상세와 같은 모양, 사용자 지시 2026-12-06). */}
        <div className="bom-parent-box inbound-head">
          <dl className="bom-parent-grid" aria-label={t.table.receiptNo}>
            <div>
              <dt>{t.table.receiptNo}</dt>
              <dd>{selectedExcess.inboundReceiptNo}</dd>
            </div>
            <div>
              <dt>{t.table.receiptDate}</dt>
              <dd>{receiptDateOf(selectedExcess)}</dd>
            </div>
            <div>
              <dt>{t.table.supplier}</dt>
              <dd>{orEmpty(selectedExcess.supplierName)}</dd>
            </div>
            <div>
              <dt>{t.table.itemCode}</dt>
              <dd className="bom-tree-code">{selectedExcess.itemCode}</dd>
            </div>
            <div className="inbound-head-full">
              <dt>{t.table.itemName}</dt>
              <dd>{selectedExcess.itemName}</dd>
            </div>
            <div>
              <dt>{t.table.excessQty}</dt>
              <dd>
                <strong>{qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode)}</strong>
              </dd>
            </div>
            <div>
              <dt>{t.table.sourceOrder}</dt>
              <dd>{allocatedOrdersText(selectedExcess.allocations)}</dd>
            </div>
            <div data-wide className="inbound-head-full">
              <dt>{t.table.lot}</dt>
              <dd>{orEmpty(selectedExcess.lotNo)}</dd>
            </div>
          </dl>
        </div>
        {feedback}
        {/* [연결]은 후보 표 제목 줄 오른쪽 — 줄을 고르는 자리와 누르는 자리를 붙인다(사용자 결정 2026-12-06 안 A). */}
        <div className="excess-section-head">
          <h3 className="excess-section-title">{t.candidates.title}</h3>
          {candidates.data !== undefined && (
            <span className="excess-section-count">{t.candidates.count(candidateRows.length)}</span>
          )}
          <span className="excess-section-actions">
            <span id={confirmId} className="po-board-checked-count" aria-live="polite">
              {sentence}
            </span>
            <Button
              size="sm"
              disabled={!canRun}
              loading={isSaving}
              aria-describedby={confirmId}
              onClick={() => setAsking(true)}
            >
              {t.actions.link}
            </Button>
          </span>
        </div>
        {candidateBody()}
      </>
    );
  };

  const linkDialog =
    asking && selectedExcess !== null && selectedCandidate !== null ? (
      <Dialog
        className="dialog-icon-link"
        open
        size="md"
        closeOnBackdropClick={false}
        title={t.linkDialog.title}
        onClose={() => setAsking(false)}
        footer={
          <>
            <Button variant="outlined" onClick={() => setAsking(false)}>
              {t.linkDialog.cancel}
            </Button>
            <Button
              onClick={() => {
                setAsking(false);
                runLink();
              }}
            >
              {t.linkDialog.confirm}
            </Button>
          </>
        }
      >
        <InfoFacts
          rows={[
            [
              {
                label: t.linkDialog.receiptLine,
                isKey: true,
                value: (
                  <InfoLines
                    lines={[
                      selectedExcess.inboundReceiptNo,
                      <InfoCodeName
                        key="item"
                        code={selectedExcess.itemCode}
                        name={selectedExcess.itemName}
                      />,
                    ]}
                  />
                ),
              },
            ],
            [
              {
                label: t.linkDialog.order,
                value: t.orderLine(selectedCandidate.purchaseOrderNo, selectedCandidate.lineNo),
              },
              {
                label: t.linkDialog.qty,
                value: qtyWithUom(selectedExcess.unallocatedQty, selectedExcess.uomCode),
              },
            ],
          ]}
        />
      </Dialog>
    ) : null;

  return (
    <>
      {linkDialog}
      <BoardFrame
        splitKey="omf-mes:inbound-excess:split"
        /* 왼쪽 표의 고정 폭(576px) + 품목 칸이 1920 폭에서 다 보이게 — 오른쪽은 후보 표가 가로로 넘긴다. */
        initialRatio={0.55}
        splitter={{ label: t.splitter, collapseLabel: t.listCollapse, expandLabel: t.listExpand }}
        above={{
          label: t.filters.label,
          content: <div className="pane po-board-filter">{filters}</div>,
        }}
        list={{
          label: t.listTitle,
          count:
            unlinked.data === undefined
              ? undefined
              : isFiltered
                ? rows.length
                : unlinked.data.page.total,
          /*
           * 005 — 이 탭은 이전 데이터(`PER_RECEIPT`) 입하 줄만 다룬다(서버가 새 흐름 줄을 빼 준다). 새 흐름 초과분은 옆 탭
           * 「입하/입고 작업 기록」에서 연결한다 — 목록 위 안내 · 링크는 뺐다(사용자 결정 2026-12-06 안 A, 탭 막대에 바로 보인다).
           * 새 흐름 줄을 연결하려 하면 서버의 409 를 그대로 보인다.
           */
          content: listBody(),
        }}
        detail={{
          label: t.candidates.title,
          content: detailBody(),
          openKey: selectedExcessId === null ? null : String(selectedExcessId),
        }}
      />
    </>
  );
};
