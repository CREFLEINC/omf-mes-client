import type { components, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatPackage, formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  PuChip,
  PuField,
  PuIcon,
  PuLotNo,
  PuNote,
  PuScrollList,
  PuTick,
  puCx,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { QueueLoadErrorBanner } from '../oqc-inspection/load-error-banner';
import type { ShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import type { PickedLotJudgment, PickedLotView } from '../oqc-inspection/shipment-oqc';
import { portionsText, replacedText } from '../oqc-inspection/shipment-oqc-parts';
import type { ShipmentRequestRef } from '../oqc-inspection/shipment-oqc-queries';
import { useUomLookup, withUom } from '../oqc-inspection/uom-lookup';
import { PopSpecText } from './item-table';

type ShipmentRequestLot = components['schemas']['ShipmentRequestLot'];
type OqcSerialRecord = components['schemas']['OqcSerialRecord'];

const pop = messages.popOqcInspection;
const ps = messages.popOqcInspection.shipment;
const s = messages.oqcInspection.shipment;
const serialText = messages.oqcInspection.serials;
const itemsText = messages.pqcInspectionRegister.web.items;
const measureText = messages.pqcInspection.measurements;

const JUDGMENT_TONE: Record<PickedLotJudgment, PuChipTone> = {
  ACCEPTED: 'ok',
  REJECTED: 'bad',
  HELD: 'warn',
  NOT_INSPECTED: 'idle',
  SKIPPED: 'warn',
};

const JudgmentChip = ({ code }: { code: PickedLotJudgment }) => (
  <PuChip tone={JUDGMENT_TONE[code]}>{s.judgments[code]}</PuChip>
);

export const popReplacedText = (lot: ShipmentRequestLot | null): string => {
  const replacement = lot?.replacement ?? null;
  if (replacement === null) return replacedText(lot);
  const names: Readonly<Record<string, string>> = s.judgments;
  const judgment =
    replacement.judgment === null
      ? s.judgments.REJECTED
      : (names[replacement.judgment] ?? replacement.judgment);
  return ps.replacedLine(
    replacement.resultRound,
    judgment,
    formatPlantDateTime(replacement.replacedAt) ?? replacement.replacedAt,
    replacement.worker?.workerName ?? '',
    replacement.nonconformanceNo,
  );
};

export const placeTextOf = (refData: ShipmentRequestRef | undefined, lotId: number): string => {
  const place = refData?.lotPlaceOf(lotId) ?? null;
  if (place === null) return '';
  return place.warehouseName === null || place.plantName === null
    ? pop.bu012.lotLineOnly(place.lineNo)
    : pop.bu012.lotPlace(place.lineNo, place.warehouseName, place.plantName);
};

export const appliedTextOf = (
  view: PickedLotView,
  results: readonly InspectionResultSummaryForward[],
): string => {
  const also = results
    .filter((result) => result.matchedLotIds.includes(view.lot.lotId))
    .map((result) => String(result.seqNo));

  if (also.length > 1) return s.drawer.alsoMatched(also.join(', '));
  if (view.acceptedByLotOqc) return s.lots.appliedLotOqc;
  return view.appliedSeqNo === null ? '' : s.lots.applied(view.appliedSeqNo);
};

export interface LotPick {
  value: readonly number[];
  disabled: boolean;
  results: readonly InspectionResultSummaryForward[];
  onToggle: (lotId: number) => void;
}

export const PopLotTable = ({
  views,
  replaced,
  refData,
  uom,
  pick,
  heading,
}: {
  views: readonly PickedLotView[];
  replaced: readonly { lotId: number; lotNo: string; lotQty: number }[];
  refData: ShipmentRequestRef | undefined;
  uom: string;
  pick: LotPick | null;
  heading: ReactNode;
}) => {
  const columnCount = pick === null ? 4 : 5;
  const qtyText = (qty: number): string => withUom(formatQty(qty), uom || null);

  return (
    <PuScrollList className="table" label={ps.lotsTitle} heading={heading}>
      <table className="pu-table lg oqc-lots" aria-label={ps.lotsTitle}>
        <colgroup>
          {pick !== null && <col className="oqc-col-tick" />}
          <col className="oqc-col-lot" />
          <col className="oqc-col-qty" />
          <col className="oqc-col-state" />
          <col />
        </colgroup>
        <thead>
          <tr>
            {pick !== null && <th scope="col" aria-label={ps.form.match.matchHeading} />}
            <th scope="col">{s.lots.columns.lotNo}</th>
            <th scope="col">{s.lots.columns.qty}</th>
            <th scope="col">{s.lots.columns.judgment}</th>
            <th scope="col">{ps.form.columns.place}</th>
          </tr>
        </thead>
        <tbody>
          {views.map((view) => {
            const { lot } = view;
            const portions = portionsText(refData?.lotOf(lot.lotId) ?? null, ps.staging, uom);
            const place = placeTextOf(refData, lot.lotId);
            const applied = appliedTextOf(view, pick?.results ?? []);

            return (
              <tr
                key={lot.lotId}
                data-scroll-row={lot.lotId}
                className={puCx(pick !== null && !pick.disabled && 'is-pick')}
                onClick={
                  pick === null || pick.disabled
                    ? undefined
                    : () => {
                        pick.onToggle(lot.lotId);
                      }
                }
              >
                {pick !== null && (
                  <td className="mid">
                    <PuTick
                      label={lot.lotNo}
                      checked={pick.value.includes(lot.lotId)}
                      disabled={pick.disabled}
                      onToggle={() => {
                        pick.onToggle(lot.lotId);
                      }}
                    />
                  </td>
                )}
                <td>
                  <PuLotNo lotNo={lot.lotNo} />
                </td>
                <td className="num">
                  <b>{qtyText(lot.lotQty)}</b>
                  {lot.package != null && <small>{formatPackage(lot.package)}</small>}
                </td>
                <td className="oqc-wrap">
                  <span className="oqc-state">
                    <JudgmentChip code={view.judgmentCode} />
                    {applied !== '' && <small>{applied}</small>}
                    {view.judgmentCode === 'REJECTED' && <small>{s.lots.replaceHint}</small>}
                  </span>
                </td>
                <td className="oqc-wrap">
                  {portions !== '' && <span className="oqc-place">{portions}</span>}
                  {place !== '' && <small>{place}</small>}
                </td>
              </tr>
            );
          })}
          {replaced.length > 0 && (
            <tr className="oqc-group">
              <td colSpan={columnCount}>{ps.lotsReplacedHeading}</td>
            </tr>
          )}
          {replaced.map((lot) => (
            <tr key={lot.lotId} data-scroll-row={lot.lotId}>
              {pick !== null && <td />}
              <td>
                <s>
                  <PuLotNo lotNo={lot.lotNo} />
                </s>
              </td>
              <td className="num">{qtyText(lot.lotQty)}</td>
              <td className="oqc-wrap">
                <PuChip>{s.lots.replaced}</PuChip>
              </td>
              <td className="oqc-wrap">
                <small>{popReplacedText(refData?.lotOf(lot.lotId) ?? null)}</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PuScrollList>
  );
};

export const resultJudgmentOf = (code: string): PickedLotJudgment =>
  code === 'ACCEPTED' || code === 'REJECTED' || code === 'HELD' ? code : 'NOT_INSPECTED';

export const PopResultList = ({
  results,
  lotNoOf,
  replacedIds,
  serials,
  heading,
}: {
  results: readonly InspectionResultSummaryForward[];
  lotNoOf: (lotId: number) => string;
  replacedIds: readonly number[];
  serials: readonly OqcSerialRecord[];
  heading?: ReactNode;
}) => (
  <PuScrollList className="table" label={s.results.title} heading={heading}>
    <ul className="oqc-results">
      {results.map((result) => {
        const own = serials.filter(
          (record) => record.inspectionResultId === result.inspectionResultId,
        );
        const reason = result.reinspectionReasonName ?? result.reinspectionReasonCode ?? '';

        return (
          <li key={result.inspectionResultId} data-scroll-row={result.inspectionResultId}>
            <div className="top">
              <b>{s.results.seq(result.seqNo)}</b>
              {result.overallJudgmentCode !== null && (
                <JudgmentChip code={resultJudgmentOf(result.overallJudgmentCode)} />
              )}
              <span className="who">
                {result.inspectorName !== null && <span>{result.inspectorName}</span>}
                <span>{formatPlantDateTime(result.inspectedAt) ?? result.inspectedAt}</span>
              </span>
            </div>
            {reason !== '' && <p>{s.results.reason(reason)}</p>}
            <p className="lots">
              {result.matchedLotIds.map((lotId) => (
                <span key={lotId} className={puCx(replacedIds.includes(lotId) && 'is-replaced')}>
                  {lotNoOf(lotId)}
                </span>
              ))}
            </p>
            {own.length > 0 && (
              <div className="serials" role="group" aria-label={ps.results.serials(own.length)}>
                <span>{ps.results.serials(own.length)}</span>
                {own.map((record) => (
                  <span key={record.serialNumberId} className="serial">
                    <span>{record.serialNo}</span>
                    <PuChip tone={record.finalJudgmentCode === 'OK' ? 'ok' : 'bad'}>
                      {record.finalJudgmentCode === 'OK' ? serialText.ok : serialText.ng}
                    </PuChip>
                  </span>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  </PuScrollList>
);

export const PopPlanItems = ({ form }: { form: ShipmentMeasurements }) => {
  const uoms = useUomLookup();
  const items = form.rows.filter((row) => row.sampleNo === 1);
  if (form.loadError !== null) {
    return (
      <PuField label={itemsText.heading}>
        <QueueLoadErrorBanner error={toApiError(form.loadError)} onRetry={form.retry} />
      </PuField>
    );
  }
  if (items.length === 0) return form.isLoading ? <PuNote>{measureText.loading}</PuNote> : null;

  return (
    <PuScrollList className="table oqc-plan-items" label={itemsText.heading}>
      <table className="pu-table lg" aria-label={itemsText.heading}>
        <colgroup>
          <col className="oqc-col-no" />
          <col />
          <col className="oqc-col-plan-spec" />
          <col className="oqc-col-sample" />
          <col className="oqc-col-auto" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{itemsText.columns.no}</th>
            <th scope="col">{itemsText.columns.item}</th>
            <th scope="col">{itemsText.columns.spec}</th>
            <th scope="col">{measureText.columns.sample}</th>
            <th scope="col">{itemsText.autoJudgment}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => (
            <tr key={row.inspectionItemSpecId} data-scroll-row={row.inspectionItemSpecId}>
              <td className="mid">{row.displayNo}</td>
              <td className="oqc-wrap">{row.itemName}</td>
              <td className="mid oqc-wrap">
                <PopSpecText spec={row.spec} unit={uoms.codeOf(row.spec.uomId ?? undefined)} />
              </td>
              <td className="mid">{row.sampleCount}</td>
              <td className="mid">
                {row.automaticJudgment ? <PuIcon name="ok" className="oqc-auto" /> : '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PuScrollList>
  );
};
