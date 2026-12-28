import { type Column, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { FitLine } from '../../patterns/fit-line';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import type { DocumentProgressItemView } from './types';

const t = messages.documentProgress;

export const itemColumns: Column<DocumentProgressItemView>[] = [
  {
    key: 'itemCode',
    header: t.items.itemCode,
    width: '144px',
    render: (item) => <FitLine text={item.itemCode} />,
  },
  { key: 'itemName', header: t.items.itemName, render: (item) => <FitLine text={item.itemName} /> },
  itemSpecColumn((row) => ({ itemCode: row.itemCode })),
  {
    key: 'plannedQty',
    header: t.items.plannedQty,
    width: '96px',
    align: 'center',
    render: (item) => String(item.plannedQty),
  },
  {
    key: 'processedQty',
    header: t.items.processedQty,
    width: '96px',
    align: 'center',
    render: (item) => String(item.processedQty),
  },
  {
    key: 'unitCode',
    header: t.items.unit,
    width: '64px',
    align: 'center',
    render: (item) => item.unitCode,
  },
];

export interface ItemsPaneProps {
  items: DocumentProgressItemView[];
}

export const ItemsPane = ({ items }: ItemsPaneProps) => (
  <section className="detail-section" aria-label={t.items.caption}>
    <div className="detail-section-head">
      <h3>{t.items.caption}</h3>
      <span className="detail-section-count">{messages.common.paneList.count(items.length)}</span>
    </div>
    <ListTable
      label={t.items.caption}
      storageKey="omf-mes:document-progress:columns:items"
      scrollX={false}
      columns={itemColumns}
      rows={items}
      getRowId={(item) => `${String(items.indexOf(item))}:${item.itemCode}`}
      empty={<EmptyState size="sm" title={t.items.emptyTitle} />}
    />
  </section>
);
