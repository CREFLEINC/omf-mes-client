import { Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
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
      align: 'center',
      header: t.fields.nonconformanceNo,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.nonconformanceNo}>
          {row.nonconformanceNo}
        </CutHint>
      ),
    },
    ...(sourceTexts === undefined
      ? []
      : [
          {
            key: 'source',
            width: '150px',
            align: 'center',
            header: t.inboundLot.sourceColumn,
            render: (row: NonconformanceRow) => {
              const source = sourceTexts.get(row.nonconformanceId) ?? '—';
              return (
                <CutHint className="cut-hint-text" text={source}>
                  {source}
                </CutHint>
              );
            },
          } satisfies Column<NonconformanceRow>,
        ]),
    {
      key: 'item',
      width: '260px',
      header: t.fields.itemName,
      render: (row) => {
        const name = itemNameOf(lookupDisplayLabel(items, row.itemId));
        return (
          <CutHint className="cut-hint-text" text={name}>
            {name}
          </CutHint>
        );
      },
    },
    {
      key: 'itemCode',
      width: '140px',
      header: t.fields.itemCode,
      render: (row) => {
        const code = itemCodeOf(lookupDisplayLabel(items, row.itemId));
        return (
          <CutHint className="cut-hint-text" text={code}>
            {code}
          </CutHint>
        );
      },
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'qty',
      width: '110px',
      header: t.detail.affectedQty,
      align: 'center',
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
      width: '120px',
      align: 'center',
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
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:dispositions:columns:pending"
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.nonconformanceId)}
        pick={{
          columnKey: 'nonconformanceNo',
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => onSelect(row.nonconformanceId),
        }}
        empty={empty}
      />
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
