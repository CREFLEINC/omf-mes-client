import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { useTerminalPrinterName } from '../../../patterns/pop-printer-choice';
import { popSettingsPath } from '../../../patterns/pop-screen-catalog';
import { PuIcon } from '../../../patterns/pop-uniform';
import { chipStatusOf } from '../../pop-material-lot-label/printer-chip';
import { choosePrinter, storedPrinterName } from '../../pop-material-lot-label/printer-choice';
import { useShellSelectsPrinter } from '../../pop-material-lot-label/queries';
import { toPrinterView } from '../../pop-material-lot-label/types';
import { LOT_PRINTER_STORAGE_KEY, usePrinters } from '../../production-result/flow-queries';

const t = messages.popChrome.header;

export const HeaderPrinter = () => {
  const navigate = useNavigate();
  useTerminalPrinterName();
  const printers = usePrinters('PRODUCTION_LOT_LABEL');
  const isSelectable = useShellSelectsPrinter().data === true;
  const [rememberedPrinter] = useState(() => storedPrinterName(LOT_PRINTER_STORAGE_KEY));
  const views = useMemo(
    () => (printers.data === undefined ? undefined : printers.data.map(toPrinterView)),
    [printers.data],
  );
  const choice = choosePrinter(views ?? [], null, isSelectable ? rememberedPrinter : null);
  const selected = choice.printer;
  const status =
    views === undefined || printers.isError
      ? 'unknown'
      : selected === null
        ? 'warning'
        : chipStatusOf(selected.status);

  return (
    <Button
      className="pop-logout pop-nav-top__icon-button pop-nav-top__printer-button"
      variant="outlined"
      size="md"
      aria-label={t.printerLabel(selected?.displayName ?? null)}
      onClick={() => {
        void navigate(popSettingsPath('printer'));
      }}
    >
      <PuIcon name="print" className="pop-nav-icon" />
      <span className="prn-chip__dot" data-status={status} aria-hidden="true">
        ●
      </span>
    </Button>
  );
};
