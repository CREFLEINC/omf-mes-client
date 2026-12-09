import { Button, Chip, type Column, SkeletonText, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { formatQty } from '../../patterns/package-qty';
import { OneLine } from '../../patterns/po-board';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { CONTRACT_SORT_KEYS, toSortState, type SortKey } from './sort';
import { progressLabel } from './status-options';
import { localToday, readinessOf, type ShipmentRequestView } from './types';

const t = messages.shipmentSchedule;

export interface ShipmentTableProps {
  rows: ShipmentRequestView[];
  isLoading: boolean;
  /** 조회가 실제로 나갔는가. 거짓이면 「결과가 없다」로 말하지 않는다 — 출하일 시작이 없으면 요청 자체가 나가지 않는다. */
  hasQuery: boolean;
  isBeyondLast: boolean;
  sortKey: SortKey | null;
  onSortChange: (next: SortState | null) => void;
  customerLookup: ReferenceSource;
  onFirstPage: () => void;
  onRetryReferences: () => void;
  /** 줄을 고르면 오른쪽 상세에 그 지시서가 보인다. */
  onOpen: (shipmentRequestId: number) => void;
  /** 고른 줄을 다시 누르면 고르기를 푼다. */
  onClose: () => void;
  openedId: number | null;
  /** ERP 송신으로 거른 중이면 빈 문구가 그 거르기를 풀라고 말한다. */
  erpFiltered?: boolean;
}

/**
 * 진행 상태의 시각 강도 — 끝난 것만 눈에 띄게(사용자 지시 2026-09-22). 나머지는 지나가는 단계라 같은 무게다.
 */
const progressTone = (code: string): 'success' | undefined =>
  code === 'SHIPPED' ? 'success' : undefined;

/**
 * 「피킹 / 목표」 — 목표(= 배정)보다 더 피킹했으면 피킹 수만 노랗게, 커서를 두면 얼마나 넘었는지.
 * ⛔ 받지 못한 축은 0 으로 그리지 않는다(client#1042) — 그 축만 빈 표기로 두어 「수량이 0」과 구분한다.
 */
const renderQty = (row: ShipmentRequestView): ReactNode => {
  const totals = row.lineTotals;
  if (totals === null) return t.values.empty;
  const picked = totals.pickedQty === null ? t.values.empty : formatQty(totals.pickedQty);
  const target = totals.allocatedQty === null ? t.values.empty : formatQty(totals.allocatedQty);
  return (
    <>
      {row.overQty > 0 ? (
        <CutHint text={t.board.overHint(formatQty(row.overQty))} always delay={0}>
          <span className="shipment-schedule-over">{picked}</span>
        </CutHint>
      ) : (
        picked
      )}
      {` / ${target}`}
    </>
  );
};

/**
 * 「출하 준비」 한 칸(사용자 결정 2026-12-09) — 막힘 n(빨강) · 지연(노랑) · 미검사 n(회색) · 완료 대기(초록). 고르는 규칙은
 * `readinessOf`. 정상 진행만이면 「—」 — 진행 칩과 「피킹 / 목표」가 이미 말한다.
 */
const renderReadiness = (row: ShipmentRequestView, today: string): ReactNode => {
  const mark = readinessOf(row, today);
  if (mark === null) return t.values.empty;
  switch (mark.kind) {
    case 'blocked':
      return (
        <Chip variant="status" status="error" size="sm">
          {t.values.blocked(mark.count)}
        </Chip>
      );
    case 'delayed':
      return (
        <Chip variant="status" status="warning" size="sm">
          {t.values.delayed}
        </Chip>
      );
    case 'notInspected':
      return (
        <Chip variant="status" size="sm">
          {t.values.judgmentNotInspected(mark.count)}
        </Chip>
      );
    case 'ready':
      return (
        <Chip variant="status" status="success" size="sm">
          {t.values.completionReady}
        </Chip>
      );
  }
};

/** ERP 송신 — 손볼 것(송신 오류)과 기다리는 것(대기)만 칩, 나머지는 글. 완료 출하가 없으면 「—」. */
const renderErp = (status: ShipmentRequestView['erpSendStatus']): ReactNode => {
  if (status === null || status === undefined) return t.values.empty;
  const label = t.bu012.erpStatus[status];
  if (status === 'SEND_ERROR') {
    return (
      <Chip variant="status" status="error" size="sm">
        {label}
      </Chip>
    );
  }
  if (status === 'PENDING') {
    return (
      <Chip variant="status" status="info" size="sm">
        {label}
      </Chip>
    );
  }
  return label;
};

const SORTABLE_KEYS = new Set<string>(CONTRACT_SORT_KEYS);

/**
 * 출하 예정 목록 표 — 입고 관리 짜임의 표(`BoardTable`, 사용자 결정 2026-12-09 안 A).
 *
 * **열은 일곱이다** — 출하일 · 작업지시번호 · 고객 · 진행 · 피킹 / 목표 · 출하 준비 · ERP 송신. 종전의 납품처 · 출고 창고 ·
 * 사업부 · LOT 교체는 상세 머리 · 탭으로, 검사는 「출하 준비」로 옮겼다. 줄 어디를 눌러도 오른쪽 상세에 그 지시서가 보인다.
 *
 * **제어 정렬이다.** 계약의 `sort` 가 전체 결과를 정렬해 쪽을 나눠 주므로 표는 받은 순서대로 그린다. 조회하지 않았으면 정렬
 * 표시를 내지 않는다. 정렬 범위 안내는 두지 않는다(사용자 지시 2026-09-22).
 */
export const ShipmentTable = ({
  rows,
  isLoading,
  hasQuery,
  isBeyondLast,
  sortKey,
  onSortChange,
  customerLookup,
  onFirstPage,
  onRetryReferences,
  onOpen,
  onClose,
  openedId,
  erpFiltered = false,
}: ShipmentTableProps) => {
  /* 「지연」 판단의 오늘 — 화면을 연 기기의 날짜(#342). */
  const today = localToday();
  const columns: Column<ShipmentRequestView>[] = [
    {
      key: 'requestedShipDate',
      align: 'center',
      header: t.table.requestedShipDate,
      width: '112px',
      sortable: SORTABLE_KEYS.has('requestedShipDate'),
    },
    {
      key: 'shipmentRequestNo',
      header: t.table.shipmentRequestNo,
      width: '160px',
      sortable: SORTABLE_KEYS.has('shipmentRequestNo'),
    },
    {
      key: 'customerId',
      header: t.table.customer,
      sortable: SORTABLE_KEYS.has('customerId'),
      /*
       * 계약 정렬 키는 번호(customerId)지만 표시는 이름이다 — 번호를 칸에 담지 않는다(#44). 고객 코드는 상세 머리에 있어 목록은
       * 이름만(사용자 결정 2026-12-09 — 좁은 목록에서 코드가 이름을 밀어냈다).
       */
      render: (row) => (
        <OneLine
          text={row.customerName ?? describeReference(toReference(customerLookup, row.customerId))}
        />
      ),
    },
    {
      key: 'progress',
      align: 'center',
      header: t.table.progress,
      width: '88px',
      /* 서버가 계산한 진행 코드의 표시명만 옮긴다 — 모르는 값은 코드 그대로(계약에 값이 늘어도 빈 칸이 되지 않는다). */
      render: (row) => (
        <Chip variant="status" status={progressTone(row.shipmentProgressCode)} size="sm">
          {progressLabel(row.shipmentProgressCode)}
        </Chip>
      ),
    },
    {
      key: 'qty',
      header: t.board.pickedTarget,
      width: '148px',
      align: 'end',
      render: renderQty,
    },
    {
      key: 'readiness',
      align: 'center',
      header: t.board.readiness,
      width: '88px',
      render: (row) => renderReadiness(row, today),
    },
    {
      key: 'erpSendStatus',
      align: 'center',
      header: t.bu012.erpSend,
      width: '80px',
      render: (row) => renderErp(row.erpSendStatus),
    },
  ];

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.list}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const empty = (): ReactNode => {
    if (!hasQuery) {
      return (
        <ListEmpty title={t.empty.notQueriedTitle} description={t.empty.notQueriedDescription} />
      );
    }
    if (isBeyondLast) {
      return (
        <ListEmpty
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }
    return (
      <ListEmpty
        live
        title={t.empty.noResultTitle}
        description={erpFiltered ? t.bu012.erpEmptyHint : t.empty.noResultDescription}
      />
    );
  };

  return (
    <>
      <BoardTable
        label={t.panes.list}
        className="shipment-schedule-table"
        widthKey="omf-mes:shipment-schedule:columns:list:v2"
        fit
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.shipmentRequestId)}
        sort={hasQuery ? toSortState(sortKey) : null}
        onSortChange={onSortChange}
        empty={empty()}
        pick={{
          columnKey: 'shipmentRequestNo',
          label: (row) => t.table.openDetail(row.shipmentRequestNo),
          currentId: openedId === null ? null : String(openedId),
          onPick: (row) => {
            onOpen(row.shipmentRequestId);
          },
          onUnpick: onClose,
        }}
      />

      {customerLookup.isError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.referencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
