import { Button, Chip, type Column, Dialog, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { InfoLabel } from '../../patterns/info-tip';
import { ListEmpty } from '../../patterns/list-empty';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import type { ReplenishmentRun, ReplenishmentSettings } from './api-types';
import { type RunTimeSave, useSaveRunTimes } from './mutations';
import { RunLogDialog } from './run-log-dialog';
import { plantRunTimeNotice, warehouseRunTimeNotice } from './run-time-effect';
import { lastRunFacts, runsOfWarehouse } from './run-table';
import { warehouseText } from './types';

const t = messages.productionWarehouseReplenishment;
const tt = t.runTime;
const tu = t.runs;
const ta = t.autoSettings;
const tc = t.runTimeConfirm;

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

/** 저장 전 확인 — 오늘 이미 돌았거나(내일부터), 저장하면 곧바로 도는 경우(사용자 요청 2026-12-09 안 A). */
const RunTimeConfirmDialog = ({
  lines,
  onConfirm,
  onClose,
}: {
  lines: readonly string[];
  onConfirm: () => void;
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
        <Button onClick={onConfirm}>{tc.confirm}</Button>
      </>
    }
  >
    {lines.map((line) => (
      <p key={line}>{line}</p>
    ))}
  </Dialog>
);

/** 확인이 필요하면 창을 띄우고, 아니면 바로 저장한다. */
const useConfirmedSave = (write: (save: RunTimeSave) => void) => {
  const [pending, setPending] = useState<{ save: RunTimeSave; lines: string[] } | null>(null);
  const request = (save: RunTimeSave, lines: string[] | null) => {
    if (lines === null) write(save);
    else setPending({ save, lines });
  };
  const dialog =
    pending === null ? null : (
      <RunTimeConfirmDialog
        lines={pending.lines}
        onClose={() => setPending(null)}
        onConfirm={() => {
          write(pending.save);
          setPending(null);
        }}
      />
    );
  return { request, dialog };
};

/* ───────────────────────── 조회 상자 오른쪽 — 공장 기본 시각 ───────────────────────── */

export interface PlantDefaultTimeProps {
  plantId: number;
  settings: ReplenishmentSettings;
}

/**
 * 공장 기본 시각 — 창고별 시각을 따로 정하지 않은 창고가 이 시각에 돈다. 공장 단위 값이라 창고 상세가 아니라 조회 상자 오른쪽
 * 끝에 둔다(사용자 결정 2026-12-09 안 A). 「하루 한 번 · 오늘 이미 돌았으면 내일부터」는 ⓘ 로.
 */
export const PlantDefaultTime = ({ plantId, settings }: PlantDefaultTimeProps) => {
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
              plantRunTimeNotice(settings, value),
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
 * 결과 + [기록 보기]. 「지금 실행」은 두지 않는다(FR-034) — 대신 저장 전에 언제 적용되는지 확인 창으로 알린다.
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
  const save = useSaveRunTimes(() => {
    toast.show({ variant: 'success', description: t.toast.runTimeSaved });
  });
  const dirty = value !== saved;
  const confirmed = useConfirmedSave(save.write);
  const facts = lastRunFacts(warehouse, runs);

  return (
    <>
      <DetailHead
        label={ta.detailLabel}
        className="replenishment-warehouse-head"
        cells={[
          { key: 'warehouse', label: tu.columns.warehouse, value: name, size: 'row' },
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
                <Button
                  variant="outlined"
                  size="sm"
                  className="replenishment-head-end"
                  aria-label={tu.showLogLabel(name)}
                  onClick={() => setLogOpen(true)}
                >
                  {tu.showLog}
                </Button>
              </>
            ),
          },
        ]}
      />
      {save.error !== null && <SaveErrorBanner error={save.error} />}
      {confirmed.dialog}
      {logOpen && (
        <RunLogDialog
          warehouseName={name}
          runs={runsOfWarehouse(runs, warehouse.warehouseId)}
          onClose={() => setLogOpen(false)}
        />
      )}
    </>
  );
};
