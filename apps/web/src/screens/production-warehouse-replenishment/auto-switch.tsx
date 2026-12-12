import type { ApiError } from '@omf-mes/api-client';
import { Button, Chip, Dialog, Radio, RadioGroup, Switch, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { formatPlantClock, plantToday } from '../../patterns/plant-time';
import type { StatusWord } from '../../patterns/status-words';
import type { ReplenishmentAutoResult, ReplenishmentSettings } from './api-types';
import { useSaveAuto } from './mutations';
import { hasErrorCode, plantMinute } from './types';

const t = messages.productionWarehouseReplenishment;
const tz = t.auto;

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

export const RUN_TIME_PASSED = 'REPLENISHMENT_RUN_TIME_PASSED';

export const hasAutoFields = (warehouse: SettingsWarehouse): boolean =>
  typeof (warehouse as Partial<SettingsWarehouse>).autoEnabled === 'boolean';

export interface AutoState {
  enabled: boolean;
  fromTomorrow: boolean;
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

export const AutoListText = ({ state }: { state: AutoState }) => (
  <span className="replenishment-auto-text">
    <span>{state.enabled ? ('On' satisfies StatusWord) : ('Off' satisfies StatusWord)}</span>
    <AutoChips state={state} />
  </span>
);

type StartChoice = 'NOW' | 'TOMORROW';

interface AutoDialogState {
  mode: 'on' | 'off';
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

const runDoneText = (saved: ReplenishmentAutoResult): string => {
  const run = saved.run;
  if (run === null) return tz.toastOn;
  if (run.status === 'FAILED') return t.runNow.failed;
  return `${tz.toastOn} ${t.runNow.done(run.createdRequestCount)}`;
};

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
