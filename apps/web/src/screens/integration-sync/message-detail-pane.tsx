import { Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';

import { directionName, documentNoOf, interfaceName } from './message-labels';
import { formatDateTime, toStatusView } from './message-status';
import { isDayBundle, sendContentKindOf, waitsForDayBundle } from './send-content';
import { SendContentSection } from './send-content-section';
import type { MessageDetailView } from './types';
import './layout.css';

const t = messages.integrationSync;

export interface MessageDetailPaneProps {
  view: MessageDetailView | undefined;
  isLoading: boolean;
  loadError: ReactNode;
  now: Date;
  onOpenMessage?: (id: number) => void;
}

const orEmptyMark = (value: string | null): string => value ?? t.values.empty;

const isScheduled = (value: string | null | undefined, now: Date): boolean => {
  if (value === null || value === undefined) return false;
  const at = new Date(value).getTime();
  return !Number.isNaN(at) && at > now.getTime();
};

const toTimeCells = (view: MessageDetailView, now: Date): DetailHeadCell[] => {
  const availableAt = formatDateTime(view.availableAt);
  const cells: DetailHeadCell[] = [
    {
      key: 'createdAt',
      label: t.table.createdAt,
      value: orEmptyMark(formatDateTime(view.createdAt)),
    },
    { key: 'sentAt', label: t.detail.sentAt, value: orEmptyMark(formatDateTime(view.sentAt)) },
    {
      key: 'completedAt',
      label: t.detail.completedAt,
      value: orEmptyMark(formatDateTime(view.completedAt)),
    },
  ];
  if (availableAt !== null && isScheduled(view.availableAt, now)) {
    cells.push({ key: 'availableAt', label: t.detail.availableAt, value: availableAt });
  }
  return cells;
};

const toDayBundleCells = (
  view: MessageDetailView,
  onOpenMessage: ((id: number) => void) | undefined,
): DetailHeadCell[] => {
  const bundleIds = view.dayMessageIds ?? [];
  const cells: DetailHeadCell[] = [];
  if (view.sendDate != null) {
    cells.push({ key: 'sendDate', label: t.table.sendDate, value: view.sendDate });
  }
  if (bundleIds.length > 0 && onOpenMessage !== undefined) {
    cells.push({
      key: 'dayBundle',
      label: t.detail.dayBundle,
      valueClassName: 'integration-sync-status-value',
      value: bundleIds.map((id, index) => (
        <button
          key={id}
          type="button"
          className="action-link-button"
          onClick={() => {
            onOpenMessage(id);
          }}
        >
          {t.detail.openDayBundle(index + 1, bundleIds.length)}
        </button>
      )),
    });
  } else if (waitsForDayBundle(view)) {
    cells.push({ key: 'dayBundle', label: t.detail.dayBundle, value: t.detail.dayBundleWaiting });
  }
  return cells;
};

export const MessageDetailPane = ({
  view,
  isLoading,
  loadError,
  now,
  onOpenMessage,
}: MessageDetailPaneProps) => {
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
  const contentKind = sendContentKindOf(view.interfaceCode, view.targetTypeCode);

  const cells: DetailHeadCell[] = [
    { key: 'documentNo', label: t.table.messageKey, value: documentNoOf(view) },
    {
      key: 'status',
      label: t.table.status,
      valueClassName: 'integration-sync-status-value',
      value: (
        <>
          <Chip variant="status" size="sm" status={status.tone}>
            {status.label}
          </Chip>
          {(view.lockedBy ?? '') !== '' && status.note !== null && (
            <span className="parts-iqc-fact-sub">{status.note}</span>
          )}
        </>
      ),
    },
    { key: 'interface', label: t.table.interfaceCode, value: interfaceName(view.interfaceCode) },
    { key: 'direction', label: t.table.direction, value: directionName(view.directionCode) },
    { key: 'retryCount', label: t.detail.retryCount, value: t.table.retryTimes(view.retryCount) },
    ...toTimeCells(view, now),
    ...toDayBundleCells(view, onOpenMessage),
  ];

  return (
    <div className="integration-sync-detail">
      <h2 className="pane-title">{t.detail.title}</h2>
      <DetailHead label={t.detail.title} cells={cells} className="erp-detail-grid" />

      {errorMessage !== '' && (
        <div className="integration-sync-detail-error">
          <span className="field-label">{t.table.lastErrorMessage}</span>
          <p>{errorMessage}</p>
        </div>
      )}

      {contentKind !== null && (
        <SendContentSection
          key={view.integrationMessageId}
          integrationMessageId={view.integrationMessageId}
          kind={contentKind}
          dayBundle={isDayBundle(view)}
        />
      )}
    </div>
  );
};
