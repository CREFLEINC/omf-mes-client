import { Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useOutbox } from './outbox';
import { formatPackQty } from './package-qty';
import { signal } from './scan-feedback';
import './work-result.css';

const t = messages.workResult;

export interface WorkResultNotice {
  tone: 'done' | 'todo' | 'waiting' | 'failed';
  title: string;
  body?: string | null;
  action?: { to: string; label: string };
  sentTitle?: string;
}

export interface WorkedLine {
  itemId: number;
  itemCode: string;
  qty: number;
  uom: string;
}

const BRIEF_MS = 3000;
const ICONS = {
  done: 'check_circle',
  todo: 'warning',
  waiting: 'cloud_upload',
  failed: 'error',
} as const;
const SIGNALS = { done: 'confirm', todo: 'warn', waiting: 'warn', failed: 'reject' } as const;

export const workedItemsText = (lines: readonly WorkedLine[]): string => {
  const itemCode = lines.find((line) => line.itemCode !== '')?.itemCode;
  const items = new Set(lines.map((line) => line.itemId)).size;

  if (itemCode === undefined) return '';
  if (items > 1) return t.withOthers(itemCode, items - 1);

  const uoms = new Set(lines.map((line) => line.uom));
  if (uoms.size > 1) return itemCode;

  const total = lines.reduce((sum, line) => sum + line.qty, 0);
  return `${itemCode} ${formatPackQty(total)}\u00a0${[...uoms][0] ?? ''}`.trim();
};

export const waitingNotice = (what: string, hint: string = t.waitingHint): WorkResultNotice => ({
  tone: 'waiting',
  title: t.waiting(what),
  body: hint,
  sentTitle: t.sent(what),
});

export const useWorkResult = () => {
  const { loaded, pending, rejected, handledElsewhere } = useOutbox();
  const [notice, setNotice] = useState<WorkResultNotice | null>(null);
  const refused = rejected.length + handledElsewhere.length;
  const latestRefused = useRef(refused);
  latestRefused.current = refused;
  const refusedBefore = useRef(refused);

  useEffect(() => {
    if (notice?.sentTitle === undefined || !loaded || pending > 0) return;
    setNotice(refused > refusedBefore.current ? null : { tone: 'done', title: notice.sentTitle });
  }, [notice, loaded, pending, refused]);

  const show = useCallback((next: WorkResultNotice) => {
    refusedBefore.current = latestRefused.current;
    setNotice(next);
    signal(SIGNALS[next.tone]);
  }, []);
  const clear = useCallback(() => {
    setNotice(null);
  }, []);

  return useMemo(() => ({ notice, show, clear }), [notice, show, clear]);
};

export const WorkResult = ({
  result: { notice, clear },
  brief = false,
}: {
  result: ReturnType<typeof useWorkResult>;
  brief?: boolean;
}) => {
  const band = useRef<HTMLDivElement | null>(null);

  const passing = brief && notice?.tone === 'done' && !notice.body && notice.action === undefined;

  useEffect(() => {
    if (notice === null) return;
    if (!passing) {
      band.current?.scrollIntoView?.({ block: 'center' });
      return;
    }

    const timer = window.setTimeout(clear, BRIEF_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [notice, passing, clear]);

  if (notice === null) return null;

  return (
    <div
      ref={band}
      className="work-result"
      data-tone={notice.tone}
      data-passing={passing}
      role="status"
    >
      <Icon name={ICONS[notice.tone]} size={22} />
      <div className="work-result__text">
        <strong>
          {notice.title.split('\n').map((part) => (
            <Fragment key={part}>
              <span>{part}</span>{' '}
            </Fragment>
          ))}
        </strong>
        {notice.body === undefined || notice.body === null ? null : <span>{notice.body}</span>}
        {notice.action === undefined ? null : (
          <Link to={notice.action.to} className="screen-notice__action">
            {notice.action.label}
          </Link>
        )}
      </div>
      {passing ? null : <IconButton icon="close" size="md" aria-label={t.close} onClick={clear} />}
    </div>
  );
};
