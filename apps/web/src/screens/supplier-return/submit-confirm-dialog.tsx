import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts, InfoGroupTitle, InfoLong } from '../../patterns/info-facts';

const t = messages.supplierReturn;

export interface SubmitLineSummary {
  ordinal: number;
  item: string;
  lot: string;
  qty: string;
}

export interface SubmitSummary {
  supplierName: string;
  issueTypeName: string;
  sourceDocumentTypeName: string;
  destinationTypeName: string;
  reasonName: string;
  issuedAt: string;
  businessDate: string;
  replacementExpected: boolean;
  sendToErp: boolean;
  remarks: string;
  lines: readonly SubmitLineSummary[];
  hasUnknownOnHand: boolean;
}

export interface SubmitConfirmDialogProps {
  summary: SubmitSummary;
  onConfirm: () => void;
  onClose: () => void;
}

interface SummaryRow {
  key: string;
  label: string;
  value: string;
}

const yesNo = (value: boolean): string => (value ? t.values.yes : t.values.no);

const toFacts = (summary: SubmitSummary): SummaryRow[] => [
  { key: 'supplier', label: t.fields.supplier, value: summary.supplierName },
  { key: 'reason', label: t.fields.reason, value: summary.reasonName },
  { key: 'issuedAt', label: t.fields.issuedAt, value: summary.issuedAt },
  {
    key: 'sendToErp',
    label: t.fields.sendToErp,
    value: summary.sendToErp ? t.dialog.erpPlanned : t.dialog.erpOff,
  },
];

const toDetails = (summary: SubmitSummary): SummaryRow[] => [
  { key: 'issueType', label: t.fields.issueType, value: summary.issueTypeName },
  {
    key: 'sourceDocumentType',
    label: t.fields.sourceDocumentType,
    value: summary.sourceDocumentTypeName,
  },
  { key: 'destinationType', label: t.fields.destinationType, value: summary.destinationTypeName },
  {
    key: 'businessDate',
    label: t.fields.businessDate,
    value: t.dialog.businessDateDerived(summary.businessDate),
  },
  {
    key: 'replacementExpected',
    label: t.fields.replacementExpected,
    value: yesNo(summary.replacementExpected),
  },
  { key: 'remarks', label: t.fields.remarks, value: summary.remarks },
];

export const SubmitConfirmDialog = ({ summary, onConfirm, onClose }: SubmitConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-check"
    open
    onClose={onClose}
    size="lg"
    closeOnBackdropClick={false}
    title={t.dialog.submitTitle}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {t.actions.keepEditing}
        </Button>
        <Button onClick={onConfirm}>{t.actions.confirmSubmit}</Button>
      </>
    }
  >
    <div className="sr-confirm-body">
      <section aria-label={t.dialog.targetHead(summary.lines.length)}>
        <InfoGroupTitle>{t.dialog.targetHead(summary.lines.length)}</InfoGroupTitle>
        <InfoFacts
          rows={summary.lines.map((line) => [
            { label: t.dialog.item, value: line.item, isKey: true },
            { label: t.lineTable.lot, value: line.lot },
            { label: t.dialog.returnQty, value: line.qty, isKey: true },
          ])}
        />
      </section>

      <InfoFacts rows={[toFacts(summary)]} />

      <details className="sr-confirm-details">
        <summary>
          {t.dialog.details}
          <Icon name="expand_more" size={20} aria-hidden />
        </summary>
        <InfoFacts rows={[toDetails(summary).filter((row) => row.key !== 'remarks')]} />
        <InfoLong label={t.fields.remarks} value={summary.remarks} />
      </details>

      {summary.hasUnknownOnHand && <p className="field-note">{t.dialog.submitOnHandUnknown}</p>}

      <AlertBanner variant="warning">
        <span>{t.dialog.submitEffects}</span>
        <br />
        <span>{t.dialog.submitNoUndoHere}</span>
        <br />
        <span>{t.dialog.submitLotHoldKept}</span>
      </AlertBanner>
    </div>
  </Dialog>
);
