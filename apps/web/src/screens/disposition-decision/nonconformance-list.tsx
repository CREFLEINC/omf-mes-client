import { Button, Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { lookupDisplayLabel, toLookupDisplayState } from '../../patterns/lookup-display';
import { PageNav as ListPageNav, type PageNavMeta } from '../../patterns/page-nav';
import { codeValueLabel } from './disposition-codes';
import { PAGE_SIZE_OPTIONS, type PageSizeOption } from './filters';
import type { DispositionLookup } from './lookups';
import type { PageView } from './pagination';
import { SeverityBadge } from './severity-badge';
import { dispositionProgressLabel, type NonconformanceRow } from './types';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';

const ITEM_LABEL_SEPARATOR = ' · '; // ui-check-ignore: C-13 표시명 구분자(lookups.ts 「코드 · 이름」)

const itemNameOf = (label: string): string => {
  const [, ...nameParts] = label.split(ITEM_LABEL_SEPARATOR);
  return nameParts.length === 0 ? label : nameParts.join(ITEM_LABEL_SEPARATOR);
};

const itemCodeOf = (label: string): string => {
  const [code, ...nameParts] = label.split(ITEM_LABEL_SEPARATOR);
  return nameParts.length === 0 ? '—' : (code ?? '—');
};

export interface NonconformanceListProps {
  rows: NonconformanceRow[];
  sourceTexts?: ReadonlyMap<number, string>;
  items: DispositionLookup;
  uoms: DispositionLookup;
  severity: DispositionLookup;
  status: DispositionLookup;
  isLoading: boolean;
  error: ReactNode;
  page: PageView;
  meta: PageNavMeta;
  selectedId: number | null;
  onSelect: (nonconformanceId: number) => void;
  onChangePage: (page: number) => void;
  onChangeSize: (size: PageSizeOption) => void;
}

export const NonconformanceList = ({
  rows,
  sourceTexts,
  items,
  uoms,
  severity,
  status,
  isLoading,
  error,
  page,
  meta,
  selectedId,
  onSelect,
  onChangePage,
  onChangeSize,
}: NonconformanceListProps) => {
  const t = messages.dispositionDecision;
  const columns: Column<NonconformanceRow>[] = [
    {
      key: 'nonconformanceNo',
      width: '180px',
      header: t.fields.nonconformanceNo,
      render: (row) => (
        <span
          className="disposition-nc-no"
          data-nc-id={row.nonconformanceId}
          data-selected={row.nonconformanceId === selectedId ? 'true' : undefined}
        >
          {row.nonconformanceNo}
        </span>
      ),
    },
    ...(sourceTexts === undefined
      ? []
      : [
          {
            key: 'source',
            width: '150px',
            header: t.inboundLot.sourceColumn,
            render: (row: NonconformanceRow) => sourceTexts.get(row.nonconformanceId) ?? '—',
          } satisfies Column<NonconformanceRow>,
        ]),
    {
      key: 'item',
      width: '260px',
      header: t.fields.itemName,
      render: (row) => itemNameOf(lookupDisplayLabel(items, row.itemId)),
    },
    {
      key: 'itemCode',
      width: '140px',
      header: t.fields.itemCode,
      render: (row) => itemCodeOf(lookupDisplayLabel(items, row.itemId)),
    },
    {
      key: 'qty',
      width: '110px',
      header: t.detail.affectedQty,
      align: 'end',
      render: (row) => {
        const uom = toLookupDisplayState(uoms, row.uomId);
        return row.affectedQtyText === t.values.unknownQty || uom.kind !== 'named'
          ? row.affectedQtyText
          : `${row.affectedQtyText} ${uom.label}`;
      },
    },
    {
      key: 'severity',
      align: 'center',
      width: '100px',
      header: t.fields.severityCode,
      render: (row) => <SeverityBadge severity={severity} code={row.severityCode} />,
    },
    {
      key: 'openedAt',
      align: 'center',
      width: '160px',
      header: t.fields.openedAt,
      sortable: true,
      sortAccessor: (row) => row.openedAt,
      render: (row) => row.openedAtText,
    },
    {
      key: 'status',
      align: 'center',
      width: '120px',
      header: t.fields.statusCode,
      render: (row) => (
        <Chip size="sm" status={row.statusCode === 'DECIDED' ? 'success' : 'warning'}>
          {row.dispositionProgressCode === 'PARTIAL'
            ? t.values.statusWithProgress(
                codeValueLabel(status, row.statusCode),
                dispositionProgressLabel(row.dispositionProgressCode),
              )
            : codeValueLabel(status, row.statusCode)}
        </Chip>
      ),
    },
  ];

  const ordered = useColumnOrder('omf-mes:dispositions:columns:pending:order', columns);
  const resizable = useColumnWidths('omf-mes:dispositions:columns:pending', ordered);
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  if (error !== null && error !== undefined) return error;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const empty = page.isBeyondLast ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.beyondTitle}
      description={t.empty.beyondDescription}
      action={
        <Button variant="outlined" onClick={() => onChangePage(1)}>
          {t.actions.goFirstPage}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      icon={<PaneEmptyIcon name="assignment" />}
      title={t.empty.title}
      description={t.empty.description}
    />
  );

  return (
    <div className="disposition-list">
      <div
        ref={fit.ref}
        className="disposition-table disposition-pending-table inspection-queue-table"
        style={resizable.style}
        onClick={(event) => {
          const id = (event.target as Element)
            .closest('tbody tr')
            ?.querySelector<HTMLElement>('[data-nc-id]')?.dataset.ncId;
          if (id !== undefined) onSelect(Number(id));
        }}
      >
        <Table
          density="compact"
          caption={<span className="disposition-table-caption">{t.panes.list}</span>}
          columns={fit.columns}
          rows={rows}
          getRowId={(row) => String(row.nonconformanceId)}
          empty={empty}
        />
      </div>
      <ListPageNav
        meta={meta}
        sizes={PAGE_SIZE_OPTIONS}
        controlSize="sm"
        buttonSize="md"
        onChangePage={onChangePage}
        onChangeSize={onChangeSize}
      />
    </div>
  );
};
