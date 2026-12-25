import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { PopLabelMediaPanel } from '../../patterns/pop-label-media-panel';
import { chooseTerminalPrinter, useTerminalPrinterName } from '../../patterns/pop-printer-choice';
import {
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuNote,
  PuSection,
  puToast,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { isServerBaselineBuild } from '../../patterns/pop-server-baseline';
import { choosePrinter, storedPrinterName } from '../pop-material-lot-label/printer-choice';
import { useShellSelectsPrinter } from '../pop-material-lot-label/queries';
import { toPrinterView, type PrinterStatus } from '../pop-material-lot-label/types';
import { LOT_PRINTER_STORAGE_KEY, usePrinters } from '../production-result/flow-queries';

const t = messages.popChrome.settingsScreen.printer;
const pickerText = messages.popChrome.printerPicker;

const TONE: Record<PrinterStatus, PuChipTone> = {
  READY: 'ok',
  BUSY: 'warn',
  OFFLINE: 'bad',
  ERROR: 'bad',
};

const toneOf = (status: PrinterStatus): PuChipTone =>
  status === 'OFFLINE' && isServerBaselineBuild() ? 'warn' : TONE[status];

export const PrinterTab = ({ hasKeypad = true }: { hasKeypad?: boolean }) => {
  useTerminalPrinterName();
  const printers = usePrinters('PRODUCTION_LOT_LABEL');
  const isSelectable = useShellSelectsPrinter().data === true;
  const [rememberedPrinter] = useState(() => storedPrinterName(LOT_PRINTER_STORAGE_KEY));
  const views = useMemo(
    () => (printers.data === undefined ? undefined : printers.data.map(toPrinterView)),
    [printers.data],
  );
  const selected = choosePrinter(
    views ?? [],
    null,
    isSelectable ? rememberedPrinter : null,
  ).printer;

  return (
    <PuCols variant="list">
      <PuSection
        title={t.title}
        meta={
          <PuButton
            size="sm"
            icon="reset"
            disabled={printers.isFetching}
            onClick={() => {
              void printers.refetch();
            }}
          >
            {t.refresh}
          </PuButton>
        }
      >
        {printers.isError ? (
          <PuNote tone="bad">{t.loadFailed}</PuNote>
        ) : views === undefined ? (
          <PuNote live>{t.loading}</PuNote>
        ) : views.length === 0 ? (
          <PuEmpty icon="print" title={pickerText.empty} />
        ) : (
          <div className="pu-list" role="listbox" aria-label={t.title}>
            {views.map((printer) => {
              const on = printer.printerName === selected?.printerName;
              return (
                <button
                  key={printer.printerName}
                  type="button"
                  role="option"
                  className={on ? 'pu-opt is-on' : 'pu-opt'}
                  aria-selected={on}
                  onClick={() => {
                    if (on) return;
                    void chooseTerminalPrinter(printer.printerName).then((result) => {
                      if (result === 'failed') {
                        puToast(t.osDefaultFailed(printer.displayName), 'warn');
                      } else {
                        puToast(t.chosen(printer.displayName));
                      }
                    });
                  }}
                >
                  <span className="prn-pick__name">{printer.displayName}</span>
                  <span className="tail prn-pick__tail">
                    {on && <PuChip tone="info">{pickerText.defaultMark}</PuChip>}
                    <PuChip tone={toneOf(printer.status)}>
                      {pickerText.status[printer.status]}
                    </PuChip>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </PuSection>
      <PopLabelMediaPanel
        key={selected?.printerName ?? ''}
        printerName={selected?.printerName}
        hasKeypad={hasKeypad}
      />
    </PuCols>
  );
};
