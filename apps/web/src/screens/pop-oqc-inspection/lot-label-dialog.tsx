import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { formatBaseQty } from '../../patterns/package-qty';
import { PuButton, PuChip, PuDialog, PuNote } from '../../patterns/pop-uniform';
import { LabelPrinterChip, useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useLabelPrintRunner } from '../production-result/flow-print';
import { lotTargetsOf } from '../production-result/lot-label-targets';
import type { LotOqcLabel } from './lot-model';

const t = messages.popLotOqc.labels;

export interface LotLabelJob {
  item: { itemCode: string; itemName: string; uomCode: string };
  labels: readonly (LotOqcLabel & { where: keyof typeof t.where })[];
  voidedLotNo: string | null;
}

export const PopLotLabelDialog = ({
  job,
  workerNo,
  onClose,
}: {
  job: LotLabelJob;
  workerNo: string | null;
  onClose: () => void;
}) => {
  const printer = useLabelPrinter();
  const { state, run, retryReport } = useLabelPrintRunner(workerNo, printer.shellPrinterName);
  const [printedBefore, setPrintedBefore] = useState(0);
  const isStarted = useRef(false);
  const targets = job.labels.flatMap((label) =>
    lotTargetsOf([{ ...label, target: { displayName: label.lotNo } }], {
      ...job.item,
      lotNo: label.lotNo,
      qty: label.qty,
      producedAt: label.producedAt,
      wip: null,
    }),
  );
  const printed = printedBefore + state.printed;
  const isPrinting = state.phase === 'sending' || (state.phase === 'idle' && targets.length > 0);

  useEffect(() => {
    if (!printer.isReady || isStarted.current || targets.length === 0) return;
    isStarted.current = true;
    void run(targets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer.isReady]);

  const retry = (): void => {
    setPrintedBefore(printed);
    void run(targets.slice(printed));
  };

  const stateOf = (index: number) => {
    if (index < printed) return <PuChip tone="ok">{t.state.printed}</PuChip>;

    return isPrinting && index === printed ? (
      <PuChip tone="info">{t.state.printing}</PuChip>
    ) : (
      <PuChip>{t.state.waiting}</PuChip>
    );
  };

  return (
    <PuDialog
      title={t.title}
      wide
      onClose={() => {
        if (!isPrinting) onClose();
      }}
      footer={
        <>
          <span className="oqc-dialog-lead">
            <LabelPrinterChip printer={printer} isLocked={isPrinting} />
          </span>
          <PuButton variant="primary" disabled={isPrinting} onClick={onClose}>
            {t.close}
          </PuButton>
        </>
      }
    >
      {state.phase === 'printFailed' || state.phase === 'renditionFailed' ? (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={retry}>
              {t.retry}
            </PuButton>
          }
        >
          {t.failed(state.reason ?? '')}
        </PuNote>
      ) : null}
      {state.phase === 'shellUnavailable' ? (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={retry}>
              {t.retry}
            </PuButton>
          }
        >
          {t.unavailable}
        </PuNote>
      ) : null}
      {state.phase === 'reportFailed' ? (
        <PuNote
          tone="warn"
          action={
            <PuButton size="sm" onClick={() => void retryReport()}>
              {t.retryReport}
            </PuButton>
          }
        >
          {t.reportFailed}
        </PuNote>
      ) : null}
      {job.voidedLotNo === null ? null : <PuNote tone="warn">{t.voided(job.voidedLotNo)}</PuNote>}
      {job.labels.length === 0 ? null : (
        <div className="pu-table-wrap">
          <table className="pu-table lg oqc-label-rows" aria-label={t.title}>
            <thead>
              <tr>
                <th scope="col">{t.columns.lotNo}</th>
                <th scope="col">{t.columns.qty}</th>
                <th scope="col">{t.columns.where}</th>
                <th scope="col">{t.columns.state}</th>
              </tr>
            </thead>
            <tbody>
              {job.labels.map((label, index) => (
                <tr key={label.documentIssueLogId}>
                  <td className="oqc-wrap">{label.lotNo}</td>
                  <td className="num">{formatBaseQty(label.qty, job.item.uomCode)}</td>
                  <td className="oqc-wrap">{t.where[label.where]}</td>
                  <td className="mid">{stateOf(index)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PuDialog>
  );
};
