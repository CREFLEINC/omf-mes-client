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
import type { FlowGateVerdict } from './flow-gating';
import { useDocumentIssue } from './flow-mutations';
import { useLabelPrintRunner, type PrintTarget } from './flow-print';
import { useReissueReasons } from './flow-queries';
import { buildLotIssue } from './flow-state';
import { lotTargetsOf, type LotLabelSource } from './lot-label-targets';
import { formatQty, GOOD_QTY_MAX_LENGTH } from './quantity-draft';
import { useProcessDefectCodes, useTargetLots } from './queries';
import {
  areDefectsChanged,
  buildCorrectBody,
  changedLots,
  isLotNeeded,
  newestFirst,
  type LotRule,
  createCorrectionDraft,
  OTHER_CORRECT_REASON,
  RESULT_CORRECTION_REISSUE_REASON,
  type CorrectionDraft,
  type CorrectionDraftErrors,
  type ProductionResult,
} from './result-correction-model';
import {
  RESULT_PAGE_SIZE,
  useCorrectReasons,
  useFreshLotDetails,
  useResultCorrect,
  useWorkOrderResults,
} from './result-correction-queries';

const t = messages.productionResult.flow.correction;

/** 정정 뒤 라벨을 다시 낼 때 쓰는 이 화면의 값 — 본 화면의 LOT 라벨과 같은 프린터·품목·단위를 쓴다. */
export interface ReprintContext {
  gate: FlowGateVerdict;
  currentLotId: number | null;
  itemCode: string | undefined;
  uomCodeOf: (uomId: number | undefined) => string | null;
  /** 발행 기록에 남길 프린터. 없으면 출력할 수 없다. */
  printerName: string | null;
  /** 셸에게 «이 프린터로» 보낼 이름 — 셸이 고른 프린터를 받을 때만. */
  shellPrinterName: string | null;
}

export interface ResultCorrectionActionProps {
  workOrderId: number;
  workOrderNo: string;
  workerNo: string | null;
  /** 실적 입력 기능 — 서버도 같은 공정 매핑으로 정정을 거른다. */
  gate: FlowGateVerdict;
  isOnline: boolean;
  pendingCount: number;
  uomLabel: string;
  /** 단위가 소수를 받는가 — 숫자판의 「.」. */
  decimal: boolean;
  /** W/O 공정 — 불량 유형은 이 공정에 매핑된 것만 고른다(서버도 같은 기준으로 대조한다). */
  processId: number | null;
  reprint: ReprintContext;
  /** 정정이 적용된 뒤 — 본 화면이 들고 있는 이 LOT 의 입력 실적·라벨 수량을 정정본으로 바꾼다. */
  onCorrected?: (corrected: ProductionResult) => void;
}

/** 왜 지금 정정 창을 열 수 없는가. 없으면 null. */
export const correctionBlockedReason = (
  props: Pick<ResultCorrectionActionProps, 'gate' | 'isOnline' | 'pendingCount' | 'workerNo'>,
): string | null => {
  if (props.gate === 'unidentified') return t.blocked.unidentified;
  if (props.gate === 'denied') return t.blocked.denied(messages.terminalProcessMap.menuPath);
  if (props.gate === 'checking') return t.blocked.checking;
  if (props.gate === 'unavailable') return t.blocked.unavailable;
  if (!props.isOnline) return t.blocked.offline;
  /* 보내지 못한 실적은 목록에 없어 정정할 실적을 잘못 고를 수 있다. */
  if (props.pendingCount > 0) return t.blocked.pending(props.pendingCount);
  if (props.workerNo === null || props.workerNo.trim() === '')
    return messages.popChrome.workerMissing;

  return null;
};

/**
 * 쓰기 거절의 까닭. 권한 없음과 연결 끊김은 할 일이 달라 따로 말하고, 그 밖에는 서버 문구를 그대로 쓴다 —
 * 마감·이력 LOT 안내는 서버 문구가 정본이다. 칸 아래에 선 칸 오류는 여기 오지 않는다(`useMasterWrite` 가 떼어 둔다).
 */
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
}

const PickStep = ({ workOrderId, title, uomLabel, initialId, onCancel, onPick }: PickProps) => {
  const results = useWorkOrderResults(workOrderId, true);
  const [selectedId, setSelectedId] = useState<number | null>(initialId);
  const rows = newestFirst(results.data?.items ?? []);
  const selected = rows.find((row) => row.productionResultId === selectedId) ?? null;

  return (
    <PuDialog
      title={title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{t.cancel}</PuButton>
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
                  const isOn = row.productionResultId === selectedId;
                  const choose = () => setSelectedId(row.productionResultId);
                  return (
                    <tr
                      key={row.productionResultId}
                      className={isOn ? 'is-pick is-selected' : 'is-pick'}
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
                        {(row.correctsProductionResultId ?? null) !== null && (
                          <>
                            {' '}
                            <PuChip tone="info">{t.correctedChip}</PuChip>
                          </>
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
  /** 본 화면의 지금 LOT — 양품을 받을 LOT 을 고를 때 먼저 고른다. */
  currentLotId: number | null;
  onBack: () => void;
  onCancel: () => void;
  onDone: (corrected: ProductionResult) => void;
}

/** 숫자판·글자판이 넣는 칸 — 양품, 불량 줄(키), 내용. */
type ActiveField = { kind: 'good' } | { kind: 'defect'; key: string } | { kind: 'note' };

const sanitizeQty = (value: string): string =>
  value.replace(/[^\d.]/gu, '').slice(0, GOOD_QTY_MAX_LENGTH);

/** 쓰기 훅을 실적마다 새로 세운다(부르는 쪽 `key`) — 다른 실적의 정정이 앞 시도의 멱등 키를 물려받지 않는다. */
const EditStep = ({
  title,
  result,
  workerNo,
  uomLabel,
  decimal,
  processId,
  workOrderId,
  currentLotId,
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
  const defectOptions = defectMajors.flatMap((major) =>
    major.minors.map((code) => ({
      value: String(code.defectCodeId),
      label: `${major.name} › ${masterName(code, code.defectName)}`,
    })),
  );
  const [draft, setDraft] = useState<CorrectionDraft>(() => createCorrectionDraft(result));
  const [errors, setErrors] = useState<CorrectionDraftErrors>({});
  const [active, setActive] = useState<ActiveField>({ kind: 'good' });
  const nextRowKey = useRef(0);
  const write = useResultCorrect({
    productionResultId: result.productionResultId,
    workerNo,
    onSuccess: onDone,
  });
  /*
   * LOT 이 필요한지는 정정 체인 전체를 보는 서버가 정본이다. 서버가 요구하면(REQUIRED) LOT 칸을 두고 그 문구를 칸
   * 아래에, 거절하면(INVALID — 조상에 배분이 있는 옛 정정본) 칸을 접고 다음 정정은 lotId 없이 보낸다(문구는 위 띠).
   */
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
  /* 폐번 슬롯은 서버가 거절한다. 대기 슬롯은 고르면 서버가 활성으로 올린다. */
  const lotOptions = (lots.data ?? [])
    .filter((lot) => lot.lifecycleStatusCode !== 'VOIDED')
    .map((lot) => ({ value: String(lot.lotId), label: lot.lotNo }));
  const lotId =
    draft.lotId ??
    (lotOptions.some((option) => option.value === String(currentLotId)) ? currentLotId : null);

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
    const built = buildCorrectBody(result, { ...draft, lotId }, lotRule);
    setErrors(built.errors);
    if (built.body !== null) write.write(built.body);
  };

  return (
    <PuDialog
      title={title}
      wide
      onClose={() => {
        if (!write.isSaving) onCancel();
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
          <PuButton disabled={write.isSaving} onClick={onBack}>
            {t.back}
          </PuButton>
          <PuButton
            variant="primary"
            disabled={write.isSaving || draft.reasonCode === null || needsNote}
            aria-busy={write.isSaving || undefined}
            onClick={submit}
          >
            {t.submit}
          </PuButton>
        </>
      }
    >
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
                setDraft((current) => ({ ...current, lotId: Number(value) }));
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
        {/* 공정이 없거나 연결된 코드가 없으면 전체 목록(사용자 결정 2026-12-09) — 실적 입력과 같은 안내. */}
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
                  <PopSelect
                    aria-label={t.defects.type}
                    value={row.defectCodeId === null ? null : String(row.defectCodeId)}
                    placeholder={t.defects.choose}
                    options={defectOptions}
                    invalid={row.defectCodeId === null || check?.duplicate === true}
                    disabled={write.isSaving}
                    onClick={() => setActive({ kind: 'defect', key: row.key })}
                    onChange={(value) => {
                      if (value !== null) updateDefect(row.key, { defectCodeId: Number(value) });
                    }}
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

interface ReprintProps {
  original: ProductionResult;
  corrected: ProductionResult;
  /** 정정이 성공한 시각 — 이 뒤에 읽은 LOT 누계만 쓴다. */
  correctedAt: number;
  workOrderNo: string;
  workerNo: string;
  uomLabel: string;
  ctx: ReprintContext;
}

/**
 * 정정한 수량으로 LOT 라벨을 다시 낸다 — 새 발행 기록(재발행 사유 포함)을 만들고 본 화면과 같은 TSPL 로 찍는다.
 * 라벨 수량은 서버가 정정 체인의 현재 배분으로 센 LOT 양품 누계다.
 */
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
  /*
   * 수량이 바뀐 LOT 을 먼저 보인다. 바뀐 LOT 이 없으면(사유·불량만 정정) 이 실적이 배분한 LOT 이고, 배분이
   * 없는 실적(불량만)이면 라벨을 다시 낼 LOT 이 없다.
   */
  const changed = changedLots(original, corrected);
  const candidates = changed.length > 0 ? changed : (corrected.lotAllocations ?? []);
  /*
   * 누계가 0 이 된 LOT 은 찍지 않는다 — 수량 0 라벨을 붙여 둘 까닭이 없어 떼어 버리게 한다. 누계를 아직 모르는 LOT 은
   * 목록에 둔다(고르면 라벨 수량이 보인다).
   */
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
  /* 정정 뒤에 읽은 LOT 만 찍는다 — 아직이면 인쇄 단추가 잠기고 「확인하는 중」, 실패면 다시 시도. */
  const lot = lotId === null ? null : (fresh.byId.get(lotId) ?? null);
  const source: LotLabelSource | null =
    lot === null
      ? null
      : {
          lotNo: lot.lotNo,
          itemCode: ctx.itemCode,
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
  | { kind: 'done'; original: ProductionResult; result: ProductionResult; correctedAt: number };

/**
 * P-02-04 의 마감 전 실적 수량 정정 — 실적을 고르고, 수량·사유(필수)·내용을 넣어 정정한 뒤 그 자리에서 LOT 라벨을
 * 다시 낸다. 마감된 작업지시는 부르는 쪽이 이 단추를 두지 않는다 — 그 사이 마감됐으면 서버 문구가 말한다.
 */
export const ResultCorrectionAction = (props: ResultCorrectionActionProps) => {
  const { workOrderId, workOrderNo, uomLabel } = props;
  const reasonId = useId();
  const [step, setStep] = useState<Step | null>(null);
  const reason = correctionBlockedReason(props);
  const title = t.title(workOrderNo);
  const close = () => setStep(null);

  return (
    <>
      {/* 작업 줄 버튼 — 잠기면 흐리게만 두고 까닭은 읽어 주는 설명에 잇는다(작업 줄에 글을 두지 않는다). */}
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
          onBack={() => setStep({ kind: 'pick', selectedId: step.result.productionResultId })}
          onCancel={close}
          onDone={(corrected) => {
            props.onCorrected?.(corrected);
            setStep({
              kind: 'done',
              original: step.result,
              result: corrected,
              correctedAt: Date.now(),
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
            <b>{t.done}</b>{' '}
            {t.doneDetail(
              withUnit(step.result.goodQty, uomLabel),
              withUnit(step.result.defectQty, uomLabel),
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
