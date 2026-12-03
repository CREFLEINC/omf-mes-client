import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { Location } from '../../patterns/locations';
import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';
import { businessDateOf } from '../putaway/putaway';

export type RecycleEntryCreate = components['schemas']['RecycleEntryCreate'];
export type RecycleEntry = components['schemas']['RecycleEntry'];

/** 이 화면이 품목에서 읽는 것. */
export interface ItemRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  baseUomId?: number;
}

export const RECYCLE_PATH = '/logistics/recycle-entries';

/**
 * 품목코드로 찾은 품목 — 찾기는 부분 일치라 코드가 «같은» 행만 고른다(대소문자는 가리지 않는다).
 *
 * ⭐ 품목의 MES 구분(재생재)으로 거르지 않는다(omf-all-around#376 명세 7장). 그 값을 넣는 경로가 없고 품목코드는 하나뿐이라
 *    「같은 코드로 신재 · 재생재 두 행」을 만들 수 없다. 재생재 표시는 서버가 등록 건에 따로 남긴다.
 */
export const itemOfCode = (rows: ItemRow[], code: string): ItemRow | null => {
  const wanted = code.trim().toLocaleUpperCase('en-US');

  return rows.find((row) => row.itemCode.toLocaleUpperCase('en-US') === wanted) ?? null;
};

export type QtyProblem = 'empty' | 'notNumber' | 'notPositive';

/** 0 이하는 서버가 400 으로 막는다. 보내기 전에 현장이 알아야 한다. */
export const qtyProblem = (text: string): QtyProblem | null => {
  const trimmed = text.trim();

  if (trimmed === '') {
    return 'empty';
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  return value <= 0 ? 'notPositive' : null;
};

export interface RecycleDraft {
  /** 스캔하거나 적은 품목코드. 이것으로 찾고, 고르는 것은 품목 행이다. */
  itemCode: string;
  warehouseId: number | null;
  location: Location | null;
  quantity: string;
  remarks: string;
}

export const canSubmit = (
  draft: RecycleDraft,
  item: ItemRow | null,
  hasWorker: boolean,
): boolean => {
  if (!hasWorker || item === null) {
    return false;
  }

  if (draft.warehouseId === null || draft.location === null) {
    return false;
  }

  return qtyProblem(draft.quantity) === null;
};

export const toOutboxDraft = (
  draft: RecycleDraft,
  itemId: number,
  warehouseId: number,
  locationId: number,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  /*
   * 구분을 본문에 담지 않는다. 그것은 품목 마스터의 값이고, 화면은 품목코드와 구분으로
   * 어느 품목 행인가를 정한 뒤 그 품목 번호 하나만 보낸다. 단위도 보내지 않는다 - 품목의
   * 기본 단위를 서버가 쓴다.
   */
  const body: RecycleEntryCreate = {
    itemId,
    quantity: Number(draft.quantity.trim()),
    warehouseId,
    locationId,
    businessDate: businessDateOf(now),
    occurredAt,
    ...(draft.remarks.trim() === '' ? {} : { remarks: draft.remarks.trim() }),
  };

  return {
    label: messages.recycleEntry.record,
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: RECYCLE_PATH,
    body,
    occurredAt,
    confirmation: 'pending',
  };
};
