import { Button, Checkbox, EmptyState, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { inPlant } from '../../patterns/master-data-plant';
import { addProcesses, removeProcess, setBundle, toggleFlag, type GridDraft } from './grid-draft';
import { LoadErrorBanner } from './load-error-banner';
import { lookupNote, processLabelOf, type ProcessLookupResult } from './lookups';
import { ProcessGrid } from './process-grid';
import { ProcessPickerDialog } from './process-picker-dialog';

const t = messages.terminalProcessMap;

export interface ProcessSectionProps {
  anyProcess: boolean;
  onAnyProcessChange: (next: boolean) => void;
  grid: GridDraft;
  onGridChange: (next: GridDraft) => void;
  processes: ProcessLookupResult;
  rowErrors: ReadonlyMap<number, string>;
  disabled: boolean;
  plantId: number | null;
  required?: boolean;
  load: { isPending: boolean; error: unknown; onRetry: () => void };
}

export const ProcessSection = ({
  anyProcess,
  onAnyProcessChange,
  grid,
  onGridChange,
  processes,
  rowErrors,
  disabled,
  plantId,
  required = false,
  load,
}: ProcessSectionProps) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const addableProcesses = processes.entries.filter(
    (entry) =>
      inPlant(plantId)(entry) && !grid.some((row) => String(row.processId) === entry.value),
  );
  const loaded = !load.isPending && load.error === null;
  const nothingToAdd = addableProcesses.length === 0 && !processes.isLoading && !processes.isError;
  const note = lookupNote(processes, t.grid.processLookupFailed);

  return (
    <section className="terminal-map-edit-processes" aria-label={t.panes.grid}>
      <div className="terminal-map-settings-head terminal-map-grid-head">
        <h3 className="terminal-map-settings-title">
          {t.panes.grid}
          {required && (
            <span className="required-mark" aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </h3>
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
          <div className="terminal-map-grid-table">
            <ProcessGrid
              rows={grid}
              rowErrors={rowErrors}
              disabled={disabled}
              labelOf={(row) => processLabelOf(processes.entries, row)}
              onRemove={(processId) => {
                onGridChange(removeProcess(grid, processId));
              }}
              onBundleChange={(processId, bundle) => {
                onGridChange(setBundle(grid, processId, bundle));
              }}
              onFlagToggle={(processId, key) => {
                onGridChange(toggleFlag(grid, processId, key));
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
