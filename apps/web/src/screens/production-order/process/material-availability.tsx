import { AlertBanner, Button, Chip, type ChipStatus } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';

export type AvailabilityLine =
  components['schemas']['PlanningMaterialAvailabilityResult']['items'][number];
export interface AvailabilityRequest {
  plantId: number;
  bomComponentId: number;
  quantity: number;
}

const w = messages.erpWoAssign;
const BATCH = 200;
const keyOf = (request: AvailabilityRequest) =>
  `${request.plantId}:${request.bomComponentId}:${request.quantity}`;

export const useMaterialAvailability = (requests: readonly AvailabilityRequest[]) => {
  const { client } = useApiClient();
  const unique = [
    ...new Map(
      requests
        .filter((request) => request.quantity > 0)
        .map((request) => [keyOf(request), request]),
    ).values(),
  ];
  const batches: { plantId: number; lines: AvailabilityRequest[] }[] = [];
  for (const plantId of [...new Set(unique.map((request) => request.plantId))]) {
    const lines = unique.filter((request) => request.plantId === plantId);
    for (let i = 0; i < lines.length; i += BATCH)
      batches.push({ plantId, lines: lines.slice(i, i + BATCH) });
  }
  const queries = useQueries({
    queries: batches.map((batch) => ({
      queryKey: [
        'planning',
        'material-availability',
        batch.plantId,
        batch.lines.map((line) => [line.bomComponentId, line.quantity]),
      ],
      retry: false,
      queryFn: () =>
        runRequest(() =>
          client.POST('/planning/boms:material-availability', {
            body: {
              plantId: batch.plantId,
              lines: batch.lines.map(({ bomComponentId, quantity }) => ({
                bomComponentId,
                quantity,
              })),
            },
          }),
        ),
    })),
  });
  const result = new Map<string, AvailabilityLine>();
  const failed = new Set<string>();
  batches.forEach((batch, index) => {
    const query = queries[index];
    batch.lines.forEach((line, row) => {
      const item = query?.data?.items?.[row];
      if (item) result.set(keyOf(line), item);
      else if (query?.isError) failed.add(keyOf(line));
    });
  });
  return {
    lineOf: (request: AvailabilityRequest) => result.get(keyOf(request)),
    failedOf: (request: AvailabilityRequest) => failed.has(keyOf(request)),
    isError: queries.some((query) => query.isError),
    isFetching: queries.some((query) => query.isFetching),
    refetch: () => queries.forEach((query) => void query.refetch()),
  };
};
export type MaterialAvailability = ReturnType<typeof useMaterialAvailability>;

const STATUS_TONE: Record<AvailabilityLine['statusCode'], ChipStatus> = {
  ENOUGH: 'success',
  SHORT: 'warning',
  NOT_COMPARABLE: 'idle',
};
const quantityText = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

export const requiredText = (line: AvailabilityLine) =>
  line.requiredStockQty === null
    ? `${quantityText(line.requiredQty)} ${line.bomUomCode}`
    : `${quantityText(line.requiredStockQty)} ${line.stockUomCode}`;

export const RequiredCell = ({
  availability,
  request,
}: {
  availability: MaterialAvailability;
  request: AvailabilityRequest | null;
}) => {
  if (request === null) return <>—</>;
  const line = availability.lineOf(request);
  if (line) return <>{requiredText(line)}</>;
  return <>{availability.failedOf(request) ? w.common.loadFailed : w.common.loading}</>;
};

export const AvailableCell = ({
  availability,
  request,
}: {
  availability: MaterialAvailability;
  request: AvailabilityRequest | null;
}) => {
  if (request === null) return <>—</>;
  const line = availability.lineOf(request);
  if (line) return <>{`${quantityText(line.availableQty)} ${line.stockUomCode}`}</>;
  return <>{availability.failedOf(request) ? w.common.loadFailed : w.common.loading}</>;
};

export const PlannedIssueCell = ({
  availability,
  request,
}: {
  availability: MaterialAvailability;
  request: AvailabilityRequest | null;
}) => {
  if (request === null) return <>—</>;
  const line = availability.lineOf(request);
  if (line)
    return (
      <>
        {typeof line.plannedIssueQty === 'number'
          ? `${quantityText(line.plannedIssueQty)} ${line.stockUomCode}`
          : '—'}
      </>
    );
  return <>{availability.failedOf(request) ? w.common.loadFailed : w.common.loading}</>;
};

export const AvailabilityStatusCell = ({
  availability,
  request,
  released = false,
}: {
  availability: MaterialAvailability;
  request: AvailabilityRequest | null;
  released?: boolean;
}) => {
  if (released || request === null) return <>—</>;
  const line = availability.lineOf(request);
  if (!line) return <>{availability.failedOf(request) ? w.common.loadFailed : '—'}</>;
  return (
    <Chip variant="status" status={STATUS_TONE[line.statusCode]} size="sm">
      {messages.erpWorkOrderFlow.process.stockStatus[line.statusCode]}
    </Chip>
  );
};

export const AvailabilityError = ({ availability }: { availability: MaterialAvailability }) =>
  availability.isError ? (
    <AlertBanner
      variant="error"
      action={
        <Button disabled={availability.isFetching} onClick={availability.refetch}>
          {w.common.retry}
        </Button>
      }
    >
      {w.materials.availabilityFailed}
    </AlertBanner>
  ) : null;
