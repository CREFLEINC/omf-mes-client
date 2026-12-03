import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

/** 재고 현황 표 · 상세가 이름으로 보이는 코드 묶음(서버 코드 목록 `GET /mdm/code-values`). */
const GROUPS = {
  quality: 'LOT_STATUS',
  inventory: 'INVENTORY_STATUS',
  ownership: 'OWNERSHIP_TYPE',
  /** LOT 유형(자재 · 제품 등) — 상세에 영어 코드가 보이지 않게(사용자 지시 2026-12-02). */
  lotType: 'LOT_TYPE',
} as const;

export type StockCodeKind = keyof typeof GROUPS;

/** 코드 → 이름. 이름을 못 찾거나 못 받으면 코드를 그대로 보인다. */
export type StockCodeNames = Record<StockCodeKind, (code: string) => string>;

/** 코드 이름 조회 키 뿌리 — 공통코드 화면이 값 저장 뒤 같은 글자로 무효화한다(omf-all-around#388). */
export const STOCK_CODE_NAMES_KEY = ['stock-status', 'code-names'] as const;

/** 세 코드 묶음의 서버 코드 목록 — 이름과 상태 칩이 같은 조회를 쓴다. */
const useCodeValueQueries = () => {
  const { client } = useApiClient();
  const kinds = Object.keys(GROUPS) as StockCodeKind[];
  const results = useQueries({
    queries: kinds.map((kind) => ({
      queryKey: [...STOCK_CODE_NAMES_KEY, GROUPS[kind]] as const,
      queryFn: () =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode: GROUPS[kind], includeInactive: true, size: 100 } },
          }),
        ),
      staleTime: 5 * 60_000,
    })),
  });
  return { kinds, results };
};

/**
 * 품질 상태 · 재고 상태 · 소유 구분을 영어 코드 대신 한국어 이름으로(사용자 지시 2026-11-27 · omf-all-around#360).
 * 이름은 서버 코드 목록 그대로 — 사용 중지된 코드로 남은 재고도 있어 중지까지 받는다(창고 배치도 재고 표와 같다).
 */
export const useStockCodeNames = (): StockCodeNames => {
  const { kinds, results } = useCodeValueQueries();
  const entries = kinds.map((kind, index) => {
    const names = new Map(
      (results[index]?.data?.items ?? []).map((value) => [
        value.code,
        masterName(value, value.codeName),
      ]),
    );
    return [kind, (code: string) => names.get(code) ?? code] as const;
  });

  return Object.fromEntries(entries) as StockCodeNames;
};

/**
 * 목록 위 상태 칩(사용자 지시 2026-12-02 「품질 상태 · 재고 상태로 거르는 라벨」)이 놓을 코드 — 서버 코드 목록의 쓰는 코드를
 * 표시 순서대로. 이름과 같은 조회를 다시 쓰므로 요청이 늘지 않는다. 못 받았으면 빈 목록.
 */
export const useStockCodeList = (): Record<StockCodeKind, string[]> => {
  const { kinds, results } = useCodeValueQueries();

  return Object.fromEntries(
    kinds.map((kind, index) => [
      kind,
      [...(results[index]?.data?.items ?? [])]
        .filter((value) => value.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((value) => value.code),
    ]),
  ) as Record<StockCodeKind, string[]>;
};
