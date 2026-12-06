import { Chip, type Column, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { ListEmpty } from '../../patterns/list-empty';
import { OneLine } from '../../patterns/po-board';
import type { WorkRecordLot } from './forward-contract';
import { formatAt, formatQty, reasonOf, shortDate, type View } from './types';

const t = messages.inboundWorkRecord;
const tl = t.list;

/** 마지막 칸(보기마다 이름이 바뀐다). ⛔ 최종 마감 보기에 ERP 송신 칩은 두지 않는다(#265). */
const lastCell = (view: View, lot: WorkRecordLot): ReactNode => {
  if (view === 'final')
    return (
      <Chip size="sm" status="idle" leadingIcon={<Icon name="lock" size={14} aria-hidden />}>
        {formatAt(lot.finalizedAt) ?? '—'}
      </Chip>
    );
  if (view === 'prog')
    return (
      <Chip size="sm" status="warning">
        {reasonOf(lot)}
      </Chip>
    );
  return (
    <span className="iwr-chips">
      <Chip size="sm" status="success">
        {tl.readyChip}
      </Chip>
      {lot.closedAutomatically && (
        <Chip size="sm" status="idle">
          {tl.autoClosed}
        </Chip>
      )}
    </span>
  );
};

const lastHead = (view: View): string =>
  view === 'final' ? tl.columns.finalized : view === 'prog' ? tl.columns.reason : tl.columns.status;

/**
 * 입하 LOT 목록(시안 W0116-After). 입고 관리 탭의 목록과 같은 표 부품(`BoardTable` — 열 폭 끌기 · 머리줄 고정 · 줄 고르기)을
 * 쓴다(사용자 지시 2026-12-05). 행 어디를 눌러도 상세가 열리고, 키보드는 입하 LOT 칸의 단추가 맡는다. 행은 한 줄이다
 * (사용자 지시 2026-11-18) — 수량 · 단위, 칩 둘을 한 줄에 두고 긴 품목명은 말줄임. P/O 매칭 열은 뺐다 — 매칭은 상세에서 본다(사용자 지시 2026-12-06).
 */
export const LotTable = ({
  view,
  rows,
  openId,
  onOpen,
  onClose,
  emptyTitle,
}: {
  view: View;
  rows: readonly WorkRecordLot[];
  openId: number | null;
  onOpen: (inboundLotId: number) => void;
  /** 고른 줄을 다시 누르면 상세를 닫는다. */
  onClose: () => void;
  /** 줄이 없을 때 머리줄 아래에 내는 안내. */
  emptyTitle: string;
}) => {
  const columns: Column<WorkRecordLot>[] = [
    /* 입하일이 첫 열(사용자 지시 2026-12-06). */
    {
      key: 'receivingDate',
      align: 'center',
      header: tl.columns.receivingDate,
      width: '72px',
      render: (lot) => shortDate(lot.receivingDate),
    },
    {
      key: 'inboundLot',
      header: tl.columns.inboundLot,
      width: '168px',
      render: (lot) => <span className="iwr-code">{lot.inboundLotNo}</span>,
    },
    {
      key: 'supplier',
      header: tl.columns.supplier,
      width: '160px',
      render: (lot) => <OneLine text={lot.supplierName} />,
    },
    {
      key: 'itemCode',
      header: tl.columns.itemCode,
      width: '128px',
      render: (lot) => <span className="iwr-code">{lot.itemCode}</span>,
    },
    {
      key: 'itemName',
      header: tl.columns.itemName,
      render: (lot) => (
        <span className="iwr-item">
          <OneLine text={lot.itemName} />
        </span>
      ),
    },
    {
      key: 'lotCount',
      header: tl.columns.lotCount,
      width: '80px',
      align: 'end',
      render: (lot) => String(lot.lotCount),
    },
    {
      key: 'receivedQty',
      header: tl.columns.receivedQty,
      width: '104px',
      align: 'end',
      render: (lot) => (
        <>
          {formatQty(lot.receivedQty)} <span className="iwr-unit">{lot.uomCode}</span>
        </>
      ),
    },
    {
      key: 'goodsReceivedQty',
      header: tl.columns.goodsReceivedQty,
      width: '104px',
      align: 'end',
      render: (lot) => (
        <>
          {formatQty(lot.goodsReceivedQty)} <span className="iwr-unit">{lot.uomCode}</span>
        </>
      ),
    },
    {
      key: 'last',
      align: 'center',
      header: lastHead(view),
      width: '168px',
      render: (lot) => lastCell(view, lot),
    },
  ];

  return (
    <BoardTable
      label={tl.label}
      className="iwr-lot-board"
      /* `:v3` — P/O 매칭 열을 빼(사용자 지시 2026-12-06) 앞서 끌어 둔 폭을 버린다. */
      widthKey="omf-mes:inbound-work-record:columns:lots:v3"
      minWidth="71rem"
      columns={columns}
      rows={[...rows]}
      getRowId={(lot) => String(lot.inboundLotId)}
      empty={<ListEmpty title={emptyTitle} />}
      pick={{
        columnKey: 'inboundLot',
        label: (lot) => tl.open(lot.inboundLotNo),
        currentId: openId === null ? null : String(openId),
        onPick: (lot) => onOpen(lot.inboundLotId),
        onUnpick: onClose,
      }}
    />
  );
};
