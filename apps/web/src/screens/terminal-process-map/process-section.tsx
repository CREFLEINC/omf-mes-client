import { Button, Checkbox, EmptyState, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { addProcesses, removeProcess, type GridDraft } from './grid-draft';
import { LoadErrorBanner } from './load-error-banner';
import { lookupNote, processLabelOf, type ProcessLookupResult } from './lookups';
import { ProcessGrid } from './process-grid';
import { ProcessPickerDialog } from './process-picker-dialog';

const t = messages.terminalProcessMap;

export interface ProcessSectionProps {
  /** 어디서든 사용 가능한 단말(omf-all-around#402) — 켜면 공정을 고르지 않는다. */
  anyProcess: boolean;
  onAnyProcessChange: (next: boolean) => void;
  grid: GridDraft;
  onGridChange: (next: GridDraft) => void;
  /** 고를 거리 — 공정 목록. */
  processes: ProcessLookupResult;
  /** 공정 번호 → 그 줄의 서버 오류 문구 */
  rowErrors: ReadonlyMap<number, string>;
  disabled: boolean;
  /** 설비를 고른 POP 인데 사용 공정이 없다 — 안내를 띄운다(저장은 창이 막는다 · omf-all-around#490). */
  processRequired?: boolean;
  /** 저장된 구성 조회 — 받는 중이면 표 대신 자리, 못 받았으면 다시 시도 띠. */
  load: { isPending: boolean; error: unknown; onRetry: () => void };
}

/**
 * 단말 수정 창의 「사용 공정」 구획 — POP 단말만(사용자 지시 2026-12-09, 단말 상세에서 옮김).
 * 제목 줄 오른쪽 [공정 추가], 아래 「어디서든 사용 가능한 단말」 체크, 그 아래 공정 표.
 * 저장은 창의 [저장] 하나가 단말 정보와 함께 한다.
 */
export const ProcessSection = ({
  anyProcess,
  onAnyProcessChange,
  grid,
  onGridChange,
  processes,
  rowErrors,
  disabled,
  processRequired = false,
  load,
}: ProcessSectionProps) => {
  /** 공정 추가 창(여러 공정을 한 번에 — omf-all-around#402). */
  const [pickerOpen, setPickerOpen] = useState(false);
  /* 이미 표에 있는 공정은 고를 거리에서 뺀다(사용자 지시 2026-11-20 · #333). */
  const addableProcesses = processes.entries.filter(
    (entry) => !grid.some((row) => String(row.processId) === entry.value),
  );
  const loaded = !load.isPending && load.error === null;
  const nothingToAdd = addableProcesses.length === 0 && !processes.isLoading && !processes.isError;
  const note = lookupNote(processes, t.grid.processLookupFailed);

  return (
    <section className="terminal-map-edit-processes" aria-label={t.panes.grid}>
      <div className="terminal-map-settings-head terminal-map-grid-head">
        <h3 className="terminal-map-settings-title">{t.panes.grid}</h3>
        {!anyProcess &&
          loaded &&
          (nothingToAdd ? (
            <p className="iqc-inspection-action-note terminal-map-add-done" data-tone="info">
              <Icon name="info" size={16} aria-hidden />
              {t.grid.nothingToAdd}
            </p>
          ) : (
            <div className="terminal-map-add-field">
              <Button
                variant="outlined"
                size="sm"
                leadingIcon={<Icon name="add" size={18} aria-hidden />}
                disabled={disabled || processes.isLoading || processes.isError}
                onClick={() => {
                  setPickerOpen(true);
                }}
              >
                {t.grid.add}
              </Button>
              {note !== undefined && <p className="field-note">{note}</p>}
            </div>
          ))}
      </div>

      <div className="terminal-map-any-process-block">
        <Checkbox
          className="terminal-map-any-process"
          checked={anyProcess}
          disabled={disabled}
          onChange={(event) => {
            onAnyProcessChange(event.currentTarget.checked);
          }}
        >
          {t.grid.anyProcess}
        </Checkbox>
        <p className="iqc-inspection-action-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {anyProcess ? t.grid.anyProcessNote : t.grid.allFunctionsNote}
        </p>
        {processRequired && (
          <p className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={16} aria-hidden />
            {t.grid.processRequired}
          </p>
        )}
      </div>

      {anyProcess ? null : load.error !== null ? (
        <LoadErrorBanner error={load.error} onRetry={load.onRetry} />
      ) : load.isPending ? (
        <Skeleton variant="rect" height="8rem" />
      ) : (
        <>
          {processes.isError ? (
            <LoadErrorBanner error={processes.error} onRetry={processes.refetch} />
          ) : null}
          {/* 공정이 없어도 표 머리는 두고 표 안에 빈 상태 — ⭐ 0건이 정상인 단말이 있다. */}
          <div className="terminal-map-grid-table">
            <ProcessGrid
              rows={grid}
              rowErrors={rowErrors}
              disabled={disabled}
              labelOf={(row) => processLabelOf(processes.entries, row)}
              onRemove={(processId) => {
                onGridChange(removeProcess(grid, processId));
              }}
              empty={
                <EmptyState
                  size="sm"
                  className="terminal-map-grid-empty"
                  icon={
                    <span className="inspection-standard-empty-icon">
                      <Icon name="checklist" size={20} />
                    </span>
                  }
                  title={t.grid.emptyTitle}
                />
              }
            />
          </div>
        </>
      )}

      {pickerOpen && (
        <ProcessPickerDialog
          entries={addableProcesses}
          onClose={() => {
            setPickerOpen(false);
          }}
          onConfirm={(entries) => {
            setPickerOpen(false);
            onGridChange(addProcesses(grid, entries));
          }}
        />
      )}
    </section>
  );
};
