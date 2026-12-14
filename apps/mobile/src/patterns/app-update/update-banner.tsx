import { AlertBanner } from '@crefle/web-ui';
import type { MobileRelease } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { Button } from '../button';
import { useOutbox } from '../outbox';
import { updateBlockedByOutbox } from './decide';
import { primaryLabel, UpdatePhaseLine, useUpdateRunner } from './update-runner';
import { useProvidedAppUpdate } from './use-app-update';
import './update-banner.css';

const t = messages.appUpdate;

const OptionalUpdateBanner = ({
  release,
  snooze,
}: {
  release: MobileRelease;
  snooze: () => Promise<void>;
}) => {
  const runner = useUpdateRunner(release, { stopWhenLeft: true });
  const { rejected, flush } = useOutbox();
  const { blocked, pending } = runner;
  const waiting = updateBlockedByOutbox(pending);

  return (
    <AlertBanner
      variant="info"
      title={t.available}
      className="update-banner"
      action={
        <div className="update-banner__actions">
          <Button
            variant="outlined"
            size="lg"
            disabled={blocked || runner.busy}
            loading={runner.busy}
            onClick={runner.start}
          >
            {primaryLabel(runner.phase)}
          </Button>
          {runner.phase.step === 'needs-permission' ? (
            <Button variant="outlined" size="lg" onClick={runner.openSettings}>
              {t.openSettings}
            </Button>
          ) : null}
          {waiting ? (
            <Button variant="outlined" size="lg" onClick={() => void flush()}>
              {t.sendNow}
            </Button>
          ) : null}
          <Button variant="text" size="lg" disabled={runner.busy} onClick={() => void snooze()}>
            {t.later}
          </Button>
        </div>
      }
    >
      {waiting ? <p>{t.sendFirst(pending)}</p> : null}
      {rejected.length === 0 ? null : <p>{t.rejectedKept(rejected.length)}</p>}
      <UpdatePhaseLine phase={runner.phase} />
    </AlertBanner>
  );
};

export const UpdateBanner = () => {
  const update = useProvidedAppUpdate();

  if (update === null) return null;

  const { decision, snooze } = update;

  if (decision.kind !== 'optional' || decision.snoozed) return null;

  return (
    <OptionalUpdateBanner
      key={decision.release.versionCode}
      release={decision.release}
      snooze={snooze}
    />
  );
};
