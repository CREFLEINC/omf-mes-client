import type { components } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { lotStatusKeys } from './query-keys';

export type WipAdjustmentCreate = components['schemas']['WipAdjustmentCreate'];
export type WipAdjustment = components['schemas']['WipAdjustment'];

/** 조정 창의 칸 — 서버 필드 오류(409 `WIP_QTY_EXCEEDED` · `WIP_ADJUST_OVER` 는 `adjustQty`)를 칸 아래에 붙인다. */
const WIP_ADJUST_FIELDS = ['adjustQty', 'reasonCode', 'memo'] as const;

export interface WipAdjustMutationOptions {
  lotId: number;
  onSuccess: (data: WipAdjustment) => void;
}

/**
 * 반제품 조정 등록(피처 018 FR-010~013 · 계약 §10, 권한 `W-03-01-WIP-ADJ`). LOT 행 버전을 쓰지 않는 하위 기록이라 멱등 키만
 * 싣는다 — 두 번 눌러도 한 건. 취소 오퍼레이션은 없다(늘리는 조정으로 되돌림). 성공하면 LOT 상세 · 수량 이력 · 목록을 다시
 * 읽는다(화면 키 전체).
 */
export const useWipAdjustMutation = (
  options: WipAdjustMutationOptions,
): MasterWriteResult<WipAdjustmentCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<WipAdjustmentCreate, WipAdjustment>({
    request: (body, headers) =>
      client.POST('/trace/lots/{lotId}/wip-adjustments', {
        params: {
          path: { lotId: options.lotId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [lotStatusKeys.detail(options.lotId), ['lot-status-history']],
    knownFields: WIP_ADJUST_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};
