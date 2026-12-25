import { ReturnLabelDialog } from './label-dialog';
import { RelabelDialog } from './relabel-dialog';
import type { useReturnWork } from './use-return-work';

export const ReturnLabels = ({
  work: {
    labelLots,
    plantId,
    workerNo,
    printer,
    finishLabels,
    relabel,
    isRelabeling,
    printRelabel,
    skipRelabel,
  },
}: {
  work: ReturnType<typeof useReturnWork>;
}) =>
  labelLots !== null ? (
    <ReturnLabelDialog
      lots={labelLots}
      plantId={plantId}
      workerNo={workerNo}
      printer={{ printerName: printer.printerName, shellPrinterName: printer.shellPrinterName }}
      onDone={finishLabels}
    />
  ) : relabel !== null ? (
    /* 받은 수량이 생산 POP 반납 라벨과 다르면 받은 수량으로 다시 낸다(#2772) — 미발행 라벨 창 다음에. */
    <RelabelDialog
      lots={relabel.lots}
      uomCodeOf={(lotId) => relabel.uomCodes.get(lotId) ?? ''}
      isPrinting={isRelabeling}
      canPrint={workerNo !== null}
      onPrint={() => {
        void printRelabel();
      }}
      onLater={skipRelabel}
    />
  ) : null;
