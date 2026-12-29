import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { masterName } from '../../patterns/master-name';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { PopSelect } from '../../patterns/pop-select';
import {
  applyKeypadKey,
  PuButton,
  PuChip,
  PuDialog,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  PuRemoveButton,
  PuTextKeyboard,
  PuUnit,
  type PuKey,
} from '../../patterns/pop-uniform';
import { serverReasonOf } from '../../patterns/server-reason';
import {
  checkDefectRows,
  defectLabelOf,
  groupDefectCodes,
  type DefectRowDraft,
} from './defect-draft';
import { DefectTypeSelect } from './defect-type-select';
import type { FlowGateVerdict } from './flow-gating';
import { useDocumentIssue } from './flow-mutations';
import { useLabelPrintRunner, type PrintTarget } from './flow-print';
import { useReissueReasons } from './flow-queries';
import { buildLotIssue } from './flow-state';
import { lotTargetsOf, type LotLabelSource } from './lot-label-targets';
import { formatQty, GOOD_QTY_MAX_LENGTH } from './quantity-draft';
import { useProcessDefectCodes, useTargetLots } from './queries';
import {
  isOverOrder,
  OverOrderConfirm,
  useResultOverCheck,
  MaterialShortageNotice,
  materialShortageOf,
  WipShortageNotice,
  wipShortageOf,
  type ResultCheck,
  type MaterialShortage,
  type WipShortage,
} from './over-check';
import {
  areDefectsChanged,
  buildCancelBody,
  buildCorrectBody,
  changedLots,
  correctedQuantities,
  isCancelledResult,
  isLotNeeded,
  NEW_LOT,
  newestFirst,
  type LotRule,
  createCorrectionDraft,
  OTHER_CORRECT_REASON,
  RESULT_CORRECTION_REISSUE_REASON,
  type CorrectionDraft,
  type CorrectionDraftErrors,
  type ProductionResult,
  type ProductionResultCorrect,
} from './result-correction-model';
import {
  useCorrectReasons,
  useFreshLotDetails,
  useResultCancel,
  useResultCorrect,
  useWorkOrderResults,
} from './result-correction-queries';
import { RESULT_PAGE_SIZE } from './result-page-size';

const t = messages.productionResult.flow.correction;

export interface ReprintContext {
  gate: FlowGateVerdict;
  currentLotId: number | null;
  itemCode: string | undefined;
  itemName: string | null;
  uomCodeOf: (uomId: number | undefined) => string | null;
  printerName: string | null;
  shellPrinterName: string | null;
}

export interface ResultCorrectionActionProps {
  workOrderId: number;
  workOrderNo: string;
  workerNo: string | null;
  gate: FlowGateVerdict;
  isOnline: boolean;
  pendingCount: number;
  uomLabel: string;
  decimal: boolean;
  processId: number | null;
  canMakeLot?: boolean;
  reprint: ReprintContext;
  onCorrected?: (corrected: ProductionResult) => void;
}

export const correctionBlockedReason = (
  props: Pick<ResultCorrectionActionProps, 'gate' | 'isOnline' | 'pendingCount' | 'workerNo'>,
): string | null => {
  if (props.gate === 'unidentified') return t.blocked.unidentified;
  if (props.gate === 'denied') return t.blocked.denied(messages.terminalProcessMap.menuPath);
  if (props.gate === 'checking') return t.blocked.checking;
  if (props.gate === 'unavailable') return t.blocked.unavailable;
  if (!props.isOnline) return t.blocked.offline;
  if (props.pendingCount > 0) return t.blocked.pending(props.pendingCount);
  if (props.workerNo === null || props.workerNo.trim() === '')
    return messages.popChrome.workerMissing;

  return null;
};

const writeErrorText = (error: ApiError): string => {
  if (isForbidden(error)) return messages.httpError.forbidden;
  if (error.kind === 'network') return messages.httpError.offline;
  return serverReasonOf(error) ?? messages.httpError.description;
};

const withUnit = (qty: number, uomLabel: string): string => `${formatQty(qty)} ${uomLabel}`.trim();

const atText = (value: string): string => formatPlantDateTime(value) ?? value;

interface PickProps {
  workOrderId: number;
  title: string;
  uomLabel: string;
  initialId: number | null;
  onCancel: () => void;
  onPick: (result: ProductionResult) => void;
  onCancelResult: (result: ProductionResult) => void;
}

const PickStep = ({
  workOrderId,
  title,
  uomLabel,
  initialId,
  onCancel,
  onPick,
  onCancelResult,
}: PickProps) => {
  const results = useWorkOrderResults(workOrderId, true);
  const [selectedId, setSelectedId] = useState<number | null>(initialId);
  const rows = newestFirst(results.data?.items ?? []);
  const selected =
    rows.find((row) => row.productionResultId === selectedId && !isCancelledResult(row)) ?? null;

  return (
    <PuDialog
      title={title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{t.close}</PuButton>
          <PuButton
            disabled={selected === null}
            onClick={() => {
              if (selected !== null) onCancelResult(selected);
            }}
          >
            {t.cancelResult.button}
          </PuButton>
          <PuButton
            variant="primary"
            disabled={selected === null}
            onClick={() => {
              if (selected !== null) onPick(selected);
            }}
          >
            {t.next}
          </PuButton>
        </>
      }
    >
      <PuNote>{t.lead}</PuNote>
      {results.isPending ? (
        <p role="status" className="pu-dialog-text">
          {t.loading}
        </p>
      ) : results.isError ? (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={() => void results.refetch()}>
              {messages.common.retry}
            </PuButton>
          }
        >
          {t.loadFailed}
        </PuNote>
      ) : rows.length === 0 ? (
        <p className="pu-dialog-text">{t.empty}</p>
      ) : (
        <>
          <p className="pu-dialog-text">{t.pickHint}</p>
          {results.data?.truncated === true && (
            <PuNote tone="warn">{t.truncated(RESULT_PAGE_SIZE)}</PuNote>
          )}
          <div className="pu-table-wrap pr-corr-results">
            <table className="pu-table" aria-label={t.pickLabel}>
              <thead>
                <tr>
                  <th scope="col" className="fit">
                    {t.columns.sequence}
                  </th>
                  <th scope="col">{t.columns.occurredAt}</th>
                  <th scope="col" className="num">
                    {t.columns.goodQty}
                  </th>
                  <th scope="col" className="num">
                    {t.columns.defectQty}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isCancelled = isCancelledResult(row);
                  const isOn = !isCancelled && row.productionResultId === selectedId;
                  const choose = () => {
                    if (!isCancelled) setSelectedId(row.productionResultId);
                  };
                  return (
                    <tr
                      key={row.productionResultId}
                      className={isCancelled ? undefined : isOn ? 'is-pick is-selected' : 'is-pick'}
                      aria-selected={isOn}
                      onClick={choose}
                    >
                      <td className="fit mid">
                        <button
                          type="button"
                          role="radio"
                          className="pr-corr-pick"
                          aria-checked={isOn}
                          aria-label={t.pick(row.resultSequence)}
                          disabled={isCancelled}
                          onClick={(event) => {
                            event.stopPropagation();
                            choose();
                          }}
                        >
                          {row.resultSequence}
                        </button>
                      </td>
                      <td>
                        {atText(row.occurredAt)}
                        {isCancelled ? (
                          <>
                            {' '}
                            <PuChip>{t.cancelledChip}</PuChip>
                          </>
                        ) : (
                          (row.correctsProductionResultId ?? null) !== null && (
                            <>
                              {' '}
                              <PuChip tone="info">{t.correctedChip}</PuChip>
                            </>
                          )
                        )}
                      </td>
                      <td className="num">{withUnit(row.goodQty, uomLabel)}</td>
                      <td className="num">{withUnit(row.defectQty, uomLabel)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </PuDialog>
  );
};

interface EditProps {
  title: string;
  result: ProductionResult;
  workerNo: string;
  uomLabel: string;
  decimal: boolean;
  processId: number | null;
  workOrderId: number;
  currentLotId: number | null;
  canMakeLot: boolean;
  onBack: () => void;
  onCancel: () => void;
  onDone: (corrected: ProductionResult) => void;
}

type ActiveField = { kind: 'good' } | { kind: 'defect'; key: string } | { kind: 'note' };

const sanitizeQty = (value: string): string =>
  value.replace(/[^\d.]/gu, '').slice(0, GOOD_QTY_MAX_LENGTH);

const EditStep = ({
  title,
  result,
  workerNo,
  uomLabel,
  decimal,
  processId,
  workOrderId,
  currentLotId,
  canMakeLot,
  onBack,
  onCancel,
  onDone,
}: EditProps) => {
  const goodId = useId();
  const lotTitleId = useId();
  const noteId = useId();
  const reasonTitleId = useId();
  const defectTitleId = useId();
  const reasons = useCorrectReasons(true);
  const defectCodes = useProcessDefectCodes(processId);
  const defectMajors = useMemo(
    () => groupDefectCodes(defectCodes.data?.items ?? []),
    [defectCodes.data],
  );
  const defectFallback = defectCodes.data?.fallback ?? null;
  const [draft, setDraft] = useState<CorrectionDraft>(() => createCorrectionDraft(result));
  const [errors, setErrors] = useState<CorrectionDraftErrors>({});
  const [active, setActive] = useState<ActiveField>({ kind: 'good' });
  const nextRowKey = useRef(0);
  const write = useResultCorrect({
    productionResultId: result.productionResultId,
    workerNo,
    onSuccess: onDone,
  });
  const checkOverOrder = useResultOverCheck();
  const [isCheckingOver, setIsCheckingOver] = useState(false);
  const [overOrder, setOverOrder] = useState<{
    check: ResultCheck;
    body: ProductionResultCorrect;
  } | null>(null);
  const [wipShortage, setWipShortage] = useState<WipShortage | null>(null);
  const [materialShortage, setMaterialShortage] = useState<MaterialShortage | null>(null);
  const isBusy = write.isSaving || isCheckingOver;
  const [lotRule, setLotRule] = useState<LotRule>('auto');
  const serverErrors =
    write.error?.kind === 'validation' || write.error?.kind === 'stateLocked'
      ? write.error.errors
      : [];
  const lotItem = serverErrors.find((item) => item.field === 'lotId');
  const lotCode = lotItem?.code;
  useEffect(() => {
    if (lotCode === 'REQUIRED') setLotRule('asked');
    else if (lotCode === 'INVALID') setLotRule('refused');
  }, [lotCode]);
  const lotRequiredMessage = lotCode === 'REQUIRED' ? lotItem?.message : undefined;
  const bannerError: ApiError | null =
    write.error === null || lotRequiredMessage === undefined
      ? write.error
      : serverErrors.length === 1
        ? null
        : ({
            ...write.error,
            errors: serverErrors.filter((item) => item !== lotItem),
          } as ApiError);
  const needsLot = isLotNeeded(result, draft.goodQty, lotRule);
  const lots = useTargetLots(needsLot ? workOrderId : null);
  const madeLots = (lots.data ?? [])
    .filter((lot) => lot.lifecycleStatusCode !== 'VOIDED')
    .map((lot) => ({ value: String(lot.lotId), label: lot.lotNo }));
  const lotOptions = canMakeLot ? [...madeLots, { value: NEW_LOT, label: t.newLot }] : madeLots;
  const lotId =
    draft.lotId ??
    (canMakeLot && lots.data !== undefined && madeLots.length === 0
      ? NEW_LOT
      : madeLots.some((option) => option.value === String(currentLotId))
        ? currentLotId
        : null);

  const clearError = (field: keyof CorrectionDraftErrors): void => {
    setErrors((current) => ({ ...current, [field]: undefined }));
    write.clearFieldError(field);
  };
  const setGood = (value: string): void => {
    setDraft((current) => ({ ...current, goodQty: value }));
    clearError('goodQty');
  };
  const setNote = (value: string): void => {
    setDraft((current) => ({ ...current, note: value }));
    clearError('note');
  };
  const updateDefect = (key: string, patch: Partial<DefectRowDraft>): void => {
    setDraft((current) => ({
      ...current,
      defects: current.defects.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    }));
    clearError('defects');
  };
  const addDefect = (): void => {
    const key = `added-${String(nextRowKey.current)}`;
    nextRowKey.current += 1;
    setDraft((current) => ({
      ...current,
      defects: [...current.defects, { key, defectCodeId: null, qty: '' }],
    }));
    setActive({ kind: 'defect', key });
    clearError('defects');
  };
  const removeDefect = (key: string): void => {
    setDraft((current) => ({
      ...current,
      defects: current.defects.filter((row) => row.key !== key),
    }));
    if (active.kind === 'defect' && active.key === key) setActive({ kind: 'good' });
    clearError('defects');
  };
  const activeDefect =
    active.kind === 'defect' ? (draft.defects.find((row) => row.key === active.key) ?? null) : null;
  const padValue = active.kind === 'good' ? draft.goodQty : (activeDefect?.qty ?? null);
  const setPadValue = (value: string): void => {
    if (active.kind === 'good') setGood(value);
    else if (activeDefect !== null) updateDefect(activeDefect.key, { qty: value });
  };
  const pressKey = (key: PuKey): void => {
    if (padValue === null) return;
    const next = applyKeypadKey(padValue, key, { decimal });
    if (next.length <= GOOD_QTY_MAX_LENGTH) setPadValue(next);
  };
  const rowName = (row: DefectRowDraft): string => t.defects.row(draft.defects.indexOf(row) + 1);
  const padLabel =
    active.kind === 'good'
      ? t.fields.goodQty
      : activeDefect === null
        ? null
        : (defectLabelOf(defectMajors, activeDefect.defectCodeId) ?? rowName(activeDefect));
  const localError = (field: keyof CorrectionDraftErrors): string | undefined => {
    const code = errors[field];
    return code === undefined ? write.fieldErrors[field] : t.errors[code];
  };
  const defectChecks = checkDefectRows(draft.defects);
  const defectsChanged = areDefectsChanged(result, draft.defects);
  const hasUntyped = draft.defects.some((row) => row.defectCodeId === null);
  const needsNote = draft.reasonCode === OTHER_CORRECT_REASON && draft.note.trim() === '';
  const reasonList = reasons.data ?? [];
  const submit = (): void => {
    if (isBusy) return;
    const built = buildCorrectBody(result, { ...draft, lotId }, lotRule);
    setErrors(built.errors);
    const body = built.body;
    if (body === null) return;
    const corrected = correctedQuantities(result, body);
    if (corrected.goodQty <= result.goodQty && corrected.defectQty <= result.defectQty) {
      write.write(body);
      return;
    }

    setIsCheckingOver(true);
    void checkOverOrder({
      workOrderId,
      goodQty: corrected.goodQty,
      defectQty: corrected.defectQty,
      productionResultId: result.productionResultId,
    }).then((check) => {
      setIsCheckingOver(false);
      const shortage = wipShortageOf(check);
      const material = materialShortageOf(check);
      if (shortage !== null) setWipShortage(shortage);
      else if (material !== null) setMaterialShortage(material);
      else if (corrected.goodQty > result.goodQty && isOverOrder(check))
        setOverOrder({ check, body });
      else write.write(body);
    });
  };

  return (
    <PuDialog
      title={title}
      wide
      onClose={() => {
        if (!isBusy) onCancel();
      }}
      keyboard={
        active.kind === 'note' ? (
          <div className="pu-stack" role="group" aria-label={t.fields.note}>
            <div className="pu-keypad-head">
              <span className="pu-keypad-target">
                <b>{t.fields.note}</b>
              </span>
            </div>
            <PuTextKeyboard value={draft.note} onChange={setNote} />
          </div>
        ) : (
          <PuKeypad
            targetLabel={padLabel}
            decimal={decimal}
            disabled={write.isSaving}
            onKey={pressKey}
            onClearAll={() => setPadValue('')}
          />
        )
      }
      footer={
        <>
          <PuButton disabled={isBusy} onClick={onBack}>
            {t.back}
          </PuButton>
          <PuButton
            variant="primary"
            disabled={isBusy || draft.reasonCode === null || needsNote}
            aria-busy={isBusy || undefined}
            onClick={submit}
          >
            {t.submit}
          </PuButton>
        </>
      }
    >
      {wipShortage !== null && (
        <WipShortageNotice
          shortage={wipShortage}
          uomLabel={uomLabel}
          onClose={() => setWipShortage(null)}
        />
      )}
      {materialShortage !== null && (
        <MaterialShortageNotice
          items={materialShortage.items}
          byInput={materialShortage.byInput}
          onClose={() => setMaterialShortage(null)}
        />
      )}
      {overOrder !== null && (
        <OverOrderConfirm
          check={overOrder.check}
          uomLabel={uomLabel}
          onCancel={() => setOverOrder(null)}
          onSave={() => {
            write.write(overOrder.body);
            setOverOrder(null);
          }}
        />
      )}
      <p className="pu-dialog-text">
        {t.selected(result.resultSequence, atText(result.occurredAt))}
      </p>
      {bannerError !== null && (
        <PuNote tone="bad">
          <b>{t.failTitle}</b> {writeErrorText(bannerError)}
        </PuNote>
      )}
      <PuField label={t.fields.goodQty} required htmlFor={goodId}>
        <div className="pu-row">
          <PuInput
            id={goodId}
            aria-label={t.fields.goodQty}
            numeric
            value={draft.goodQty}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            target={active.kind === 'good'}
            need={draft.goodQty.trim() === ''}
            disabled={write.isSaving}
            onFocus={() => setActive({ kind: 'good' })}
            onChange={(event) => setGood(sanitizeQty(event.target.value))}
          />
          <PuUnit>{uomLabel}</PuUnit>
          <span className="pu-help">{t.before(withUnit(result.goodQty, uomLabel))}</span>
        </div>
        {localError('goodQty') !== undefined && (
          <p className="field-error">{localError('goodQty')}</p>
        )}
      </PuField>
      {needsLot && (
        <PuField label={t.fields.lot} required labelId={lotTitleId}>
          <p className="pu-help">{t.lotHint}</p>
          {lots.isPending ? (
            <p role="status" className="pu-dialog-text">
              {t.lotsLoading}
            </p>
          ) : lots.isError ? (
            <PuNote tone="bad">{t.lotsFailed}</PuNote>
          ) : lotOptions.length === 0 ? (
            <p className="pu-dialog-text">{t.lotsEmpty}</p>
          ) : (
            <PopSelect
              aria-labelledby={lotTitleId}
              placeholder={t.lotPlaceholder}
              options={lotOptions}
              value={lotId === null ? null : String(lotId)}
              disabled={write.isSaving}
              onChange={(value) => {
                setDraft((current) => ({
                  ...current,
                  lotId: value === NEW_LOT ? NEW_LOT : Number(value),
                }));
                clearError('lotId');
                write.reset();
              }}
            />
          )}
          {(localError('lotId') ?? lotRequiredMessage) !== undefined && (
            <p className="field-error">{localError('lotId') ?? lotRequiredMessage}</p>
          )}
        </PuField>
      )}
      <section className="pu-stack pr-corr-defects" aria-labelledby={defectTitleId}>
        <div className="pr-sub">
          <h4 id={defectTitleId}>{t.fields.defects}</h4>
          <span className="pu-help">{t.before(withUnit(result.defectQty, uomLabel))}</span>
          <PuButton size="sm" disabled={write.isSaving} onClick={addDefect}>
            {t.defects.add}
          </PuButton>
        </div>
        {defectCodes.isError && <PuNote tone="bad">{t.defects.loadFailed}</PuNote>}
        {defectFallback !== null && (
          <PuNote tone="warn">
            {defectFallback === 'noProcess'
              ? messages.productionResult.flow.defects.noProcess
              : messages.productionResult.flow.defects.unlinked}
          </PuNote>
        )}
        {draft.defects.length === 0 ? (
          <p className="pu-dialog-text">{t.defects.empty}</p>
        ) : (
          <ul className="pr-drows">
            {draft.defects.map((row) => {
              const check = defectChecks.get(row.key);
              return (
                <li key={row.key} className="pr-drow" aria-label={rowName(row)}>
                  <DefectTypeSelect
                    label={t.defects.type}
                    majors={defectMajors}
                    value={row.defectCodeId}
                    placeholder={t.defects.choose}
                    invalid={row.defectCodeId === null || check?.duplicate === true}
                    disabled={write.isSaving}
                    onOpen={() => setActive({ kind: 'defect', key: row.key })}
                    onChange={(defectCodeId) => updateDefect(row.key, { defectCodeId })}
                  />
                  <div className="pu-row">
                    <PuInput
                      aria-label={t.defects.qty}
                      numeric
                      value={row.qty}
                      inputMode="decimal"
                      autoComplete="off"
                      disabled={write.isSaving}
                      target={active.kind === 'defect' && active.key === row.key}
                      need={check !== undefined && (check.qtyMissing || check.qtyInvalid)}
                      onFocus={() => setActive({ kind: 'defect', key: row.key })}
                      onChange={(event) =>
                        updateDefect(row.key, { qty: sanitizeQty(event.target.value) })
                      }
                    />
                    <PuUnit>{uomLabel}</PuUnit>
                  </div>
                  <PuRemoveButton
                    label={t.defects.remove(rowName(row))}
                    disabled={write.isSaving}
                    onClick={() => removeDefect(row.key)}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {defectsChanged && hasUntyped && <PuNote tone="warn">{t.defects.untyped}</PuNote>}
        {localError('defects') !== undefined && (
          <p className="field-error">{localError('defects')}</p>
        )}
      </section>
      <PuField label={t.fields.reason} required labelId={reasonTitleId}>
        {reasons.isPending ? (
          <p role="status" className="pu-dialog-text">
            {t.reasonsLoading}
          </p>
        ) : reasons.isError ? (
          <PuNote tone="bad">{t.reasonsFailed}</PuNote>
        ) : reasonList.length === 0 ? (
          <p className="pu-dialog-text">{t.reasonsEmpty}</p>
        ) : (
          <PopSelect
            aria-labelledby={reasonTitleId}
            placeholder={t.reasonPlaceholder}
            options={reasonList.map((item) => ({
              value: item.code,
              label: masterName(item, item.codeName),
            }))}
            value={draft.reasonCode}
            onChange={(value) => {
              setDraft((current) => ({ ...current, reasonCode: value }));
              clearError('reasonCode');
            }}
          />
        )}
        {localError('reasonCode') !== undefined && (
          <p className="field-error">{localError('reasonCode')}</p>
        )}
      </PuField>
      <PuField
        label={t.fields.note}
        required={draft.reasonCode === OTHER_CORRECT_REASON}
        htmlFor={noteId}
      >
        <PuInput
          id={noteId}
          value={draft.note}
          autoComplete="off"
          placeholder={t.notePlaceholder}
          target={active.kind === 'note'}
          need={needsNote}
          disabled={write.isSaving}
          onFocus={() => setActive({ kind: 'note' })}
          onChange={(event) => setNote(event.target.value)}
        />
        {localError('note') !== undefined ? (
          <p className="field-error">{localError('note')}</p>
        ) : (
          needsNote && <p className="field-note">{t.noteRequiredHint}</p>
        )}
      </PuField>
    </PuDialog>
  );
};

interface CancelProps {
  title: string;
  result: ProductionResult;
  workerNo: string;
  uomLabel: string;
  onBack: () => void;
  onCancel: () => void;
  onDone: (cancelled: ProductionResult) => void;
}

const CancelStep = ({
  title,
  result,
  workerNo,
  uomLabel,
  onBack,
  onCancel,
  onDone,
}: CancelProps) => {
  const noteId = useId();
  const reasonTitleId = useId();
  const reasons = useCorrectReasons(true);
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const write = useResultCancel({
    productionResultId: result.productionResultId,
    workerNo,
    onSuccess: onDone,
  });
  const body = buildCancelBody(reasonCode, note);
  const needsNote = reasonCode === OTHER_CORRECT_REASON && note.trim() === '';
  const reasonList = reasons.data ?? [];

  return (
    <PuDialog
      title={title}
      wide
      onClose={() => {
        if (!write.isSaving) onCancel();
      }}
      keyboard={
        reasonCode === OTHER_CORRECT_REASON ? (
          <div className="pu-stack" role="group" aria-label={t.fields.note}>
            <div className="pu-keypad-head">
              <span className="pu-keypad-target">
                <b>{t.fields.note}</b>
              </span>
            </div>
            <PuTextKeyboard
              value={note}
              onChange={(value) => {
                setNote(value);
                write.clearFieldError('note');
              }}
            />
          </div>
        ) : undefined
      }
      footer={
        <>
          <PuButton disabled={write.isSaving} onClick={onBack}>
            {t.back}
          </PuButton>
          <PuButton
            variant="danger"
            disabled={write.isSaving || body === null}
            aria-busy={write.isSaving || undefined}
            onClick={() => {
              if (body !== null) write.write(body);
            }}
          >
            {t.cancelResult.submit}
          </PuButton>
        </>
      }
    >
      <p className="pu-dialog-text">
        {t.selected(result.resultSequence, atText(result.occurredAt))}
        {', '}
        {t.columns.goodQty} {withUnit(result.goodQty, uomLabel)}
        {', '}
        {t.columns.defectQty} {withUnit(result.defectQty, uomLabel)}
      </p>
      <PuNote tone="warn">{t.cancelResult.lead}</PuNote>
      {write.error !== null && (
        <PuNote tone="bad">
          <b>{t.cancelResult.failTitle}</b> {writeErrorText(write.error)}
        </PuNote>
      )}
      <PuField label={t.cancelResult.reason} required labelId={reasonTitleId}>
        {reasons.isPending ? (
          <p role="status" className="pu-dialog-text">
            {t.reasonsLoading}
          </p>
        ) : reasons.isError ? (
          <PuNote tone="bad">{t.reasonsFailed}</PuNote>
        ) : reasonList.length === 0 ? (
          <p className="pu-dialog-text">{t.reasonsEmpty}</p>
        ) : (
          <PopSelect
            aria-labelledby={reasonTitleId}
            placeholder={t.reasonPlaceholder}
            options={reasonList.map((item) => ({
              value: item.code,
              label: masterName(item, item.codeName),
            }))}
            value={reasonCode}
            disabled={write.isSaving}
            onChange={(value) => {
              setReasonCode(value);
              write.clearFieldError('reasonCode');
            }}
          />
        )}
      </PuField>
      <PuField
        label={t.fields.note}
        required={reasonCode === OTHER_CORRECT_REASON}
        htmlFor={noteId}
      >
        <PuInput
          id={noteId}
          value={note}
          autoComplete="off"
          placeholder={t.cancelResult.notePlaceholder}
          target={reasonCode === OTHER_CORRECT_REASON}
          need={needsNote}
          disabled={write.isSaving}
          onChange={(event) => {
            setNote(event.target.value);
            write.clearFieldError('note');
          }}
        />
        {needsNote && <p className="field-note">{t.cancelResult.noteRequiredHint}</p>}
      </PuField>
    </PuDialog>
  );
};

interface ReprintProps {
  original: ProductionResult;
  corrected: ProductionResult;
  correctedAt: number;
  workOrderNo: string;
  workerNo: string;
  uomLabel: string;
  ctx: ReprintContext;
}

const LabelReprint = ({
  original,
  corrected,
  correctedAt,
  workOrderNo,
  workerNo,
  uomLabel,
  ctx,
}: ReprintProps) => {
  const lotTitleId = useId();
  const reasonTitleId = useId();
  const reasons = useReissueReasons(true);
  const changed = changedLots(original, corrected);
  const candidates = changed.length > 0 ? changed : (corrected.lotAllocations ?? []);
  const fresh = useFreshLotDetails(
    candidates.map((allocation) => allocation.lotId),
    correctedAt,
  );
  const totalOf = (lotId: number): number | undefined => fresh.byId.get(lotId)?.progress?.goodQty;
  const zeroed = candidates.filter((allocation) => totalOf(allocation.lotId) === 0);
  const lotList = candidates.filter((allocation) => totalOf(allocation.lotId) !== 0);
  const [pickedLotId, setPickedLotId] = useState<number | null>(null);
  const [pickedReason, setPickedReason] = useState<string | null>(null);
  const [targets, setTargets] = useState<PrintTarget[]>([]);
  const lotId =
    pickedLotId ??
    (lotList.some((lot) => lot.lotId === ctx.currentLotId)
      ? ctx.currentLotId
      : lotList.length === 1
        ? (lotList[0]?.lotId ?? null)
        : null);
  const reasonList = reasons.data ?? [];
  const reasonCode =
    pickedReason ??
    (reasonList.some((item) => item.code === RESULT_CORRECTION_REISSUE_REASON)
      ? RESULT_CORRECTION_REISSUE_REASON
      : null);
  const print = useLabelPrintRunner(workerNo, ctx.shellPrinterName);
  const lot = lotId === null ? null : (fresh.byId.get(lotId) ?? null);
  const source: LotLabelSource | null =
    lot === null
      ? null
      : {
          lotNo: lot.lotNo,
          itemCode: ctx.itemCode,
          itemName: ctx.itemName,
          producedAt: lot.manufacturedAt,
          qty: lot.progress?.goodQty ?? null,
          uomCode: ctx.uomCodeOf(lot.uomId),
          wip:
            lot.lotTypeCode === 'WIP'
              ? { operationSeq: lot.producedOperation?.operationSeq ?? null }
              : null,
        };
  const issue = useDocumentIssue({
    workerNo,
    onSuccess: (result) => {
      if (source === null) return;
      const next = lotTargetsOf(result.items, source);
      setTargets(next);
      void print.run(next);
    },
  });
  const phase = print.state.phase;
  const isBusy = issue.isSaving || phase === 'sending';
  const blocked =
    ctx.gate !== 'allowed'
      ? t.reprint.gate
      : ctx.printerName === null
        ? t.reprint.printerNone
        : !print.isShellAvailable
          ? t.reprint.shellUnavailable
          : null;
  const canPrint = blocked === null && source !== null && reasonCode !== null && !isBusy;

  return (
    <section className="pu-stack" aria-label={t.reprint.title}>
      <h4 className="pr-sub">{t.reprint.title}</h4>
      <p className="pu-dialog-text">{t.reprint.lead}</p>
      <PuField label={t.reprint.lot} required labelId={lotTitleId}>
        {zeroed.length > 0 && (
          <PuNote tone="warn">
            {t.reprint.zeroed(zeroed.map((allocation) => allocation.lotNo).join(', '))}
          </PuNote>
        )}
        {lotList.length === 0 ? (
          <p className="pu-dialog-text">{t.reprint.lotsEmpty}</p>
        ) : (
          <PopSelect
            aria-labelledby={lotTitleId}
            placeholder={t.reprint.lotPlaceholder}
            options={lotList.map((item) => ({ value: String(item.lotId), label: item.lotNo }))}
            value={lotId === null ? null : String(lotId)}
            onChange={(value) => {
              setPickedLotId(Number(value));
              print.reset();
            }}
          />
        )}
        {source !== null && source.qty !== null && (
          <p className="pu-help">{t.reprint.qty(withUnit(source.qty, uomLabel))}</p>
        )}
        {fresh.failed ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={fresh.retry}>
                {messages.common.retry}
              </PuButton>
            }
          >
            {t.reprint.qtyFailed}
          </PuNote>
        ) : (
          fresh.checking && (
            <p role="status" className="pu-dialog-text">
              {t.reprint.qtyChecking}
            </p>
          )
        )}
      </PuField>
      <PuField label={t.reprint.reason} required labelId={reasonTitleId}>
        {reasons.isError ? (
          <PuNote tone="bad">{t.reprint.reasonsFailed}</PuNote>
        ) : (
          <PopSelect
            aria-labelledby={reasonTitleId}
            placeholder={t.reprint.reasonPlaceholder}
            options={reasonList.map((item) => ({
              value: item.code,
              label: masterName(item, item.codeName),
            }))}
            value={reasonCode}
            onChange={setPickedReason}
          />
        )}
      </PuField>
      {blocked !== null && <PuNote tone="warn">{blocked}</PuNote>}
      {issue.error !== null && <PuNote tone="bad">{writeErrorText(issue.error)}</PuNote>}
      {phase === 'sending' && (
        <p role="status" className="pu-dialog-text">
          {t.reprint.sending}
        </p>
      )}
      {phase === 'succeeded' && <PuNote tone="ok">{t.reprint.printed}</PuNote>}
      {(phase === 'renditionFailed' || phase === 'printFailed') && (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={() => void print.run(targets)}>
              {t.reprint.retry}
            </PuButton>
          }
        >
          {t.reprint.failed(print.state.reason ?? '')}
        </PuNote>
      )}
      {phase === 'reportFailed' && (
        <PuNote
          tone="warn"
          action={
            <PuButton size="sm" onClick={() => void print.retryReport()}>
              {t.reprint.retryReport}
            </PuButton>
          }
        >
          {t.reprint.reportFailed}
        </PuNote>
      )}
      {phase === 'shellUnavailable' && <PuNote tone="bad">{t.reprint.shellUnavailable}</PuNote>}
      <div className="pu-row">
        <PuButton
          variant="primary"
          disabled={!canPrint}
          aria-busy={isBusy || undefined}
          onClick={() => {
            if (!canPrint || lotId === null || reasonCode === null) return;
            print.reset();
            issue.write({
              ...buildLotIssue(lotId, ctx.printerName),
              reissueReasonCode: reasonCode,
            });
          }}
        >
          {t.reprint.button}
        </PuButton>
      </div>
    </section>
  );
};

type Step =
  | { kind: 'pick'; selectedId: number | null }
  | { kind: 'edit'; result: ProductionResult }
  | { kind: 'cancel'; result: ProductionResult }
  | {
      kind: 'done';
      original: ProductionResult;
      result: ProductionResult;
      correctedAt: number;
      cancelled: boolean;
    };

export const ResultCorrectionAction = (props: ResultCorrectionActionProps) => {
  const { workOrderId, workOrderNo, uomLabel } = props;
  const reasonId = useId();
  const [step, setStep] = useState<Step | null>(null);
  const reason = correctionBlockedReason(props);
  const title = t.title(workOrderNo);
  const close = () => setStep(null);

  return (
    <>
      <PuButton
        disabled={reason !== null}
        aria-describedby={reason === null ? undefined : reasonId}
        title={reason ?? undefined}
        onClick={() => setStep({ kind: 'pick', selectedId: null })}
      >
        {t.button}
      </PuButton>
      {reason !== null && (
        <span id={reasonId} className="visually-hidden">
          {reason}
        </span>
      )}

      {step?.kind === 'pick' && (
        <PickStep
          workOrderId={workOrderId}
          title={title}
          uomLabel={uomLabel}
          initialId={step.selectedId}
          onCancel={close}
          onPick={(result) => setStep({ kind: 'edit', result })}
          onCancelResult={(result) => setStep({ kind: 'cancel', result })}
        />
      )}
      {step?.kind === 'cancel' && props.workerNo !== null && (
        <CancelStep
          key={step.result.productionResultId}
          title={title}
          result={step.result}
          workerNo={props.workerNo}
          uomLabel={uomLabel}
          onBack={() => setStep({ kind: 'pick', selectedId: step.result.productionResultId })}
          onCancel={close}
          onDone={(cancelled) => {
            props.onCorrected?.(cancelled);
            setStep({
              kind: 'done',
              original: step.result,
              result: cancelled,
              correctedAt: Date.now(),
              cancelled: true,
            });
          }}
        />
      )}
      {step?.kind === 'edit' && props.workerNo !== null && (
        <EditStep
          key={step.result.productionResultId}
          title={title}
          result={step.result}
          workerNo={props.workerNo}
          uomLabel={uomLabel}
          decimal={props.decimal}
          processId={props.processId}
          workOrderId={workOrderId}
          currentLotId={props.reprint.currentLotId}
          canMakeLot={props.canMakeLot === true}
          onBack={() => setStep({ kind: 'pick', selectedId: step.result.productionResultId })}
          onCancel={close}
          onDone={(corrected) => {
            props.onCorrected?.(corrected);
            setStep({
              kind: 'done',
              original: step.result,
              result: corrected,
              correctedAt: Date.now(),
              cancelled: false,
            });
          }}
        />
      )}
      {step?.kind === 'done' && props.workerNo !== null && (
        <PuDialog
          title={title}
          wide
          onClose={close}
          footer={<PuButton onClick={close}>{t.close}</PuButton>}
        >
          <PuNote tone="ok">
            {step.cancelled ? (
              <b>{t.cancelResult.done}</b>
            ) : (
              <>
                <b>{t.done}</b>{' '}
                {t.doneDetail(
                  withUnit(step.result.goodQty, uomLabel),
                  withUnit(step.result.defectQty, uomLabel),
                )}
              </>
            )}
          </PuNote>
          <LabelReprint
            original={step.original}
            corrected={step.result}
            correctedAt={step.correctedAt}
            workOrderNo={workOrderNo}
            workerNo={props.workerNo}
            uomLabel={uomLabel}
            ctx={props.reprint}
          />
        </PuDialog>
      )}
    </>
  );
};
