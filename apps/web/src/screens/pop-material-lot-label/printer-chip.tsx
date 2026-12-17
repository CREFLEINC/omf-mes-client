import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { chooseTerminalPrinter } from '../../patterns/pop-printer-choice';
import { PopPrinterPicker } from '../../patterns/pop-printer-picker';
import { PuIcon } from '../../patterns/pop-uniform';
import { isServerBaselineBuild } from '../../patterns/pop-server-baseline';
import type { PrinterStatus, PrinterView } from './types';

const t = messages.popMaterialLotLabel.printer;

const CHIP_STATUS: Record<PrinterStatus, 'success' | 'warning' | 'error'> = {
  READY: 'success',
  BUSY: 'warning',
  OFFLINE: 'error',
  ERROR: 'error',
};

const ICON_BUTTON_CLASS = 'pop-logout pop-nav-top__icon-button pop-nav-top__printer-button';

export const chipStatusOf = (status: PrinterStatus): 'success' | 'warning' | 'error' =>
  status === 'OFFLINE' && isServerBaselineBuild() ? 'warning' : CHIP_STATUS[status];

export interface PrinterChipProps {
  printers: readonly PrinterView[] | undefined;
  selected: PrinterView | null;
  isLoading: boolean;
  isError: boolean;
  isLocked: boolean;
  onRetry: () => void;
  onSelect: (printerName: string) => void;
  noneLabel?: string;
  unknownLabel?: string;
  retryLabel?: string;
  showNone?: boolean;
}

export const PrinterChip = ({
  printers,
  selected,
  isLoading,
  isError,
  isLocked,
  onRetry,
  onSelect,
  noneLabel = t.none,
  unknownLabel = t.unknown,
  retryLabel = t.retry,
  showNone = false,
}: PrinterChipProps) => {
  const [isOpen, setIsOpen] = useState(false);

  if (isError) {
    return (
      <Button
        className={ICON_BUTTON_CLASS}
        variant="outlined"
        size="md"
        aria-label={`${unknownLabel}, ${retryLabel}`}
        title={unknownLabel}
        onClick={onRetry}
      >
        <PuIcon name="print" className="pop-nav-icon" />
        <span className="prn-chip__dot" data-status="unknown" aria-hidden="true">
          ●
        </span>
      </Button>
    );
  }

  if (isLoading || printers === undefined) return null;
  if (selected === null && !showNone) return null;

  return (
    <>
      <Button
        className={ICON_BUTTON_CLASS}
        variant="outlined"
        size="md"
        aria-haspopup="dialog"
        aria-label={selected === null ? t.choose : `${t.choose}: ${selected.displayName}`}
        title={selected === null ? noneLabel : `${t.label} ${selected.displayName}`}
        disabled={isLocked}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <PuIcon name="print" className="pop-nav-icon" />
        <span
          className="prn-chip__dot"
          data-status={selected === null ? 'warning' : chipStatusOf(selected.status)}
          aria-hidden="true"
        >
          ●
        </span>
      </Button>
      {isOpen ? (
        <PopPrinterPicker
          printers={printers}
          selectedName={selected?.printerName ?? null}
          onClose={() => {
            setIsOpen(false);
          }}
          onSelect={(name) => {
            void chooseTerminalPrinter(name);
            onSelect(name);
            setIsOpen(false);
          }}
        />
      ) : null}
    </>
  );
};
