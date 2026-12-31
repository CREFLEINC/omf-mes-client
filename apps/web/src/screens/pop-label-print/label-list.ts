import type { LabelStateCode, PrintLabelPage, PrintLabelQuery } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { toPrintLabel, type PrintLabel } from './labels';

const MOST_ROWS = 200;

export const printLabelKeys = {
  all: ['print-labels'] as const,
  list: (query: PrintLabelQuery | null) => ['print-labels', query] as const,
};

interface PrintLabels extends Omit<PrintLabelPage, 'items'> {
  labels: PrintLabel[];
}

export const useFetchLabels = () => {
  const { client } = useApiClient();

  return async (query: PrintLabelQuery): Promise<PrintLabels> => {
    const { items, ...rest } = await runRequest(() =>
      client.GET('/logistics/print-labels', { params: { query } }),
    );

    return { ...rest, labels: items.map(toPrintLabel) };
  };
};

export const useLabelPage = (query: PrintLabelQuery | null, { page, size }: PcPageAt) => {
  const fetchLabels = useFetchLabels();
  const listKey = printLabelKeys.list(query);
  const keep = keepWhilePaging(listKey);
  const list = useQuery({
    queryKey: [...listKey, page, size],
    enabled: query !== null,
    placeholderData: (previous: PrintLabels | undefined, previousQuery) =>
      keep(previous, previousQuery) ??
      (previous === undefined ? undefined : { ...previous, labels: [], otherStateTotal: null }),
    queryFn: () => fetchLabels({ ...query, page, size }),
  });
  const labels = list.data?.labels ?? [];

  return {
    ...list,
    labels,
    isLoading:
      query !== null && (list.isPending || (list.isPlaceholderData && labels.length === 0)),
  };
};

export const useSplitLabels = () => {
  const fetchLabels = useFetchLabels();

  return async (
    lotIds: readonly number[],
    state: LabelStateCode,
    warehouse: Pick<PrintLabelQuery, 'warehouseId'>,
  ): Promise<PrintLabel[]> => {
    const chunks = Array.from({ length: Math.ceil(lotIds.length / MOST_ROWS) }, (_each, index) =>
      lotIds.slice(index * MOST_ROWS, (index + 1) * MOST_ROWS),
    );
    const pages = await Promise.all(
      chunks.map((each) => fetchLabels({ ...warehouse, lotIds: each, size: MOST_ROWS })),
    );

    return pages.flatMap((each) => each.labels).filter((each) => each.state === state);
  };
};
