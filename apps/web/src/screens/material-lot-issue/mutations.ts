import type {
  MaterialLotBatchCreate,
  MaterialLotBatchCreated,
  MaterialLotDivided,
  MaterialLotRevise,
  MaterialLotTabRow,
  MaterialLotVoidResult,
} from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { materialLotKeys } from '../../patterns/material-lot-precreate';
import { materialLotIssueKeys } from './queries';

/**
 * 자재 관리 LOT 발행(계약 §1 `POST /logistics/material-lot-batches`). POP P-01-01 과 같은 본문이다(US1-8).
 * ⛔ 되돌릴 수 없는 쓰기(번호가 매겨진다)라 적용될 때까지 같은 멱등 키를 쓴다 — 통신이 끊긴 뒤 다시 누르면
 *   같은 묶음으로 본다.
 */
export const useIssueBatch = (
  onSuccess: (created: MaterialLotBatchCreated) => void,
): MasterWriteResult<MaterialLotBatchCreate> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/material-lot-batches', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

/** 대기 자재 관리 LOT 폐기(계약 §1 `POST /trace/lots:void`) — 대기가 아닌 LOT 는 건별 실패로 온다. */
export const useVoidLots = (
  onSuccess: (result: MaterialLotVoidResult) => void,
): MasterWriteResult<number[]> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (lotIds, headers) =>
      client.POST('/trace/lots:void', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { lotIds },
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    onSuccess,
  });
};

/**
 * 출력 전 자재 관리 LOT 수정(피처 014 FR-016 · 계약 §3 `POST /logistics/material-lots/{lotId}:revise`). 웹은 사번을
 * 싣지 않는다 — 계정이 행위자다. 되돌릴 수 없는 쓰기(번호가 바뀐다)라 적용될 때까지 같은 멱등 키를 쓴다.
 */
export const useReviseLot = (
  onSuccess: (revised: MaterialLotTabRow) => void,
): MasterWriteResult<{ lotId: number; body: MaterialLotRevise }> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: ({ lotId, body }, headers) =>
      client.POST('/logistics/material-lots/{lotId}:revise', {
        params: { path: { lotId }, header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

/**
 * 대기 LOT 나누기(서버 #1206, 사용자 2026-12-02) — 포장 단위(조각 하나의 수량)로 나눈다. 원래 LOT 이 첫 조각이고
 * 번호는 새로 받는다. 헤더는 [수정]과 같다(관리웹은 사번 없음).
 */
export const useDivideLot = (
  onSuccess: (divided: MaterialLotDivided) => void,
): MasterWriteResult<{ lotId: number; lotQty: number }> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: ({ lotId, lotQty }, headers) =>
      client.POST('/logistics/material-lots/{lotId}:divide', {
        params: { path: { lotId }, header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { lotQty },
      }),
    etagPath: null,
    invalidateKeys: [materialLotIssueKeys.all, materialLotKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
