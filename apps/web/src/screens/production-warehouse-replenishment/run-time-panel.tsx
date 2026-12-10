import type { ApiError } from '@omf-mes/api-client';
import { AlertBanner, Button, Chip, type Column, Dialog, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { InfoLabel } from '../../patterns/info-tip';
import { ListEmpty } from '../../patterns/list-empty';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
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

/** 시각 고르기 — 30분 단위 `HH:MM`(T023). */
export const HALF_HOURS: readonly string[] = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0');
  return `${hour}:${index % 2 === 0 ? '00' : '30'}`;
});

/** 창고 칸의 「공장 기본」 값 — 창고 시각 `null`. */
const PLANT_DEFAULT = '';

const timeOptions = (current: string): { value: string; label: string }[] =>
  (HALF_HOURS.includes(current) || current === '' ? HALF_HOURS : [current, ...HALF_HOURS]).map(
    (time) => ({ value: time, label: time }),
  );

/** 결과 한 줄 — 실패면 빨간 칩. */
const ResultText = ({ failed, result }: { failed: boolean; result: string }) =>
  failed ? (
    <Chip size="sm" status="error">
      {result}
    </Chip>
  ) : (
    <>{result}</>
  );

/**
 * 저장 전 확인 — 오늘 이미 돌았거나(내일부터), 저장하면 곧바로 도는 경우(사용자 요청 2026-12-09 안 A). 창고 하나가 오늘
 * 이미 돌았으면 [저장 후 지금 실행]도 둔다(B안).
 */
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

/**
 * 확인이 필요하면 창을 띄우고, 아니면 바로 저장한다. `saveAndRun` 을 주면 오늘 이미 돈 창고의 확인 창에
 * [저장 후 지금 실행]이 붙는다.
 */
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

/** 409 `REPLENISHMENT_RUNNING` — 같은 창고의 실행(정해진 시각 · 다른 지금 실행)이 돌고 있다. 기록은 남지 않는다. */
const isRunning = (error: ApiError): boolean =>
  (error.kind === 'conflict' && error.code === 'REPLENISHMENT_RUNNING') ||
  ((error.kind === 'stateLocked' || error.kind === 'validation') &&
    error.errors.some((item) => item.code === 'REPLENISHMENT_RUNNING'));

/** [지금 실행] 확인 — 무엇을 하고 무엇을 건너뛰는지 적는다(B안). */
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

/* ───────────────────────── 조회 상자 오른쪽 — 공장 기본 시각 ───────────────────────── */

export interface PlantDefaultTimeProps {
  plantId: number;
  settings: ReplenishmentSettings;
  /** 최근 실행 기록 — 오늘 정해진 시각 실행이 돌았는지 본다. 받기 전이면 설정의 `lastRun` 으로. */
  runs?: readonly ReplenishmentRun[] | undefined;
}

/**
 * 공장 기본 시각 — 창고별 시각을 따로 정하지 않은 창고가 이 시각에 돈다. 공장 단위 값이라 창고 상세가 아니라 조회 상자 오른쪽
 * 끝에 둔다(사용자 결정 2026-12-09 안 A). 「하루 한 번 · 오늘 이미 돌았으면 내일부터」는 ⓘ 로.
 */
export const PlantDefaultTime = ({ plantId, settings, runs }: PlantDefaultTimeProps) => {
  const toast = useToast();
  const fieldId = useId();
  const [value, setValue] = useState(settings.plantDefaultRunTime);
  const [seeded, setSeeded] = useState(settings.plantDefaultRunTime);
  /* 저장 뒤 다시 받은 설정으로 칸을 다시 세운다 — 렌더 중 갱신. */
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

/* ───────────────────────── 왼쪽 — 생산 창고 목록 ───────────────────────── */

export interface WarehouseListProps {
  settings: ReplenishmentSettings;
  runs: readonly ReplenishmentRun[] | undefined;
  selectedId: number | null;
  onPick: (warehouseId: number) => void;
  onUnpick: () => void;
}

/** 생산 창고 목록 — 창고마다 실행 시각 · 마지막 실행 · 결과. 줄을 누르면 오른쪽에 그 창고 상세. */
export const WarehouseList = ({
  settings,
  runs,
  selectedId,
  onPick,
  onUnpick,
}: WarehouseListProps) => {
  /*
   * 고른 안(2026-12-09 안 A)대로 세 열 — 생산 창고 · 실행 시각 · 결과. 마지막 실행 일시와 「공장 기본」 여부는 오른쪽 상세 머리
   * 표에서 본다. 결과는 실행 전이면 「실행 전」, 길면 말줄임 + 잘린 글 힌트.
   */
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
    /* 서버 #1355 뒤에만 — 생산 창고마다 켜짐 · 꺼짐(사용자 결정 2026-12-10). */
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
        if (!facts.ran) return tu.never;
        return facts.failed ? (
          <ResultText failed result={facts.result} />
        ) : (
          <CutHint className="cut-hint-text" text={facts.result}>
            {facts.result}
          </CutHint>
        );
      },
    },
  ];

  return (
    <BoardTable
      label={ta.listLabel}
      className="replenishment-warehouse-board"
      widthKey="omf-mes:replenishment-auto:columns:warehouses"
      /* 목록 구획이 좁아도 결과 열까지 칸 안에 들게 비율대로 줄인다. */
      fit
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

/* ───────────────────────── 오른쪽 위 — 고른 창고의 머리 표 ───────────────────────── */

export interface WarehouseRunHeadProps {
  plantId: number;
  settings: ReplenishmentSettings;
  warehouse: SettingsWarehouse;
  runs: readonly ReplenishmentRun[] | undefined;
}

/**
 * 고른 생산 창고의 머리 격자 표(입고 관리 상세와 같은 `DetailHead`) — 생산 창고 · 실행 시각(고르고 [저장]) · 마지막 실행 ·
 * 결과 + [지금 실행] · [기록 보기]. 시각을 저장하기 전에 언제 적용되는지 확인 창으로 알린다(2026-12-09 A · B안).
 */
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
  /* [저장 후 지금 실행] — 저장이 끝나면 이어서 돌린다. 저장이 실패하면 돌리지 않는다. */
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
      {/* 서버 비상 스위치(REPLENISHMENT_ENABLED)가 꺼져 있다 — 켜 둔 창고도 정해진 시각에 돌지 않는다. */}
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
