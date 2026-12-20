import { Button, Chip, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoFacts } from './info-facts';

const t = messages.judgmentConfirm;

export type JudgmentConfirmDirection = 'release' | 'hold' | 'pending' | 'unknown';

const CHIP_STATUS: Record<JudgmentConfirmDirection, 'success' | 'error' | 'warning' | 'idle'> = {
  release: 'success',
  hold: 'error',
  pending: 'warning',
  unknown: 'idle',
};

const toneIfAny = (qty: string, tone: string): string | undefined =>
  Number(qty.replace(/,/g, '')) === 0 ? undefined : tone;

export interface JudgmentConfirmDialogProps {
  inspectionRequestNo: string;
  judgmentLabel: string;
  direction: JudgmentConfirmDirection;
  quantities: { accepted: string; rejected: string; held: string } | null;
  picked?: boolean;
  lotStates?: Record<JudgmentConfirmDirection, string>;
  applyLines?: readonly string[];
  note?: string;
  banner?: ReactNode;
  className?: string;
  isSaving: boolean;
  confirmDisabled?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const JudgmentConfirmDialog = ({
  inspectionRequestNo,
  judgmentLabel,
  direction,
  quantities,
  picked = false,
  lotStates,
  applyLines = [],
  note = t.irreversible,
  banner,
  className,
  isSaving,
  confirmDisabled = false,
  onClose,
  onConfirm,
}: JudgmentConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-check"
    open
    size="lg"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.title}
    footer={
      <>
        <Button disabled={isSaving} variant="outlined" onClick={onClose}>
          {t.back}
        </Button>
        <Button loading={isSaving} disabled={confirmDisabled} variant="filled" onClick={onConfirm}>
          {t.confirm}
        </Button>
      </>
    }
    onClose={() => {
      if (!isSaving) onClose();
    }}
  >
    <div
      className={
        className === undefined
          ? 'users-roles-worker-dialog judgment-confirm'
          : `users-roles-worker-dialog judgment-confirm ${className}`
      }
    >
      {banner}
      <InfoFacts
        rows={[
          [
            { label: t.requestNo, value: inspectionRequestNo, isKey: true },
            {
              label: t.judgmentHeading,
              title: judgmentLabel,
              value: (
                <Chip size="sm" variant="status" status={CHIP_STATUS[direction]}>
                  {judgmentLabel}
                </Chip>
              ),
            },
          ],
          [
            ...(quantities === null
              ? []
              : [
                  {
                    label: t.resultRow,
                    title: `${t.accepted} ${quantities.accepted} · ${t.rejected} ${quantities.rejected} · ${t.held} ${quantities.held}`,
                    value: (
                      <span className="judgment-confirm-qty">
                        <span>
                          {t.accepted}{' '}
                          <b data-tone={toneIfAny(quantities.accepted, 'success')}>
                            {quantities.accepted}
                          </b>
                        </span>{' '}
                        <span>
                          {t.rejected}{' '}
                          <b data-tone={toneIfAny(quantities.rejected, 'error')}>
                            {quantities.rejected}
                          </b>
                        </span>{' '}
                        <span>
                          {t.held} <b>{quantities.held}</b>
                        </span>
                      </span>
                    ),
                  },
                ]),
            {
              label: t.lotRow,
              value: (lotStates ?? (picked ? t.pickedLotState : t.lotState))[direction],
            },
          ],
        ]}
      />
      <p>{t.question}</p>
      {applyLines.length === 0 ? null : (
        <section className="judgment-confirm-apply" aria-label={t.applyHeading}>
          <h3>{t.applyHeading}</h3>
          <ul>
            {applyLines.map((line) => (
              <li key={line}>
                <Icon name="check" size={16} aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {note}
      </p>
    </div>
  </Dialog>
);
