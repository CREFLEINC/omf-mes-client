import { Button, Switch } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoTip } from '../../patterns/info-tip';

import { warnsNoRatio, type EnabledState } from './enabled-state';

const t = messages.shotConversion;

export interface EnabledSwitchProps {
  state: EnabledState;
  isLoading: boolean;
  isSaving: boolean;
  isError: boolean;
  onRetry: () => void;
  ratioCount: number | null;
  onChange: (next: boolean) => void;
}

export const EnabledSwitch = ({
  state,
  isLoading,
  isSaving,
  isError,
  onRetry,
  ratioCount,
  onChange,
}: EnabledSwitchProps) => {
  if (isError) {
    return (
      <span className="shot-conversion-enabled">
        <span className="shot-conversion-enabled-warn">
          {t.board.enabledLabel} {t.board.enabledLoadFailed}
        </span>
        <Button variant="text" size="sm" onClick={onRetry}>
          {messages.common.retry}
        </Button>
      </span>
    );
  }

  const info =
    state === 'unset'
      ? t.enabled.notSet
      : state === 'on'
        ? t.enabled.stillManual
        : t.enabled.offNote;

  return (
    <span className="shot-conversion-enabled">
      <Switch
        label={t.board.enabledLabel}
        checked={state === 'on'}
        disabled={isLoading || isSaving}
        onChange={(event) => onChange(event.target.checked)}
      />
      <InfoTip text={info} placement="left" />
      {!isLoading && state === 'unset' && (
        <span className="shot-conversion-enabled-warn">{t.board.enabledUnset}</span>
      )}
      {warnsNoRatio(state, ratioCount) && (
        <span className="shot-conversion-enabled-warn" role="status">
          {t.board.enabledNoRatio}
        </span>
      )}
    </span>
  );
};
