import { type Column } from '@crefle/web-ui';
import type { ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { SelectableTable } from '../../patterns/selectable-table';

export const plantDate = (value: string | null): string =>
  value === null ? '' : (toPlantDateTimeParts(value)?.date ?? value);

export const plantDateTime = (value: string | null): string => {
  if (value === null) return '';
  const parts = toPlantDateTimeParts(value);
  return parts === null ? value : `${parts.date} ${parts.time}`;
};

export const LotNo = ({ lotNo }: { lotNo: string }) => {
  const cut = lotNo.includes('|') ? lotNo.lastIndexOf('|') + 1 : Math.max(0, lotNo.length - 8);
  return (
    <span className="lot-trace-lot mono-cell" title={lotNo}>
      {cut > 0 && cut < lotNo.length ? (
        <>
          <span className="lot-trace-lot-head">{lotNo.slice(0, cut)}</span>
          <span className="lot-trace-lot-tail">{lotNo.slice(cut)}</span>
        </>
      ) : (
        lotNo
      )}
    </span>
  );
};

export const ListTable = <Row,>({
  storageKey,
  columns,
  rows,
  activeId,
  onOpen,
  empty,
  getRowId,
  rowLabel,
  caption,
}: {
  storageKey: string;
  columns: Column<Row>[];
  rows: Row[];
  activeId: string | null;
  onOpen: (row: Row) => void;
  empty: ReactNode;
  getRowId: (row: Row) => string;
  rowLabel: (row: Row) => string;
  caption: string;
}) => {
  const ordered = useColumnOrder(`${storageKey}:order`, columns);
  const resizable = useColumnWidths(storageKey, ordered, { fitContent: true });
  return (
    <div className="lot-trace-list-rows inspection-queue-table" style={resizable.style}>
      <SelectableTable
        className="lot-trace-table"
        caption={<span className="visually-hidden">{caption}</span>}
        columns={resizable.columns}
        rows={rows}
        getRowId={getRowId}
        activeId={activeId}
        rowLabel={rowLabel}
        onActivate={onOpen}
        empty={empty}
      />
    </div>
  );
};
