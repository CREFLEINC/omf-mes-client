import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { InfoTable } from '../../patterns/info-facts';
import { runRequest } from '../../patterns/request';

type Lot = components['schemas']['Lot'];
type MaterialConsumption = components['schemas']['MaterialConsumption'];

const t = messages.fourMInputs;

const PAGE_SIZE = 200;
const FOUR_M_CHANGE_TYPE = 'FOUR_M_CHANGE_TYPE';

export const fourMInputsKeys = {
  all: ['four-m-inputs'] as const,
  ofWorkOrder: (workOrderId: number) => ['four-m-inputs', 'work-order', workOrderId] as const,
  lot: (lotId: number) => ['four-m-inputs', 'lot', lotId] as const,
  changeTypes: ['four-m-inputs', 'change-types'] as const,
};

export const useFourMChangeTypeLabel = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const changeTypes = useQuery({
    queryKey: fourMInputsKeys.changeTypes,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: FOUR_M_CHANGE_TYPE, includeInactive: true } },
        }),
      ).then((page) => new Map(page.items.map((item) => [item.code, item.codeName]))),
  });
  return (code) => changeTypes.data?.get(code) ?? code;
};

export interface FourMInputsPanelProps {
  workOrderId: number;
}

export const useFourMInputs = (workOrderId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fourMInputsKeys.ofWorkOrder(workOrderId),
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/material-consumptions', {
          params: { query: { workOrderId, size: PAGE_SIZE } },
        }),
      ).then((page) =>
        (page.items as MaterialConsumption[]).filter((row) => row.fourMChange !== undefined),
      ),
  });
};

export const FourMInputsPanel = ({ workOrderId }: FourMInputsPanelProps) => {
  const { client } = useApiClient();
  const inputs = useFourMInputs(workOrderId);
  const changeTypeLabel = useFourMChangeTypeLabel();
  const lotIds = [...new Set((inputs.data ?? []).map((row) => row.lotId))];
  const lots = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: fourMInputsKeys.lot(lotId),
      queryFn: () =>
        runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } })).then(
          (detail) => (detail.lot as Lot).lotNo,
        ),
    })),
  });
  const lotNoOf = (lotId: number): string => lots[lotIds.indexOf(lotId)]?.data ?? String(lotId);

  if (inputs.isSuccess && inputs.data.length === 0) {
    return (
      <section aria-label={t.heading} className="four-m-inputs">
        <p className="field-note">{t.none}</p>
      </section>
    );
  }

  return (
    <section aria-label={t.heading} className="four-m-inputs">
      {inputs.isPending ? (
        <>
          <h3>{t.heading}</h3>
          <p className="field-note">{t.loading}</p>
        </>
      ) : inputs.isError ? (
        <>
          <h3>{t.heading}</h3>
          <p className="field-error">{t.loadFailed}</p>
        </>
      ) : (
        <InfoTable
          title={t.heading}
          storageKey="omf-mes:work-order-progress:columns:four-m-inputs"
          rows={inputs.data}
          getRowId={(row) => String(row.materialConsumptionId)}
          emptyTitle={t.none}
          columns={[
            {
              key: 'lot',
              header: t.columns.lot,
              render: (row) => <span className="four-m-inputs-lot">{lotNoOf(row.lotId)}</span>,
            },
            {
              key: 'changeType',
              header: t.columns.changeType,
              align: 'center',
              render: (row) => changeTypeLabel(row.fourMChange?.changeTypeCode ?? ''),
            },
            {
              key: 'remarks',
              header: t.columns.remarks,
              render: (row) => row.fourMChange?.remarks ?? t.empty,
            },
            {
              key: 'inputQty',
              header: t.columns.inputQty,
              align: 'end',
              render: (row) => String(row.inputQty),
            },
          ]}
        />
      )}
    </section>
  );
};
