import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot, lotKeys } from '../../patterns/lots';
import { packageUnitOf, type PackageUnit } from '../../patterns/package-qty';
import type { PickingLine } from './picking';

/**
 * 라인마다 LOT 의 소포장(봉지 · 롤 등) — 라인 표의 「소포장」 칸(사용자 결정 2026-12-02 시안 B)이 쓴다. 라인 응답에는
 * 패키징이 없어 LOT 을 묻는다. 스캔한 LOT 조회와 같은 열쇠라 스캔하면 다시 묻지 않는다. 못 받으면 그 줄은 기본 단위로
 * 보일 뿐 피킹은 막지 않는다.
 */
export const useLinePackages = (lines: readonly PickingLine[]): Map<number, PackageUnit> => {
  const { client } = useApiClient();
  const coded = lines.filter(
    (line): line is PickingLine & { lotNo: string } =>
      typeof line.lotNo === 'string' && line.lotNo !== '',
  );
  const results = useQueries({
    queries: coded.map((line) => ({
      queryKey: lotKeys.scanned(line.lotNo),
      queryFn: () => findLot(client, line.lotNo),
      retry: false,
    })),
  });

  const units = new Map<number, PackageUnit>();
  coded.forEach((line, index) => {
    const unit = packageUnitOf(results[index]?.data?.package);
    if (unit !== null) units.set(line.pickingLineId, unit);
  });

  return units;
};
