import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoEmpty, InfoGroupTitle } from '../../patterns/info-facts';
import { ItemSpecSuffix } from '../../patterns/item-spec';
import { toVisibleLine } from './approval-progress-pane';
import { toReasonLines } from './types';

const t = messages.disposalIssue;

export interface SubmitLineSummary {
  ordinal: number;
  itemName: string;
  itemCode: string;
  lot: string;
  qty: string;
}

export interface SubmitSummary {
  goodsReceiptNo: string;
  warehouseName: string;
  issueTypeName: string;
  sourceDocumentTypeName: string;
  reasonName: string;
  issuedAt: string;
  businessDate: string;
  remarks: string;
  destination: string;
  lines: readonly SubmitLineSummary[];
  reason: string;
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

const isBlank = (value: string): boolean => value.trim() === '';

const toIssueInfo = (summary: SubmitSummary): SummaryRow[] => [
  { key: 'goodsReceiptNo', label: t.summary.goodsReceiptNo, value: summary.goodsReceiptNo },
  { key: 'warehouse', label: t.summary.warehouse, value: summary.warehouseName },
  { key: 'reason', label: t.formFields.reason, value: summary.reasonName },
  { key: 'issuedAt', label: t.dialog.issuedAt, value: summary.issuedAt },
  { key: 'destination', label: t.formFields.disposalPartner, value: summary.destination },
  ...(isBlank(summary.remarks)
    ? []
    : [{ key: 'remarks', label: t.formFields.remarks, value: summary.remarks }]),
];

const toDetails = (summary: SubmitSummary): SummaryRow[] => [
  { key: 'issueType', label: t.formFields.issueType, value: summary.issueTypeName },
  {
    key: 'sourceDocumentType',
    label: t.formFields.sourceDocumentType,
    value: summary.sourceDocumentTypeName,
  },
  {
    key: 'businessDate',
    label: t.formFields.businessDate,
    value: t.dialog.businessDateAuto(summary.businessDate),
  },
];

const FactList = ({ rows }: { rows: readonly SummaryRow[] }) => (
  <dl className="di-confirm-facts">
    {rows.map((row) => (
      <div className="di-confirm-fact" key={row.key}>
        <dt className="field-label">{row.label}</dt>
        <dd>{isBlank(row.value) ? <InfoEmpty /> : row.value}</dd>
      </div>
    ))}
  </dl>
);

export const SubmitConfirmDialog = ({ summary, onConfirm, onClose }: SubmitConfirmDialogProps) => {
  const reasonLines = toReasonLines(summary.reason);

  return (
    <Dialog
      className="dialog-icon-send"
      open
      onClose={onClose}
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.dialog.submitTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t.actions.backToInput}
          </Button>
          <Button onClick={onConfirm}>{t.actions.requestApproval}</Button>
        </>
      }
    >
      <div className="sr-confirm-body">
        <section aria-label={t.dialog.targetHead(summary.lines.length)}>
          <InfoGroupTitle>{t.dialog.targetHead(summary.lines.length)}</InfoGroupTitle>
          <ul className="di-confirm-lines">
            {summary.lines.map((line) => (
              <li className="di-confirm-line" key={line.ordinal}>
                <div className="di-confirm-line-main">
                  <div className="di-confirm-line-item">
                    <span className="di-confirm-line-name">{line.itemName}</span>
                    {line.itemCode !== '' && (
                      <span className="di-confirm-line-code">
                        {line.itemCode}
                        <ItemSpecSuffix of={{ itemCode: line.itemCode }} />
                      </span>
                    )}
                  </div>
                  <div className="di-confirm-line-lot" title={line.lot}>
                    {`${t.lineTable.lot} ${line.lot}`}
                  </div>
                </div>
                <div className="di-confirm-line-qty">
                  <span className="visually-hidden">{t.dialog.disposalQty}</span>
                  <span>{line.qty}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label={t.dialog.issueInfo}>
          <InfoGroupTitle>{t.dialog.issueInfo}</InfoGroupTitle>
          <FactList rows={toIssueInfo(summary)} />
        </section>

        <details className="sr-confirm-details">
          <summary>
            {t.dialog.details}
            <Icon name="expand_more" size={20} aria-hidden />
          </summary>
          <FactList rows={toDetails(summary)} />
        </details>

        <section aria-label={t.dialog.approvalReason}>
          <InfoGroupTitle>{t.dialog.approvalReason}</InfoGroupTitle>
          <div className="di-confirm-reason">
            {reasonLines.map((line, index) => (
              <p key={`${String(index)}:${line}`}>{toVisibleLine(line)}</p>
            ))}
          </div>
        </section>

        {summary.hasUnknownOnHand && <p className="field-note">{t.dialog.submitOnHandUnknown}</p>}

        <AlertBanner variant="warning">
          <span>{t.dialog.submitEffects}</span>
          <br />
          <span>{t.dialog.submitNoUndo}</span>
        </AlertBanner>
      </div>
    </Dialog>
  );
};
