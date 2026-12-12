import { messages } from '@omf-mes/i18n';
import { useRef, useState, type ReactNode } from 'react';

import {
  PuChip,
  PuCount,
  PuEmpty,
  PuNote,
  PuPager,
  PuSection,
  useClientPage,
  useFitCount,
  type PuFold,
} from '../../patterns/pop-uniform';
import {
  ListOrderFoot,
  listDateTimeText,
  sortByTime,
  type ListOrder,
} from '../../patterns/pop-list-order';
import { isShotCountExceeded, type CurrentMold } from './mold';
import type { ReferenceLabels } from './reference-labels';
import type { CurrentInputView } from './types';

const t = messages.runningChange;

export interface CurrentInputsProps {
  rows: readonly CurrentInputView[];
  isPending: boolean;
  hasWorkOrder: boolean;
  error: ReactNode;
  labels: ReferenceLabels;
  fold: PuFold;
}

export const CurrentInputs = ({
  rows,
  isPending,
  hasWorkOrder,
  error,
  labels,
  fold,
}: CurrentInputsProps) => {
  const listRef = useRef<HTMLDivElement>(null);
  const per = useFitCount(listRef, { fallback: 4 });
  const [order, setOrder] = useState<ListOrder>('newest');
  const page = useClientPage(
    sortByTime(rows, order, (row) => row.occurredAt),
    per,
  );
  const hasError = error !== null && error !== undefined && error !== false;
  const showList = hasWorkOrder && !hasError && !isPending && rows.length > 0;

  return (
    <PuSection
      title={t.panes.current}
      fold={fold}
      meta={showList ? <PuCount>{rows.length}</PuCount> : undefined}
      split={showList}
    >
      <div className="rc-cur">
        {!hasWorkOrder && (
          <PuEmpty title={t.current.noWorkOrderTitle} hint={t.current.noWorkOrder} />
        )}
        {hasWorkOrder && hasError && error}
        {hasWorkOrder && !hasError && isPending && <p className="pu-help">{t.current.loading}</p>}
        {hasWorkOrder && !hasError && !isPending && rows.length === 0 && (
          <PuEmpty title={t.current.empty} />
        )}
        {showList && (
          <div
            ref={listRef}
            className="pu-list pu-fit rc-list"
            role="list"
            aria-label={t.panes.current}
          >
            {page.items.map((row) => (
              <div key={row.materialConsumptionId} className="pu-item rc-row" role="listitem">
                <span className="no">{labels.describeItem(row.itemId)}</span>
                <span className="lot pu-mono">{labels.describeLot(row.lotId)}</span>
                {row.isFourMChange && <PuChip tone="warn">{t.current.fourMChangeMark}</PuChip>}
                <span className="qty">
                  {row.inputQty.toLocaleString('ko-KR')} {labels.describeUom(row.uomId)}
                </span>
                <span className="at" title={t.current.occurredAt}>
                  {listDateTimeText(row.occurredAt) ?? ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      {showList && (
        <ListOrderFoot
          order={order}
          onOrder={(next) => {
            setOrder(next);
            page.setPage(1);
          }}
        >
          <PuPager
            label={t.panes.current}
            total={rows.length}
            page={page.page}
            pages={page.pages}
            onPage={page.setPage}
          />
        </ListOrderFoot>
      )}
    </PuSection>
  );
};

export const MoldInfo = ({
  mold,
  moldFailed,
  hasSession,
}: {
  mold: CurrentMold | null;
  moldFailed: boolean;
  hasSession: boolean;
}) => (
  <PuSection title={t.current.moldSectionLabel} grow={false}>
    {moldFailed && <p className="pu-help">{t.current.moldUnknown}</p>}
    {!moldFailed && mold === null && (
      <p className="pu-help">{hasSession ? t.current.moldNone : t.current.moldNoSession}</p>
    )}
    {!moldFailed && mold !== null && (
      <dl className="rc-fig">
        <div>
          <dt>{t.current.moldNoLabel}</dt>
          <dd className="pu-mono">{mold.moldCode}</dd>
        </div>
        <div>
          <dt>{t.current.moldNameLabel}</dt>
          <dd>{mold.moldName}</dd>
        </div>
        <div>
          <dt>{t.current.shotCountLabel}</dt>
          <dd>{t.current.moldShotCount(mold.currentShotCount)}</dd>
        </div>
        <div>
          <dt>{t.current.shotRemainingLabel}</dt>
          <dd>
            {mold.availableShotCount === null
              ? t.current.moldShotRemainingUnknown
              : t.current.moldShotRemaining(mold.availableShotCount)}
          </dd>
        </div>
      </dl>
    )}
    {!moldFailed && mold !== null && isShotCountExceeded(mold) && (
      <PuNote tone="warn">{t.current.moldShotExceeded}</PuNote>
    )}
  </PuSection>
);
