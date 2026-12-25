import { messages } from '@omf-mes/i18n';

import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import {
  PcButton,
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcQtyInput,
  PcSection,
  PcSplit,
  pcMidColumn,
  pcQtyColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { labelOfCode } from '../oqc-inspection/code-options';
import { hasQuantityError } from '../oqc-inspection/quantity-draft';
import { formatDateTime, type InspectionResultRound } from '../oqc-inspection/types';
import { withUom } from '../oqc-inspection/uom-lookup';
import { DIRECTION_TEXT, FIELD_OF, PICKED_DIRECTION_TEXT, QUANTITY_KEYS } from './judgment';
import { lotNoOfRequest } from './lot-model';
import { JUDGMENT_CLASS, PcJudgment, PcPanelFacts, PcPlanButton } from './pc-parts';
import type { OqcWork } from './use-oqc-work';

const t = messages.popOqcInspection;
const stock = messages.popStockInquiry;
const cancelText = messages.popLotOqc.cancel;

const RoundGrid = ({ work }: { work: OqcWork }) => {
  const columns: PcColumn<InspectionResultRound>[] = [
    pcMidColumn('round', t.result.columns.round, 60, (row) => t.result.round(row.inspectionRound)),
    pcMidColumn('judgment', t.result.columns.judgment, 90, (row) => (
      <span className={JUDGMENT_CLASS[row.overallJudgmentCode]}>
        {labelOfCode(work.judgmentOptions, row.overallJudgmentCode)}
      </span>
    )),
    pcQtyColumn('inspected', t.result.summary.inspectedQty, 90, (row) =>
      formatQty(row.inspectedQty),
    ),
    pcQtyColumn('accepted', t.result.summary.accepted, 90, (row) => formatQty(row.acceptedQty)),
    pcQtyColumn('rejected', t.result.summary.rejected, 90, (row) => formatQty(row.rejectedQty)),
    pcQtyColumn('held', t.result.summary.held, 90, (row) => formatQty(row.heldQty)),
    pcMidColumn('uom', stock.columns.uom, 60, () => work.uomCode ?? stock.none),
    pcMidColumn('confirmedAt', t.result.columns.confirmedAt, 150, (row) =>
      row.confirmedAt === null ? stock.none : formatDateTime(row.confirmedAt),
    ),
  ];

  return (
    <PcGrid
      label={t.result.resultTitle}
      storageKey="omf-mes:pop-pc:columns:oqc-rounds"
      columns={columns}
      rows={work.results}
      rowKey={(row) => String(row.inspectionResultId)}
      rowClass={() => 'is-fixed'}
      isLoading={work.rounds.isPending}
      empty={stock.none}
    />
  );
};

const QuantityFields = ({ work }: { work: OqcWork }) => {
  const { draft, setDraft, save, judgmentState } = work;
  const serverError = QUANTITY_KEYS.map((key) => save.fieldErrors[FIELD_OF[key]]).find(
    (error) => error !== undefined,
  );
  const error =
    serverError ??
    (judgmentState.showErrors && hasQuantityError(judgmentState.errors)
      ? t.result.quantityInvalid
      : undefined);

  return (
    <div className="oqc-pc-qty">
      <span className="psi-cell">
        {t.result.summary.inspectedQty}
        <b>{withUom(formatQty(work.inspectedQty), work.uomCode)}</b>
      </span>
      {QUANTITY_KEYS.map((key) => (
        <span key={key} className="psi-cell" onBlur={work.suggestJudgment}>
          {t.result.fields[key]}
          <PcQtyInput
            label={t.result.fields[key]}
            value={draft[key]}
            allowsDecimal
            isInvalid={save.fieldErrors[FIELD_OF[key]] !== undefined}
            isLocked={!work.editable || save.isSaving}
            onChange={(value) => {
              setDraft({ ...draft, [key]: value });
            }}
          />
        </span>
      ))}
      {error === undefined ? null : (
        <span className="psi-note is-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
};

const RequestPanel = ({ work, itemName }: { work: OqcWork; itemName: string | undefined }) => {
  const detail = work.detail.data;
  if (detail === undefined) return <div className="psi-panel" />;
  const lotNo = lotNoOfRequest(detail);
  const type = t.detail.targetTypes[detail.targetTypeCode] ?? detail.targetTypeCode;

  return (
    <div className="psi-panel">
      <PcPanelFacts
        label={t.detail.bandLabel}
        facts={[
          { label: t.detail.fields.requestNo, value: detail.inspectionRequestNo },
          {
            label: stock.columns.itemCode,
            value: detail.itemCode ?? t.detail.idValue(detail.itemId),
          },
          { label: stock.columns.itemName, value: itemName ?? stock.none },
          {
            label: messages.common.itemSpec,
            value: <PcItemSpec of={{ itemCode: detail.itemCode }} />,
          },
          {
            label: t.detail.fields.targetQty,
            value: withUom(formatQty(detail.targetQty), work.uomCode),
          },
          lotNo === null
            ? { label: t.detail.fields.target, value: t.detail.target(type, detail.targetId) }
            : { label: t.detail.fields.lot, value: lotNo },
          {
            label: t.detail.fields.requestedAt,
            value: listDateTimeText(detail.requestedAt) ?? stock.none,
          },
        ]}
      />
      {work.showResult && work.lotBlocked !== null ? (
        <p className="psi-message">
          <b>{work.lotBlocked.title}</b> {work.lotBlocked.detail}
        </p>
      ) : null}
      {work.cancelBlockedCode === null ? null : (
        <p className="psi-message">
          {cancelText.blockedTitle} {cancelText.blocked[work.cancelBlockedCode]}
        </p>
      )}
    </div>
  );
};

export const PcRequestWork = ({
  work,
  itemName,
}: {
  work: OqcWork;
  itemName: string | undefined;
}) => {
  const { detail, rounds, judgmentState, save, lot, cancelTarget, showResult } = work;
  const failed = detail.isError ? detail : rounds.isError ? rounds : null;
  const { preview } = judgmentState;
  const direction =
    preview === null || work.judgment === ''
      ? null
      : (detail.data?.lotId == null ? PICKED_DIRECTION_TEXT : DIRECTION_TEXT)[preview.direction];
  const nextRound = (rounds.data?.length ?? 0) + 1;
  const title = showResult
    ? t.result.resultTitle
    : work.isReinspectingNow
      ? t.result.reinspectRound(nextRound)
      : t.result.quantityTitle;

  return (
    <PcSection
      title={title}
      head={
        showResult || !work.formReady ? null : (
          <span className="psi-note" role="status">
            {save.isSaving ? t.bar.saving : judgmentState.blockedReason}
          </span>
        )
      }
      tools={
        detail.data === undefined || !work.formReady ? undefined : (
          <>
            <PcPlanButton
              inspectionRequestId={detail.data.inspectionRequestId}
              inspectionTypeCode={detail.data.inspectionTypeCode}
              planId={detail.data.inspectionPlanVersionId}
            />
            {showResult ? (
              <>
                {cancelTarget === null ? null : (
                  <PcButton
                    disabled={!work.canCancelJudgment || !lot.cancel.available}
                    onClick={() => {
                      lot.cancel.ask(cancelTarget);
                    }}
                  >
                    {cancelText.button}
                  </PcButton>
                )}
                <PcButton disabled={work.lotBlocked !== null} onClick={work.startReinspection}>
                  {t.bar.reinspect}
                </PcButton>
              </>
            ) : (
              <>
                {work.isShipment ? (
                  <PcButton
                    disabled={save.isSaving}
                    onClick={() => {
                      work.setSerialOpen(true);
                    }}
                  >
                    {work.serialRows.length === 0
                      ? t.serial.open
                      : `${t.serial.open} ${String(work.serialRows.length)}`}
                  </PcButton>
                ) : null}
                <PcJudgment
                  label={t.result.judgmentStep}
                  codes={work.judgmentOptions.map((option) => option.value)}
                  nameOf={(code) => labelOfCode(work.judgmentOptions, code)}
                  value={work.judgment === '' ? null : work.judgment}
                  isLocked={!work.editable || save.isSaving}
                  reason={null}
                  onChange={work.pickJudgment}
                />
                {work.isReinspectingNow ? (
                  <PcButton disabled={save.isSaving} onClick={work.cancelReinspection}>
                    {t.bar.reinspectCancel}
                  </PcButton>
                ) : null}
                <PcButton
                  isPrimary
                  shortcut="F9"
                  disabled={judgmentState.blockedReason !== null || save.isSaving}
                  onClick={() => {
                    judgmentState.submit();
                  }}
                >
                  {save.isSaving ? t.bar.saving : t.bar.save}
                </PcButton>
              </>
            )}
          </>
        )
      }
    >
      {failed !== null ? (
        <div className="psi-grid-empty oqc-pc-empty">
          <PcLoadFailed
            title={t.pc.requestFailed}
            retryLabel={t.pc.retry}
            onRetry={() => void failed.refetch()}
          />
        </div>
      ) : !work.formReady ? (
        <div className="psi-grid-empty oqc-pc-empty" aria-busy>
          {t.detail.loading}
        </div>
      ) : (
        <div className="oqc-pc-work">
          {judgmentState.openedAt === null ? (
            <SaveErrorBanner error={save.error} onReload={() => void rounds.refetch()} />
          ) : null}
          <PcSplit axis="x" name="oqc-inspection:request" className="is-label">
            <div className="oqc-pc-work">
              {showResult ? (
                judgmentState.isConfirmed ? null : (
                  <p className="psi-message is-warn">{t.result.draftElsewhere}</p>
                )
              ) : (
                <>
                  <QuantityFields work={work} />
                  {direction === null ? null : (
                    <p className="psi-message is-warn">
                      {direction} {t.warning.noAmendment}
                    </p>
                  )}
                </>
              )}
              {work.results.length === 0 ? null : <RoundGrid work={work} />}
            </div>
            <RequestPanel work={work} itemName={itemName} />
          </PcSplit>
        </div>
      )}
    </PcSection>
  );
};
