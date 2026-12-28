import type { InspectionLotForward, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { SaveErrorBanner } from '../../patterns/master';
import { formatPackage, formatQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import {
  PcButton,
  PcChoices,
  PcGrid,
  PcSection,
  PcSplit,
  pcMidColumn,
  pcPickColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { useOqcSerialRecords } from '../oqc-inspection/queries';
import { OPEN_STATUSES, type PickedLotView } from '../oqc-inspection/shipment-oqc';
import { portionsText } from '../oqc-inspection/shipment-oqc-parts';
import { SHIPMENT_JUDGMENTS } from '../oqc-inspection/shipment-result-drawer';
import { withUom } from '../oqc-inspection/uom-lookup';
import { useReinspectionReasons } from '../parts-iqc-inspection/reinspection-reason-field';
import { judgmentText } from '../parts-iqc-inspection/result-list';
import { PcItemSection } from './pc-items';
import {
  JUDGMENT_CLASS,
  PcChangeReason,
  PcFacts,
  PcJudgment,
  PcPlanButton,
  type PcFact,
} from './pc-parts';
import {
  ruleErrorTextOf,
  shipmentCompletePathOf,
  shippableNoOf,
  type PopShipmentForm,
} from './shipment';
import { appliedTextOf, placeTextOf, popReplacedText, resultJudgmentOf } from './shipment-tables';

const pop = messages.popOqcInspection;
const ps = pop.shipment;
const s = messages.oqcInspection.shipment;
const serialText = messages.oqcInspection.serials;
const itemsText = messages.pqcInspectionRegister.web.items;
const xrfText = messages.partsIqcInspection.xrf;
const stock = messages.popStockInquiry;

interface LotLine {
  lot: InspectionLotForward;
  view: PickedLotView | null;
}

const LotSection = ({ form, uom }: { form: PopShipmentForm; uom: string }) => {
  const active = form.views?.active ?? [];
  const replaced = form.views?.replaced ?? [];
  const activeIds = active.map((view) => view.lot.lotId);
  const isAllMatched = form.matched.length === activeIds.length;
  const isLocked = form.save.isSaving;
  const total = active.reduce((sum, view) => sum + view.lot.lotQty, 0);
  const lines: LotLine[] = [
    ...active.map((view) => ({ lot: view.lot, view })),
    ...replaced.map((lot) => ({ lot, view: null })),
  ];
  const toggle = ({ lot, view }: LotLine): void => {
    if (view === null || isLocked) return;
    form.setMatched(activeIds.filter((id) => form.matched.includes(id) !== (id === lot.lotId)));
  };
  const hasPackage = lines.some(({ lot }) => lot.package != null);

  const columns: PcColumn<LotLine>[] = [
    ...(form.entryOpen
      ? [
          pcPickColumn<LotLine>({
            allLabel: ps.form.match.selectAll,
            isAllOn: activeIds.length > 0 && isAllMatched,
            onToggleAll:
              activeIds.length === 0
                ? null
                : () => {
                    form.setMatched(isAllMatched ? [] : activeIds);
                  },
            labelOf: ({ lot }) => lot.lotNo,
            isOn: ({ lot }) => form.matched.includes(lot.lotId),
            isLocked,
            isPickable: ({ view }) => view !== null,
            onToggle: toggle,
          }),
        ]
      : []),
    pcMidColumn('judgment', s.lots.columns.judgment, 84, ({ view }) =>
      view === null ? (
        s.lots.replaced
      ) : (
        <span className={JUDGMENT_CLASS[view.judgmentCode]}>{s.judgments[view.judgmentCode]}</span>
      ),
    ),
    pcTextColumn('lotNo', s.lots.columns.lotNo, 240, ({ lot }) => lot.lotNo),
    pcQtyColumn('qty', s.lots.columns.qty, 80, ({ lot }) => formatQty(lot.lotQty)),
    pcMidColumn('uom', stock.columns.uom, 52, () => uom || stock.none),
    ...(hasPackage
      ? [
          pcTextColumn<LotLine>(
            'package',
            pop.pc.package,
            90,
            ({ lot }) => (lot.package == null ? null : formatPackage(lot.package)) ?? stock.none,
          ),
        ]
      : []),
    pcTextColumn('place', ps.form.columns.place, undefined, ({ lot, view }) =>
      view === null
        ? popReplacedText(form.ref?.lotOf(lot.lotId) ?? null)
        : portionsText(form.ref?.lotOf(lot.lotId) ?? null, ps.staging, uom) || stock.none,
    ),
    pcTextColumn('applied', s.lots.columns.applied, 150, ({ view }) =>
      view === null
        ? stock.none
        : [
            appliedTextOf(view, form.entryOpen ? form.results : []),
            view.judgmentCode === 'REJECTED' ? s.lots.replaceHint : '',
          ]
            .filter((text) => text !== '')
            .join(', ') || s.lots.appliedNone,
    ),
    pcTextColumn(
      'line',
      pop.pc.line,
      190,
      ({ lot }) => placeTextOf(form.ref, lot.lotId) || stock.none,
    ),
  ];

  return (
    <PcSection
      title={form.entryOpen ? ps.form.match.matchHeading : ps.lotsTitle}
      head={
        active.length === 0 ? null : (
          <span className="psi-note">
            {ps.cardLots(active.length, withUom(formatQty(total), uom || null))}
          </span>
        )
      }
    >
      <PcGrid
        label={ps.lotsTitle}
        storageKey={`omf-mes:pop-pc:columns:oqc-lots${form.entryOpen ? '-pick' : ''}`}
        columns={columns}
        rows={lines}
        rowKey={({ lot }) => String(lot.lotId)}
        rowClass={({ lot, view }) =>
          view === null || !form.entryOpen
            ? 'is-fixed'
            : form.matched.includes(lot.lotId) && 'is-picked'
        }
        isLoading={false}
        onRowClick={form.entryOpen ? toggle : undefined}
        empty={
          OPEN_STATUSES.includes(form.request?.statusCode ?? '') ? ps.form.noLots : ps.lotsEmpty
        }
      />
    </PcSection>
  );
};

const ResultGrid = ({ form }: { form: PopShipmentForm }) => {
  const serials = useOqcSerialRecords(form.request?.inspectionRequestId ?? null, true).data ?? [];
  const lotNoOf = (lotId: number): string =>
    form.request?.lots?.find((lot) => lot.lotId === lotId)?.lotNo ?? String(lotId);
  const results = [...form.results].sort((a, b) => a.seqNo - b.seqNo);

  const columns: PcColumn<InspectionResultSummaryForward>[] = [
    pcMidColumn('seq', s.results.columns.seq, 52, (row) => s.results.seq(row.seqNo)),
    pcMidColumn('judgment', s.results.columns.judgment, 76, (row) => {
      if (row.overallJudgmentCode === null) return stock.none;
      const code = resultJudgmentOf(row.overallJudgmentCode);

      return <span className={JUDGMENT_CLASS[code]}>{s.judgments[code]}</span>;
    }),
    pcMidColumn(
      'inspectedAt',
      s.results.columns.inspectedAt,
      140,
      (row) => listDateTimeText(row.inspectedAt) ?? stock.none,
    ),
    pcTextColumn(
      'inspector',
      s.results.columns.inspector,
      110,
      (row) => row.inspectorName ?? stock.none,
    ),
    pcTextColumn(
      'matched',
      s.results.columns.matched,
      undefined,
      (row) => row.matchedLotIds.map(lotNoOf).join(', ') || s.results.noMatch,
    ),
    pcTextColumn(
      'reason',
      s.drawer.reasonHeading,
      120,
      (row) => row.reinspectionReasonName ?? row.reinspectionReasonCode ?? stock.none,
    ),
    pcTextColumn(
      'serials',
      pop.confirm.serials,
      120,
      (row) =>
        serials
          .filter((record) => record.inspectionResultId === row.inspectionResultId)
          .map(
            (record) =>
              `${record.serialNo} ${record.finalJudgmentCode === 'OK' ? serialText.ok : serialText.ng}`,
          )
          .join(', ') || stock.none,
    ),
  ];

  return (
    <PcGrid
      label={s.results.title}
      storageKey="omf-mes:pop-pc:columns:oqc-results"
      columns={columns}
      rows={results}
      rowKey={(row) => String(row.inspectionResultId)}
      rowClass={() => 'is-fixed'}
      isLoading={false}
      empty={s.results.empty}
    />
  );
};

const factsOf = (form: PopShipmentForm, uom: string): PcFact[] => {
  const { request, ref } = form;
  const qty = (value: number | undefined): string =>
    value === undefined ? stock.none : withUom(formatQty(value), uom || null);

  return [
    {
      label: ps.refs.shipmentRequest,
      value: request?.shipmentRequestNo ?? ref?.shipmentRequestNo ?? stock.none,
    },
    { label: ps.refs.customer, value: ref?.customerName ?? stock.none },
    { label: ps.refs.shipTo, value: ref?.shipToName ?? stock.none },
    { label: ps.target, value: qty(ref?.targetQty) },
    { label: ps.picked, value: qty(ref?.pickedQty) },
    ...(ref !== undefined && ref.overQty > 0
      ? [{ label: ps.over, value: <span className="psi-warn">{qty(ref.overQty)}</span> }]
      : []),
  ];
};

type EntryPane = 'items' | 'results';

export const PcShipmentWork = ({
  form,
  uomCode,
}: {
  form: PopShipmentForm;
  uomCode: string | null;
}) => {
  const navigate = useNavigate();
  const { request, save, savedSeq } = form;
  const [chosenPane, setPane] = useState<EntryPane>('items');
  const reasons = useReinspectionReasons(form.needsReason);
  const ruleError = ruleErrorTextOf(save.error);
  const uom = request?.uomCode ?? uomCode ?? '';
  const isLocked = save.isSaving;
  const [overridden] = form.overridden;
  const shippableNo = form.writable && !form.entryOpen ? shippableNoOf(form) : null;
  const title = form.entryOpen
    ? form.judgedOpen
      ? ps.form.reinspectHeading(form.seqNo)
      : ps.form.heading(form.seqNo)
    : s.results.title;

  const reason =
    overridden === undefined || form.judgment === null || request === undefined
      ? null
      : {
          label: s.drawer.reasonHeading,
          placeholder: s.drawer.reasonPlaceholder,
          options: reasons.data,
          value: form.reason,
          hint: [
            s.drawer.reasonLine(
              request.lots?.find((lot) => lot.lotId === overridden.lotId)?.lotNo ??
                String(overridden.lotId),
              overridden.previousSeqNo,
              judgmentText(overridden.previousJudgmentCode),
              judgmentText(form.judgment),
            ),
            ...(form.overridden.length > 1 ? [ps.otherLots(form.overridden.length - 1)] : []),
          ].join(' '),
          error: reasons.isError ? s.drawer.reasonLoadFailed : null,
          onChange: form.setReason,
        };
  const note = isLocked
    ? ps.bar.saving
    : savedSeq !== null
      ? ps.bar.saved(savedSeq)
      : request?.statusCode === 'SKIPPED'
        ? s.skipped
        : form.writable && !form.entryOpen
          ? null
          : (form.blockedReason ?? ps.bar.ready);
  const problem = ruleError ?? reason?.error ?? null;

  const pane: EntryPane = form.results.length === 0 ? 'items' : chosenPane;
  const paneChoices =
    form.results.length === 0 ? null : (
      <PcChoices<EntryPane>
        label={pop.pc.pane}
        value={pane}
        options={[
          { value: 'items', text: itemsText.heading },
          { value: 'results', text: `${s.results.title} ${String(form.results.length)}` },
        ]}
        onChange={setPane}
      />
    );

  return (
    <PcSection
      title={title}
      head={
        <>
          {request === undefined ? null : (
            <span className="psi-note">{request.inspectionRequestNo}</span>
          )}
          {note === null ? null : (
            <span className="psi-note" role="status" title={note}>
              {note}
            </span>
          )}
        </>
      }
      tools={
        request === undefined ? undefined : (
          <>
            <PcPlanButton
              inspectionRequestId={request.inspectionRequestId}
              inspectionTypeCode={request.inspectionTypeCode}
              planId={request.inspectionPlanVersionId ?? null}
              form={form.measurements}
            />
            {form.writable && !form.entryOpen ? (
              <PcButton onClick={form.reinspect}>{ps.bar.reinspect}</PcButton>
            ) : null}
            {shippableNo === null ? null : (
              <PcButton
                isPrimary
                onClick={() => {
                  void navigate(shipmentCompletePathOf(shippableNo));
                }}
              >
                {ps.bar.goShip}
              </PcButton>
            )}
            {form.entryOpen ? (
              <>
                <PcButton
                  disabled={isLocked}
                  onClick={() => {
                    form.setSerialOpen(true);
                  }}
                >
                  {form.serialRows.length === 0
                    ? pop.serial.open
                    : `${pop.serial.open} ${String(form.serialRows.length)}`}
                </PcButton>
                <PcJudgment
                  label={s.drawer.judgmentHeading}
                  codes={SHIPMENT_JUDGMENTS}
                  nameOf={(code) => s.judgments[code]}
                  value={SHIPMENT_JUDGMENTS.find((code) => code === form.judgment) ?? null}
                  isLocked={isLocked}
                  reason={reason}
                  onChange={form.setJudgment}
                />
                {form.judgedOpen ? (
                  <PcButton disabled={isLocked} onClick={form.cancelReinspect}>
                    {messages.common.cancel}
                  </PcButton>
                ) : null}
                <PcButton
                  isPrimary
                  shortcut="F9"
                  disabled={form.blockedReason !== null || isLocked}
                  onClick={form.submit}
                >
                  {isLocked ? ps.bar.saving : ps.bar.save}
                </PcButton>
              </>
            ) : null}
          </>
        )
      }
    >
      {request === undefined ? (
        <div className="psi-grid-empty oqc-pc-empty" aria-busy>
          {pop.detail.loading}
        </div>
      ) : (
        <div className="oqc-pc-work">
          {problem !== null ? (
            <p className="psi-message is-bad" role="alert">
              {problem}
            </p>
          ) : reason === null ? null : (
            <p className="psi-message is-warn">{reason.hint}</p>
          )}
          {form.entryOpen &&
          form.measurements.xrfPartCount > 0 &&
          form.measurements.rows.length > 0 ? (
            <p className="psi-message">{xrfText.onWeb(form.measurements.xrfPartCount)}</p>
          ) : null}
          {ruleError === null ? (
            <SaveErrorBanner error={save.error} onReload={() => void form.query.refetch()} />
          ) : null}
          {form.entryOpen ? (
            <PcChangeReason reason={form.changeReason} isLocked={isLocked} />
          ) : null}
          <PcFacts label={ps.bandLabel} facts={factsOf(form, uom)} />
          <PcSplit axis="x" name="oqc-inspection:shipment" className="is-oqc-shipment">
            <LotSection form={form} uom={uom} />
            {form.entryOpen && pane === 'items' ? (
              <PcItemSection form={form.measurements} isLocked={isLocked} head={paneChoices} />
            ) : (
              <PcSection title={s.results.title} head={form.entryOpen ? paneChoices : null}>
                <ResultGrid form={form} />
              </PcSection>
            )}
          </PcSplit>
        </div>
      )}
    </PcSection>
  );
};
