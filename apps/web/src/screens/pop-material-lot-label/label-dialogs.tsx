import { messages } from '@omf-mes/i18n';

import { puToast } from '../../patterns/pop-uniform';
import { BatchDialog } from './batch-dialog';
import { BulkPrintDialog } from './bulk-print-dialog';
import { PreviewDialog } from './preview-dialog';
import { ReviseDialog } from './revise-dialog';
import type { MaterialLotLabelWork } from './use-material-lot-label';
import { VoidDialog } from './void-dialog';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;

export const LabelDialogs = ({ work }: { work: MaterialLotLabelWork }) => {
  const {
    scopedLine,
    lots,
    refreshLots,
    reasonName,
    startPrint,
    onCreated,
    confirmVoid,
    bulkMax,
    bulkNotYet,
    collectBulk,
    picked,
    unit,
    dialog,
    voidSaving,
    voidError,
    workerNo,
    plantId,
    closeDialog,
  } = work;

  return (
    <>
      {dialog?.kind === 'batch' && picked !== null && plantId !== null && workerNo !== null ? (
        <BatchDialog
          plantId={plantId}
          workerNo={workerNo}
          group={picked.ref}
          onClose={closeDialog}
          onCreated={onCreated}
        />
      ) : null}
      {dialog?.kind === 'bulk' ? (
        <BulkPrintDialog
          max={bulkMax}
          existing={Math.max(0, bulkMax - bulkNotYet)}
          byLine={scopedLine !== null}
          unit={unit}
          onCancel={closeDialog}
          onConfirm={collectBulk}
        />
      ) : null}
      {dialog?.kind === 'revise' && workerNo !== null ? (
        <ReviseDialog
          lot={dialog.lot}
          workerNo={workerNo}
          onClose={closeDialog}
          onSaved={(lotNo) => {
            closeDialog();
            refreshLots();
            puToast(tp.revise.saved(lotNo));
          }}
          onDivided={(count) => {
            closeDialog();
            refreshLots();
            puToast(tp.revise.divide.saved(count));
          }}
          onRejected={(reason) => {
            closeDialog();
            refreshLots();
            puToast(
              reason === 'alreadyPrinted' ? tp.revise.alreadyPrinted : tp.revise.stateLocked,
              'warn',
            );
          }}
        />
      ) : null}
      {dialog?.kind === 'void' ? (
        <VoidDialog
          lots={dialog.lots}
          isSaving={voidSaving}
          error={voidError}
          onCancel={closeDialog}
          onConfirm={() => {
            void confirmVoid(dialog.lots);
          }}
        />
      ) : null}
      {dialog?.kind === 'preview' ? (
        <PreviewDialog
          lots={dialog.lots}
          reasonName={dialog.reprint ? reasonName : null}
          onCancel={closeDialog}
          onPrint={() => {
            startPrint(dialog.lots, dialog.reprint, dialog.fromLines === true);
          }}
        />
      ) : null}
    </>
  );
};
