import { Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode, Ref } from 'react';

import { FitName } from './fit-name';
import type { Progress } from './package-qty';
import './work-card.css';

const t = messages.materialPicking.card;

export type WorkStatusTone = 'idle' | 'success' | 'warning' | 'error';

export interface WorkStatus {
  tone: WorkStatusTone;
  title: ReactNode;
  details?: readonly (string | null)[];
}

const STATUS_ICON: Record<WorkStatusTone, string> = {
  idle: 'barcode_scanner',
  success: 'check',
  warning: 'warning',
  error: 'close',
};

export interface WorkCardItem {
  code: string;
  name: string;
  place?: string | null;
  pack?: ReactNode;
}

export const WorkCard = ({
  label,
  status,
  item,
  action,
  children,
  cardRef,
}: {
  label: string;
  status: WorkStatus | null;
  item: WorkCardItem | null;
  action?: ReactNode;
  children?: ReactNode;
  cardRef?: Ref<HTMLElement>;
}) => (
  <section className="work-card" aria-label={label} ref={cardRef}>
    {status === null ? null : (
      <div
        className="work-card__status"
        data-tone={status.tone}
        role={status.tone === 'error' ? 'alert' : 'status'}
      >
        <Icon name={STATUS_ICON[status.tone]} size={20} />
        <div className="work-card__status-text">
          <strong>{status.title}</strong>
          {status.details?.map((detail) =>
            detail === null ? null : <span key={detail}>{detail}</span>,
          )}
        </div>
        {action}
      </div>
    )}
    {item === null ? (
      children
    ) : (
      <div className="work-card__body">
        <p className="work-card__head">
          <strong className="work-card__code">{item.code}</strong>
          {item.pack === null || item.pack === undefined ? null : (
            <span className="work-card__pack">{item.pack}</span>
          )}
          {item.place === null || item.place === undefined ? null : (
            <span className="work-card__place">{item.place}</span>
          )}
        </p>
        <FitName className="work-card__name" text={item.name} min={11} lines={1} plain />
        {children}
      </div>
    )}
  </section>
);

export const CardReason = ({
  reason,
  lotNo,
  children,
}: {
  reason: string;
  lotNo?: string;
  children?: ReactNode;
}) => (
  <div className="work-card__reason">
    <p>
      <strong>{reason}</strong>
    </p>
    {children}
    {lotNo === undefined ? null : (
      <p data-full-lot={lotNo} className="work-card__lot">
        {lotNo}
      </p>
    )}
  </div>
);

export const ScannedItem = ({ code, name }: { code: string; name: string }) => (
  <p className="work-card__scanned">
    <span>{t.scannedItem}</span>
    <strong>{code}</strong>
    <span className="work-card__scanned-name">{name}</span>
  </p>
);

export const ProgressText = ({ progress }: { progress: Progress }) => (
  <>
    {progress.done}/<wbr />
    {progress.total} <small>{progress.unitName}</small>
  </>
);

export const QtyTotal = ({ progress, idle }: { progress: Progress; idle: boolean }) => (
  <p className="work-card__total" data-idle={idle}>
    <strong>
      {progress.done}/{progress.total}
    </strong>
    <span>{progress.unitName}</span>
  </p>
);

export const QtyStepper = ({
  progress,
  editing = false,
  field,
  unitName,
  canMinus,
  canPlus,
  onStep,
}: {
  progress: Progress;
  editing?: boolean;
  field?: ReactNode;
  unitName?: string;
  canMinus: boolean;
  canPlus: boolean;
  onStep: (delta: number) => void;
}) => (
  <div className="qty-stepper" data-editing={editing} data-idle={field === undefined}>
    <IconButton
      icon="remove"
      size="lg"
      className="qty-stepper__step"
      aria-label={t.minus}
      disabled={!canMinus}
      onClick={() => {
        onStep(-1);
      }}
    />
    <label className="qty-stepper__value">
      <span className="qty-stepper__progress" hidden={editing}>
        <strong>
          {progress.done}/{progress.total}
        </strong>
        <span>{progress.unitName}</span>
      </span>
      {editing ? <span className="qty-stepper__now">{t.thisScan}</span> : null}
      {field}
      {editing ? <span>{unitName}</span> : null}
    </label>
    <IconButton
      icon="add"
      size="lg"
      className="qty-stepper__step"
      aria-label={t.plus}
      disabled={!canPlus}
      onClick={() => {
        onStep(1);
      }}
    />
  </div>
);
