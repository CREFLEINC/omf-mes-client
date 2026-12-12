import type { ApiError } from '@omf-mes/api-client';
import { AlertBanner, Button, Chip, type Column, Dialog, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { InfoLabel } from '../../patterns/info-tip';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import type { StatusWord } from '../../patterns/status-words';
import type { ReplenishmentRun, ReplenishmentSettings } from './api-types';
import { type RunTimeSave, useRunNow, useSaveRunTimes } from './mutations';
import { AutoListText, AutoSwitchCell, autoState, hasAutoFields } from './auto-switch';
import { RunLogDialog } from './run-log-dialog';
import { plantRunTimeNotice, type RunTimeNotice, warehouseRunTimeNotice } from './run-time-effect';
import { lastRunFacts, runsOfWarehouse } from './run-table';
import { warehouseText } from './types';

const t = messages.productionWarehouseReplenishment;
const tt = t.runTime;
const tu = t.runs;
const ta = t.autoSettings;
const tc = t.runTimeConfirm;
const tr = t.runNow;

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

export const HALF_HOURS: readonly string[] = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0');
  return `${hour}:${index % 2 === 0 ? '00' : '30'}`;
});

const PLANT_DEFAULT = '';

const timeOptions = (current: string): { value: string; label: string }[] =>
  (HALF_HOURS.includes(current) || current === '' ? HALF_HOURS : [current, ...HALF_HOURS]).map(
    (time) => ({ value: time, label: time }),
  );

const ResultText = ({ failed, result }: { failed: boolean; result: string }) =>
  failed ? (
    <Chip size="sm" status="error">
      {result}
    </Chip>
  ) : (
    <>{result}</>
  );

const RunTimeConfirmDialog = ({
  lines,
  onConfirm,
  onSaveAndRun,
  onClose,
}: {
  lines: readonly string[];
  onConfirm: () => void;
  onSaveAndRun?: (() => void) | undefined;
  onClose: () => void;
}) => (
  <Dialog
    open
    size="sm"
    onClose={onClose}
    title={tc.title}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {tc.cancel}
        </Button>
        {onSaveAndRun === undefined ? (
          <Button onClick={onConfirm}>{tc.confirm}</Button>
        ) : (
          <>
            <Button variant="outlined" onClick={onConfirm}>
              {tc.confirm}
            </Button>
            <Button onClick={onSaveAndRun}>{tc.saveAndRun}</Button>
          </>
        )}
      </>
    }
  >
    {lines.map((line) => (
      <p key={line}>{line}</p>
    ))}
  </Dialog>
);

const useConfirmedSave = (
  write: (save: RunTimeSave) => void,
  saveAndRun?: (save: RunTimeSave) => void,
) => {
  const [pending, setPending] = useState<{ save: RunTimeSave; notice: RunTimeNotice } | null>(null);
  const request = (save: RunTimeSave, notice: RunTimeNotice | null) => {
    if (notice === null) write(save);
    else setPending({ save, notice });
  };
  const dialog =
    pending === null ? null : (
      <RunTimeConfirmDialog
        lines={pending.notice.lines}
        onClose={() => setPending(null)}
        onConfirm={() => {
          write(pending.save);
          setPending(null);
        }}
        onSaveAndRun={
          saveAndRun !== undefined && pending.notice.ranToday
            ? () => {
                saveAndRun(pending.save);
                setPending(null);
              }
            : undefined
        }
      />
    );
  return { request, dialog };
};

const isRunning = (error: ApiError): boolean =>
  (error.kind === 'conflict' && error.code === 'REPLENISHMENT_RUNNING') ||
  ((error.kind === 'stateLocked' || error.kind === 'validation') &&
    error.errors.some((item) => item.code === 'REPLENISHMENT_RUNNING'));

const RunNowDialog = ({
  name,
  running,
  onConfirm,
  onClose,
}: {
  name: string;
  running: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) => (
  <Dialog
    open
    size="sm"
    onClose={onClose}
    title={tr.title}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {tr.cancel}
        </Button>
        <Button loading={running} onClick={onConfirm}>
          {tr.confirm}
        </Button>
      </>
    }
  >
    <p>{tr.lead(name)}</p>
    <p>{tr.note}</p>
  </Dialog>
);

export interface PlantDefaultTimeProps {
  plantId: number;
  settings: ReplenishmentSettings;
  runs?: readonly ReplenishmentRun[] | undefined;
}

export const PlantDefaultTime = ({ plantId, settings, runs }: PlantDefaultTimeProps) => {
  const toast = useToast();
  const fieldId = useId();
  const [value, setValue] = useState(settings.plantDefaultRunTime);
  const [seeded, setSeeded] = useState(settings.plantDefaultRunTime);
  if (seeded !== settings.plantDefaultRunTime) {
    setSeeded(settings.plantDefaultRunTime);
    setValue(settings.plantDefaultRunTime);
  }
  const save = useSaveRunTimes(() => {
    toast.show({ variant: 'success', description: t.toast.runTimeSaved });
  });
  const dirty = value !== settings.plantDefaultRunTime;
  const confirmed = useConfirmedSave(save.write);

  return (
    <div className="replenishment-plant-time">
      <div className="field-cell replenishment-plant-time-field">
        <InfoLabel
          htmlFor={fieldId}
          label={tt.plantDefault}
          info={`${tt.lead} ${tt.changedNote}`}
        />
        <Select
          id={fieldId}
          aria-label={tt.plantDefault}
          value={value}
          options={timeOptions(value)}
          onChange={(next) => {
            save.reset();
            setValue(next);
          }}
        />
      </div>
      <div className="field-cell field-cell-unlabeled">
        <Button
          variant="outlined"
          disabled={!dirty}
          loading={save.isSaving}
          aria-label={ta.plantSave}
          onClick={() =>
            confirmed.request(
              { plantId, today: plantToday(), plantDefault: value, warehouses: [] },
              plantRunTimeNotice(settings, runs, value),
            )
          }
        >
          {ta.save}
        </Button>
      </div>
      {save.error !== null && <SaveErrorBanner error={save.error} />}
      {confirmed.dialog}
    </div>
  );
};

export interface WarehouseListProps {
  settings: ReplenishmentSettings;
  runs: readonly ReplenishmentRun[] | undefined;
  selectedId: number | null;
  onPick: (warehouseId: number) => void;
  onUnpick: () => void;
}

export const WarehouseList = ({
  settings,
  runs,
  selectedId,
  onPick,
  onUnpick,
}: WarehouseListProps) => {
  const columns: Column<SettingsWarehouse>[] = [
    {
      key: 'warehouse',
      header: tu.columns.warehouse,
      render: (row) => (
        <CutHint
          className="cut-hint-text"
          text={warehouseText(row.warehouseCode, row.warehouseName)}
        >
          {warehouseText(row.warehouseCode, row.warehouseName)}
        </CutHint>
      ),
    },
    ...(settings.warehouses.some(hasAutoFields)
      ? [
          {
            key: 'auto',
            header: t.auto.label,
            width: '96px',
            align: 'center',
            render: (row) => <AutoListText state={autoState(row, settings.serverEnabled)} />,
          } satisfies Column<SettingsWarehouse>,
        ]
      : []),
    {
      key: 'runTime',
      header: tu.columns.runTime,
      width: '84px',
      align: 'center',
      render: (row) => row.effectiveRunTime,
    },
    {
      key: 'result',
      header: tu.columns.result,
      width: '128px',
      render: (row) => {
        const facts = lastRunFacts(row, runs);
        if (!facts.ran) return 'Open' satisfies StatusWord;
        return facts.failed ? (
          <ResultText failed result={'Failed' satisfies StatusWord} />
        ) : (
          <CutHint className="cut-hint-text" text={facts.result}>
            {facts.result}
          </CutHint>
        );
      },
    },
  ];

  return (
    <ListTable
      label={ta.listLabel}
      className="replenishment-warehouse-board"
      storageKey="omf-mes:replenishment-auto:columns:warehouses"
      scrollX={false}
      columns={columns}
      rows={[...settings.warehouses]}
      getRowId={(row) => String(row.warehouseId)}
      empty={<ListEmpty title={t.noProductionWarehouse.title} />}
      pick={{
        columnKey: 'warehouse',
        label: (row) => ta.pickLabel(warehouseText(row.warehouseCode, row.warehouseName)),
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => onPick(row.warehouseId),
        onUnpick,
      }}
    />
  );
};

export interface WarehouseRunHeadProps {
  plantId: number;
  settings: ReplenishmentSettings;
  warehouse: SettingsWarehouse;
  runs: readonly ReplenishmentRun[] | undefined;
}

export const WarehouseRunHead = ({ plantId, settings, warehouse, runs }: WarehouseRunHeadProps) => {
  const toast = useToast();
  const name = warehouseText(warehouse.warehouseCode, warehouse.warehouseName);
  const saved = warehouse.runTime ?? PLANT_DEFAULT;
  const [value, setValue] = useState(saved);
  const [seeded, setSeeded] = useState(saved);
  if (seeded !== saved) {
    setSeeded(saved);
    setValue(saved);
  }
  const [logOpen, setLogOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const runNow = useRunNow((run) => {
    setRunOpen(false);
    if (run.status === 'FAILED') toast.show({ variant: 'error', description: tr.failed });
    else toast.show({ variant: 'success', description: tr.done(run.createdRequestCount) });
  });
  const runAfterSave = useRef(false);
  const save = useSaveRunTimes(() => {
    toast.show({ variant: 'success', description: t.toast.runTimeSaved });
    if (runAfterSave.current) {
      runAfterSave.current = false;
      runNow.write(warehouse.warehouseId);
    }
  });
  const dirty = value !== saved;
  const confirmed = useConfirmedSave(
    (next) => {
      runAfterSave.current = false;
      save.write(next);
    },
    (next) => {
      runAfterSave.current = true;
      save.write(next);
    },
  );
  const facts = lastRunFacts(warehouse, runs);

  return (
    <>
      {settings.serverEnabled === false && (
        <AlertBanner variant="warning">{t.auto.serverOffBanner}</AlertBanner>
      )}
      <DetailHead
        label={ta.detailLabel}
        className="replenishment-warehouse-head"
        cells={[
          { key: 'warehouse', label: tu.columns.warehouse, value: name, size: 'row' },
          ...(hasAutoFields(warehouse)
            ? [
                {
                  key: 'auto',
                  label: t.auto.label,
                  size: 'row' as const,
                  valueClassName: 'replenishment-head-control',
                  value: (
                    <AutoSwitchCell
                      warehouse={warehouse}
                      name={name}
                      serverEnabled={settings.serverEnabled}
                    />
                  ),
                },
              ]
            : []),
          {
            key: 'runTime',
            label: tu.columns.runTime,
            size: 'row',
            valueClassName: 'replenishment-head-control',
            value: (
              <>
                <span className="replenishment-head-select">
                  <Select
                    aria-label={tt.warehouseLabel(name)}
                    value={value}
                    options={[
                      {
                        value: PLANT_DEFAULT,
                        label: tt.plantDefaultValue(settings.plantDefaultRunTime),
                      },
                      ...timeOptions(warehouse.runTime ?? ''),
                    ]}
                    onChange={(next) => {
                      save.reset();
                      setValue(next);
                    }}
                  />
                </span>
                <Button
                  variant="outlined"
                  size="sm"
                  disabled={!dirty}
                  loading={save.isSaving}
                  aria-label={ta.warehouseSave(name)}
                  onClick={() =>
                    confirmed.request(
                      {
                        plantId,
                        today: plantToday(),
                        plantDefault: null,
                        warehouses: [
                          {
                            warehouseId: warehouse.warehouseId,
                            runTime: value === PLANT_DEFAULT ? null : value,
                            versionNo: warehouse.versionNo,
                          },
                        ],
                      },
                      warehouseRunTimeNotice(
                        warehouse,
                        runs,
                        value === PLANT_DEFAULT ? settings.plantDefaultRunTime : value,
                      ),
                    )
                  }
                >
                  {ta.save}
                </Button>
              </>
            ),
          },
          { key: 'lastRun', label: tu.columns.lastRun, value: facts.when },
          {
            key: 'result',
            label: tu.columns.result,
            size: 'wide',
            valueClassName: 'replenishment-head-control',
            value: (
              <>
                <ResultText failed={facts.failed} result={facts.result} />
                <span className="replenishment-head-end">
                  <Button
                    variant="outlined"
                    size="sm"
                    loading={runNow.isSaving}
                    aria-label={tr.actionLabel(name)}
                    onClick={() => {
                      runNow.reset();
                      setRunOpen(true);
                    }}
                  >
                    {tr.action}
                  </Button>
                  <Button
                    variant="outlined"
                    size="sm"
                    aria-label={tu.showLogLabel(name)}
                    onClick={() => setLogOpen(true)}
                  >
                    {tu.showLog}
                  </Button>
                </span>
              </>
            ),
          },
        ]}
      />
      {save.error !== null && <SaveErrorBanner error={save.error} />}
      {runNow.error !== null &&
        (isRunning(runNow.error) ? (
          <AlertBanner variant="warning">{tr.running}</AlertBanner>
        ) : (
          <SaveErrorBanner error={runNow.error} />
        ))}
      {confirmed.dialog}
      {runOpen && (
        <RunNowDialog
          name={name}
          running={runNow.isSaving}
          onConfirm={() => runNow.write(warehouse.warehouseId)}
          onClose={() => setRunOpen(false)}
        />
      )}
      {logOpen && (
        <RunLogDialog
          warehouseId={warehouse.warehouseId}
          warehouseName={name}
          runs={runsOfWarehouse(runs, warehouse.warehouseId)}
          onClose={() => setLogOpen(false)}
        />
      )}
    </>
  );
};
