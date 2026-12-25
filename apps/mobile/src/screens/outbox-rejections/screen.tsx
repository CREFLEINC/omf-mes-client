import { EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { useOutbox } from '../../patterns/outbox';
import { useScreenTitle } from '../../patterns/screen-title';
import { detailsOf, putawayNoticeOf, reasonOf, whenOf } from './record';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.outboxRejections;

export const OutboxRejectionsScreen = () => {
  useScreenTitle(t.title);

  const { rejected, dismissRejected } = useOutbox();
  const [openId, setOpenId] = useState<string | null>(null);
  const records = [...rejected].reverse();

  if (records.length === 0) {
    return (
      <div className="outbox-rejections">
        <EmptyState title={t.empty} />
      </div>
    );
  }

  return (
    <div className="outbox-rejections">
      <p className="outbox-rejections__lead">{t.lead}</p>
      <ul className="list-box list-box--rows">
        {records.map((record) => (
          <li key={record.entry.id}>
            <Card bordered>
              <Card.Body className="card-body outbox-rejections__item">
                <h2 className="outbox-rejections__label">{record.entry.label}</h2>
                <p className="outbox-rejections__when">
                  {t.occurredAt(whenOf(record.entry.occurredAt))}
                </p>
                {record.entry.summary === undefined ? null : (
                  <p className="outbox-rejections__summary">{record.entry.summary}</p>
                )}
                {(() => {
                  const notice = putawayNoticeOf(record);

                  return notice === null ? (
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
                  );
                })()}
                {record.cascaded ? (
                  <p className="outbox-rejections__cascaded">{t.cascaded}</p>
                ) : null}
                <Button
                  variant="text"
                  size="xl"
                  aria-expanded={openId === record.entry.id}
                  onClick={() => {
                    setOpenId((current) => (current === record.entry.id ? null : record.entry.id));
                  }}
                >
                  {openId === record.entry.id ? t.details.close : t.details.open}
                </Button>
                {openId === record.entry.id ? (
                  <div
                    className="outbox-rejections__details-group"
                    role="group"
                    aria-label={t.details.pane}
                  >
                    <dl className="outbox-rejections__details">
                      {detailsOf(record).map((row) => (
                        <div key={row.label} className="outbox-rejections__detail">
                          <dt>{row.label}</dt>
                          <dd>{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : null}
                <Button
                  variant="outlined"
                  size="xl"
                  onClick={() => void dismissRejected(record.entry.id)}
                >
                  {t.dismiss}
                </Button>
              </Card.Body>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
};
