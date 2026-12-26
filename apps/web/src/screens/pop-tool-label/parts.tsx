import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuButton, PuChip, PuDialog, type PuToastTone } from '../../patterns/pop-uniform';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import {
  usePrinters,
  useShellSelectsPrinter,
  type useReissueReasons,
} from '../pop-material-lot-label/queries';
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import type { LabelTarget } from './tool-labels';
import type { ToolPrintResult } from './tool-print';

const t = messages.popToolLabel;

export const wordingOf = (target: LabelTarget) =>
  target === 'MOLD'
    ? {
        searchLabel: t.search.label,
        notFound: t.search.notFound,
        tableLabel: t.table.label,
        code: t.table.toolCode,
        name: t.table.toolName,
        type: t.table.toolType,
        empty: t.empty,
        printed: t.result.printed,
      }
    : {
        searchLabel: t.equipment.search.label,
        notFound: t.equipment.search.notFound,
        tableLabel: t.equipment.table.label,
        code: t.equipment.table.code,
        name: t.equipment.table.name,
        type: t.equipment.table.type,
        empty: { ...t.empty, ...t.equipment.empty },
        printed: t.equipment.result.printed,
      };

export type Wording = ReturnType<typeof wordingOf>;

export interface ResultView {
  tone: PuToastTone;
  text: string;
}

export const toResultView = (
  results: readonly ToolPrintResult[],
  isReprint: boolean,
  printedText: (count: number) => string,
): ResultView => {
  const count = (outcome: ToolPrintResult['outcome']) =>
    results.filter((each) => each.outcome === outcome).length;
  const printed = count('printed');
  const failed = count('printFailed');
  const notSent = count('notSent');
  const issueFailed = results.filter((each) => each.outcome === 'issueFailed');

  if (count('issueForbidden') > 0) return { tone: 'bad', text: t.result.forbidden };

  const tail = [
    issueFailed.length > 0
      ? t.result.issueFailed(issueFailed.length, issueFailed[0]?.message ?? '')
      : '',
    notSent > 0 ? t.result.notSent(notSent) : '',
  ].join('');

  if (failed > 0) {
    return { tone: 'warn', text: t.result.partial(results.length, printed, failed) + tail };
  }

  if (printed === 0) return { tone: 'bad', text: tail.trim() };

  return {
    tone: tail === '' ? 'ok' : 'warn',
    text: (isReprint ? t.result.reprinted(printed) : printedText(printed)) + tail,
  };
};

export const useToolPrinter = () => {
  const printers = usePrinters();
  const isSelectable = useShellSelectsPrinter().data === true;
  const [picked, setPicked] = useState<string | null>(null);
  const [remembered] = useState(storedPrinterName);
  const head = choosePrinter(printers.data ?? [], picked, isSelectable ? remembered : null).printer;

  return {
    printers,
    head,
    options: {
      printerName: head?.printerName ?? null,
      shellPrinterName: isSelectable ? (head?.printerName ?? null) : null,
    },
    select: (name: string): void => {
      setPicked(name);
      rememberPrinterName(name);
    },
  };
};

export const ToolPrinter = ({
  printer,
  isLocked,
}: {
  printer: ReturnType<typeof useToolPrinter>;
  isLocked: boolean;
}) => (
  <PopTopPrinter>
    <PrinterChip
      printers={printer.printers.data}
      selected={printer.head}
      isLoading={printer.printers.isPending}
      isError={printer.printers.isError}
      isLocked={isLocked}
      onRetry={() => {
        void printer.printers.refetch();
      }}
      onSelect={printer.select}
    />
  </PopTopPrinter>
);

export const ReasonDialog = ({
  reasons,
  count,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  count: number;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);

  return (
    <PuDialog
      title={t.reasons.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{messages.popUniform.dialog.cancel}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={code === null}
            onClick={() => {
              if (code !== null) onConfirm(code);
            }}
          >
            {t.reasons.confirm(count)}
          </PuButton>
        </>
      }
    >
      <div className="ptl-reasons">
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={code === null ? <PuChip tone="bad">{t.reasons.need}</PuChip> : undefined}
        />
      </div>
    </PuDialog>
  );
};
