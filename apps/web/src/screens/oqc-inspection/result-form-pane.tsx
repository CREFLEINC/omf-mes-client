import { Button, Icon, Tabs, TextArea, useToast } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';

import { InspectionQtyLine, type InspectionQtyStatus } from '../../patterns/inspection-qty-line';
import { Select } from '../../patterns/select';
import { CONFIRMED_STATUS } from './inspection-status';
import { SaveErrorBanner } from '../../patterns/master';

import { isKnownCode, labelOfCode, type CodeOption } from './code-options';
import { ConfirmDialog } from './confirm-dialog';
import { FieldLabel } from './field-label';
import { JudgmentChange } from './judgment-change';
import {
  canConfirm,
  formatMicro,
  hasQuantityError,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from './quantity-draft';
import { toTransitionPreview } from './transition-preview';
import { JudgmentGuide } from './transition-warning';
import type { InspectionResultRound } from './types';
import { withUom } from './uom-lookup';

const t = messages.oqcInspection.result;

export interface ResultFormPaneProps {
  round: InspectionResultRound | null;
  inspectionRequestNo: string;
  inspectedQty: number;
  uomCode?: string | null;
  hasLot?: boolean;
  draft: QuantityDraft;
  onChange: (draft: QuantityDraft) => void;

  judgmentOptions: CodeOption[];
  judgment: string;
  onJudgmentChange: (code: string) => void;

  acceptanceNumber: number | null;
  expectedJudgmentLabel: string | null;
  needsChangeReason: boolean;
  changeReason: string;
  onChangeReasonChange: (reason: string) => void;
  rejectionReason?: string;
  onRejectionReasonChange?: (reason: string) => void;

  onSave: (inspectedAt: string) => void;
  isSaving: boolean;
  isJustSaved: boolean;
  fieldErrors: Record<string, string>;
  saveError: ApiError | null;
  onReload: () => void;

  isReinspecting: boolean;
  onStartReinspection: () => void;
  onCancelReinspection: () => void;
  reinspectBlockedReason?: string | null;

  serialSection?: ReactNode;
  serialBlockedReason?: string | null;
  isInputLocked?: boolean;
  isQuantityLocked?: boolean;
  judgmentExtra?: ReactNode;
  judgmentRecord?: ReactNode;
  editsDraft?: boolean;
  itemSection?: ReactNode;
  onSaveDraft?: () => void;
  draftBlockedReason?: string | null;
  itemsBlockedReason?: string | null;
  unjudgedItemCount?: number;
  hasInputError?: boolean;
  autoResultLabel?: string | null;
  justSavedDraft?: boolean;
}

const FIELD_OF: Record<keyof QuantityDraft, string> = {
  accepted: 'acceptedQty',
  rejected: 'rejectedQty',
  held: 'heldQty',
};

export const ResultFormPane = ({
  round,
  inspectionRequestNo,
  inspectedQty,
  uomCode = null,
  hasLot = true,
  draft,
  onChange,
  judgmentOptions,
  judgment,
  onJudgmentChange,
  acceptanceNumber,
  expectedJudgmentLabel,
  needsChangeReason,
  changeReason,
  onChangeReasonChange,
  rejectionReason = '',
  onRejectionReasonChange,
  onSave,
  isSaving,
  isJustSaved,
  fieldErrors,
  saveError,
  onReload,
  isReinspecting,
  onStartReinspection,
  onCancelReinspection,
  reinspectBlockedReason = null,
  serialSection,
  serialBlockedReason = null,
  isInputLocked = false,
  isQuantityLocked = false,
  judgmentExtra,
  judgmentRecord,
  editsDraft = false,
  itemSection,
  onSaveDraft,
  draftBlockedReason = null,
  itemsBlockedReason = null,
  unjudgedItemCount = 0,
  hasInputError = false,
  autoResultLabel,
  justSavedDraft = false,
}: ResultFormPaneProps) => {
  const judgmentId = useId();
  const lockNoteId = useId();
  const blockedNoteId = useId();
  const isConfirmed = round?.statusCode === CONFIRMED_STATUS;
  const isLocked = round !== null && !(editsDraft && !isConfirmed);
  const errors = validateQuantities(draft);
  const totals = toTotals(draft, inspectedQty);
  const preview = toTransitionPreview(draft, judgment, inspectedQty);
  const [showErrors, setShowErrors] = useState(false);

  const [openedAt, setOpenedAt] = useState<string | null>(null);

  const toast = useToast();
  useEffect(() => {
    if (!isJustSaved) return;
    setOpenedAt(null);
    toast.show({ variant: 'success', description: justSavedDraft ? t.draftSaved : t.saved });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 저장이 막 끝났을 때 한 번만 알린다.
  }, [isJustSaved]);

  const saveBlockedReason: string | null = isLocked
    ? isConfirmed
      ? t.blockedByConfirmed
      : t.blockedByDraftElsewhere
    : !canConfirm(totals)
      ? t.blockedByTotals
      : judgmentOptions.length === 0
        ? t.blockedByJudgmentOptions
        : itemsBlockedReason !== null
          ? itemsBlockedReason
          : judgment === ''
            ? t.blockedByJudgment
            : needsChangeReason && changeReason.trim() === ''
              ? t.judgmentChange.required
              : serialBlockedReason;

  const isStateBlock =
    saveBlockedReason === t.blockedByConfirmed ||
    saveBlockedReason === t.blockedByDraftElsewhere ||
    saveBlockedReason === t.blockedByJudgmentOptions;

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setShowErrors(true);

    if (hasQuantityError(errors) || hasInputError || saveBlockedReason !== null) return;

    setOpenedAt(new Date().toISOString());
  };

  const saveDraft = (): void => {
    setShowErrors(true);
    if (onSaveDraft === undefined || hasQuantityError(errors) || hasInputError) return;
    onSaveDraft();
  };

  const serverErrorOf = (key: keyof QuantityDraft): string | undefined =>
    fieldErrors[FIELD_OF[key]];

  const inspectedText = withUom(String(inspectedQty), uomCode);
  const qtyStatus: InspectionQtyStatus =
    totals.kind !== 'counted'
      ? { kind: 'uncountable' }
      : {
          kind: totals.remaining < 0n ? 'over' : 'short',
          total: inspectedText,
          amount: withUom(
            formatMicro(totals.remaining < 0n ? -totals.remaining : totals.remaining),
            uomCode,
          ),
          isZero: totals.remaining === 0n,
        };
  const banner = <SaveErrorBanner error={saveError} onReload={onReload} />;

  const judgmentFieldOf = (fieldId: string, showHint = true): ReactNode => (
    <div
      className="field-cell oqc-inspection-judgment-field"
      data-judgment={judgment === '' ? undefined : judgment}
    >
      <FieldLabel
        htmlFor={fieldId}
        label={t.judgment}
        required
        hint={
          showHint && acceptanceNumber !== null && !isLocked
            ? `${t.judgmentChange.basis(acceptanceNumber)}${
                expectedJudgmentLabel === null
                  ? ''
                  : ` · ${t.judgmentChange.expected(expectedJudgmentLabel)}` // ui-check-ignore: C-13 종전 표기(#126) — 단계로 옮기며 들여쓰기만 바뀌었다
              }`
            : undefined
        }
      />
      <Select
        id={fieldId}
        aria-required
        options={judgmentOptions}
        value={judgment}
        placeholder={t.judgmentPlaceholder}
        disabled={isLocked || isSaving || judgmentOptions.length === 0}
        onChange={onJudgmentChange}
      />
      {judgmentOptions.length === 0 && <p className="field-note">{t.judgmentUnavailable}</p>}
      {!isKnownCode(judgmentOptions, judgment) && (
        <p className="field-note">{t.judgmentUnknown(judgment)}</p>
      )}
    </div>
  );

  const quantityLine = (
    <div className="iqc-inspection-qty-body">
      <InspectionQtyLine
        uomCode={uomCode}
        disabled={isLocked || isSaving || isInputLocked || isQuantityLocked}
        status={qtyStatus}
        describedBy={isLocked && !isConfirmed ? lockNoteId : undefined}
        fields={(
          [
            ['accepted', t.fields.accepted],
            ['rejected', t.fields.rejected],
            ['held', t.fields.held],
          ] as const
        ).map(([key, label]) => ({
          key,
          kind: key,
          label,
          value: draft[key],
          onChange: (raw: string) => onChange({ ...draft, [key]: raw }),
          error: serverErrorOf(key) ?? (showErrors && errors[key] ? t.quantityInvalid : undefined),
        }))}
      >
        {isReinspecting ? (
          <p className="field-note">{t.reinspectRound}</p>
        ) : round !== null ? (
          <p className="field-note">{t.round(round.inspectionRound)}</p>
        ) : null}
        {isReinspecting && <p className="field-note">{t.reinspectNote}</p>}
        {isLocked && !isConfirmed && (
          <p className="field-note" id={lockNoteId}>
            {t.draftElsewhere}
          </p>
        )}
      </InspectionQtyLine>
    </div>
  );

  const judgmentFields = (
    <>
      {isLocked ? judgmentRecord : judgmentExtra}
      {(acceptanceNumber !== null || needsChangeReason) && !isLocked && (
        <JudgmentChange
          needsReason={needsChangeReason}
          reason={changeReason}
          onReasonChange={onChangeReasonChange}
          disabled={isSaving || isInputLocked}
        />
      )}

      {!isLocked && judgment === 'REJECTED' && onRejectionReasonChange !== undefined && (
        <TextArea
          label={t.rejectionReason}
          placeholder={t.rejectionReasonPlaceholder}
          rows={2}
          fullWidth
          value={rejectionReason}
          onChange={(event) => onRejectionReasonChange(event.target.value)}
          disabled={isSaving}
        />
      )}

      {!isLocked && <JudgmentGuide preview={preview} hasLot={hasLot} />}
    </>
  );

  return (
    <form aria-label={t.heading} onSubmit={submit}>
      <div className="oqc-inspection-work">
        <div
          className="pqc-web-boxes"
          key={`${inspectionRequestNo}:${String(round?.inspectionResultId ?? 'new')}:${String(isReinspecting)}`}
        >
          <section className="pqc-web-box" aria-label={t.quantityBox}>
            <h3>{t.quantityBox}</h3>
            {!isLocked && serialSection !== undefined ? (
              <div className="oqc-inspection-entry-tabs">
                <Tabs
                  aria-label={t.quantityBox}
                  items={[
                    { value: 'quantity', label: t.entryTabs.lot, content: quantityLine },
                    { value: 'serials', label: t.entryTabs.serial, content: serialSection },
                  ]}
                />
              </div>
            ) : (
              quantityLine
            )}
          </section>
          {itemSection}
          <section className="pqc-web-box" aria-label={t.judgmentBox}>
            <h3>{t.judgmentBox}</h3>
            <div className="pqc-web-judgment-row">
              <p className="pqc-web-auto-result">
                <span className="parts-iqc-muted">{t.autoResult}</span>
                <span>
                  {isLocked
                    ? '-'
                    : ((autoResultLabel === undefined ? expectedJudgmentLabel : autoResultLabel) ??
                      t.autoResultHint)}
                </span>
              </p>
              <div className="pqc-web-judgment-pick">{judgmentFieldOf(judgmentId)}</div>
            </div>
            {judgmentFields}
          </section>
        </div>
      </div>

      {openedAt === null && banner}

      <div className="oqc-inspection-action-area">
        <div className="oqc-inspection-action-row">
          <div className="oqc-inspection-action-notes">
            {!isLocked && showErrors && (hasQuantityError(errors) || hasInputError) && (
              <p className="field-note">{t.saveBlockedByInvalid}</p>
            )}
            {saveBlockedReason !== null && isStateBlock && (
              <p id={blockedNoteId} className="oqc-inspection-action-note" data-tone="info">
                <Icon name="info" size={18} aria-hidden />
                {isConfirmed ? (reinspectBlockedReason ?? saveBlockedReason) : saveBlockedReason}
              </p>
            )}
            {saveBlockedReason !== null && !isStateBlock && (
              <span id={blockedNoteId} className="visually-hidden">
                {saveBlockedReason}
              </span>
            )}
            {!isLocked && saveBlockedReason === null && (
              <p className="oqc-inspection-action-note" data-tone="warning">
                <Icon name="warning" size={18} aria-hidden />
                {unjudgedItemCount > 0 ? t.saveNoteWithUnjudged(unjudgedItemCount) : t.saveNote}
              </p>
            )}
          </div>

          <div className="oqc-inspection-action-buttons">
            {isLocked ? (
              <Button
                type="button"
                variant="outlined"
                size="md"
                disabled={reinspectBlockedReason !== null}
                aria-describedby={reinspectBlockedReason === null ? undefined : blockedNoteId}
                onClick={onStartReinspection}
              >
                {t.reinspect}
              </Button>
            ) : (
              <>
                {isReinspecting && (
                  <Button
                    type="button"
                    variant="text"
                    size="md"
                    disabled={isSaving}
                    onClick={onCancelReinspection}
                  >
                    {t.reinspectCancel}
                  </Button>
                )}
                {onSaveDraft !== undefined && (
                  <Button
                    type="button"
                    variant="outlined"
                    size="md"
                    disabled={draftBlockedReason !== null || isSaving || isInputLocked}
                    title={draftBlockedReason ?? undefined}
                    onClick={saveDraft}
                  >
                    {t.draftSave}
                  </Button>
                )}
                <Button
                  type="submit"
                  variant="filled"
                  size="md"
                  disabled={saveBlockedReason !== null || isSaving}
                  aria-describedby={saveBlockedReason === null ? undefined : blockedNoteId}
                >
                  {isSaving ? t.saving : t.save}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {openedAt !== null && (
        <ConfirmDialog
          inspectionRequestNo={inspectionRequestNo}
          judgmentCode={judgment}
          judgmentLabel={labelOfCode(judgmentOptions, judgment)}
          preview={preview}
          hasLot={hasLot}
          banner={banner}
          isSaving={isSaving}
          onClose={() => {
            setOpenedAt(null);
          }}
          onConfirm={() => {
            onSave(openedAt);
          }}
        />
      )}
    </form>
  );
};
