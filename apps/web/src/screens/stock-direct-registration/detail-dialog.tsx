import { AlertBanner, Button, Chip, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoCodeName, InfoFacts } from '../../patterns/info-facts';
import { formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  DecisionControls,
  DecisionErrorBanner,
  useApprovalDecision,
  useApprovalDetail,
  type Decision,
} from './approval-decision';
import { LinkButton } from './link-button';
import { useRegistrationLots } from './queries';
import {
  isErpMessageStatus,
  isLotType,
  linkKindOf,
  lotNoText,
  rowStatusOf,
  STATUS_TONE,
  type LinkKind,
  type Registration,
} from './types';

const t = messages.stockDirectRegistration;

export interface DetailDialogProps {
  row: Registration;
  place: string;
  reasonName: string;
  onClose: () => void;
  onDecided: (decision: Decision) => void;
  onLink: (kind: LinkKind) => void;
}

export const DetailDialog = ({
  row,
  place,
  reasonName,
  onClose,
  onDecided,
  onLink,
}: DetailDialogProps) => {
  const requestId = row.approvalRequestId ?? null;
  const canDecide = row.canDecide && requestId !== null;
  const status = rowStatusOf(row);
  const rejection = useApprovalDetail(requestId, status === 'REJECTED');
  const rejectReason =
    rejection.data?.steps.find((step) => step.decisionCode === 'REJECTED')?.decisionComment ?? null;
  const decision = useApprovalDecision(requestId, onDecided);
  const { isSaving } = decision;
  const bagged = row.lotCount > 1;
  const posted = row.statusCode === 'POSTED';
  const lots = useRegistrationLots(row.stockDirectRegistrationId, bagged && posted);
  const lotNoValue =
    bagged && !posted ? t.detail.lotsPlanned(formatQty(row.lotCount)) : lotNoText(row);
  const lotsRow =
    bagged && posted
      ? [
          [
            {
              label: t.detail.lots(formatQty(row.lotCount)),
              value:
                lots.data === undefined ? null : (
                  <span className="sdr-detail-lots">
                    {lots.data.map((lot) => (
                      <span key={lot.lotId}>{lot.lotNo}</span>
                    ))}
                  </span>
                ),
            },
          ],
        ]
      : [];

  const lotType = isLotType(row.lotTypeCode) ? t.lotTypes[row.lotTypeCode] : row.lotTypeCode;
  const packageText =
    row.packageCount === null || row.packageCount === undefined
      ? null
      : t.detail.packageText(
          formatQty(row.packageCount),
          row.packageUomCode ?? '',
          row.qtyPerPackage === null || row.qtyPerPackage === undefined
            ? ''
            : formatQty(row.qtyPerPackage),
        );
  const linkKind = linkKindOf(row);
  const linkedRow =
    row.linkedAt === null || row.linkedAt === undefined
      ? null
      : [
          row.lotTypeCode === 'MATERIAL'
            ? {
                label: t.detail.linkedPurchaseOrder,
                value:
                  row.erpPurchaseOrderNo === null || row.erpPurchaseOrderNo === undefined
                    ? null
                    : t.detail.purchaseOrderLine(
                        row.erpPurchaseOrderNo,
                        String(row.purchaseOrderLineNo ?? ''),
                      ),
              }
            : { label: t.detail.linkedProductionOrder, value: row.erpOrderNo ?? null },
          { label: t.detail.linkedAt, value: formatPlantDateTime(row.linkedAt) ?? row.linkedAt },
          {
            label: t.detail.erpStatus,
            value: isErpMessageStatus(row.erpMessageStatusCode)
              ? t.erpStatus[row.erpMessageStatusCode]
              : (row.erpMessageStatusCode ?? null),
          },
        ];

  return (
    <Dialog
      className={canDecide ? 'dialog-icon-check' : 'dialog-icon-info'}
      open
      size={canDecide ? 'lg' : 'md'}
      title={canDecide ? t.detail.decideTitle : t.detail.title}
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={() => {
        if (!isSaving) onClose();
      }}
      footer={
        canDecide ? (
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {t.actions.close}
          </Button>
        ) : (
          <>
            <Button variant="outlined" onClick={onClose}>
              {t.actions.close}
            </Button>
            {linkKind !== null && (
              <LinkButton row={row} kind={linkKind} onClick={() => onLink(linkKind)} />
            )}
          </>
        )
      }
    >
      {decision.loadError && <AlertBanner variant="error">{t.detailLoadError}</AlertBanner>}
      <DecisionErrorBanner error={decision.error} />
      <InfoFacts
        rows={[
          [
            { label: t.columns.registrationNo, value: row.registrationNo, isKey: true },
            {
              label: t.columns.status,
              value:
                status === null ? null : (
                  <Chip variant="status" size="sm" status={STATUS_TONE[status]}>
                    {t.status[status]}
                  </Chip>
                ),
              isKey: true,
            },
          ],
          ...(status === 'REJECTED'
            ? [[{ label: t.detail.rejectReason, value: rejectReason }]]
            : []),
          [
            { label: t.columns.lotType, value: lotType },
            { label: t.columns.quantity, value: `${formatQty(row.quantity)} ${row.uomCode}` },
            {
              label: row.lotTypeCode === 'MATERIAL' ? t.fields.manufacturedOn : t.fields.producedOn,
              value: row.manufacturedOn ?? null,
            },
            { label: t.detail.package, value: packageText },
          ],
          [
            {
              label: t.fields.item,
              value: <InfoCodeName code={row.itemCode} name={row.itemName} />,
              title: `${row.itemCode} ${row.itemName}`,
            },
          ],
          [{ label: t.columns.place, value: place }],
          [
            { label: t.columns.reason, value: reasonName },
            { label: t.fields.remarks, value: row.remarks ?? null },
          ],
          [
            { label: t.columns.lotNo, value: lotNoValue },
            { label: t.columns.createdBy, value: row.createdByName ?? null },
            {
              label: t.columns.createdAt,
              value: formatPlantDateTime(row.createdAt) ?? row.createdAt,
            },
          ],
          ...lotsRow,
          ...(linkedRow === null ? [] : [linkedRow]),
        ]}
      />
      {canDecide && <DecisionControls decision={decision} note={t.decision.approveNote} />}
    </Dialog>
  );
};
