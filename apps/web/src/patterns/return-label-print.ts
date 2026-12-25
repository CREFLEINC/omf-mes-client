import { useCallback, useRef, useState } from 'react';

import { choosePrinter, storedPrinterName } from '../screens/pop-material-lot-label/printer-choice';
import { usePrinters, useShellSelectsPrinter } from '../screens/pop-material-lot-label/queries';
import { reprintMaterialLotLabel } from '../screens/pop-label-history/reprint';
import type { ReprintOutcome } from '../screens/pop-work-history/reprint';
import { useUomCodes } from '../screens/pop-stock-inquiry/queries';
import { materialLabelOf } from '../screens/pop-stock-inquiry/reprint';
import { useApiClient } from './api-context';
import { runRequest, toApiError } from './request';
import { serverReasonOf } from './server-reason';

/** 반납 라벨 재발행 사유 — 서버 REISSUE_REASON 의 「반납」(omf-mes-server#1855 · 사용자 결정 2026-12-25). */
export const RETURN_REISSUE_REASON = 'RETURN';

export interface ReturnLabelLot {
  lotId: number;
  lotNo: string;
  itemCode: string;
  itemName: string;
  /** 라벨에 찍을 수량 = 반납(또는 받은) 수량. LOT 번호는 그대로다. */
  qty: number;
}

export interface ReturnLabelResult {
  lotId: number;
  outcome: ReprintOutcome;
  message: string | null;
}

/**
 * 반납 라벨 인쇄(#2772) — 「재고 조회」 재인쇄와 같은 자재 LOT 라벨을, 수량만 반납 수량으로 찍는다.
 * 앞 LOT 이 실패하면 뒤 LOT 은 보내지 않는다(`useStockReprint` 와 같은 규칙).
 */
export const useReturnLabelPrint = (
  workerNo: string | null,
  plantId: number | null,
): {
  print: (lots: readonly ReturnLabelLot[]) => Promise<ReturnLabelResult[]>;
  isPrinting: boolean;
} => {
  const { client } = useApiClient();
  const uomOf = useUomCodes();
  const printers = usePrinters();
  const selectable = useShellSelectsPrinter();
  const running = useRef(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const isSelectable = selectable.data === true;
  const printer = choosePrinter(
    printers.data ?? [],
    null,
    isSelectable ? storedPrinterName() : null,
  ).printer;
  const printerName = printer?.printerName ?? null;

  const print = useCallback(
    async (lots: readonly ReturnLabelLot[]): Promise<ReturnLabelResult[]> => {
      if (workerNo === null || running.current || lots.length === 0) return [];
      running.current = true;
      setIsPrinting(true);
      const results: ReturnLabelResult[] = [];
      let halted = false;

      try {
        for (const lot of lots) {
          if (halted) {
            results.push({ lotId: lot.lotId, outcome: 'notSent', message: null });
            continue;
          }
          let label;
          try {
            const detail = await runRequest(() =>
              client.GET('/trace/lots/{lotId}', { params: { path: { lotId: lot.lotId } } }),
            );
            label = await materialLabelOf(
              client,
              plantId,
              lot,
              {
                initialQty: detail.lot.initialQty,
                uomId: detail.lot.uomId,
                supplierLotNo:
                  detail.externalIdentifiers.find(
                    (each) => each.identifierTypeCode === 'SUPPLIER_LOT',
                  )?.externalIdentifier ?? null,
              },
              (uomId) => (uomId === undefined ? null : uomOf(uomId) || null),
            );
          } catch (cause) {
            results.push({
              lotId: lot.lotId,
              outcome: 'issueFailed',
              message: serverReasonOf(toApiError(cause)),
            });
            halted = true;
            continue;
          }
          const step = await reprintMaterialLotLabel(
            client,
            workerNo,
            lot.lotId,
            { ...label, labelQty: lot.qty },
            {
              reissueReasonCode: RETURN_REISSUE_REASON,
              printerName,
              shellPrinterName: isSelectable ? printerName : null,
            },
          );
          results.push({ lotId: lot.lotId, ...step });
          halted = step.outcome !== 'printed';
        }
      } finally {
        running.current = false;
        setIsPrinting(false);
      }

      return results;
    },
    [client, isSelectable, plantId, printerName, uomOf, workerNo],
  );

  return { print, isPrinting };
};
