import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { canDrawHangul, rasterizeHangul } from '../../patterns/label/lot-label-tspl';
import { layoutLotSheet, productionTitleOf } from '../../patterns/label/production-sheet';
import { sheetMeasure, type LabelPaperSize } from '../../patterns/label/sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';
import { formatBaseQty } from '../../patterns/package-qty';
import { PuButton, PuChip, PuDialog } from '../../patterns/pop-uniform';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import type { ProductLotSplit } from './queries';
import type { SplitDone, useLotSplit } from './use-lot-split';
import './uniform.css';

const t = messages.productLotSplit;

const LabelPreview = ({
  caption,
  tone,
  seq,
  itemCode,
  itemName,
  qty,
  uomCode,
  lotNo,
  paper,
}: {
  caption: string;
  tone: 'idle' | 'info';
  seq: number | null;
  itemCode: string;
  itemName: string | null;
  qty: number;
  uomCode: string | null;
  lotNo: string;
  paper: LabelPaperSize;
}) => {
  const sheet = useMemo(
    () =>
      layoutLotSheet(
        {
          title: productionTitleOf(null),
          itemCode,
          itemName,
          qty,
          uomCode,
          date: null,
          mark: seq === null ? '' : `#${String(seq)}`,
          lotNo,
        },
        paper,
        sheetMeasure(canDrawHangul() ? rasterizeHangul : undefined),
      ),
    [itemCode, itemName, qty, uomCode, seq, lotNo, paper],
  );

  return (
    <div className="pls-label">
      <PuChip tone={tone}>{caption}</PuChip>
      <SheetPreview sheet={sheet} label={t.dialog.labelName(lotNo)} className="pls-label-sheet" />
    </div>
  );
};

const SplitLabelsDialog = ({
  done,
  paper,
  onClose,
  onPrint,
}: {
  done: SplitDone;
  paper: LabelPaperSize;
  onClose: () => void;
  onPrint: () => void;
}) => {
  const { result, source, oldQty } = done;

  return (
    <PuDialog
      title={t.dialog.splitTitle}
      wide
      onClose={onClose}
      footer={
        <>
          <span className="pls-dialog-foot">
            {t.dialog.oldLabel(formatBaseQty(oldQty, source.uomCode))}
          </span>
          <PuButton onClick={onClose}>{t.dialog.close}</PuButton>
          <PuButton variant="primary" icon="print" onClick={onPrint}>
            {t.dialog.print}
          </PuButton>
        </>
      }
    >
      <div className="pls-labels">
        <LabelPreview
          caption={
            result.parentLot.issueSeq > 1
              ? t.dialog.parentCaption(result.parentLot.issueSeq)
              : t.dialog.parentFirstCaption(result.parentLot.issueSeq)
          }
          tone="idle"
          seq={result.parentLot.issueSeq}
          itemCode={source.itemCode}
          itemName={source.itemName}
          qty={result.parentLot.qty}
          uomCode={source.uomCode}
          lotNo={result.parentLot.lotNo}
          paper={paper}
        />
        <LabelPreview
          caption={t.dialog.childCaption(result.childLot.issueSeq)}
          tone="info"
          seq={result.childLot.issueSeq}
          itemCode={source.itemCode}
          itemName={source.itemName}
          qty={result.childLot.qty}
          uomCode={source.uomCode}
          lotNo={result.childLot.lotNo}
          paper={paper}
        />
      </div>
    </PuDialog>
  );
};

const ReprintDialog = ({
  split,
  paper,
  isBusy,
  onCancel,
  onPrint,
}: {
  split: ProductLotSplit;
  paper: LabelPaperSize;
  isBusy: boolean;
  onCancel: () => void;
  onPrint: (reasonCode: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);
  const reasons = useReissueReasons(true);

  return (
    <PuDialog
      title={t.dialog.reprintTitle}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel} disabled={isBusy}>
            {t.dialog.close}
          </PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={code === null || isBusy}
            onClick={() => {
              if (code !== null) onPrint(code);
            }}
          >
            {t.dialog.print}
          </PuButton>
        </>
      }
    >
      <ReasonPicker
        reasons={reasons.data ?? []}
        isLoading={reasons.isPending}
        isError={reasons.isError}
        selected={code}
        isLocked={isBusy}
        onSelect={setCode}
        label={t.dialog.reasonLabel}
        hint={code === null ? <PuChip tone="bad">{t.dialog.reasonNeed}</PuChip> : undefined}
      />
      <div className="pls-labels">
        <LabelPreview
          caption={t.dialog.parentReprint}
          tone="idle"
          seq={null}
          itemCode={split.item.itemCode}
          itemName={split.item.itemName ?? null}
          qty={split.parentLot.qty}
          uomCode={split.item.uomCode}
          lotNo={split.parentLot.lotNo}
          paper={paper}
        />
        <LabelPreview
          caption={t.dialog.childReprint}
          tone="info"
          seq={null}
          itemCode={split.item.itemCode}
          itemName={split.item.itemName ?? null}
          qty={split.childLot.qty}
          uomCode={split.item.uomCode}
          lotNo={split.childLot.lotNo}
          paper={paper}
        />
      </div>
    </PuDialog>
  );
};

export const LotSplitDialogs = ({ split }: { split: ReturnType<typeof useLotSplit> }) => {
  const { done, reprint, selectedSplit } = split;

  return (
    <>
      {done === null ? null : (
        <SplitLabelsDialog
          done={done}
          paper={split.paper}
          onClose={split.closeDone}
          onPrint={split.printDone}
        />
      )}
      {reprint.isOpen && selectedSplit !== null ? (
        <ReprintDialog
          split={selectedSplit}
          paper={split.paper}
          isBusy={reprint.isSaving}
          onCancel={reprint.cancel}
          onPrint={(reasonCode) => {
            reprint.start(selectedSplit, reasonCode);
          }}
        />
      ) : null}
    </>
  );
};
