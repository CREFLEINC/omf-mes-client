import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];
type ReadinessCode = components['schemas']['InspectionPlanReadiness']['readinessCode'];

/** 서버 한 번에 묻는 품목 수 상한(계약 `itemIds` 최대 200). */
const CHUNK = 200;

/**
 * 출하 요청일 기준으로 품목마다 OQC 검사 기준이 어떤 상태인지 묻는다(`GET /quality/inspection-plans:readiness`).
 *
 * ⭐ **판정은 서버가 한다.** 편성 때 서버가 쓰는 규칙(품목 전용 · 사용 중 · 확정 버전 · 적용 기간 · 기준마다 최신 버전)을
 *    화면이 다시 짜면 둘이 어긋난다 — IQC 의 `iqcPlanReady`(omf-all-around#475)와 같은 이유다.
 * ⭐ 「기본 생략」(`DEFAULT_SKIP`) · 「여러 개」(`MULTIPLE`)는 알리지 않는다 — 품질 담당이 일부러 켠 설정이고, 여러 개는
 *    편성 때 서버가 막는다(사용자 결정 2026-12-09 「기준 없음만」).
 */
const fetchMissingItemIds = async (
  client: Client,
  itemIds: readonly number[],
  effectiveDate: string,
): Promise<ReadonlySet<number>> => {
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
  const missing: ReadinessCode = 'MISSING';

  return new Set(
    answers.flatMap((answer) =>
      answer.items.filter((row) => row.readinessCode === missing).map((row) => row.itemId),
    ),
  );
};

const queryKeyOf = (itemIds: readonly number[], effectiveDate: string) =>
  ['shipment-request-create-lookups', 'oqc-readiness', effectiveDate, itemIds.join(',')] as const;

export interface OqcReadiness {
  /** 이 품목은 기준이 없어 검사가 생략되는가 — 모르면(묻는 중 · 실패 · 품목 없음) `false`. 화면을 막지 않는다. */
  isMissing: (itemId: string) => boolean;
  /**
   * 편성 직전에 한 번 더 확실히 묻는다 — 날짜를 막 바꿔 아직 답이 오지 않았어도 확인 창을 건너뛰지 않게.
   * 이미 받은 답이 있으면 다시 묻지 않는다. 실패하면 `null`(종전처럼 확인 없이 보낸다 — 서버가 아직 이 조회를 모를 수 있다).
   */
  ensure: () => Promise<ReadonlySet<number> | null>;
}

/**
 * 표의 모든 줄 품목을 한 번에 묻는다 — 검사를 켜는 순간 바로 보이게, 켠 줄만이 아니라 줄 전체 품목을 미리 받아 둔다.
 * 날짜가 바뀌면 다시 묻는다(기준 적용 기간이 날짜마다 다르다).
 */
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
  const queryFn = () => fetchMissingItemIds(client, ids, effectiveDate);

  const query = useQuery({ queryKey, queryFn, enabled });

  return {
    isMissing: (itemId) => query.data?.has(Number(itemId)) ?? false,
    ensure: async () => {
      if (!enabled) return new Set<number>();

      try {
        return await queryClient.fetchQuery({ queryKey, queryFn });
      } catch {
        return null;
      }
    },
  };
};
