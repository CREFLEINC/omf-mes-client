import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { playErrorTone } from '../../../patterns/error-tone';
import { lifecycleNoticeOf, lotKeys, useScannedLot, type Lot } from '../../../patterns/lots';
import { toApiError } from '../../../patterns/request';
import { signal } from '../../../patterns/scan-feedback';
import { useReferenceNames, type ReferenceNames } from './lookups';
import {
  lotPlaceKeys,
  useLotHolds,
  useLotPlaces,
  type InventoryBalance,
  type LotHold,
} from './queries';
import { byOnHandDesc } from './sort';

export interface LotQuery {
  code: string;
  seq: number;
}

export type HoldState =
  { kind: 'checking' } | { kind: 'failed'; error: unknown } | { kind: 'known'; holds: LotHold[] };

export interface LotPlace {
  found: Lot | null;
  notFound: boolean;
  pending: boolean;
  failure: 'offline' | 'failed' | null;
  lifecycleNotice: string | null;
  names: ReferenceNames;
  rows: InventoryBalance[] | null;
  hold: HoldState;
  retry: () => void;
}

export const forgetLotPlace = (queryClient: QueryClient, code: string): void => {
  void queryClient.invalidateQueries({ queryKey: lotKeys.scanned(code) });
  void queryClient.invalidateQueries({ queryKey: lotPlaceKeys.all });
};

export const useLotPlace = (query: LotQuery | null): LotPlace => {
  const code = query?.code ?? null;
  const seq = query?.seq ?? 0;
  const queryClient = useQueryClient();
  const lot = useScannedLot(code);
  const lotId = lot.data?.lotId ?? null;
  const lifecycleNotice = lifecycleNoticeOf(lot.data);
  const places = useLotPlaces(lotId);
  const holds = useLotHolds(lotId);
  const names = useReferenceNames(places.data ?? [], lot.data?.itemId);

  const errors = [lot.error, places.error, holds.error].filter((error) => error !== null);
  const pending = code !== null && (lot.isPending || (lotId !== null && places.isPending));

  const signaledSeq = useRef(0);
  const missed = lot.isError || places.isError || lot.data === null;
  const stocked =
    lot.data === null || lot.data === undefined || !places.isSuccess
      ? null
      : lifecycleNotice === null && places.data.some((each) => each.onHandQty > 0);

  useEffect(() => {
    if (code === null || signaledSeq.current === seq) {
      return;
    }

    if (missed) {
      signaledSeq.current = seq;
      playErrorTone();
      return;
    }

    if (stocked !== null) {
      signaledSeq.current = seq;
      signal(stocked ? 'confirm' : 'warn');
    }
  }, [code, missed, seq, stocked]);

  return {
    found: lot.data ?? null,
    notFound: !pending && errors.length === 0 && lot.data === null,
    pending,
    failure:
      errors.length === 0
        ? null
        : errors.some((error) => toApiError(error).kind === 'network')
          ? 'offline'
          : 'failed',
    lifecycleNotice,
    names,
    rows: places.data === undefined ? null : byOnHandDesc(places.data),
    hold: holds.isSuccess
      ? { kind: 'known', holds: holds.data }
      : holds.isError
        ? { kind: 'failed', error: holds.error }
        : { kind: 'checking' },
    retry: () => {
      void queryClient.refetchQueries({ predicate: (each) => each.state.status === 'error' });
    },
  };
};
