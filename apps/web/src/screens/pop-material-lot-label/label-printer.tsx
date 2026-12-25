import { useState } from 'react';

import { PrinterChip } from './printer-chip';
import { choosePrinter, rememberPrinterName, storedPrinterName } from './printer-choice';
import { usePrinters, useShellSelectsPrinter } from './queries';

export const useLabelPrinter = () => {
  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [picked, setPicked] = useState<string | null>(null);
  const [remembered] = useState(storedPrinterName);
  const selected = choosePrinter(
    printers.data ?? [],
    picked,
    isPrinterSelectable ? remembered : null,
  ).printer;
  const printerName = selected?.printerName ?? null;

  return {
    printers,
    selected,
    isReady: !printers.isPending && !printerSelectable.isPending,
    printerName,
    shellPrinterName: isPrinterSelectable ? printerName : null,
    select: (name: string): void => {
      setPicked(name);
      rememberPrinterName(name);
    },
  };
};

export const LabelPrinterChip = ({
  printer: { printers, selected, select },
  isLocked,
}: {
  printer: ReturnType<typeof useLabelPrinter>;
  isLocked: boolean;
}) => (
  <PrinterChip
    printers={printers.data}
    selected={selected}
    isLoading={printers.isPending}
    isError={printers.isError}
    isLocked={isLocked}
    onRetry={() => {
      void printers.refetch();
    }}
    onSelect={select}
  />
);
