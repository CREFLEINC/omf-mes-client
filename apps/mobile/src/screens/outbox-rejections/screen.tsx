import { Dialog, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { useOutbox, type RejectedRecord } from '../../patterns/outbox';
import { useScreenTitle } from '../../patterns/screen-title';
import {
  contentOf,
  detailsOf,
  putawayNoticeOf,
  reasonOf,
  recordGroupsOf,
  shortReasonOf,
  timeOf,
  whenOf,
  type RecordGroup,
} from './record';
import './screen.css';
import '../../patterns/item-sheet.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.outboxRejections;

const shownReasonOf = (record: RejectedRecord): string =>
  putawayNoticeOf(record)?.title ?? shortReasonOf(record.error);

export const OutboxRejectionsScreen = () => {
  useScreenTitle(t.title);

  const { rejected, dismissRejected } = useOutbox();
  const [openId, setOpenId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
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
      <h2 className="list-title outbox-rejections__title">
        {t.listTitle}
        <span className="list-title__count">{records.length}</span>
        <Button
          variant="outlined"
          size="sm"
          className="list-title__side outbox-rejections__clear"
          onClick={() => {
            setClearing(true);
          }}
        >
          {t.clearAll}
        </Button>
      </h2>
      {recordGroupsOf(records).map((group) => (
        <RecordTable key={group.key} group={group} onOpen={setOpenId} />
      ))}

      <ConfirmDialog
        open={clearing}
        title={t.clearConfirm.title}
        cancelLabel={t.clearConfirm.cancel}
        proceedLabel={t.clearConfirm.proceed}
        onCancel={() => {
          setClearing(false);
        }}
        onProceed={() => {
          setClearing(false);
          void dismissRejected(...records.map((record) => record.entry.id));
        }}
      >
        {t.clearConfirm.body}
      </ConfirmDialog>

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

const RecordTable = ({ group, onOpen }: { group: RecordGroup; onOpen: (id: string) => void }) => {
  const hasQty = group.records.some(({ entry }) => entry.qtyText !== undefined);

  return (
    <section className="outbox-rejections__group">
      <h3 className="outbox-rejections__day">{group.title}</h3>
      <div className="list-box">
        <table className="pda-table">
          <colgroup>
            <col className="outbox-rejections__col-time" />
            <col />
            {hasQty ? <col className="outbox-rejections__col-qty" /> : null}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t.columns.time}</th>
              <th scope="col">
                {group.records.some(({ entry }) => entry.itemCode !== undefined)
                  ? t.columns.item
                  : t.columns.content}
                {` / ${t.columns.reason}`}
              </th>
              {hasQty ? (
                <th scope="col" className="pda-table__num">
                  {t.columns.qty}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {group.records.map((record) => {
              const { entry } = record;
              const open = () => {
                onOpen(entry.id);
              };

              return (
                <tr key={entry.id} data-open="true" onClick={open}>
                  <td className="outbox-rejections__time">{timeOf(entry.occurredAt)}</td>
                  <td>
                    <button
                      type="button"
                      className="pda-table__open"
                      aria-label={t.details.open(entry.itemCode ?? entry.label)}
                      onClick={(event) => {
                        event.stopPropagation();
                        open();
                      }}
                    >
                      <span className="outbox-rejections__item">{contentOf(record)}</span>
                      <span className="outbox-rejections__short-reason">
                        {shownReasonOf(record)}
                      </span>
                    </button>
                  </td>
                  {hasQty ? <td className="pda-table__num">{entry.qtyText}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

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
