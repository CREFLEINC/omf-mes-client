import type { MaterialReadinessItem, MaterialReadinessUsage } from '@omf-mes/api-client';
import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { ListTable } from '../../patterns/list-table';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { formatDay, warehouseText } from '../production-warehouse-replenishment/types';

const t = messages.materialReadiness;
const td = t.itemDetail;

const COLUMNS: Column<MaterialReadinessUsage>[] = [
  { key: 'no', header: td.columns.no, width: '140px', render: (row) => row.productionOrderNo },
  {
    key: 'date',
    header: td.columns.date,
    width: '92px',
    align: 'center',
    render: (row) => formatDay(row.productionDate),
  },
  {
    key: 'name',
    header: td.columns.name,
    render: (row) => (
      <CutHint className="cut-hint-text" text={row.itemName}>
        {row.itemName}
      </CutHint>
    ),
  },
  {
    key: 'required',
    header: td.columns.required,
    width: '84px',
    align: 'end',
    render: (row) => formatQty(row.requiredQty),
  },
  {
    key: 'remaining',
    header: td.columns.remaining,
    width: '100px',
    align: 'end',
    render: (row) => (
      <span className={row.remainingQty < 0 ? 'readiness-short' : undefined}>
        {formatQty(row.remainingQty)}
      </span>
    ),
  },
  {
    key: 'due',
    header: td.columns.due,
    width: '92px',
    align: 'center',
    render: (row) => formatDay(row.arrivalDueDate),
  },
];

export const ItemDetail = ({ item }: { item: MaterialReadinessItem }) => (
  <div className="replenishment-detail">
    <div className="replenishment-detail-title">
      <h2 className="pane-title">{item.itemName}</h2>
    </div>
    <DetailHead
      label={td.label}
      cells={[
        { key: 'code', label: td.code, value: item.itemCode },
        {
          key: 'warehouse',
          label: td.warehouse,
          value: warehouseText(item.productionWarehouseCode, item.productionWarehouseName),
        },
        {
          key: 'unit',
          label: td.unit,
          value:
            item.carryUnit === null
              ? t.none
              : t.unitText(
                  item.carryUnit.unitName,
                  formatBaseQty(item.carryUnit.qtyPerUnit, item.uomCode),
                ),
        },
        {
          key: 'materialStock',
          label: td.materialStock,
          value: formatBaseQty(item.materialWarehouseQty, item.uomCode),
        },
      ]}
    />
    <h3 className="subsection-title">{td.usages}</h3>
    <ListTable
      label={td.usages}
      storageKey="omf-mes:material-readiness:columns:usages"
      columns={COLUMNS}
      rows={item.usages}
      getRowId={(row) => String(row.productionOrderId)}
    />
  </div>
);
