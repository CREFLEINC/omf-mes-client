import type { ApiError } from '@omf-mes/api-client';
import { Button, Chip, Dialog, Radio, RadioGroup, Switch, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { formatPlantClock, plantToday } from '../../patterns/plant-time';
import type { ReplenishmentAutoUpdated, ReplenishmentSettings } from './api-types';
import { useSaveAuto } from './mutations';
import { hasErrorCode, plantMinute } from './types';

const t = messages.productionWarehouseReplenishment;
const tz = t.auto;

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

/** 서버가 오늘 시각이 이미 지난 `TODAY` 켜기를 거절할 때의 코드 — 두 가지 중 고르게 한다. */
export const RUN_TIME_PASSED = 'REPLENISHMENT_RUN_TIME_PASSED';

/**
 * 서버가 켜고 끄기 칸을 싣는가 — 서버 PR ① 전에는 없다. 없으면 스위치 · 열을 두지 않는다(옛 서버에 붙은 화면이 깨지지
 * 않게).
 */
export const hasAutoFields = (warehouse: SettingsWarehouse): boolean =>
  typeof (warehouse as Partial<SettingsWarehouse>).autoEnabled === 'boolean';

export interface AutoState {
  enabled: boolean;
  /** 켜 두었지만 시작일이 아직 오지 않았다(내일부터). */
  fromTomorrow: boolean;
  /** 켜 두었지만 서버 비상 스위치가 꺼져 정해진 시각에 돌지 않는다. */
  serverOff: boolean;
}

export const autoState = (
  warehouse: SettingsWarehouse,
  serverEnabled: boolean,
  today: string = plantToday(),
): AutoState => {
  const enabled = warehouse.autoEnabled;
  return {
    enabled,
    fromTomorrow: enabled && warehouse.autoFrom !== null && warehouse.autoFrom > today,
    serverOff: enabled && !serverEnabled,
  };
};

/** 켜짐 · 꺼짐 뒤에 붙는 칩 — 내일부터 · 서버에서 꺼짐. */
const AutoChips = ({ state }: { state: AutoState }) => (
  <>
    {state.fromTomorrow ? (
      <Chip size="sm" status="info">
        {tz.fromTomorrow}
      </Chip>
    ) : null}
    {state.serverOff ? (
      <Chip size="sm" status="warning">
        {tz.serverOff}
      </Chip>
    ) : null}
  </>
);

/** 목록 「자동 보충」 열 — 켜짐 · 꺼짐과 칩. */
export const AutoListText = ({ state }: { state: AutoState }) => (
  <span className="replenishment-auto-text">
    <span>{state.enabled ? tz.on : tz.off}</span>
    <AutoChips state={state} />
  </span>
);

type StartChoice = 'NOW' | 'TOMORROW';

interface AutoDialogState {
  mode: 'on' | 'off';
  /** 오늘 실행 시각이 이미 지났다 — 켤 때 두 가지 중 고른다. */
  passed: boolean;
}

const AutoDialog = ({
  name,
  runTime,
  state,
  saving,
  error,
  onConfirm,
  onClose,
}: {
  name: string;
  runTime: string;
  state: AutoDialogState;
  saving: boolean;
  error: ApiError | null;
  onConfirm: (start: 'TODAY' | StartChoice | undefined) => void;
  onClose: () => void;
}) => {
  const labelId = useId();
  const [choice, setChoice] = useState<StartChoice>('NOW');
  const on = state.mode === 'on';
  return (
    <Dialog
      open
      size="sm"
      onClose={onClose}
      title={on ? tz.onTitle(name) : tz.offTitle(name)}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {tz.cancel}
          </Button>
          <Button
            loading={saving}
            onClick={() => onConfirm(on ? (state.passed ? choice : 'TODAY') : undefined)}
          >
            {on ? tz.confirmOn : tz.confirmOff}
          </Button>
        </>
      }
    >
      {on ? (
        <>
          <p>
            {tz.onLead(runTime)} {state.passed ? tz.onPassed(runTime) : tz.onToday(runTime)}
          </p>
          {state.passed ? (
            <div className="replenishment-auto-start">
              <p id={labelId} className="field-label">
                {tz.startLabel}
              </p>
              <RadioGroup
                name={`${labelId}-start`}
                aria-labelledby={labelId}
                value={choice}
                onChange={(value) => setChoice(value === 'TOMORROW' ? 'TOMORROW' : 'NOW')}
              >
                <Radio value="NOW">
                  <span className="replenishment-auto-option">
                    <span>{tz.startNow(runTime)}</span>
                    <span className="field-note">{tz.startNowNote}</span>
                  </span>
                </Radio>
                <Radio value="TOMORROW">
                  <span className="replenishment-auto-option">
                    <span>{tz.startTomorrow(runTime)}</span>
                    <span className="field-note">{tz.startTomorrowNote}</span>
                  </span>
                </Radio>
              </RadioGroup>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <p>{tz.offLead(runTime)}</p>
          <p>{tz.offNote}</p>
        </>
      )}
      {error !== null && <SaveErrorBanner error={error} />}
    </Dialog>
  );
};

const runDoneText = (saved: ReplenishmentAutoUpdated): string => {
  const run = saved.run;
  if (run === null) return tz.toastOn;
  if (run.status === 'FAILED') return t.runNow.failed;
  return `${tz.toastOn} ${t.runNow.done(run.createdRequestCount)}`;
};

/**
 * 상세 머리 표 「자동 보충」 칸 — 스위치를 누르면 확인 창을 띄우고, 저장해야 스위치가 바뀐다. 켤 때 오늘 실행 시각이 이미
 * 지났으면 「지금 한 번 실행하고 내일부터」 · 「내일부터」 중 고른다(사용자 결정 2026-12-10).
 */
export const AutoSwitchCell = ({
  warehouse,
  name,
  serverEnabled,
}: {
  warehouse: SettingsWarehouse;
  name: string;
  serverEnabled: boolean;
}) => {
  const toast = useToast();
  const [dialog, setDialog] = useState<AutoDialogState | null>(null);
  /* 보낸 시작 방식 — 지금 실행(NOW)인데 실행 기록 없이 오면 같은 창고 실행이 돌고 있었던 것이다. */
  const sentStart = useRef<string | undefined>(undefined);
  const save = useSaveAuto((saved) => {
    setDialog(null);
    if (!saved.warehouse.autoEnabled) {
      toast.show({ variant: 'success', description: tz.toastOff });
    } else if (saved.run !== null) {
      toast.show({
        variant: saved.run.status === 'FAILED' ? 'error' : 'success',
        description: runDoneText(saved),
      });
    } else if (sentStart.current === 'NOW') {
      toast.show({ variant: 'warning', description: tz.toastRunSkipped });
    } else {
      toast.show({
        variant: 'success',
        description: sentStart.current === 'TOMORROW' ? tz.toastOnTomorrow : tz.toastOn,
      });
    }
  });
  const passedRejected =
    dialog?.mode === 'on' && !dialog.passed && hasErrorCode(save.error, RUN_TIME_PASSED);
  /*
   * 창을 연 사이 시각이 지나 서버가 「오늘부터」를 거절했다 — 두 가지 중 고르게 바꾼다. 같은 멱등 키로 다른 본문을 보내면
   * 서버가 앞 요청의 재전송으로 보고 흡수하므로 키를 버린다.
   */
  useEffect(() => {
    if (!passedRejected) return;
    save.discardIdempotencyKey();
    save.reset();
    setDialog({ mode: 'on', passed: true });
  }, [passedRejected, save]);

  const state = autoState(warehouse, serverEnabled);
  return (
    <>
      <Switch
        aria-label={tz.switchLabel(name)}
        label={state.enabled ? tz.on : tz.off}
        checked={state.enabled}
        onChange={(event) => {
          save.reset();
          save.discardIdempotencyKey();
          const clock = formatPlantClock(new Date()).slice(0, 5);
          setDialog(
            event.target.checked
              ? { mode: 'on', passed: clock >= warehouse.effectiveRunTime }
              : { mode: 'off', passed: false },
          );
        }}
      />
      <AutoChips state={state} />
      {warehouse.autoChangedAt !== null ? (
        <span className="field-note">
          {tz.changed(plantMinute(warehouse.autoChangedAt), warehouse.autoChangedByName)}
        </span>
      ) : null}
      {dialog !== null && (
        <AutoDialog
          /* 두 가지 고르기로 바뀌면 고른 값을 처음(지금 실행)으로 되돌린다. */
          key={`${dialog.mode}-${String(dialog.passed)}`}
          name={name}
          runTime={warehouse.effectiveRunTime}
          state={dialog}
          saving={save.isSaving}
          error={passedRejected ? null : save.error}
          onClose={() => setDialog(null)}
          onConfirm={(start) => {
            sentStart.current = start;
            save.write({
              warehouseId: warehouse.warehouseId,
              enabled: dialog.mode === 'on',
              ...(start === undefined ? {} : { start }),
              versionNo: warehouse.versionNo,
            });
          }}
        />
      )}
    </>
  );
};
