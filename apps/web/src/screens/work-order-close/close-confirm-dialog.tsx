import { Button, Chip, Dialog, Icon } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { InfoFacts, type InfoFact } from '../../patterns/info-facts';
import './close-confirm-dialog.css';

type WorkOrderCloseCompletionJudgment =
  components['schemas']['WorkOrderProgress']['completionJudgmentCode'];

export interface WorkOrderCloseConfirmDetail {
  label: string;
  value: string;
  judgment?: WorkOrderCloseCompletionJudgment;
}

export const erpResultMenuPath = (): string => messages.integrationSync.menuPath;

const ERP_RESULT_PATH = '/master-data/integration-sync';

export interface WorkOrderCloseConfirmDialogProps {
  workOrderNo: string;
  details: readonly WorkOrderCloseConfirmDetail[];
  openLotNos: readonly string[];
  warnings: readonly string[];
  banner: ReactNode;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const toFact = (detail: WorkOrderCloseConfirmDetail): InfoFact =>
  detail.judgment === undefined
    ? { label: detail.label, value: detail.value }
    : {
        label: detail.label,
        title: detail.value,
        value: (
          <Chip
            size="sm"
            variant="status"
            status={detail.judgment === 'NORMAL' ? 'success' : 'warning'}
          >
            {detail.value}
          </Chip>
        ),
      };

export const WorkOrderCloseConfirmDialog = ({
  workOrderNo,
  details,
  openLotNos,
  warnings,
  banner,
  isSubmitting,
  onClose,
  onConfirm,
}: WorkOrderCloseConfirmDialogProps) => {
  const t = messages.workOrderClose.confirm;
  const judgment = details.filter((detail) => detail.judgment !== undefined);
  const others = details.filter((detail) => detail.judgment === undefined);

  return (
    <Dialog
      className="dialog-icon-lock"
      closeOnBackdropClick={false}
      footer={
        <>
          <Button disabled={isSubmitting} variant="outlined" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button loading={isSubmitting} variant="filled" onClick={onConfirm}>
            {t.confirm}
          </Button>
        </>
      }
      open
      showCloseButton={false}
      title={t.title}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div className="users-roles-worker-dialog work-order-close-confirm-body">
        {banner === null || banner === undefined ? null : <div>{banner}</div>}
        <InfoFacts
          rows={[
            [{ label: t.workOrderNo, value: workOrderNo }, ...judgment.map(toFact)],
            others.map(toFact),
          ]}
        />
        <p>{t.question}</p>
        {openLotNos.length === 0 ? null : (
          <section
            className="work-order-close-confirm-lots"
            aria-label={t.openLotsHeading(openLotNos.length)}
          >
            <h3 className="info-table-title">{t.openLotsHeading(openLotNos.length)}</h3>
            <p className="field-note">{t.openLotsNote}</p>
            <ul className="work-order-close-confirm-lot-list">
              {openLotNos.map((lotNo) => (
                <li key={lotNo}>{lotNo}</li>
              ))}
            </ul>
          </section>
        )}
        {warnings.map((warning) => (
          <p key={warning}>{warning}</p>
        ))}
        <p
          className="iqc-inspection-action-note users-roles-dialog-note work-order-close-erp-note"
          data-tone="info"
        >
          <Icon name="info" size={16} aria-hidden />
          <span>{t.erp.queued}</span>
          <Link className="work-order-close-erp-link" to={ERP_RESULT_PATH}>
            {t.erp.menu}
          </Link>
        </p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.irreversible}
        </p>
      </div>
    </Dialog>
  );
};
