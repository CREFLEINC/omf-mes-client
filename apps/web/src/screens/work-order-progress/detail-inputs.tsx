import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';

import { distinctLotIds } from './detail-inputs-model';
import { DetailTable } from './detail-table';
import {
  useInputLotFacts,
  type InputLotFact,
  type WorkOrderConsumption,
} from './detail-tab-queries';
import { useItemNames } from './lookups';
import { useFourMChangeTypeLabel } from '../four-m-inputs/panel';
import { formatQtyNumber } from '../work-order-close/final-close-model';
import type { WorkOrderFinalClosePreview } from '../work-order-close/queries';
import { splitCodeName } from '../../patterns/split-code-name';
import { lotTraceHref } from '../../patterns/trace-tree/href';

const t = messages.workOrderProgress.detail;
const fourM = messages.fourMInputs;
const reconcileColumns = messages.workOrderClose.finalClose.columns;
const blank = messages.workOrderProgress.list.blank;

type PreviewMaterial = WorkOrderFinalClosePreview['materials'][number];

const qtyColumn = (
  key: 'expectedQty' | 'issuedQty' | 'returnedQty' | 'actualQty',
  header: string,
): Column<PreviewMaterial> => ({
  key,
  header,
  align: 'center',
  width: '96px',
  render: (material) => {
    const qty = material[key];
    return qty === null ? blank : formatQtyNumber(qty);
  },
});

const materialColumns: Column<PreviewMaterial>[] = [
  {
    key: 'itemCode',
    header: reconcileColumns.itemCode,
    width: '120px',
    render: (material) => material.itemCode,
  },
  {
    key: 'itemName',
    header: reconcileColumns.itemName,
    render: (material) => <span data-width-skip>{material.itemName}</span>,
  },
  {
    key: 'unit',
    header: reconcileColumns.unit,
    align: 'center',
    width: '56px',
    render: (material) => material.uomCode,
  },
  qtyColumn('expectedQty', reconcileColumns.expected),
  qtyColumn('issuedQty', reconcileColumns.issued),
  qtyColumn('returnedQty', reconcileColumns.returned),
  qtyColumn('actualQty', reconcileColumns.actual),
];

const MaterialStatus = ({ preview }: { preview: UseQueryResult<WorkOrderFinalClosePreview> }) => (
  <DetailTable
    title={t.materialStatus.heading}
    storageKey="omf-mes:work-order-progress:columns:material-status"
    rows={preview.data?.materials ?? []}
    getRowId={(material) => String(material.itemId)}
    loadingText={t.materialStatus.loading}
    emptyText={t.materialStatus.empty}
    isPending={preview.isPending}
    error={preview.error}
    onRetry={() => void preview.refetch()}
    columns={materialColumns}
  />
);

const lotColumn = (lotFacts: Map<number, InputLotFact>): Column<WorkOrderConsumption> => ({
  key: 'lot',
  header: t.inputLots.columns.lot,
  align: 'center',
  render: (row) => {
    const fact = lotFacts.get(row.lotId);

    return fact === undefined ? (
      ''
    ) : (
      <Link
        aria-label={t.inputLots.openTrace(fact.lotNo)}
        className="work-order-progress-link"
        to={lotTraceHref({ lotId: row.lotId, lotTypeCode: fact.lotTypeCode })}
      >
        {fact.lotNo}
      </Link>
    );
  },
});

const inputQtyColumn: Column<WorkOrderConsumption> = {
  key: 'inputQty',
  header: t.inputLots.columns.inputQty,
  align: 'center',
  width: '96px',
  render: (row) => formatQtyNumber(row.inputQty),
};

const InputLots = ({ consumptions }: { consumptions: UseQueryResult<WorkOrderConsumption[]> }) => {
  const rows = consumptions.data ?? [];
  const lotFacts = useInputLotFacts(distinctLotIds(rows));
  const items = useItemNames(rows.map((row) => row.itemId));
  const changeTypeLabel = useFourMChangeTypeLabel();
  const fourMRows = rows.filter((row) => row.fourMChange !== undefined);
  const retry = (): void => void consumptions.refetch();

  return (
    <div className="work-order-progress-tab-stack">
      <DetailTable
        title={t.inputLots.heading}
        storageKey="omf-mes:work-order-progress:columns:input-lots"
        rows={rows}
        getRowId={(row) => String(row.materialConsumptionId)}
        loadingText={t.inputLots.loading}
        emptyText={t.inputLots.empty}
        isPending={consumptions.isPending}
        error={consumptions.error}
        onRetry={retry}
        columns={[
          lotColumn(lotFacts),
          {
            key: 'itemCode',
            header: t.inputLots.columns.itemCode,
            width: '120px',
            render: (row) => splitCodeName(items.labelOf(String(row.itemId)), '').code,
          },
          inputQtyColumn,
        ]}
      />
      {consumptions.isSuccess && (
        <DetailTable
          title={fourM.heading}
          storageKey="omf-mes:work-order-progress:columns:four-m-inputs"
          rows={fourMRows}
          getRowId={(row) => String(row.materialConsumptionId)}
          loadingText={fourM.loading}
          emptyText={fourM.none}
          isPending={false}
          error={null}
          onRetry={retry}
          columns={[
            lotColumn(lotFacts),
            {
              key: 'changeType',
              header: fourM.columns.changeType,
              align: 'center',
              width: '96px',
              render: (row) => changeTypeLabel(row.fourMChange?.changeTypeCode ?? ''),
            },
            {
              key: 'remarks',
              header: fourM.columns.remarks,
              render: (row) => row.fourMChange?.remarks ?? fourM.empty,
            },
            inputQtyColumn,
          ]}
        />
      )}
    </div>
  );
};

export interface DetailInputsProps {
  preview: UseQueryResult<WorkOrderFinalClosePreview>;
  consumptions: UseQueryResult<WorkOrderConsumption[]>;
}

export const DetailInputs = ({ preview, consumptions }: DetailInputsProps) => (
  <div className="work-order-progress-tab-body">
    <div className="work-order-progress-tab-pair" data-ratio="wide-first">
      <MaterialStatus preview={preview} />
      <InputLots consumptions={consumptions} />
    </div>
  </div>
);
