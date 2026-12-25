import { EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Card } from '../../patterns/card';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { useScreenTitle } from '../../patterns/screen-title';
import { whenOf } from '../outbox-rejections/record';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.outboxPending;

export const OutboxPendingScreen = () => {
  useScreenTitle(t.title);

  const { pendingEntries, flush } = useOutbox();
  const online = useOnlineStatus();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);

  const sendNow = async () => {
    setBusy(true);
    setOutcome(null);

    const result = await flush().catch(() => null);

    setBusy(false);

    if (result === null) {
      setOutcome(t.result.unreachable);
      return;
    }

    const lines = [
      result.outcome === 'unreachable' ? t.result.unreachable : null,
      result.sent > 0 ? t.result.sent(result.sent) : null,
      result.rejected.length > 0 ? t.result.rejected(result.rejected.length) : null,
    ].filter((line): line is string => line !== null);

    setOutcome(lines.length === 0 ? null : lines.join(' '));
  };

  return (
    <div className="outbox-pending with-bottom-action-bar">
      {pendingEntries.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <>
          <p className="outbox-pending__lead">{t.lead}</p>
          <ul className="list-box list-box--rows">
            {pendingEntries.map((entry) => (
              <li key={entry.id}>
                <Card bordered>
                  <Card.Body className="card-body outbox-pending__item">
                    <h2 className="outbox-pending__label">{entry.label}</h2>
                    {entry.summary === undefined ? null : (
                      <p className="outbox-pending__summary">{entry.summary}</p>
                    )}
                    <p className="outbox-pending__meta">
                      {t.occurredAt(whenOf(entry.occurredAt))}
                      {entry.workerNo === undefined ? null : ` · ${t.worker(entry.workerNo)}`}
                    </p>
                  </Card.Body>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {outcome === null ? null : (
        <p className="outbox-pending__outcome" role="status">
          {outcome}
        </p>
      )}

      {pendingEntries.length === 0 ? null : (
        <BottomActionBar
          primary={{
            label: t.sendNow,
            onClick: () => void sendNow(),
            busy,
            disabled: busy || !online,
            lockReason: online ? undefined : t.sendLocked,
          }}
        />
      )}
    </div>
  );
};
