import { Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { directionName, documentNoOf, interfaceName } from './message-labels';
import { formatDateTime, toStatusView } from './message-status';
import type { MessageDetailView } from './types';
import './layout.css';

const t = messages.integrationSync;

export interface MessageDetailPaneProps {
  view: MessageDetailView | undefined;
  isLoading: boolean;
  loadError: ReactNode;
  now: Date;
}

interface DetailItem {
  label: string;
  value: ReactNode;
}

const orEmptyMark = (value: string | null): string => value ?? t.values.empty;

const isScheduled = (value: string | null | undefined, now: Date): boolean => {
  if (value === null || value === undefined) return false;
  const at = new Date(value).getTime();
  return !Number.isNaN(at) && at > now.getTime();
};

const toTimeItems = (view: MessageDetailView, now: Date): DetailItem[] => {
  const availableAt = formatDateTime(view.availableAt);
  const items: DetailItem[] = [
    { label: t.table.createdAt, value: orEmptyMark(formatDateTime(view.createdAt)) },
    { label: t.detail.sentAt, value: orEmptyMark(formatDateTime(view.sentAt)) },
    { label: t.detail.completedAt, value: orEmptyMark(formatDateTime(view.completedAt)) },
  ];
  if (availableAt !== null && isScheduled(view.availableAt, now)) {
    items.push({ label: t.detail.availableAt, value: availableAt });
  }
  return items;
};

export const MessageDetailPane = ({ view, isLoading, loadError, now }: MessageDetailPaneProps) => {
  if (loadError !== null && loadError !== undefined) return <>{loadError}</>;

  if (isLoading || view === undefined) {
    return (
      <div role="status" aria-label={t.loading.messageDetail}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  const status = toStatusView(view, now);
  const errorMessage = view.lastErrorMessage ?? '';

  const items: DetailItem[] = [
    { label: t.table.interfaceCode, value: interfaceName(view.interfaceCode) },
    { label: t.table.direction, value: directionName(view.directionCode) },
    { label: t.detail.retryCount, value: t.table.retryTimes(view.retryCount) },
    ...toTimeItems(view, now),
  ];

  return (
    <div className="integration-sync-detail">
      <h2 className="pane-title">{t.detail.title}</h2>
      <dl className="parts-iqc-facts iqc-inbound-facts integration-sync-facts">
        <div className="parts-iqc-fact">
          <dt className="field-label">{t.table.messageKey}</dt>
          <dd className="iqc-inbound-lot-key">
            <h3 className="parts-iqc-fact-key">{documentNoOf(view)}</h3>
            <Chip variant="status" size="sm" status={status.tone}>
              {status.label}
            </Chip>
            {(view.lockedBy ?? '') !== '' && status.note !== null && (
              <span className="parts-iqc-fact-sub">{status.note}</span>
            )}
          </dd>
        </div>
        {items.map((item) => (
          <div className="parts-iqc-fact" key={item.label}>
            <dt className="field-label">{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>

      {errorMessage !== '' && (
        <div className="integration-sync-detail-error">
          <span className="field-label">{t.table.lastErrorMessage}</span>
          <p>{errorMessage}</p>
        </div>
      )}
    </div>
  );
};
