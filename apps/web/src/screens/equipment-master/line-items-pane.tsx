import type { ItemProductionLine } from '@omf-mes/api-client';
import { type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { toApiError } from '../../patterns/request';
import { UsageChip } from '../../patterns/usage-chip';
import { useLineItems } from './item-line-queries';
import { flagText } from './item-line-text';
import { LoadErrorBanner } from './load-error-banner';

const t = messages.equipmentMaster.itemLines;

export const LineItemsPane = ({ productionLineId }: { productionLineId: number }) => {
  const items = useLineItems(productionLineId, true);

  const columns: Column<ItemProductionLine>[] = [
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '112px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemCode}>
          <span className="bom-tree-code">{row.itemCode}</span>
        </CutHint>
      ),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemName}>
          {row.itemName}
        </CutHint>
      ),
    },
    itemSpecColumn((row) => ({ itemId: row.itemId }), '88px'),
    {
      key: 'isDefault',
      header: t.fields.isDefault,
      width: '104px',
      align: 'center',
      render: (row) => flagText(row.isDefault),
    },
    {
      key: 'priorityNo',
      header: t.fields.priorityNo,
      width: '72px',
      align: 'center',
      render: (row) => String(row.priorityNo),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      width: '72px',
      align: 'center',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];

  const body = () => {
    if (items.isError) {
      return (
        <LoadErrorBanner error={toApiError(items.error)} onRetry={() => void items.refetch()} />
      );
    }
    if (items.isPending) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    return (
      <ListTable
        label={t.tabLabel}
        storageKey="omf-mes:equipment-master:columns:line-items"
        columns={columns}
        rows={items.data.items}
        getRowId={(row) => String(row.itemProductionLineId)}
        empty={<EmptyState size="sm" live title={t.lineEmptyTitle} />}
      />
    );
  };

  return (
    <section className="equipment-master-tab-content" aria-label={t.tabLabel}>
      {body()}
    </section>
  );
};
