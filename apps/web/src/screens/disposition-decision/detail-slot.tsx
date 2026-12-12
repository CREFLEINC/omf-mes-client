import { EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailPane, type DerivedNonconformance } from './detail-pane';
import { LoadErrorBanner } from './load-error';
import type { DispositionLookup } from './lookups';
import type { NonconformanceDetailView } from './types';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';

export interface DetailSlotProps {
  selectedId: number | null;
  detail: {
    isPending: boolean;
    isError: boolean;
    isNotFound: boolean;
    error: unknown;
    view: NonconformanceDetailView | null;
  };
  items: DispositionLookup;
  severity: DispositionLookup;
  uoms: DispositionLookup;
  onRetry: () => void;
  emptyTitle?: string;
  lotStatuses?: Record<number, string>;
  remainingText?: string | undefined;
  onOpenNonconformance?: ((nonconformanceId: number) => void) | undefined;
  derivedNonconformances?: DerivedNonconformance[];
  status?: ReactNode;
}

export const DetailSlot = ({
  selectedId,
  detail,
  items,
  severity,
  uoms,
  onRetry,
  emptyTitle,
  lotStatuses,
  remainingText,
  onOpenNonconformance,
  derivedNonconformances,
  status,
}: DetailSlotProps): ReactNode => {
  const t = messages.dispositionDecision;

  if (selectedId === null)
    return (
      <EmptyState
        size="sm"
        icon={<PaneEmptyIcon name="layers" />}
        title={emptyTitle ?? t.detail.select}
        description={t.detail.selectHint}
      />
    );

  if (detail.isPending) {
    return (
      <div role="status" aria-label={t.detail.loading}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  if (detail.isNotFound) {
    return (
      <EmptyState
        size="sm"
        live
        title={t.detail.notFound}
        description={t.detail.notFoundDescription}
      />
    );
  }

  if (detail.isError) {
    return <LoadErrorBanner error={detail.error} isDetail onRetry={onRetry} />;
  }

  if (detail.view === null) return null;

  return (
    <DetailPane
      view={detail.view}
      items={items}
      uoms={uoms}
      severity={severity}
      lotStatuses={lotStatuses}
      remainingText={remainingText}
      onOpenNonconformance={onOpenNonconformance}
      derivedNonconformances={derivedNonconformances}
      status={status}
    />
  );
};
