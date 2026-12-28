import { Checkbox, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { splitCodeName } from '../../patterns/split-code-name';
import type { ItemNameLookup } from './lookups';
import { formatDateTime, type DisposalTarget } from './types';

const t = messages.productDisposalRequest;

const dispositionLabel = (code: string): string =>
  code in t.targets.disposition
    ? t.targets.disposition[code as keyof typeof t.targets.disposition]
    : code;

export interface TargetListProps {
  rows: DisposalTarget[];
  selected: readonly number[];
  isLoading: boolean;
  error: ReactNode;
  items: ItemNameLookup;
  uoms: LookupSource;
  onToggle: (dispositionDecisionId: number) => void;
  onToggleAll: () => void;
}

export const TargetList = ({
  rows,
  selected,
  isLoading,
  error,
  items,
  uoms,
  onToggle,
  onToggleAll,
}: TargetListProps) => {
  const chosen = new Set(selected);
  const itemCodeNameOf = (row: DisposalTarget): { code: string; name: string } =>
    splitCodeName(
      row.itemId === null
        ? messages.common.reference.unknown
        : lookupDisplayLabel(items.of(row.itemId), row.itemId),
      messages.common.reference.empty,
    );

  const columns: Column<DisposalTarget>[] = [
    {
      key: 'select',
      header: (
        <Checkbox
          aria-label={t.targets.selectAll}
          checked={rows.length > 0 && rows.every((row) => chosen.has(row.dispositionDecisionId))}
          onChange={onToggleAll}
        />
      ),
      align: 'center',
      render: (row) => (
        <Checkbox
          aria-label={t.targets.selectRow(row.lotNo ?? String(row.dispositionDecisionId))}
          checked={chosen.has(row.dispositionDecisionId)}
          onChange={() => onToggle(row.dispositionDecisionId)}
        />
      ),
    },
    {
      key: 'lotNo',
      header: t.targets.fields.lotNo,
      align: 'center',
      render: (row) => row.lotNo ?? messages.common.reference.unknown,
    },
    {
      key: 'item',
      header: t.targets.fields.itemCode,
      render: (row) => itemCodeNameOf(row).code,
    },
    {
      key: 'itemName',
      header: t.targets.fields.itemName,
      render: (row) => itemCodeNameOf(row).name,
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'qty',
      header: t.targets.fields.qty,
      align: 'center',
      render: (row) => `${String(row.decisionQty)} ${lookupDisplayLabel(uoms, row.uomId)}`,
    },
    {
      key: 'nonconformanceNo',
      header: t.targets.fields.nonconformanceNo,
      align: 'center',
      render: (row) => row.nonconformanceNo ?? messages.common.reference.unknown,
    },
    {
      key: 'disposition',
      header: t.targets.fields.disposition,
      align: 'center',
      render: (row) => dispositionLabel(row.dispositionTypeCode),
    },
    {
      key: 'decidedAt',
      header: t.targets.fields.decidedAt,
      align: 'center',
      render: (row) => formatDateTime(row.decidedAt),
    },
    {
      key: 'decidedBy',
      header: t.targets.fields.decidedBy,
      align: 'center',
      render: (row) => row.decidedByName ?? messages.common.reference.unknown,
    },
  ];

  if (error !== null && error !== undefined) return error;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.targets.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  return (
    <>
      <Table
        density="compact"
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.dispositionDecisionId)}
        empty={
          <EmptyState
            size="sm"
            live
            title={t.targets.empty}
            description={t.targets.emptyDescription}
          />
        }
      />
    </>
  );
};
