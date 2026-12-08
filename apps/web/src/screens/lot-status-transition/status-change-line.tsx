import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LotStatusCandidate } from './candidate';
import { LotStatusTransitionPreparation } from './transition-preparation';

/** 같은 번호를 품은 LOT(분할 LOT 등)까지 한 번에 받는 크기 — 그 안에서 이 LOT 만 고른다. */
const CANDIDATE_PAGE_SIZE = 50;

/**
 * 상태 변경에 쓸 LOT 한 줄 — 잠금 번호(versionNo)와 보류 가능 수량은 LOT 상세 응답에 없어 LOT 상태 목록에서 읽는다.
 * 목록은 LOT 번호 일부로 찾으므로(`q`) 받은 줄에서 이 LOT 만 고른다. 한 LOT 이 여러 자리에 나뉘어 있으면 첫 줄을 쓴다 —
 * 보류는 LOT 에 걸리고(자리별이 아니다), 자리는 확인 창의 표시에만 쓰인다.
 * 열쇠가 `lot-status-transition` 아래라 보류 등록 · 해제가 끝나면 다시 받는다.
 */
const useLotStatusCandidate = (lotId: number, lotNo: string) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['lot-status-transition', 'candidate', lotId, lotNo],
    queryFn: async (): Promise<LotStatusCandidate | null> => {
      const data = await runRequest(() =>
        client.GET('/quality/lot-statuses', {
          params: { query: { q: lotNo, size: CANDIDATE_PAGE_SIZE } },
        }),
      );
      return data.items.find((item) => item.lotId === lotId) ?? null;
    },
  });
};

export interface LotStatusChangeLineProps {
  lotId: number;
  lotNo: string;
}

/**
 * LOT 상세의 「상태 변경」 줄 — 종전 「LOT 상태 변경」 탭의 「변경할 상태」를 상세 표 아래 한 줄로 옮겼다(탭 통합 · 사용자 결정
 * 2026-12-08). 바꿀 상태를 고르고 [상태 변경 검토]를 누르면 그 줄 아래로 입력 칸이 열린다. LOT 상태 목록에 없는 LOT 은
 * (재고 잔액이 없는 LOT 등) 종전 탭에서도 고를 수 없었다 — 줄을 두지 않는다.
 */
export const LotStatusChangeLine = ({ lotId, lotNo }: LotStatusChangeLineProps) => {
  const candidate = useLotStatusCandidate(lotId, lotNo);
  if (candidate.data === undefined || candidate.data === null) return null;
  return <LotStatusTransitionPreparation lot={candidate.data} />;
};
