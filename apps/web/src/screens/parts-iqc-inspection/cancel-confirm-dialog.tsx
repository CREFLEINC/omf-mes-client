import { AlertBanner, Button, Dialog, Icon, TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { FieldLabel } from '../iqc-inspection/field-label';
import type { InboundInspection } from './inbound-queries';
import { inspectionSourceOf } from './inspection-source';
import { lotJudgmentsOf } from './lot-judgment';

const t = messages.iqcInboundLot.cancel;

export interface ConfirmBlocker {
  code: string;
  message: string;
  lotNos?: readonly string[];
}

const HANGUL = /[\u3131-\uD79D]/u;

export const blockerDetailOf = (blocker: ConfirmBlocker, label: string): string | null => {
  if (blocker.lotNos !== undefined && blocker.lotNos.length > 0) return blocker.lotNos.join(', ');
  const message = blocker.message.trim();
  return message === '' || message === label || HANGUL.test(message) ? null : message;
};

export const CancelConfirmDialog = ({
  inspection,
  busy,
  error,
  onBack,
  onProceed,
}: {
  inspection: InboundInspection;
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onProceed: (reason: string) => void;
}) => {
  const [reason, setReason] = useState('');
  const reasonId = useId();
  const inboundLotNo = inspectionSourceOf(inspection).no;
  const results = inspection.results ?? [];
  const appliedSeqs = new Set(
    lotJudgmentsOf(inspection).flatMap((each) =>
      each.resultSeqNo === null ? [] : [each.resultSeqNo],
    ),
  );
  const applied = results
    .filter((result) => appliedSeqs.has(result.seqNo))
    .sort((a, b) => a.seqNo - b.seqNo);

  return (
    <Dialog
      className="dialog-icon-cancel"
      open
      size="md"
      showCloseButton={false}
      closeOnBackdropClick={false}
      title={t.title}
      onClose={onBack}
      footer={
        <>
          <Button variant="outlined" disabled={busy} onClick={onBack}>
            {t.back}
          </Button>
          <Button loading={busy} onClick={() => onProceed(reason)}>
            {t.proceed}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog iqc-cancel-confirm">
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">{t.targetCaption}</span>
          <strong>{inboundLotNo}</strong>
        </div>
        <p>{t.question}</p>
        <h3 className="iqc-cancel-confirm-heading">{t.changesHeading}</h3>
        <div className="iqc-cancel-confirm-changes">
          <dl className="iqc-cancel-confirm-group">
            <div className="iqc-cancel-confirm-change">
              <dt>{t.lotsLabel}</dt>
              <dd>{t.lotsCount((inspection.lots ?? []).length)}</dd>
            </div>
            <div className="iqc-cancel-confirm-change">
              <dt>{t.qualityState}</dt>
              <dd>
                <span className="iqc-cancel-confirm-from">{t.lotsFrom}</span>
                <Icon name="arrow_forward" size={14} aria-hidden />
                <strong>{t.lotsTo}</strong>
              </dd>
            </div>
          </dl>
          <dl className="iqc-cancel-confirm-group">
            <div className="iqc-cancel-confirm-change">
              <dt>{t.resultsLabel}</dt>
              <dd>
                <strong>{t.resultsKept(results.length)}</strong>
              </dd>
            </div>
            {applied.length === 0 ? null : (
              <div className="iqc-cancel-confirm-change">
                <dt>{t.applied}</dt>
                <dd className="iqc-cancel-confirm-applied">
                  {applied.map((result) => (
                    <span key={result.inspectionResultId}>
                      {t.appliedValue(result.seqNo, formatPlantDateTime(result.inspectedAt) ?? '-')}
                    </span>
                  ))}
                </dd>
              </div>
            )}
            {inspection.nonconformanceNo == null ? null : (
              <div className="iqc-cancel-confirm-change">
                <dt>{t.nonconformance(inspection.nonconformanceNo)}</dt>
                <dd>
                  <strong>{t.nonconformanceTo}</strong>
                </dd>
              </div>
            )}
          </dl>
        </div>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {t.note}
        </p>
        <div className="iqc-cancel-confirm-reason">
          <FieldLabel htmlFor={reasonId} label={t.reason} />
          <TextArea
            id={reasonId}
            fullWidth
            rows={2}
            placeholder={t.reasonPlaceholder}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </div>
      {error === null ? null : <AlertBanner variant="error">{error}</AlertBanner>}
    </Dialog>
  );
};

export const CancelBlockedDialog = ({
  blockers,
  onClose,
}: {
  blockers: readonly ConfirmBlocker[];
  onClose: () => void;
}) => (
  <Dialog
    className="dialog-icon-block"
    open
    size="md"
    showCloseButton={false}
    closeOnBackdropClick={false}
    title={t.blockedTitle}
    onClose={onClose}
    footer={<Button onClick={onClose}>{t.blockedOk}</Button>}
  >
    <div className="dialog-stack">
      <ul className="iqc-inbound-confirm-lines">
        {blockers.map((blocker) => {
          const text = t.blockers[blocker.code] ?? blocker.code;
          const detail = blockerDetailOf(blocker, text);

          return (
            <li key={`${blocker.code}-${blocker.message}`}>
              <strong>{text}</strong>
              {detail === null ? null : <span className="parts-iqc-muted"> {detail}</span>}
            </li>
          );
        })}
      </ul>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {t.blockedTail}
      </p>
    </div>
  </Dialog>
);
