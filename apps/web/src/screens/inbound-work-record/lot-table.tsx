import { Chip, type Column, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { OneLine } from '../../patterns/po-board';
import type { WorkRecordLot } from './forward-contract';
import { checkTexts, formatAt, formatQty, reasonOf, shortDate, type View } from './types';

const t = messages.inboundWorkRecord;
const tl = t.list;

const CustomsChip = ({ lot }: { lot: WorkRecordLot }) =>
  lot.customsMissing.length > 0 ? (
    <Chip size="sm" status="warning">
      {tl.customsChip}
    </Chip>
  ) : null;

const lastCell = (view: View, lot: WorkRecordLot): ReactNode => {
  if (view === 'check')
    return (
      <span className="iwr-chips">
        {checkTexts(lot).map((text) => (
          <Chip key={text} size="sm" status="warning">
            {text}
          </Chip>
        ))}
      </span>
    );
  if (view === 'final')
    return (
      <Chip size="sm" status="idle" leadingIcon={<Icon name="lock" size={14} aria-hidden />}>
        {formatAt(lot.finalizedAt) ?? '—'}
      </Chip>
    );
  if (view === 'prog')
    return (
      <span className="iwr-chips">
        <Chip size="sm" status="warning">
          {reasonOf(lot)}
        </Chip>
        <CustomsChip lot={lot} />
      </span>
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
      <CustomsChip lot={lot} />
    </span>
  );
};

const lastHead = (view: View): string =>
  ({
    check: tl.columns.check,
    ready: tl.columns.status,
    prog: tl.columns.reason,
    final: tl.columns.finalized,
  })[view];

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
  onClose: () => void;
  emptyTitle: string;
}) => {
  const columns: Column<WorkRecordLot>[] = [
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
      align: 'center',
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
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'lotCount',
      header: tl.columns.lotCount,
      width: '80px',
      align: 'center',
      render: (lot) => String(lot.lotCount),
    },
    {
      key: 'receivedQty',
      header: tl.columns.receivedQty,
      width: '104px',
      align: 'center',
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
      align: 'center',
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
    <ListTable
      label={tl.label}
      className="iwr-lot-board"
      storageKey="omf-mes:inbound-work-record:columns:lots:v3"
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
