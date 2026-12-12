import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';
import { activeEquipmentAllocations, type EquipmentAllocation } from './equipment-occupancy-model';

/**
 * 설비 점유를 볼 W/O 의 두 갈래 — 끝난 W/O(완료 · 마감 · 취소)는 받지 않는다. 설비 하나의 W/O 이력 전체를 받으면 이력이 쌓일수록
 * 느려지고 5,000건을 넘으면 「조회하지 못했습니다」로 굳었다(성능 점검 상-2). 배포 전(`released=false` — 편성 · 확정, 배포 전에
 * 취소된 것)과 배포 뒤 끝나지 않은 것(`open=true` — 배포 · 진행 · 중단)을 합친다. 서버가 상태 코드가 아니라 배포 · 완료 시각으로
 * 가르므로 상태가 늘어도 빠지지 않는다. 배포 전 취소는 화면이 거른다.
 */
export const OCCUPANCY_SPLITS = [{ released: false }, { open: true }] as const;

export const useEquipmentOccupancy = (equipmentId: number | null, selfId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['work-orders', 'equipment-occupancy', equipmentId, selfId],
    enabled: equipmentId !== null,
    staleTime: 0,
    queryFn: async () => {
      if (equipmentId === null) throw new Error('설비를 선택하세요.');
      const parts = await Promise.all(
        OCCUPANCY_SPLITS.map((split) =>
          fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/production/work-orders', {
                params: { query: { plannedEquipmentId: equipmentId, ...split, page, size } },
              }),
            ),
          ),
        ),
      );
      // 불완전한 목록으로 중복 없음/저장 가능을 판정하지 않는다.
      if (
        parts.some(
          (result) =>
            result.truncated ||
            new Set(result.items.map((row) => row.workOrderId)).size !== result.page.total,
        )
      ) {
        throw new Error('설비 배정 내역 전체를 조회하지 못했습니다.');
      }
      const byId = new Map<number, EquipmentAllocation>();
      for (const result of parts) for (const row of result.items) byId.set(row.workOrderId, row);
      return activeEquipmentAllocations([...byId.values()], selfId);
    },
  });
};
