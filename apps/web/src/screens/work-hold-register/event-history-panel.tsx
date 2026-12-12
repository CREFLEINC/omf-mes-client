import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { PuCount, PuEmpty, PuPager, useClientPage, useFitCount } from '../../patterns/pop-uniform';
import { ListOrderFoot, sortByTime, type ListOrder } from '../../patterns/pop-list-order';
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
  const listRef = useRef<HTMLOListElement>(null);
  const per = useFitCount(listRef, { fallback: 4 });
  const [order, setOrder] = useState<ListOrder>('oldest');
  const sorted = sortByTime(events, order, (event) => event.occurredAt);
  const page = useClientPage(sorted, per);
  const { showIndex } = page;

  useEffect(() => {
    showIndex(order === 'oldest' ? Math.max(0, events.length - 1) : 0);
  }, [events.length, order, showIndex]);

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
      </h3>

      {isPending ? (
        <p className="pu-help">{t.session.loading}</p>
      ) : events.length === 0 ? (
        <PuEmpty icon="clock" title={t.history.empty} />
      ) : (
        <ol ref={listRef} className="wh-evs pu-fit">
          {page.items.map((event) => (
            <li key={event.workSessionEventId}>
              <span className="pu-mono">{toClockLabel(event.occurredAt) ?? event.occurredAt}</span>
              <b>{eventTypeName(event.eventTypeCode)}</b>
              <span className="r">{reasonLabel(event)}</span>
            </li>
          ))}
        </ol>
      )}

      <ListOrderFoot order={order} onOrder={setOrder} showOrder={!isPending && events.length > 0}>
        <PuPager
          label={t.history.sectionLabel}
          total={isPending ? 0 : events.length}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </ListOrderFoot>
    </div>
  );
};
