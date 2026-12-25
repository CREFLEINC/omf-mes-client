import { Dialog, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { useOutbox, type RejectedRecord } from '../../patterns/outbox';
import { rowNumberStyle } from '../../patterns/row-number';
import { useScreenTitle } from '../../patterns/screen-title';
import { detailsOf, putawayNoticeOf, reasonOf, whenOf } from './record';
import './screen.css';
import '../../patterns/item-sheet.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.outboxRejections;

const shownReasonOf = (record: RejectedRecord): string =>
  putawayNoticeOf(record)?.title ?? reasonOf(record.error);

export const OutboxRejectionsScreen = () => {
  useScreenTitle(t.title);

  const { rejected, dismissRejected } = useOutbox();
  const [openId, setOpenId] = useState<string | null>(null);
  const records = [...rejected].reverse();
  const opened = records.find((record) => record.entry.id === openId) ?? null;

  if (records.length === 0) {
    return (
      <div className="outbox-rejections">
        <EmptyState title={t.empty} />
      </div>
    );
  }

  return (
    <div className="outbox-rejections">
      <h2 className="list-title">
        {t.listTitle}
        <span className="list-title__count">{records.length}</span>
      </h2>
      <div className="list-box">
        <table className="pda-table" style={rowNumberStyle(records.length)}>
          <colgroup>
            <col className="pda-table__col-no" />
            <col className="outbox-rejections__col-task" />
            <col />
            <col className="pda-table__col-go" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="pda-table__no">
                {t.columns.no}
              </th>
              <th scope="col">{t.columns.task}</th>
              <th scope="col">{t.columns.reason}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {records.map((record, index) => {
              const open = () => {
                setOpenId(record.entry.id);
              };

              return (
                <RecordRows
                  key={record.entry.id}
                  when={whenOf(record.entry.occurredAt)}
                  summary={record.entry.summary}
                  onOpen={open}
                >
                  <td className="pda-table__no">{index + 1}</td>
                  <td>
                    <button
                      type="button"
                      className="pda-table__open"
                      aria-label={t.details.open(record.entry.label)}
                      onClick={(event) => {
                        event.stopPropagation();
                        open();
                      }}
                    >
                      <span className="pda-table__strong">{record.entry.label}</span>
                    </button>
                  </td>
                  <td>{shownReasonOf(record)}</td>
                  <td className="pda-table__go">
                    <Icon name="chevron_right" size={20} />
                  </td>
                </RecordRows>
              );
            })}
          </tbody>
        </table>
      </div>

      {opened === null ? null : (
        <RecordSheet
          record={opened}
          onClose={() => {
            setOpenId(null);
          }}
          onDismiss={() => {
            setOpenId(null);
            void dismissRejected(opened.entry.id);
          }}
        />
      )}
    </div>
  );
};

const RecordRows = ({
  when,
  summary,
  onOpen,
  children,
}: {
  when: string;
  summary: string | undefined;
  onOpen: () => void;
  children: ReactNode;
}) => (
  <>
    <tr data-open="true" data-has-note="true" onClick={onOpen}>
      {children}
    </tr>
    <tr className="pda-table__note pda-table__note--code" data-open="true" onClick={onOpen}>
      <td />
      <td colSpan={3}>
        <span className="outbox-rejections__when">{when}</span>
        {summary === undefined ? null : <span>{summary}</span>}
      </td>
    </tr>
  </>
);

const RecordSheet = ({
  record,
  onClose,
  onDismiss,
}: {
  record: RejectedRecord;
  onClose: () => void;
  onDismiss: () => void;
}) => {
  const notice = putawayNoticeOf(record);
  const summary = record.entry.summary === notice?.detail ? undefined : record.entry.summary;

  return (
    <Dialog open onClose={onClose} title={record.entry.label} size="sm" className="item-sheet">
      <div className="outbox-rejections__sheet">
        {notice === null ? (
          <p className="outbox-rejections__reason">{reasonOf(record.error)}</p>
        ) : (
          <div className="outbox-rejections__notice">
            <Icon name="block" size={20} />
            <div>
              <p className="outbox-rejections__reason">{notice.title}</p>
              {notice.detail === null ? null : (
                <p className="outbox-rejections__summary">{notice.detail}</p>
              )}
              {notice.hint === null ? null : (
                <p className="outbox-rejections__hint">{notice.hint}</p>
              )}
            </div>
          </div>
        )}
        {record.cascaded ? <p className="outbox-rejections__cascaded">{t.cascaded}</p> : null}
        <div role="group" aria-label={t.details.pane}>
          <dl className="sheet-facts outbox-rejections__facts">
            {summary === undefined ? null : (
              <div className="outbox-rejections__fact">
                <dt>{t.details.summary}</dt>
                <dd>{summary}</dd>
              </div>
            )}
            <div className="outbox-rejections__fact">
              <dt>{t.details.occurredAt}</dt>
              <dd>{whenOf(record.entry.occurredAt)}</dd>
            </div>
            {detailsOf(record).map((row) => (
              <div key={row.label} className="outbox-rejections__fact">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Button variant="outlined" size="xl" onClick={onDismiss}>
          {t.dismiss}
        </Button>
      </div>
    </Dialog>
  );
};
