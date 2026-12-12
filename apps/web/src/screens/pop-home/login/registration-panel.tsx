import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import {
  usePopRegistration,
  type FailureSource,
  type RegistrationFailure,
} from '../../../patterns/pop-registration';
import {
  PuActionBar,
  PuBand,
  PuButton,
  PuIcon,
  PuNote,
  PuScanField,
  PuScreen,
  PuSection,
} from '../../../patterns/pop-uniform';
import { useIsOnline } from './connection';
import { equipmentText, processText, warehouseText } from './terminal-facts';
import './uniform.css';

const t = messages.workerAssignment.registration;

const failureMessage = (
  failure: RegistrationFailure,
  pendingCount: number,
  source: FailureSource,
): string => {
  if (source === 'stored') {
    switch (failure) {
      case 'malformed':
        return t.storedFailure.malformed;
      case 'rejected':
        return t.storedFailure.rejected;
      case 'foreign':
        return t.storedFailure.foreign;
      case 'wrong-type':
        return t.storedFailure.wrongType;
      default:
        break;
    }
  }

  switch (failure) {
    case 'malformed':
      return t.failure.malformed;
    case 'rejected':
      return t.failure.rejected;
    case 'unreachable':
      return t.failure.unreachable;
    case 'foreign':
      return t.failure.foreign;
    case 'wrong-type':
      return t.failure.wrongType;
    case 'offline':
      return t.failure.offline;
    case 'no-store':
      return t.failure.noStore;
    case 'queue-blocked':
      return t.failure.queueBlocked.replace('{count}', String(pendingCount));
  }
};

export const RegistrationPanel = () => {
  const registration = usePopRegistration();
  const [token, setToken] = useState('');
  const isOnline = useIsOnline();
  const titleId = useId();

  useEffect(() => () => setToken(''), []);

  const {
    phase,
    failure,
    failureSource,
    pendingCount,
    terminal,
    verifiedProcessNames,
    verifiedWarehouse,
  } = registration;
  const busy = phase === 'verifying' || phase === 'preparing';

  useEffect(() => {
    if (failure === 'wrong-type' && failureSource === 'entered') setToken('');
  }, [failure, failureSource]);

  const send = (value: string): void => {
    const trimmed = value.trim();

    if (trimmed === '' || busy) return;

    void registration.verify(trimmed);
  };

  const isInput = phase === 'unregistered' || phase === 'verifying';
  const isConfirm = phase === 'verified' && terminal !== null;
  const failureText =
    failure === null ? null : failureMessage(failure, pendingCount, failureSource);
  const guide = isInput
    ? t.guide
    : isConfirm
      ? t.confirmTitle
      : phase === 'preparing'
        ? t.preparing
        : null;

  const actionBar = isInput ? (
    <PuActionBar label={t.title}>
      <PuButton icon="reset" onClick={() => setToken('')} disabled={busy || token === ''}>
        {t.clear}
      </PuButton>
      <PuButton
        variant="primary"
        onClick={() => {
          send(token);
        }}
        disabled={busy || token.trim() === ''}
      >
        {phase === 'verifying' ? t.verifying : t.verify}
      </PuButton>
    </PuActionBar>
  ) : isConfirm || phase === 'prepare-failed' ? (
    <PuActionBar label={isConfirm ? t.confirmHeading : t.title}>
      <PuButton onClick={registration.restart}>{t.restart}</PuButton>
      <PuButton
        variant="primary"
        onClick={() => {
          void (isConfirm ? registration.apply() : registration.retryPrepare());
        }}
      >
        {isConfirm ? t.apply : t.retryPrepare}
      </PuButton>
    </PuActionBar>
  ) : undefined;

  return (
    <div className="wa-reg">
      <div className="pop-nav">
        <div className="pop-nav-top">
          <Chip variant="status" size="md" status={isOnline ? 'success' : 'warning'}>
            {isOnline
              ? messages.workerAssignment.header.online
              : messages.workerAssignment.header.offline}
          </Chip>
          <span className="pop-nav-top__brand">{messages.workerAssignment.header.brand}</span>
          <span className="pop-nav-top__chip pop-nav-top__terminal">
            {messages.popChrome.header.terminalUnknown}
          </span>
        </div>
      </div>

      <PuScreen className="wa-reg-main" actionBar={actionBar}>
        <PuSection
          labelId={titleId}
          title={isConfirm ? t.confirmHeading : t.title}
          className="wa-reg-card"
          grow={false}
        >
          {guide !== null && <PuNote tone="info">{guide}</PuNote>}

          {isInput && (
            <PuScanField
              label={t.tokenLabel}
              ariaLabel={t.tokenLabel}
              required
              value={token}
              onChange={setToken}
              onSubmit={send}
              disabled={busy}
              error={failureText}
            />
          )}

          {!isInput && failureText !== null && <PuNote tone="bad">{failureText}</PuNote>}

          {phase === 'prepare-failed' && (
            <PuNote tone="warn">
              <b>{t.prepareFailedTitle}</b>
              <br />
              {t.prepareFailedBody}
            </PuNote>
          )}

          {isConfirm && (
            <PuBand
              grid={3}
              label={t.confirmHeading}
              items={[
                {
                  label: (
                    <>
                      <PuIcon name="pin" />
                      {t.terminalCode}
                    </>
                  ),
                  value: terminal.terminalCode,
                },
                {
                  label: (
                    <>
                      <PuIcon name="tool" />
                      {t.equipment}
                    </>
                  ),
                  value: equipmentText(terminal),
                },
                {
                  label: (
                    <>
                      <PuIcon name="box" />
                      {t.warehouse}
                    </>
                  ),
                  value: warehouseText(verifiedWarehouse),
                },
                {
                  label: (
                    <>
                      <PuIcon name="list" />
                      {t.process}
                    </>
                  ),
                  value: processText(verifiedProcessNames),
                  wide: true,
                },
              ]}
            />
          )}
        </PuSection>
      </PuScreen>
    </div>
  );
};
