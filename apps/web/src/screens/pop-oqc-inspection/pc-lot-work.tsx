import { messages } from '@omf-mes/i18n';

import { flattenGroups } from '../../patterns/defect-code-groups';
import {
  emptyDefectRow,
  useDefectChoices,
  type DefectRowDraft,
} from '../../patterns/defect-reason-rows';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { PcButton, PcItemSpec, PcQtyInput, PcSection, PcSplit } from '../../patterns/pop-pc';
import { PuIcon, puCx } from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { formatDateTime } from '../oqc-inspection/types';
import {
  LOT_OQC_JUDGMENTS,
  REINSPECTION_REASON_REQUIRED,
  blockedTextOf,
  cancelBlockedTextOf,
  cancelTargetOf,
  type LotOqcLookup,
} from './lot-model';
import {
  QTY_MAX_LENGTH,
  judgmentName,
  lastRemovalTextOf,
  stockTextOf,
  type PopLotOqcForm,
} from './lot-oqc';
import { PcItemSection, missingItemCountOf } from './pc-items';
import { JUDGMENT_CLASS, PcChangeReason, PcJudgment, PcPanelFacts, type PcFact } from './pc-parts';

const t = messages.popLotOqc;
const stock = messages.popStockInquiry;

const factsOf = (lookup: LotOqcLookup): PcFact[] => {
  const last = lookup.lastJudgment;
  const lastRemoval = lastRemovalTextOf(lookup);

  return [
    { label: t.lot.lotNo, value: lookup.lotNo },
    { label: stock.columns.itemCode, value: lookup.itemCode },
    { label: stock.columns.itemName, value: lookup.itemName },
    { label: messages.common.itemSpec, value: <PcItemSpec spec={lookup.itemSpec} /> },
    { label: t.lot.stock, value: stockTextOf(lookup) },
    ...(lookup.receivableQty > 0
      ? [
          {
            label: t.lot.receivable,
            value: t.lot.qtyLine(formatQty(lookup.receivableQty), lookup.uomCode),
          },
        ]
      : []),
    ...(last === null
      ? []
      : [
          {
            label: t.lot.lastInspected,
            value: (
              <>
                <span className={JUDGMENT_CLASS[last.judgmentCode]}>
                  {t.lot.lastJudgment(last.round, judgmentName(last.judgmentCode))}
                </span>{' '}
                {formatDateTime(last.inspectedAt)}
              </>
            ),
          },
        ]),
    ...(lastRemoval === null ? [] : [{ label: t.lot.lastRemoval, value: lastRemoval }]),
  ];
};

const DefectRows = ({ form }: { form: PopLotOqcForm }) => {
  const { defectRows: rows, setDefectRows, busy } = form;
  const choices = useDefectChoices(form.planVersionId);
  const options = flattenGroups(choices.groups ?? []);
  const update = (key: string, patch: Partial<DefectRowDraft>): void => {
    setDefectRows(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <section className="oqc-pc-defects" aria-label={t.entry.defects}>
      <div className="psi-head">
        <h2>{t.entry.defects}</h2>
        <span className="psi-note">{t.entry.defectsOptional}</span>
        <div className="psi-tools">
          <PcButton
            disabled={busy}
            onClick={() => {
              setDefectRows([...rows, emptyDefectRow()]);
            }}
          >
            {t.entry.defectAdd}
          </PcButton>
        </div>
      </div>
      {choices.isError ? (
        <p className="psi-message is-bad" role="alert">
          {t.entry.defectsLoadFailed}
        </p>
      ) : null}
      {rows.map((row) => (
        <div key={row.key} className="oqc-pc-defect">
          <select
            className="psi-input"
            aria-label={t.entry.defectCode}
            value={row.defectCodeId}
            disabled={busy || options.length === 0}
            onChange={(event) => {
              update(row.key, { defectCodeId: event.target.value });
            }}
          >
            <option value="">{t.entry.defectCode}</option>
            {options.map((choice) => (
              <option key={choice.id} value={String(choice.id)}>
                {`${choice.group.name} > ${choice.name}`}
              </option>
            ))}
          </select>
          <span className="psi-cell">
            {t.entry.defectQty}
            <PcQtyInput
              label={t.entry.defectQty}
              value={row.qty}
              allowsDecimal
              isInvalid={false}
              isLocked={busy}
              onChange={(qty) => {
                if (qty.length <= QTY_MAX_LENGTH) update(row.key, { qty });
              }}
            />
          </span>
          <button
            type="button"
            className="psi-icon-btn"
            aria-label={t.entry.defectRemove}
            disabled={busy}
            onClick={() => {
              setDefectRows(rows.filter((each) => each.key !== row.key));
            }}
          >
            <PuIcon name="x" />
          </button>
        </div>
      ))}
    </section>
  );
};

const LotPanel = ({ form, lookup }: { form: PopLotOqcForm; lookup: LotOqcLookup }) => {
  const last = lookup.lastJudgment;

  return (
    <div className="psi-panel">
      <PcPanelFacts label={t.lot.section} facts={factsOf(lookup)} />
      {last === null ? null : last.cancelBlockedCode !== null ? (
        <p className="psi-message">
          {t.cancel.blockedTitle} {cancelBlockedTextOf(last.cancelBlockedCode, last)}
        </p>
      ) : (
        <div>
          <PcButton
            disabled={form.busy || form.lookupFetching || !form.cancel.available}
            onClick={() => {
              form.cancel.ask(cancelTargetOf(lookup, last));
            }}
          >
            {t.cancel.button}
          </PcButton>
        </div>
      )}
      {form.showsDefects ? <DefectRows form={form} /> : null}
    </div>
  );
};

const LotBody = ({ form }: { form: PopLotOqcForm }) => {
  const { lookup } = form;

  if (lookup === null) {
    return (
      <div className="psi-grid-empty oqc-pc-empty" aria-busy={form.lookupLoading || undefined}>
        {form.lookupLoading ? t.bar.loading : null}
      </div>
    );
  }
  const blocked = lookup.blockedCode === null ? null : blockedTextOf(lookup.blockedCode);

  return (
    <PcSplit axis="x" name="oqc-inspection:lot" className="is-label">
      {blocked === null ? (
        <PcItemSection form={form.itemForm} isLocked={form.busy} />
      ) : (
        <div className="psi-grid-empty oqc-pc-empty" role="alert">
          <b className="psi-bad">{blocked.title}</b>
          {blocked.detail}
        </div>
      )}
      <LotPanel form={form} lookup={lookup} />
    </PcSplit>
  );
};

export const PcLotWork = ({ form }: { form: PopLotOqcForm }) => {
  const lastCode = form.lookup?.lastJudgment?.judgmentCode ?? null;
  const reason =
    form.needsReason && lastCode !== null
      ? {
          label: t.entry.reason,
          placeholder: t.entry.reasonPlaceholder,
          options: form.reasons.data,
          value: form.reason,
          hint: t.entry.reasonHelp(judgmentName(lastCode)),
          error: form.reasons.isError
            ? t.entry.reasonLoadFailed
            : form.saveCodes.includes(REINSPECTION_REASON_REQUIRED)
              ? t.errors.reasonRequired
              : null,
          onChange: form.setReason,
        }
      : null;
  const missing = missingItemCountOf(form.itemForm);
  const isShort = form.blockedReason === null && !form.busy && missing > 0;
  const note = form.busy
    ? t.bar.saving
    : (form.blockedReason ?? (missing > 0 ? t.bar.readyWithMissing(missing) : t.bar.ready));
  const problem = form.conflictBlocked !== null ? t.errors.changed : (reason?.error ?? null);

  return (
    <PcSection
      title={t.title}
      head={
        <span className={puCx('psi-note', isShort && 'psi-warn')} role="status" title={note}>
          {note}
        </span>
      }
      tools={
        <>
          {form.open ? (
            <PcJudgment
              label={t.entry.judgment}
              codes={LOT_OQC_JUDGMENTS}
              nameOf={judgmentName}
              value={form.judgment}
              isLocked={form.busy}
              reason={reason}
              onChange={form.pickJudgment}
            />
          ) : null}
          <PcButton disabled={form.busy} onClick={form.close}>
            {t.bar.reset}
          </PcButton>
          <PcButton isPrimary shortcut="F9" disabled={!form.canSave} onClick={form.submit}>
            {form.busy ? t.bar.saving : t.bar.submit}
          </PcButton>
        </>
      }
    >
      <div className="oqc-pc-work">
        {problem === null ? null : (
          <p className="psi-message is-bad" role="alert">
            {problem}
          </p>
        )}
        {form.open && form.itemForm.xrfPartCount > 0 ? (
          <p className="psi-message is-warn">
            {t.entry.xrfNotRecorded(form.itemForm.xrfPartCount)}
          </p>
        ) : null}
        <SaveErrorBanner error={form.saveError === null ? null : toApiError(form.saveError)} />
        <PcChangeReason reason={form.changeReason} isLocked={form.busy} />
        <LotBody form={form} />
      </div>
    </PcSection>
  );
};
