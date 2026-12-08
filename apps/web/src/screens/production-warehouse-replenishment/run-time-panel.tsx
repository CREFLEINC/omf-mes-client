import { AlertBanner, Button, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { FilterField } from '../../patterns/filter-field';
import { InfoTip } from '../../patterns/info-tip';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import type { ReplenishmentSettings } from './api-types';
import { useSaveRunTimes } from './mutations';
import { lastRunSummary } from './run-table';
import { formatDay, plantMinute, warehouseText } from './types';

const t = messages.productionWarehouseReplenishment;
const tt = t.runTime;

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

export interface RunTimePanelProps {
  plantId: number;
  settings: ReplenishmentSettings;
}

/**
 * 자동 보충 시각(screens/W-02-12.md 보기 4 맨 위, 시안 검토 4). 공장 기본은 운영 정책, 창고별은 창고 설정이다.
 * 바꾸면 「오늘 이미 실행했으면 내일부터」 안내를 보인다.
 */
export const RunTimePanel = ({ plantId, settings }: RunTimePanelProps) => {
  const toast = useToast();
  const noteId = useId();
  const [plantDefault, setPlantDefault] = useState(settings.plantDefaultRunTime);
  const [byWarehouse, setByWarehouse] = useState<ReadonlyMap<number, string>>(
    () =>
      new Map(settings.warehouses.map((row) => [row.warehouseId, row.runTime ?? PLANT_DEFAULT])),
  );
  const [seeded, setSeeded] = useState(settings);
  /* 저장 뒤 다시 받은 설정으로 입력을 다시 세운다 — 렌더 중 갱신. */
  if (seeded !== settings) {
    setSeeded(settings);
    setPlantDefault(settings.plantDefaultRunTime);
    setByWarehouse(
      new Map(settings.warehouses.map((row) => [row.warehouseId, row.runTime ?? PLANT_DEFAULT])),
    );
  }

  const save = useSaveRunTimes(() => {
    toast.show({ variant: 'success', description: t.toast.runTimeSaved });
  });

  const plantChanged = plantDefault !== settings.plantDefaultRunTime;
  const changedWarehouses = settings.warehouses.filter(
    (row) => (byWarehouse.get(row.warehouseId) ?? PLANT_DEFAULT) !== (row.runTime ?? PLANT_DEFAULT),
  );
  const dirty = plantChanged || changedWarehouses.length > 0;

  return (
    <section className="replenishment-run-time" aria-label={tt.title}>
      {/* 하루 한 번 · 공장 현지 시각이라는 규칙은 제목 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */}
      <header className="replenishment-section-head">
        <h2 className="subsection-title">{tt.title}</h2>
        <InfoTip text={tt.lead} />
      </header>
      {/*
       * 칸마다 위에 이름 — 공장 기본 시각 · 생산 창고 · 창고별 실행 시각 · [설정 저장]. 창고가 여럿이면 창고마다
       * 「생산 창고 · 창고별 실행 시각」 묶음이 이어진다(사용자 지시 2026-12-08 · #472).
       */}
      <div className="replenishment-run-time-row filter-field-surface">
        <FilterField label={tt.plantDefault} className="replenishment-run-time-select is-plant">
          {(id) => (
            <Select
              id={id}
              aria-label={tt.plantDefault}
              value={plantDefault}
              options={timeOptions(plantDefault)}
              onChange={(value) => {
                save.reset();
                setPlantDefault(value);
              }}
            />
          )}
        </FilterField>
        {settings.warehouses.map((row) => (
          <div key={row.warehouseId} className="replenishment-run-time-warehouse">
            <div className="field-cell replenishment-run-time-name">
              <span className="field-label">{tt.productionWarehouse}</span>
              <span
                className="replenishment-run-time-value"
                title={warehouseText(row.warehouseCode, row.warehouseName)}
              >
                {warehouseText(row.warehouseCode, row.warehouseName)}
              </span>
            </div>
            <FilterField label={tt.warehouseTime} className="replenishment-run-time-select">
              {(id) => (
                <Select
                  id={id}
                  aria-label={tt.warehouseLabel(
                    warehouseText(row.warehouseCode, row.warehouseName),
                  )}
                  value={byWarehouse.get(row.warehouseId) ?? PLANT_DEFAULT}
                  options={[
                    { value: PLANT_DEFAULT, label: tt.plantDefaultValue(plantDefault) },
                    ...timeOptions(row.runTime ?? ''),
                  ]}
                  onChange={(value) => {
                    save.reset();
                    setByWarehouse((prev) => new Map(prev).set(row.warehouseId, value));
                  }}
                />
              )}
            </FilterField>
            {/* 마지막 실행(계약 §4 `lastRun`) — 시각을 바꾸기 전에 오늘 이미 돌았는지 보인다. */}
            {row.lastRun === null ? null : (
              <span className="field-note replenishment-run-time-last">
                {tt.lastRun(
                  row.lastRun.finishedAt === null
                    ? formatDay(row.lastRun.runDate)
                    : plantMinute(row.lastRun.finishedAt),
                  lastRunSummary(row.lastRun),
                )}
              </span>
            )}
          </div>
        ))}
        {!dirty && (
          <span id={noteId} className="visually-hidden">
            {tt.saveBlocked}
          </span>
        )}
        <Button
          disabled={!dirty}
          aria-describedby={dirty ? undefined : noteId}
          loading={save.isSaving}
          onClick={() =>
            save.write({
              plantId,
              today: plantToday(),
              plantDefault: plantChanged ? plantDefault : null,
              warehouses: changedWarehouses.map((row) => {
                const value = byWarehouse.get(row.warehouseId) ?? PLANT_DEFAULT;
                return {
                  warehouseId: row.warehouseId,
                  runTime: value === PLANT_DEFAULT ? null : value,
                  versionNo: row.versionNo,
                };
              }),
            })
          }
        >
          {tt.save}
        </Button>
      </div>
      {dirty && <AlertBanner variant="info">{tt.changedNote}</AlertBanner>}
      {save.error !== null && <SaveErrorBanner error={save.error} />}
    </section>
  );
};
