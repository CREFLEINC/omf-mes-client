import type { ApiClient } from '@omf-mes/api-client';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { lookupMaterialLot } from '../../patterns/material-lot-precreate';
import type { MaterialLotLabelLot } from '../../patterns/material-lot-label-print';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { reprintMaterialLotLabel, type ReprintStep } from '../pop-label-history/reprint';
import { reprintProductionLotLabel, type ReprintOptions } from '../pop-work-history/reprint';

type Client = ApiClient['client'];

/** 재고 조회 오른쪽 표에서 고른 LOT 하나 — 표 줄이 아는 값. 라벨 면의 나머지는 찍기 직전에 서버에서 읽는다. */
export interface StockLabelLot {
  lotId: number;
  lotNo: string;
  itemCode: string;
  itemName: string;
}

export interface StockReprintResult extends ReprintStep {
  lotId: number;
}

/** 품질 상태가 이 둘이면 서버가 라벨 발행을 막는다 — 표에서 고르지 못하게 한다. */
const BLOCKED_QUALITY = new Set(['DEFECTIVE', 'SCRAPPED']);

/** 이 줄의 LOT 라벨을 다시 찍을 수 있는가 — LOT 이 있고 불량 · 폐기가 아닌 줄만. */
export const canReprintBalance = (row: {
  lotId?: number | null;
  lotNo?: string | null;
  qualityStatusCode?: string | null;
}): boolean =>
  (row.lotId ?? null) !== null &&
  (row.lotNo ?? '') !== '' &&
  !BLOCKED_QUALITY.has(row.qualityStatusCode ?? '');

/**
 * 자재 LOT 라벨 면의 값.
 *
 * ⭐ 자재 관리 LOT 은 P-01-01 스캔이 쓰는 번호 찾기(`GET /logistics/material-lots/lookup`)로 — 공급사 · 포장 구성 ·
 *    공급사 LOT · 생성 일시까지 처음 라벨과 같은 값이 온다.
 * ⚠ 공급사를 모르는 자재 LOT(분할 LOT · 재고 직접 등록 LOT)은 번호 찾기가 404 다. 그때는 LOT 조회 값으로 공급사 ·
 *    포장 칸 없이 찍는다 — 분할 LOT 라벨 화면과 같은 꼴이다.
 */
const materialLabelOf = async (
  client: Client,
  plantId: number | null,
  lot: StockLabelLot,
  fallback: {
    initialQty: number;
    uomId: number;
    supplierLotNo: string | null;
  },
  uomCodeOf: (uomId: number | undefined) => string | null,
): Promise<MaterialLotLabelLot> => {
  const found = plantId === null ? null : await lookupMaterialLot(client, plantId, lot.lotNo);

  if (found !== null) {
    return {
      itemCode: found.item.code,
      itemName: found.item.name,
      lotNo: found.lot.lotNo,
      lotQty: found.lot.lotQty,
      labelQty: found.lot.labelQty,
      uomCode: found.lot.uomCode,
      supplierCode: found.supplier.code,
      supplierName: found.supplier.name,
      package: found.lot.package,
      supplierLotNo: found.lot.supplierLotNo,
      createdAt: found.lot.createdAt,
    };
  }

  return {
    itemCode: lot.itemCode,
    itemName: lot.itemName,
    lotNo: lot.lotNo,
    lotQty: fallback.initialQty,
    uomCode: uomCodeOf(fallback.uomId) ?? '',
    supplierCode: null,
    supplierName: null,
    package: null,
    supplierLotNo: fallback.supplierLotNo,
  };
};

/**
 * LOT 한 장 — LOT 을 읽어 종류를 보고, 자재 LOT 은 자재 LOT 라벨, 생산 · 반제품 LOT 은 생산 LOT 라벨로 찍는다.
 * 고른 재발행 사유는 늘 함께 보낸다 — 한 번도 찍지 않은 LOT 이면 서버가 1회차로 적고 사유를 남기지 않는다.
 */
const reprintOne = async (
  client: Client,
  workerNo: string,
  plantId: number | null,
  lot: StockLabelLot,
  options: ReprintOptions,
  uomCodeOf: (uomId: number | undefined) => string | null,
): Promise<StockReprintResult> => {
  let detail;
  let label: MaterialLotLabelLot | null = null;

  try {
    detail = await runRequest(() =>
      client.GET('/trace/lots/{lotId}', { params: { path: { lotId: lot.lotId } } }),
    );

    if (detail.lot.lotTypeCode === 'MATERIAL') {
      label = await materialLabelOf(
        client,
        plantId,
        lot,
        {
          initialQty: detail.lot.initialQty,
          uomId: detail.lot.uomId,
          supplierLotNo:
            detail.externalIdentifiers.find((each) => each.identifierTypeCode === 'SUPPLIER_LOT')
              ?.externalIdentifier ?? null,
        },
        uomCodeOf,
      );
    }
  } catch (cause) {
    return { lotId: lot.lotId, outcome: 'issueFailed', message: serverReasonOf(toApiError(cause)) };
  }

  if (label !== null) {
    return {
      lotId: lot.lotId,
      ...(await reprintMaterialLotLabel(client, workerNo, lot.lotId, label, options)),
    };
  }

  const result = await reprintProductionLotLabel(
    client,
    workerNo,
    { lotId: lot.lotId, lotNo: lot.lotNo, itemCode: lot.itemCode, uomCodeOf, isReissue: true },
    options,
  );

  return { lotId: lot.lotId, outcome: result.outcome, message: result.message };
};

export interface StockReprint {
  run: (lots: readonly StockLabelLot[], options: ReprintOptions) => Promise<StockReprintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

/**
 * 고른 LOT 의 라벨을 한 장씩 차례로 다시 찍는다(사용자 결정 2026-12-10, 시안 안 A). 인쇄가 실패하거나 발행이 막히면
 * 거기서 멈추고 나머지는 보내지 않는다 — 라벨 발행 이력과 같다.
 */
export const useStockReprint = (
  workerNo: string | null,
  plantId: number | null,
  uomCodeOf: (uomId: number | undefined) => string | null,
): StockReprint => {
  const { client } = useApiClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useCallback(
    async (
      lots: readonly StockLabelLot[],
      options: ReprintOptions,
    ): Promise<StockReprintResult[]> => {
      if (workerNo === null || running.current || lots.length === 0) return [];

      running.current = true;
      setIsRunning(true);

      const results: StockReprintResult[] = [];
      let halted = false;

      try {
        for (const [index, lot] of lots.entries()) {
          setProgress({ done: index, total: lots.length });

          if (halted) {
            results.push({ lotId: lot.lotId, outcome: 'notSent', message: null });
            continue;
          }

          const result = await reprintOne(client, workerNo, plantId, lot, options, uomCodeOf);

          results.push(result);
          halted = result.outcome !== 'printed';
        }
      } finally {
        running.current = false;
        setIsRunning(false);
        setProgress(null);
      }

      return results;
    },
    [client, plantId, uomCodeOf, workerNo],
  );

  return { run, isRunning, progress };
};
