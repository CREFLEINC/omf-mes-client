import { Button, Checkbox, Dialog, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { inPlant } from '../../patterns/master-data-plant';
import {
  addProcesses,
  removeProcess,
  setBundle,
  splitRowErrors,
  toggleFlag,
  toReplaceBody,
  type GridDraft,
} from './grid-draft';
import { LoadErrorBanner } from './load-error-banner';
import {
  lookupNote,
  type LookupResult,
  type ProcessLookupResult,
  type TerminalCodeNames,
} from './lookups';
import { ProcessGrid } from './process-grid';
import {
  useProcessesReplace,
  useTerminalCreate,
  useTerminalProcesses,
  useTokenIssue,
} from './queries';
import { ProcessPickerDialog } from './process-picker-dialog';
import {
  equipmentNeedsProcess,
  hasTerminalErrors,
  processRequired,
  toCreateBody,
  validateTerminal,
  warehouseErrorOf,
  type TerminalDraft,
  type TerminalErrors,
} from './terminal-draft';
import { TerminalForm } from './terminal-form';
import { TokenPanel } from './token-dialog';
import type { TokenView } from './types';

const t = messages.terminalProcessMap;

const POP_TYPE = 'POP';

type Step = 'info' | 'processes' | 'connect';

const INFO_FIELDS = ['terminalCode', 'plantId', 'terminalTypeCode', 'equipmentId'];

export interface TerminalCreateWizardProps {
  open: boolean;
  draft: TerminalDraft;
  errors: TerminalErrors;
  codeIsAuto: boolean;
  plants: LookupResult;
  plantFixed: boolean;
  processes: ProcessLookupResult;
  codeNames: TerminalCodeNames;
  takesMany: boolean;
  onChange: (patch: Partial<TerminalDraft>) => void;
  validate: () => boolean;
  onClose: (createdId: number | null, finished: boolean) => void;
}

export const TerminalCreateWizard = ({
  open,
  draft,
  errors,
  codeIsAuto,
  plants,
  plantFixed,
  processes,
  codeNames,
  takesMany,
  onChange,
  validate,
  onClose,
}: TerminalCreateWizardProps) => {
  const isPop = draft.terminalTypeCode === POP_TYPE;
  const skipsProcesses = draft.terminalTypeCode !== '' && !isPop;
  const infoFilled = !hasTerminalErrors(validateTerminal(draft, true));
  const steps: Step[] = ['info', 'processes', 'connect'];

  const [step, setStep] = useState<Step>('info');
  const [grid, setGrid] = useState<GridDraft>([]);
  const [anyProcess, setAnyProcess] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [created, setCreated] = useState<{ id: number; code: string } | null>(null);
  const [issued, setIssued] = useState<TokenView | null>(null);
  const [awaitingLock, setAwaitingLock] = useState(false);
  const rowsToSave = useRef<GridDraft>([]);
  const processesSaved = useRef(false);
  const sentProcessIds = useRef<number[]>([]);

  const createdId = created?.id ?? null;
  const mustPickProcess = createdId === null && processRequired(draft, anyProcess, grid.length);

  const token = useTokenIssue(createdId, (view) => {
    setIssued(view);
    setStep('connect');
  });

  const replace = useProcessesReplace(createdId, () => {
    processesSaved.current = true;
    token.write({});
  });

  const create = useTerminalCreate(draft, (view) => {
    setCreated({ id: view.terminalId, code: view.terminalCode });
    setAwaitingLock(true);
  });

  const lockRows = useTerminalProcesses(rowsToSave.current.length > 0 ? createdId : null);

  useEffect(() => {
    if (!awaitingLock || createdId === null) return;

    if (rowsToSave.current.length === 0) {
      setAwaitingLock(false);
      token.write({});
      return;
    }

    if (!lockRows.isSuccess) return;

    setAwaitingLock(false);
    sentProcessIds.current = rowsToSave.current.map((row) => row.processId);
    replace.write(toReplaceBody(rowsToSave.current));
  }, [awaitingLock, createdId, lockRows.isSuccess, replace, token]);

  const infoFieldError =
    INFO_FIELDS.some((field) => create.fieldErrors[field] !== undefined) ||
    warehouseErrorOf(create.fieldErrors) !== undefined;
  useEffect(() => {
    if (infoFieldError) setStep('info');
  }, [infoFieldError]);

  const isBusy =
    create.isSaving || replace.isSaving || token.isSaving || (awaitingLock && !lockRows.isError);

  const register = (rows: GridDraft): void => {
    if (createdId === null) {
      rowsToSave.current = rows;
      processesSaved.current = false;
      create.write({
        ...toCreateBody(draft, takesMany),
        ...(isPop && anyProcess ? { isAnyProcess: true } : {}),
      });
      return;
    }

    if (rowsToSave.current.length > 0 && !processesSaved.current) {
      if (lockRows.isError) void lockRows.refetch();
      setAwaitingLock(true);
      return;
    }

    token.write({});
  };

  const goNext = (): void => {
    if (!validate()) return;
    if (skipsProcesses) register([]);
    else setStep('processes');
  };

  const close = (): void => {
    if (isBusy) return;
    onClose(createdId, step === 'connect');
  };

  const serverRowErrors = splitRowErrors(replace.error, sentProcessIds.current);
  const rowErrors = new Map(serverRowErrors.rows);

  const addableProcesses = processes.entries.filter(
    (entry) =>
      inPlant(draft.plant === '' ? null : Number(draft.plant))(entry) &&
      !grid.some((row) => String(row.processId) === entry.value),
  );

  const unfinished =
    createdId !== null &&
    !isBusy &&
    (replace.error !== null || token.error !== null || lockRows.isError);

  const banners = (
    <>
      {unfinished && (
        <p className="iqc-inspection-action-note terminal-map-wizard-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.wizard.unfinished}
        </p>
      )}
      <SaveErrorBanner error={create.error} />
      <SaveErrorBanner error={serverRowErrors.rest} />
      <SaveErrorBanner error={token.error} />
      {lockRows.isError ? (
        <LoadErrorBanner
          error={lockRows.error}
          onRetry={() => {
            void lockRows.refetch();
          }}
        />
      ) : null}
    </>
  );

  const stepTitle: Record<Step, string> = {
    info: t.wizard.stepInfo,
    processes: t.wizard.stepProcesses,
    connect: t.wizard.stepConnect,
  };
  const currentIndex = steps.indexOf(step);

  const registerLabel = createdId === null ? t.wizard.register : t.wizard.retry;

  const footer =
    step === 'info' ? (
      <>
        <Button variant="outlined" disabled={isBusy} onClick={close}>
          {t.terminal.cancel}
        </Button>
        {skipsProcesses ? (
          <Button loading={isBusy} disabled={isBusy || !infoFilled} onClick={goNext}>
            {registerLabel}
          </Button>
        ) : (
          <Button
            trailingIcon={<Icon name="arrow_forward" size={18} aria-hidden />}
            disabled={!infoFilled}
            onClick={goNext}
          >
            {t.wizard.next}
          </Button>
        )}
      </>
    ) : step === 'processes' ? (
      <>
        <Button
          variant="outlined"
          className="terminal-map-wizard-back"
          leadingIcon={<Icon name="arrow_back" size={18} aria-hidden />}
          disabled={isBusy || createdId !== null}
          onClick={() => {
            setStep('info');
          }}
        >
          {t.wizard.back}
        </Button>
        {isBusy && <p className="field-note form-actions-secondary">{t.wizard.saving}</p>}
        {createdId === null && !anyProcess && !equipmentNeedsProcess(draft) && (
          <Button
            variant="text"
            disabled={isBusy}
            onClick={() => {
              setGrid([]);
              register([]);
            }}
          >
            {t.wizard.skip}
          </Button>
        )}
        <Button
          loading={isBusy}
          disabled={isBusy || mustPickProcess}
          onClick={() => {
            register(anyProcess ? [] : grid);
          }}
        >
          {registerLabel}
        </Button>
      </>
    ) : (
      <Button onClick={close}>{t.wizard.done}</Button>
    );

  return (
    <Dialog
      open={open}
      size="lg"
      title={t.terminal.create}
      className="dialog-icon-add terminal-map-form-dialog terminal-map-wizard"
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={close}
      footer={footer}
    >
      <ol className="terminal-map-steps" aria-label={t.wizard.stepsLabel}>
        {steps.map((item, index) => {
          const skipped = item === 'processes' && skipsProcesses;
          return (
            <li
              key={item}
              data-state={
                skipped
                  ? 'skip'
                  : index < currentIndex
                    ? 'done'
                    : index === currentIndex
                      ? 'current'
                      : 'todo'
              }
              aria-current={index === currentIndex ? 'step' : undefined}
            >
              <span className="terminal-map-step-number" aria-hidden="true">
                {index < currentIndex && !skipped ? <Icon name="check" size={14} /> : index + 1}
              </span>
              {stepTitle[item]}
              {skipped && <span className="terminal-map-step-skip">{t.wizard.popOnly}</span>}
            </li>
          );
        })}
      </ol>

      {step === 'info' && (
        <>
          {banners}
          <TerminalForm
            draft={draft}
            errors={errors}
            isNew
            codeIsAuto={codeIsAuto}
            saveError={null}
            fieldErrors={create.fieldErrors}
            plants={plants}
            plantFixed={plantFixed}
            codeNames={codeNames}
            takesMany={takesMany}
            onChange={onChange}
            processRequired={mustPickProcess}
          />
        </>
      )}

      {step === 'processes' && (
        <>
          {banners}
          <div className="terminal-map-settings-head terminal-map-grid-head">
            <h3 className="terminal-map-settings-title">
              {anyProcess ? draft.terminalCode : t.wizard.summary(draft.terminalCode, grid.length)}
              {equipmentNeedsProcess(draft) && !anyProcess && (
                <span className="required-mark" aria-hidden="true">
                  {' '}
                  *
                </span>
              )}
            </h3>
            {!anyProcess && (
              <div className="terminal-map-add-field">
                <Button
                  variant="outlined"
                  leadingIcon={<Icon name="add" size={18} aria-hidden />}
                  disabled={
                    isBusy || createdId !== null || processes.isLoading || processes.isError
                  }
                  onClick={() => {
                    setPickerOpen(true);
                  }}
                >
                  {t.grid.add}
                </Button>
                {lookupNote(processes, t.grid.processLookupFailed) !== undefined && (
                  <p className="field-note">{lookupNote(processes, t.grid.processLookupFailed)}</p>
                )}
              </div>
            )}
          </div>
          <div className="terminal-map-any-process-block">
            <Checkbox
              className="terminal-map-any-process"
              checked={anyProcess}
              disabled={isBusy || createdId !== null}
              onChange={(event) => {
                setAnyProcess(event.currentTarget.checked);
              }}
            >
              {t.grid.anyProcess}
            </Checkbox>
            <p className="iqc-inspection-action-note" data-tone="info">
              <Icon name="info" size={16} aria-hidden />
              {anyProcess ? t.grid.anyProcessNote : t.grid.allFunctionsNote}
            </p>
          </div>
          {!anyProcess && (
            <div className="terminal-map-grid-table">
              <ProcessGrid
                rows={grid}
                rowErrors={rowErrors}
                disabled={isBusy || createdId !== null}
                onRemove={(processId) => {
                  setGrid(removeProcess(grid, processId));
                }}
                onBundleChange={(processId, bundle) => {
                  setGrid(setBundle(grid, processId, bundle));
                }}
                onFlagToggle={(processId, key) => {
                  setGrid(toggleFlag(grid, processId, key));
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
          )}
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
            setGrid(addProcesses(grid, entries));
          }}
        />
      )}

      {step === 'connect' && issued !== null && created !== null && (
        <>
          <p className="terminal-map-wizard-done" role="status">
            <Icon name="check_circle" size={20} aria-hidden />
            {t.wizard.registered(created.code)}
          </p>
          <TokenPanel token={issued} terminalCode={created.code} />
        </>
      )}
    </Dialog>
  );
};
