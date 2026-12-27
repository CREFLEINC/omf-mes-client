import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LotStatusCandidate } from './candidate';
import { LotStatusTransitionPreparation } from './transition-preparation';

const CANDIDATE_PAGE_SIZE = 50;

const useLotStatusCandidate = (lotId: number, lotNo: string) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['lot-status-transition', 'candidate', lotId, lotNo],
    queryFn: async ({ signal }): Promise<LotStatusCandidate | null> => {
      const data = await runRequest(() =>
        client.GET('/quality/lot-statuses', {
          params: { query: { q: lotNo, size: CANDIDATE_PAGE_SIZE } },
          signal,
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

export const LotStatusChangeLine = ({ lotId, lotNo }: LotStatusChangeLineProps) => {
  const candidate = useLotStatusCandidate(lotId, lotNo);
  if (candidate.data === undefined || candidate.data === null) return null;
  return <LotStatusTransitionPreparation lot={candidate.data} />;
};
