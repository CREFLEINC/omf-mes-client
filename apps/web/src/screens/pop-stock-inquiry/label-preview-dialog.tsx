import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useLabelPaper } from '../../patterns/label/label-paper';
import { PuButton, PuDialog, PuEmpty } from '../../patterns/pop-uniform';
import { ProductionLabelPreview } from '../pop-direct-lot-label/label-sheet';
import { LabelPreview } from '../pop-material-lot-label/label-preview';
import { popStockKeys } from './queries';
import type { StockLabelLot, StockReprint } from './reprint';

const t = messages.popStockInquiry;

export const LabelPreviewDialog = ({
  lot,
  shellPrinterName,
  readLabel,
  onClose,
}: {
  lot: StockLabelLot;
  shellPrinterName: string | null;
  readLabel: StockReprint['readLabel'];
  onClose: () => void;
}) => {
  const paper = useLabelPaper(shellPrinterName);
  const label = useQuery({
    queryKey: popStockKeys.labelPreview(lot.lotId),
    gcTime: 0,
    queryFn: () => readLabel(lot),
  });

  return (
    <PuDialog title={messages.popMaterialLotLabel.preview.title} onClose={onClose}>
      {label.isError ? (
        <PuEmpty icon="bad" title={messages.popWorkHistory.detail.loadFailed}>
          <PuButton onClick={() => void label.refetch()}>{t.retry}</PuButton>
        </PuEmpty>
      ) : label.isPending ? (
        <div className="pst-loading" aria-busy="true" />
      ) : (
        <figure className="mll-preview">
          {label.data.kind === 'material' ? (
            <LabelPreview fields={label.data.fields} paper={paper} />
          ) : (
            <ProductionLabelPreview
              fields={label.data.fields}
              paper={paper}
              className="mll-label-svg"
            />
          )}
        </figure>
      )}
    </PuDialog>
  );
};
