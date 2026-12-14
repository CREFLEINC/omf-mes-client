import type { MobileRelease } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { updateBlockedByOutbox } from '../../patterns/app-update/decide';
import {
  phaseMessage,
  primaryLabel,
  useUpdateRunner,
} from '../../patterns/app-update/update-runner';
import { BottomActionBar, type BottomAction } from '../../patterns/bottom-action-bar';
import { useOutbox } from '../../patterns/outbox';
import { ScreenNotice } from '../../patterns/screen-notice';
import { useScreenTitle } from '../../patterns/screen-title';
import './required-update-screen.css';

const t = messages.appUpdate;

export const RequiredUpdateScreen = ({ release }: { release: MobileRelease }) => {
  useScreenTitle(t.update);
  const titleId = useId();
  const runner = useUpdateRunner(release);
  const { rejected, flush } = useOutbox();
  const { blocked, pending } = runner;
  const waiting = updateBlockedByOutbox(pending);
  const message = phaseMessage(runner.phase);

  const secondary: BottomAction | undefined = waiting
    ? { label: t.sendNow, onClick: () => void flush() }
    : runner.phase.step === 'needs-permission'
      ? { label: t.openSettings, onClick: runner.openSettings }
      : undefined;

  return (
    <section className="required-update with-bottom-action-bar" aria-labelledby={titleId}>
      <h2 id={titleId} className="required-update__title">
        {t.requiredTitle}
      </h2>
      {rejected.length === 0 ? null : <p>{t.rejectedKept(rejected.length)}</p>}
      {message === null ? null : message.tone === 'info' ? (
        <p role="status">{message.text}</p>
      ) : (
        <ScreenNotice variant={message.tone} title={message.text} />
      )}
      <BottomActionBar
        primary={{
          label: primaryLabel(runner.phase),
          onClick: runner.start,
          busy: runner.busy,
          disabled: blocked || runner.busy,
          lockReason: waiting ? t.sendFirst(pending) : undefined,
        }}
        secondary={secondary}
      />
    </section>
  );
};
