import { ReturnLabelDialog } from './label-dialog';
import type { useReturnWork } from './use-return-work';

export const ReturnLabels = ({
  work: { labelLots, plantId, workerNo, printer, finishLabels },
}: {
  work: ReturnType<typeof useReturnWork>;
}) =>
  labelLots === null ? null : (
    <ReturnLabelDialog
      lots={labelLots}
      plantId={plantId}
      workerNo={workerNo}
      printer={{ printerName: printer.printerName, shellPrinterName: printer.shellPrinterName }}
      onDone={finishLabels}
    />
  );
