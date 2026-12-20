import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { isServerBaselineBuild } from './pop-server-baseline';
import { PuButton, PuChip, PuDialog, PuEmpty, type PuChipTone } from './pop-uniform';
import './pop-printer-picker.css';

const t = messages.popChrome.printerPicker;

type PrinterStatus = keyof typeof t.status;

export interface PickerPrinter {
  printerName: string;
  displayName: string;
  status: string;
  isDefault: boolean;
}

const TONE: Record<PrinterStatus, PuChipTone> = {
  READY: 'ok',
  BUSY: 'warn',
  OFFLINE: 'bad',
  ERROR: 'bad',
};

const isKnownStatus = (status: string): status is PrinterStatus => status in TONE;

const toneOf = (status: PrinterStatus): PuChipTone =>
  status === 'OFFLINE' && isServerBaselineBuild() ? 'warn' : TONE[status];

export const PopPrinterPicker = ({
  printers,
  selectedName,
  onSelect,
  onClose,
}: {
  printers: readonly PickerPrinter[];
  selectedName: string | null;
  onSelect: (printerName: string) => void;
  onClose: () => void;
}) => {
  const [pending, setPending] = useState(selectedName);
  const canSelect = pending !== null && printers.some((each) => each.printerName === pending);

  return (
    <PuDialog
      title={t.title}
      onClose={onClose}
      footer={
        <>
          <PuButton onClick={onClose}>{t.cancel}</PuButton>
          <PuButton
            variant="primary"
            disabled={!canSelect}
            onClick={() => {
              if (pending !== null) onSelect(pending);
            }}
          >
            {t.select}
          </PuButton>
        </>
      }
    >
      {printers.length === 0 ? (
        <PuEmpty icon="print" title={t.empty} />
      ) : (
        <div className="pu-list" role="listbox" aria-label={t.title}>
          {printers.map((printer) => (
            <button
              key={printer.printerName}
              type="button"
              role="option"
              className={printer.printerName === pending ? 'pu-opt is-on' : 'pu-opt'}
              aria-selected={printer.printerName === pending}
              onClick={() => {
                setPending(printer.printerName);
              }}
            >
              <span className="prn-pick__name">{printer.displayName}</span>
              <span className="tail prn-pick__tail">
                {printer.printerName === selectedName && (
                  <PuChip tone="info">{t.defaultMark}</PuChip>
                )}
                {isKnownStatus(printer.status) && (
                  <PuChip tone={toneOf(printer.status)}>{t.status[printer.status]}</PuChip>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </PuDialog>
  );
};
