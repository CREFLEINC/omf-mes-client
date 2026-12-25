import { EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { rowNumberStyle } from '../../patterns/row-number';
import { useScreenTitle } from '../../patterns/screen-title';
import { whenOf } from '../outbox-rejections/record';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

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
          <h2 className="list-title">
            {t.listTitle}
            <span className="list-title__count">{pendingEntries.length}</span>
          </h2>
          <div className="list-box">
            <table className="pda-table" style={rowNumberStyle(pendingEntries.length)}>
              <colgroup>
                <col className="pda-table__col-no" />
                <col />
                <col className="outbox-pending__col-when" />
                <col className="outbox-pending__col-worker" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="pda-table__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{t.columns.task}</th>
                  <th scope="col">{t.columns.occurredAt}</th>
                  <th scope="col">{t.columns.worker}</th>
                </tr>
              </thead>
              <tbody>
                {pendingEntries.map((entry, index) => (
                  <EntryRows key={entry.id} summary={entry.summary}>
                    <td className="pda-table__no">{index + 1}</td>
                    <td className="pda-table__strong">{entry.label}</td>
                    <td>{whenOf(entry.occurredAt)}</td>
                    <td>{entry.workerNo ?? ''}</td>
                  </EntryRows>
                ))}
              </tbody>
            </table>
          </div>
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

const EntryRows = ({ summary, children }: { summary: string | undefined; children: ReactNode }) => (
  <>
    <tr data-has-note={summary === undefined ? undefined : 'true'}>{children}</tr>
    {summary === undefined ? null : (
      <tr className="pda-table__note pda-table__note--code">
        <td />
        <td colSpan={3}>{summary}</td>
      </tr>
    )}
  </>
);
