import { Button, Dialog, SkeletonText, TextField, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { InfoFacts } from '../../patterns/info-facts';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { Select } from '../../patterns/select';
import {
  arrivalLocationOf,
  collectReturnLots,
  returnDestinationsOf,
  toInterplantReturnBody,
} from './interplant-return';

const t = messages.stockStatus.interplantReturn;

type StockTransferCreate = components['schemas']['StockTransferCreate'];
type StockTransferDetail = components['schemas']['StockTransferDetailResponse'];

const useReturnPlan = (nonconformanceId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['interplant-return', nonconformanceId] as const,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const nonconformance = await runRequest(() =>
        client.GET('/quality/nonconformances/{nonconformanceId}', {
          params: { path: { nonconformanceId } },
        }),
      );
      const inspectionRequestId = nonconformance.inspectionRequestId;
      if (inspectionRequestId == null) return null;
      const inspection = await runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId } },
        }),
      );
      const stockTransferId = inspection.stockTransferId;
      if (stockTransferId == null) return null;
      const [arrival, warehouses, ...balances] = await Promise.all([
        runRequest(() =>
          client.GET('/logistics/stock-transfers/{stockTransferId}', {
            params: { path: { stockTransferId } },
          }),
        ),
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/warehouses', {
              params: { query: { includeInactive: true, page, size } },
            }),
          ),
        ),
        ...nonconformance.lots.map((lot) =>
          fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/inventory/balances', {
                params: { query: { lotId: lot.lotId, groupBy: 'LOCATION', page, size } },
              }),
            ),
          ),
        ),
      ]);
      return {
        fromPlantName: inspection.fromPlantName ?? null,
        warehouses: warehouses.items,
        destinations: returnDestinationsOf(warehouses.items, arrival.stockTransfer.fromWarehouseId),
        lots: collectReturnLots(
          nonconformance.lots,
          balances.flatMap((result) => result.items),
        ),
      };
    },
  });
};

const useArrivalLocation = (warehouseId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['interplant-return', 'location', warehouseId] as const,
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      const locations = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/locations', { params: { query: { warehouseId, page, size } } }),
        ),
      );
      return arrivalLocationOf(locations.items);
    },
  });
};

export interface InterplantReturnDialogProps {
  decisionId: number;
  nonconformanceId: number;
  onClose: () => void;
  onDone: () => void;
}

export const InterplantReturnDialog = ({
  decisionId,
  nonconformanceId,
  onClose,
  onDone,
}: InterplantReturnDialogProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const selectId = useId();
  const blockId = useId();
  const plan = useReturnPlan(nonconformanceId);
  const [picked, setPicked] = useState<string | null>(null);
  const [workerNo, setWorkerNo] = useState('');

  const data = plan.data ?? null;
  const destinations = data?.destinations ?? [];
  const onlyDestination = destinations.length === 1 ? destinations[0] : undefined;
  const to =
    onlyDestination ?? destinations.find((warehouse) => String(warehouse.warehouseId) === picked);
  const location = useArrivalLocation(to?.warehouseId ?? null);
  const lots = data?.lots;
  const from =
    lots?.kind === 'ready'
      ? data?.warehouses.find((warehouse) => warehouse.warehouseId === lots.warehouseId)
      : undefined;

  const write = useMasterWrite<StockTransferCreate, StockTransferDetail>({
    request: (body, headers) =>
      client.POST('/logistics/stock-transfers', {
        params: {
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'X-Worker-No': workerNo.trim(),
          },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: [],
    onSuccess: (created) => {
      toast.show({
        variant: 'success',
        description: t.done(created.stockTransfer.stockTransferNo),
      });
      onDone();
    },
  });

  const blocked = ((): string | null => {
    if (!plan.isSuccess) return null;
    if (data === null) return t.blocked.notArrival;
    if (lots?.kind === 'noStock') return t.blocked.noStock;
    if (lots?.kind === 'scattered') return t.blocked.scattered;
    if (destinations.length === 0) return t.blocked.noDefectWarehouse;
    if (to === undefined) return null;
    return location.isSuccess && location.data === null ? t.blocked.noLocation : null;
  })();
  const canSubmit =
    blocked === null &&
    lots?.kind === 'ready' &&
    from !== undefined &&
    to !== undefined &&
    location.data != null &&
    workerNo.trim() !== '';

  const submit = (): void => {
    if (lots?.kind !== 'ready' || from === undefined || to === undefined || location.data == null)
      return;
    write.write(
      toInterplantReturnBody({
        decisionId,
        from,
        to,
        toLocationId: location.data,
        lines: lots.lines,
        now: new Date(),
      }),
    );
  };

  return (
    <Dialog
      open
      size="md"
      title={t.title}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" disabled={write.isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            disabled={!canSubmit}
            loading={write.isSaving}
            aria-describedby={blocked === null ? undefined : blockId}
            onClick={submit}
          >
            {t.submit}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog">
        <SaveErrorBanner error={write.error} />
        {plan.isError && <LoadErrorAlert error={plan.error} onRetry={() => void plan.refetch()} />}
        {location.isError && (
          <LoadErrorAlert error={location.error} onRetry={() => void location.refetch()} />
        )}
        {plan.isPending && (
          <div role="status" aria-label={t.loading}>
            <SkeletonText lines={3} />
          </div>
        )}
        {data !== null && lots?.kind === 'ready' && (
          <InfoFacts
            rows={[
              [
                { label: t.toPlant, value: data.fromPlantName, isKey: true },
                { label: t.fromWarehouse, value: from?.warehouseName },
              ],
              ...lots.lines.map((line) => [
                { label: t.lotNo, value: line.lotNo },
                { label: t.qty, value: line.qty.toLocaleString('ko-KR') },
              ]),
            ]}
          />
        )}
        {destinations.length > 0 && lots?.kind === 'ready' && (
          <div className="field-cell">
            <label className="field-label" htmlFor={selectId}>
              {t.toWarehouse}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </label>
            <Select
              id={selectId}
              options={destinations.map((warehouse) => ({
                value: String(warehouse.warehouseId),
                label: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
              }))}
              value={to === undefined ? null : String(to.warehouseId)}
              disabled={write.isSaving}
              onChange={setPicked}
            />
          </div>
        )}
        {lots?.kind === 'ready' && (
          <TextField
            label={t.workerNo}
            required
            value={workerNo}
            inputMode="numeric"
            autoComplete="off"
            disabled={write.isSaving}
            onChange={(event) => {
              setWorkerNo(event.target.value);
            }}
          />
        )}
        {blocked !== null && (
          <p id={blockId} className="field-error" role="status">
            {blocked}
          </p>
        )}
      </div>
    </Dialog>
  );
};
