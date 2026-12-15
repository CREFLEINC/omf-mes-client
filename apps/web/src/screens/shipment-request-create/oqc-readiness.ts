import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];
export type ReadinessCode = components['schemas']['InspectionPlanReadiness']['readinessCode'];
export type ReadinessByItem = ReadonlyMap<number, ReadinessCode>;

const CHUNK = 200;

const fetchReadiness = async (
  client: Client,
  itemIds: readonly number[],
  effectiveDate: string,
): Promise<ReadinessByItem> => {
  const chunks: number[][] = [];

  for (let at = 0; at < itemIds.length; at += CHUNK) chunks.push(itemIds.slice(at, at + CHUNK));

  const answers = await Promise.all(
    chunks.map((chunk) =>
      runRequest(() =>
        client.GET('/quality/inspection-plans:readiness', {
          params: { query: { inspectionTypeCode: 'OQC', itemIds: chunk, effectiveDate } },
        }),
      ),
    ),
  );

  return new Map(
    answers.flatMap((answer) =>
      answer.items.map((row) => [row.itemId, row.readinessCode] as const),
    ),
  );
};

/**
 * 「검사」 기본값 — 확정 기준이 있고 기본 생략이 아니면 켠다(omf-all-around#496).
 * 유효 기준이 둘 이상(MULTIPLE)이어도 켠다: 검사가 조용히 빠지지 않게, 편성에서 서버가 막아 알린다.
 * 판정을 받는 중이면 끈 채로 보이고, 편성 직전에 다시 받아 정한다.
 */
export const inspectionDefaultOf = (code: ReadinessCode | undefined): boolean =>
  code === 'READY' || code === 'MULTIPLE';

export const missingItemIdsOf = (readiness: ReadinessByItem): ReadonlySet<number> =>
  new Set([...readiness].filter(([, code]) => code === 'MISSING').map(([itemId]) => itemId));

const queryKeyOf = (itemIds: readonly number[], effectiveDate: string) =>
  ['shipment-request-create-lookups', 'oqc-readiness', effectiveDate, itemIds.join(',')] as const;

export interface OqcReadiness {
  isMissing: (itemId: string) => boolean;
  defaultOf: (itemId: string) => boolean;
  /** 기준이 있어 끌 때 확인받아야 하는 품목(판정을 받은 경우만). */
  hasPlan: (itemId: string) => boolean;
  ensure: () => Promise<ReadinessByItem | null>;
}

export const useOqcReadiness = (
  itemIds: readonly string[],
  effectiveDate: string,
): OqcReadiness => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const ids = [...new Set(itemIds.filter((id) => id !== '').map(Number))]
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => a - b);
  const enabled = ids.length > 0 && effectiveDate !== '';
  const queryKey = queryKeyOf(ids, effectiveDate);
  const queryFn = () => fetchReadiness(client, ids, effectiveDate);

  const query = useQuery({ queryKey, queryFn, enabled });

  return {
    isMissing: (itemId) => query.data?.get(Number(itemId)) === 'MISSING',
    // 판정을 못 받으면 켠 채로 보인다 — 편성도 켜서 보내므로(서버가 기준대로 의뢰·생략) 화면과 본문을 맞춘다.
    defaultOf: (itemId) =>
      query.isError ? true : inspectionDefaultOf(query.data?.get(Number(itemId))),
    hasPlan: (itemId) => inspectionDefaultOf(query.data?.get(Number(itemId))),
    ensure: async () => {
      if (!enabled) return new Map<number, ReadinessCode>();

      try {
        return await queryClient.fetchQuery({ queryKey, queryFn });
      } catch {
        return null;
      }
    },
  };
};
