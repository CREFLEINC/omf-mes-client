import type { ApiClient } from '@omf-mes/api-client';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { lookupMaterialLot } from '../../patterns/material-lot-precreate';
import type { MaterialLotLabelFields } from '../../patterns/label/material-sheet';
import type { ProductionSheetFields } from '../../patterns/label/production-sheet';
import {
  materialLotLabelFieldsOf,
  type MaterialLotLabelLot,
} from '../../patterns/material-lot-label-print';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { reprintMaterialLotLabel, type ReprintStep } from '../pop-label-history/reprint';
import {
  productionLabelSourceOf,
  reprintProductionLotLabel,
  type ReprintOptions,
} from '../pop-work-history/reprint';
import { productionLabelFieldsOf } from '../production-result/lot-label-targets';

type Client = ApiClient['client'];

export interface StockLabelLot {
  lotId: number;
  lotNo: string;
  itemCode: string;
  itemName: string;
}

export interface StockReprintResult extends ReprintStep {
  lotId: number;
}

const BLOCKED_QUALITY = new Set(['DEFECTIVE', 'SCRAPPED']);

export const canReprintBalance = (row: {
  lotId?: number | null;
  lotNo?: string | null;
  qualityStatusCode?: string | null;
}): boolean =>
  (row.lotId ?? null) !== null &&
  (row.lotNo ?? '') !== '' &&
  !BLOCKED_QUALITY.has(row.qualityStatusCode ?? '');

export const materialLabelOf = async (
  client: Client,
  plantId: number | null,
  lot: StockLabelLot,
  fallback: {
    initialQty: number;
    uomId: number;
    supplierLotNo: string | null;
  },
  uomCodeOf: (uomId: number | undefined) => string | null,
): Promise<MaterialLotLabelLot & { lastIssueSeq: number | null }> => {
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
      lastIssueSeq: found.lot.lastLabelIssue?.issueSeq ?? null,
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
    lastIssueSeq: null,
  };
};

const stockMaterialLabelOf = async (
  client: Client,
  plantId: number | null,
  lot: StockLabelLot,
  uomCodeOf: (uomId: number | undefined) => string | null,
) => {
  const detail = await runRequest(() =>
    client.GET('/trace/lots/{lotId}', { params: { path: { lotId: lot.lotId } } }),
  );

  if (detail.lot.lotTypeCode !== 'MATERIAL') return null;

  return materialLabelOf(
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
};

export type StockLabelFields =
  | { kind: 'material'; fields: MaterialLotLabelFields }
  | { kind: 'production'; fields: ProductionSheetFields };

const reprintOne = async (
  client: Client,
  workerNo: string,
  plantId: number | null,
  lot: StockLabelLot,
  options: ReprintOptions,
  uomCodeOf: (uomId: number | undefined) => string | null,
): Promise<StockReprintResult> => {
  let label;

  try {
    label = await stockMaterialLabelOf(client, plantId, lot, uomCodeOf);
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
    { ...lot, uomCodeOf, isReissue: true },
    options,
  );

  return { lotId: lot.lotId, outcome: result.outcome, message: result.message };
};

export interface StockReprint {
  run: (lots: readonly StockLabelLot[], options: ReprintOptions) => Promise<StockReprintResult[]>;
  readLabel: (lot: StockLabelLot) => Promise<StockLabelFields>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

export const useStockReprint = (
  workerNo: string | null,
  plantId: number | null,
  uomCodeOf: (uomId: number | undefined) => string | null,
): StockReprint => {
  const { client } = useApiClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  useHoldWarehouse('running', isRunning);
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

  const readLabel = async (lot: StockLabelLot): Promise<StockLabelFields> => {
    const label = await stockMaterialLabelOf(client, plantId, lot, uomCodeOf);

    if (label !== null) {
      return { kind: 'material', fields: materialLotLabelFieldsOf(label, label.lastIssueSeq ?? 1) };
    }

    const source = await productionLabelSourceOf(client, { ...lot, uomCodeOf });

    return { kind: 'production', fields: productionLabelFieldsOf(source, 1) };
  };

  return { run, readLabel, isRunning, progress };
};
