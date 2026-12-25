import type { ReactNode } from 'react';

import type { GridColumn } from './grid';

export const pcTextColumn = <Row,>(
  key: string,
  header: ReactNode,
  width: number | undefined,
  value: (row: Row) => string,
): GridColumn<Row> => ({ key, header, width, title: value, render: value });

export const pcMidColumn = <Row,>(
  key: string,
  header: ReactNode,
  width: number,
  render: (row: Row, index: number) => ReactNode,
): GridColumn<Row> => ({ key, header, width, align: 'center', render });

export const pcQtyColumn = <Row,>(
  key: string,
  header: ReactNode,
  width: number,
  render: (row: Row) => ReactNode,
): GridColumn<Row> => ({ key, header, width, align: 'end', render });

export const pcPickColumn = <Row,>({
  allLabel,
  isAllOn,
  onToggleAll,
  labelOf,
  isOn,
  isLocked,
  isPickable = () => true,
  onToggle,
}: {
  allLabel: string;
  isAllOn: boolean;
  onToggleAll: (() => void) | null;
  labelOf: (row: Row) => string;
  isOn: (row: Row) => boolean;
  isLocked: boolean;
  isPickable?: (row: Row) => boolean;
  onToggle: (row: Row) => void;
}): GridColumn<Row> => ({
  key: 'pick',
  header:
    onToggleAll === null ? null : (
      <input
        type="checkbox"
        className="psi-check"
        aria-label={allLabel}
        checked={isAllOn}
        disabled={isLocked}
        onChange={onToggleAll}
      />
    ),
  width: 36,
  align: 'center',
  render: (row) =>
    isPickable(row) ? (
      <input
        type="checkbox"
        className="psi-check"
        aria-label={labelOf(row)}
        checked={isOn(row)}
        disabled={isLocked}
        onClick={(event) => {
          event.stopPropagation();
        }}
        onChange={() => {
          onToggle(row);
        }}
      />
    ) : null,
});
