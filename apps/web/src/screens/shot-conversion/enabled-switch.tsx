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
  /**
   * 지금 있는 비율 정책 수. 켜 두었는데 0이면 동작하지 않는다.
   * **셀 수 없으면 `null`** — 그때는 경고하지 않는다(없다고 단정하지 않는다).
   */
  ratioCount: number | null;
  onChange: (next: boolean) => void;
}

/**
 * 「환산 사용」 — 목록 제목 줄의 스위치 한 줄(2026-12-11 안 A · 종전 조회 자리 상자 170px).
 *
 * ⛔ 켜도 손 입력이 사라지지 않는다(스펙 §5-4) — 그 문장은 스위치 바로 옆 ⓘ 에 둔다.
 * ⭐ 상태가 셋이다(G-9) — 아직 정하지 않았으면 「끔」으로 그리지 않고 옆에 「미정」을 붙인다.
 */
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
      {/* ⛔ 아직 정하지 않은 것을 「끔」으로 그리지 않는다(G-9). */}
      {!isLoading && state === 'unset' && (
        <span className="shot-conversion-enabled-warn">{t.board.enabledUnset}</span>
      )}
      {/* ⚠ 막지 않고 알린다 — 정책은 나중에 더할 수 있다(G-12·G-15). */}
      {warnsNoRatio(state, ratioCount) && (
        <span className="shot-conversion-enabled-warn" role="status">
          {t.board.enabledNoRatio}
        </span>
      )}
    </span>
  );
};
