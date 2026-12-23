import { PopItemName, PopLotNo } from '../../patterns/pop-lot-no';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import {
  PuChip,
  PuCount,
  PuEmpty,
  PuNote,
  PuScrollList,
  PuSection,
  type PuFold,
} from '../../patterns/pop-uniform';
import {
  ListOrderButton,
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
  selectedId: number | null;
  onSelect: (materialConsumptionId: number) => void;
  fold: PuFold;
}

export const CurrentInputs = ({
  rows,
  isPending,
  hasWorkOrder,
  error,
  labels,
  selectedId,
  onSelect,
  fold,
}: CurrentInputsProps) => {
  const [order, setOrder] = useState<ListOrder>('newest');
  const sorted = sortByTime(rows, order, (row) => row.occurredAt);
  const hasError = error !== null && error !== undefined && error !== false;
  const showList = hasWorkOrder && !hasError && !isPending && rows.length > 0;

  return (
    <PuSection
      title={t.panes.current}
      fold={fold}
      meta={
        showList ? (
          <>
            {rows.length > 1 && <ListOrderButton value={order} onChange={setOrder} />}
            <PuCount>{rows.length}</PuCount>
          </>
        ) : undefined
      }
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
          <PuScrollList key={order} label={t.panes.current} revealKey={selectedId}>
            <div className="pu-list" role="list" aria-label={t.panes.current}>
              {sorted.map((row) => {
                const isSelected = row.materialConsumptionId === selectedId;
                return (
                  <div key={row.materialConsumptionId} role="listitem">
                    <button
                      type="button"
                      className={isSelected ? 'pu-item rc-row is-selected' : 'pu-item rc-row'}
                      data-scroll-row={row.materialConsumptionId}
                      aria-pressed={isSelected}
                      onClick={() => {
                        onSelect(row.materialConsumptionId);
                      }}
                    >
                      <PopItemName
                        className="name"
                        text={
                          labels.describeItemName(row.itemId) || labels.describeItem(row.itemId)
                        }
                      />
                      {labels.describeItemName(row.itemId) !== '' && (
                        <span className="code">{labels.describeItem(row.itemId)}</span>
                      )}
                      <span className="lot">
                        <PopLotNo lotNo={labels.describeLot(row.lotId)} inline />
                      </span>
                      {row.isFourMChange && (
                        <PuChip tone="warn">{t.current.fourMChangeMark}</PuChip>
                      )}
                      <span className="qty">
                        {row.inputQty.toLocaleString('ko-KR')} {labels.describeUom(row.uomId)}
                      </span>
                      <span className="at" title={t.current.occurredAt}>
                        {listDateTimeText(row.occurredAt) ?? ''}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </PuScrollList>
        )}
      </div>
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
