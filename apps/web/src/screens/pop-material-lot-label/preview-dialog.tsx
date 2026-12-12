import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { useLabelPaper } from '../../patterns/label/label-paper';
import { MATERIAL_DEFAULT_PAPER, materialSheetOverflow } from '../../patterns/label/material-sheet';
import { materialLotLabelFieldsOf } from '../../patterns/material-lot-label-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { PuButton, PuDialog, PuNote } from '../../patterns/pop-uniform';
import { LabelPreview } from './label-preview';
import type { LabelLot } from './types';

const t = messages.popMaterialLotLabel.preview;

export interface PreviewDialogProps {
  lots: readonly LabelLot[];
  reasonName: string | null;
  onCancel: () => void;
  onPrint: () => void;
}

export const PreviewDialog = ({ lots, reasonName, onCancel, onPrint }: PreviewDialogProps) => {
  const [index, setIndex] = useState(0);
  const lot = lots[Math.min(index, lots.length - 1)];
  const isReprint = reasonName !== null;
  const paper = useLabelPaper(terminalPrinterName());
  const fields = useMemo(
    () =>
      lot === undefined ? null : materialLotLabelFieldsOf(lot, (lot.lastIssue?.issueSeq ?? 0) + 1),
    [lot],
  );

  const overflowCount = useMemo(
    () =>
      lots.filter(
        (each) =>
          materialSheetOverflow(
            materialLotLabelFieldsOf(each, (each.lastIssue?.issueSeq ?? 0) + 1),
            paper,
          ).length > 0,
      ).length,
    [lots, paper],
  );
  const shownPaper = paper ?? MATERIAL_DEFAULT_PAPER;

  if (lot === undefined || fields === null) return null;

  return (
    <PuDialog
      title={isReprint ? t.reprintTitle : t.title}
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{t.close}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={overflowCount >= lots.length}
            onClick={onPrint}
          >
            {isReprint ? t.reprint(lots.length) : t.print(lots.length)}
          </PuButton>
        </>
      }
    >
      {overflowCount > 0 ? (
        <PuNote tone="bad" live>
          {t.overflow(overflowCount, lots.length, shownPaper.widthMm, shownPaper.heightMm)}
        </PuNote>
      ) : null}
      <figure className="mll-preview">
        <LabelPreview fields={fields} paper={paper} />
        {isReprint ? (
          <figcaption className="mll-preview-reissue">
            {t.reissue((lot.lastIssue?.issueSeq ?? 0) + 1)}
          </figcaption>
        ) : null}
      </figure>
      {lots.length > 1 ? (
        <nav className="mll-preview-pager" aria-label={t.page(index + 1, lots.length)}>
          <PuButton
            disabled={index <= 0}
            onClick={() => {
              setIndex(index - 1);
            }}
          >
            {t.prev}
          </PuButton>
          <span>{t.page(index + 1, lots.length)}</span>
          <PuButton
            disabled={index >= lots.length - 1}
            onClick={() => {
              setIndex(index + 1);
            }}
          >
            {t.next}
          </PuButton>
        </nav>
      ) : null}
    </PuDialog>
  );
};
