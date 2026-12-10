import { Button, Chip, Dialog, Radio, RadioGroup, Switch, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';
import { type ReleaseSetting, useSaveReleaseSetting } from './queries';

const t = messages.materialIssueStatus.autoRelease;

type Start = 'NOW' | 'TOMORROW';

/**
 * 대기 요청 상세 「배포」 줄에 적을 말 — 0시 자동 배포가 이 요청에 듣지 않을 때만(꺼짐 · 서버에서 꺼짐 · 내일부터).
 * 설정을 모르면(옛 서버) `null`.
 */
export const releaseRowNote = (
  setting: ReleaseSetting | undefined,
  today: string = plantToday(),
): string | null => {
  if (setting === undefined) return null;
  if (!setting.autoEnabled) return t.rowOff;
  if (!setting.serverEnabled) return t.rowServerOff;
  if (setting.autoFrom !== null && setting.autoFrom > today) return t.rowFromTomorrow;
  return null;
};

/** `MM-DD HH:mm`(공장 시각). */
const minute = (value: string): string => {
  const parts = toPlantDateTimeParts(value);
  return parts === null ? value : `${parts.date.slice(5)} ${parts.time}`;
};

const ReleaseDialog = ({
  plantName,
  setting,
  mode,
  saving,
  error,
  onConfirm,
  onClose,
}: {
  plantName: string;
  setting: ReleaseSetting;
  mode: 'on' | 'off';
  saving: boolean;
  error: Parameters<typeof SaveErrorBanner>[0]['error'];
  onConfirm: (start: Start | undefined) => void;
  onClose: () => void;
}) => {
  const labelId = useId();
  const [choice, setChoice] = useState<Start>('NOW');
  const on = mode === 'on';
  const overdue = setting.overdueWaitingCount;
  return (
    <Dialog
      open
      size="sm"
      onClose={onClose}
      title={on ? t.onTitle(plantName) : t.offTitle(plantName)}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            loading={saving}
            /* 밀린 요청이 없으면 고를 것이 없다 — 「지금」으로 켠다(서버 계약). */
            onClick={() => onConfirm(on ? (overdue > 0 ? choice : 'NOW') : undefined)}
          >
            {on ? t.confirmOn : t.confirmOff}
          </Button>
        </>
      }
    >
      {on ? (
        <>
          <p>
            {t.onLead} {overdue > 0 ? t.overdue(overdue) : t.noOverdue}
          </p>
          {overdue > 0 ? (
            <div className="material-issue-release-start">
              <p id={labelId} className="field-label">
                {t.startLabel}
              </p>
              <RadioGroup
                name={`${labelId}-start`}
                aria-labelledby={labelId}
                value={choice}
                onChange={(value) => setChoice(value === 'TOMORROW' ? 'TOMORROW' : 'NOW')}
              >
                <Radio value="NOW">
                  <span className="material-issue-release-option">
                    <span>{t.startNow(overdue)}</span>
                    <span className="field-note">{t.startNowNote}</span>
                  </span>
                </Radio>
                <Radio value="TOMORROW">
                  <span className="material-issue-release-option">
                    <span>{t.startTomorrow}</span>
                    <span className="field-note">{t.startTomorrowNote(overdue)}</span>
                  </span>
                </Radio>
              </RadioGroup>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <p>{t.offLead}</p>
          <p>{t.offNote}</p>
        </>
      )}
      {error !== null && <SaveErrorBanner error={error} />}
    </Dialog>
  );
};

export interface ReleaseSwitchProps {
  plantId: number;
  plantName: string;
  setting: ReleaseSetting;
  /** 켜고 끌 권한(W-02-12). 없으면 상태만 보인다. */
  canToggle: boolean;
}

/**
 * 조회 상자 오른쪽 끝 「0시 자동 배포」 — 공장 단위 값이라 목록 · 상세가 아니라 조회 상자에 둔다(사용자 결정 2026-12-10,
 * 자동 보충 설정 탭의 공장 기본 시각과 같은 자리). 스위치를 누르면 확인 창을 띄우고, 저장해야 바뀐다.
 */
export const ReleaseSwitch = ({ plantId, plantName, setting, canToggle }: ReleaseSwitchProps) => {
  const toast = useToast();
  const fieldId = useId();
  const [dialog, setDialog] = useState<'on' | 'off' | null>(null);
  const sentStart = useRef<Start | undefined>(undefined);
  const save = useSaveReleaseSetting((saved) => {
    setDialog(null);
    if (!saved.autoEnabled) {
      toast.show({ variant: 'success', description: t.toastOff });
    } else if (saved.release !== null) {
      toast.show({
        variant: saved.release.failedCount > 0 ? 'warning' : 'success',
        description: t.toastReleased(saved.release.releasedCount, saved.release.failedCount),
      });
    } else {
      toast.show({
        variant: 'success',
        description: sentStart.current === 'TOMORROW' ? t.toastOnTomorrow : t.toastOn,
      });
    }
  });
  const fromTomorrow =
    setting.autoEnabled && setting.autoFrom !== null && setting.autoFrom > plantToday();
  const serverOff = setting.autoEnabled && !setting.serverEnabled;

  return (
    <div className="material-issue-release">
      <InfoLabel htmlFor={fieldId} label={t.label} info={t.info} />
      <span className="material-issue-release-value">
        <Switch
          id={fieldId}
          aria-label={t.switchLabel(plantName)}
          label={setting.autoEnabled ? t.on : t.off}
          checked={setting.autoEnabled}
          disabled={!canToggle}
          onChange={(event) => {
            save.reset();
            save.discardIdempotencyKey();
            setDialog(event.target.checked ? 'on' : 'off');
          }}
        />
        {fromTomorrow ? (
          <Chip size="sm" status="info">
            {t.fromTomorrow}
          </Chip>
        ) : null}
        {serverOff ? (
          <Chip size="sm" status="warning">
            {t.serverOff}
          </Chip>
        ) : null}
        {setting.changedAt !== null ? (
          <span className="field-note">
            {t.changed(minute(setting.changedAt), setting.changedByName)}
          </span>
        ) : null}
      </span>
      {dialog !== null && (
        <ReleaseDialog
          plantName={plantName}
          setting={setting}
          mode={dialog}
          saving={save.isSaving}
          error={save.error}
          onClose={() => setDialog(null)}
          onConfirm={(start) => {
            sentStart.current = start;
            save.write({
              plantId,
              enabled: dialog === 'on',
              ...(start === undefined ? {} : { start }),
              versionNo: setting.versionNo,
            });
          }}
        />
      )}
    </div>
  );
};
