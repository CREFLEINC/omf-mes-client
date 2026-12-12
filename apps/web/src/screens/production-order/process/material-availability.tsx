import { AlertBanner, Button, Chip, type ChipStatus } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { useQueries } from '@tanstack/react-query';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import type { StatusWord } from '../../../patterns/status-words';

export type AvailabilityLine =
  components['schemas']['PlanningMaterialAvailabilityResult']['items'][number];
export interface AvailabilityRequest {
  plantId: number;
  bomComponentId: number;
  quantity: number;
}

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

const STATUS: Record<
  AvailabilityLine['statusCode'],
  { text: string; word: StatusWord; chip: ChipStatus }
> = {
  ENOUGH: { text: '충분', word: 'Enough', chip: 'success' },
  SHORT: { text: '부족', word: 'Short', chip: 'warning' },
  NOT_COMPARABLE: { text: '재고 정보 확인 불가', word: 'N/A', chip: 'idle' },
};
const quantityText = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 6 });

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
  return <>{availability.failedOf(request) ? '조회 실패' : '조회 중'}</>;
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
  return <>{availability.failedOf(request) ? '조회 실패' : '조회 중'}</>;
};

export const AvailabilityStatusCell = ({
  availability,
  request,
  asWord = false,
}: {
  availability: MaterialAvailability;
  request: AvailabilityRequest | null;
  asWord?: boolean;
}) => {
  if (request === null) return <>—</>;
  const line = availability.lineOf(request);
  if (!line) return <>{availability.failedOf(request) ? '조회 실패' : '—'}</>;
  const status = STATUS[line.statusCode];
  return (
    <Chip variant="status" status={status.chip} size="sm">
      {asWord ? status.word : status.text}
    </Chip>
  );
};

export const AvailabilityError = ({ availability }: { availability: MaterialAvailability }) =>
  availability.isError ? (
    <AlertBanner
      variant="error"
      action={
        <Button disabled={availability.isFetching} onClick={availability.refetch}>
          다시 조회
        </Button>
      }
    >
      가용 수량을 조회하지 못했습니다.
    </AlertBanner>
  ) : null;
