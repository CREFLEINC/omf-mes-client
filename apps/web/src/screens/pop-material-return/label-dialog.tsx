import { messages } from '@omf-mes/i18n';

import { formatBaseQty } from '../../patterns/package-qty';
import { PuButton, PuDialog, PuNote } from '../../patterns/pop-uniform';
import {
  needsReissueReason,
  useUnprintedSplitLotsOf,
  type SplitMaterialLot,
} from '../goods-issue-qr/split-lots';
import { useSplitLabelPrint, type SplitPrintResult } from '../goods-issue-qr/split-print';

const words = () => messages.materialReturn.label;

export interface LabelPrinter {
  printerName: string | null;
  shellPrinterName: string | null;
}

export type LabelOutcome =
  | { kind: 'later' }
  | { kind: 'printed'; count: number }
  | { kind: 'failed'; reason: string | null };

export const labelOutcomeOf = (results: readonly SplitPrintResult[]): LabelOutcome => {
  const failed = results.find((result) => result.outcome !== 'printed');

  return failed === undefined
    ? { kind: 'printed', count: results.length }
    : { kind: 'failed', reason: failed.message };
};

export const withReturnedQty = (
  lot: SplitMaterialLot,
  returned: ReadonlyMap<number, number>,
): SplitMaterialLot => {
  const qty = returned.get(lot.lotId);

  return qty === undefined ? lot : { ...lot, qty };
};

export const ReturnLabelDialog = ({
  lots,
  plantId,
  workerNo,
  printer,
  onDone,
}: {
  lots: readonly { lotId: number; qty: number }[];
  plantId: number | null;
  workerNo: string | null;
  printer: LabelPrinter;
  onDone: (outcome: LabelOutcome) => void;
}) => {
  const t = words();
  const list = useUnprintedSplitLotsOf(
    plantId,
    lots.map((lot) => lot.lotId),
  );
  const printing = useSplitLabelPrint(workerNo);

  const returned = new Map(lots.map((lot) => [lot.lotId, lot.qty]));
  const found: SplitMaterialLot[] = (list.data ?? [])
    .filter((lot) => returned.has(lot.lotId))
    .map((lot) => withReturnedQty(lot, returned));
  const printable = found.filter((lot) => !needsReissueReason(lot));
  const canPrint = workerNo !== null && printable.length > 0 && !printing.isRunning;

  const print = async (): Promise<void> => {
    const results = await printing.run(printable, {
      printerName: printer.printerName,
      shellPrinterName: printer.shellPrinterName,
      reissueReasonCode: null,
    });
    onDone(labelOutcomeOf(results));
  };

  return (
    <PuDialog
      title={t.title(lots.length)}
      onClose={() => {
        if (!printing.isRunning) onDone({ kind: 'later' });
      }}
      footer={
        <>
          <PuButton
            disabled={printing.isRunning}
            onClick={() => {
              onDone({ kind: 'later' });
            }}
          >
            {t.later}
          </PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={!canPrint}
            onClick={() => {
              void print();
            }}
          >
            {printing.isRunning ? t.printing : t.print}
          </PuButton>
        </>
      }
    >
      <PuNote>{t.body}</PuNote>
      {list.isPending ? (
        <PuNote live>{t.loading}</PuNote>
      ) : found.length === 0 ? (
        <PuNote tone="warn">{t.notFound}</PuNote>
      ) : (
        <ul className="pmr-label-list">
          {found.map((lot) => (
            <li key={lot.lotId}>
              <b className="pu-mono">{lot.item.itemCode}</b>
              <span className="pu-mono pmr-lotno">{lot.lotNo}</span>
              <span>{formatBaseQty(lot.qty, lot.uomCode)}</span>
            </li>
          ))}
        </ul>
      )}
      {workerNo === null ? <PuNote tone="warn">{t.workerMissing}</PuNote> : null}
      <span className="pmr-hint">{t.same}</span>
    </PuDialog>
  );
};
