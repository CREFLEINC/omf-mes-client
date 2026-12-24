import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PuCount, PuEmpty, PuScrollList } from '../../patterns/pop-uniform';
import { ListOrderButton, sortByTime, type ListOrder } from '../../patterns/pop-list-order';
import { toClockLabel } from './formatting';
import { eventTypeName } from './hold-reasons';
import type { HoldReason } from './reason-options';
import type { WorkSessionEventView } from './types';

const t = messages.workHoldRegister;

export interface EventHistoryPanelProps {
  events: readonly WorkSessionEventView[];
  reasons: readonly HoldReason[];
  isPending: boolean;
}

export const EventHistoryPanel = ({ events, reasons, isPending }: EventHistoryPanelProps) => {
  const [order, setOrder] = useState<ListOrder>('oldest');
  const sorted = sortByTime(events, order, (event) => event.occurredAt);
  const latestId = sortByTime(events, 'newest', (event) => event.occurredAt)[0]?.workSessionEventId;

  const reasonLabel = (event: WorkSessionEventView): string => {
    if (event.reasonName !== null) return event.reasonName;
    if (event.reasonCode === null) return '';

    return reasons.find((reason) => reason.code === event.reasonCode)?.name ?? event.reasonCode;
  };

  return (
    <div className="wh-history" role="group" aria-label={t.history.sectionLabel}>
      <h3 className="wh-sub">
        {t.history.sectionLabel}
        {!isPending && <PuCount>{events.length}</PuCount>}
        {events.length > 1 && <ListOrderButton value={order} onChange={setOrder} />}
      </h3>

      {isPending ? (
        <p className="pu-help">{t.session.loading}</p>
      ) : events.length === 0 ? (
        <PuEmpty icon="clock" title={t.history.empty} />
      ) : (
        <PuScrollList label={t.history.sectionLabel} revealKey={latestId ?? null}>
          <ol className="wh-evs">
            {sorted.map((event) => (
              <li key={event.workSessionEventId} data-scroll-row={event.workSessionEventId}>
                <span className="pu-mono">
                  {toClockLabel(event.occurredAt) ?? event.occurredAt}
                </span>
                <b>{eventTypeName(event.eventTypeCode)}</b>
                <span className="r">{reasonLabel(event)}</span>
              </li>
            ))}
          </ol>
        </PuScrollList>
      )}
    </div>
  );
};
