import { AlertBanner, EmptyState, SkeletonText, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { InfoLabel } from '../../patterns/info-tip';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { Select } from '../../patterns/select';
import type { ExpeditedLookup } from './lookups';
import type { Period } from './period';
import { formatQty, type QuantityLimits } from './quantity';
import {
  remainingQtyOf,
  type ShipmentRequestTarget,
  type ShipmentRequestTargetLine,
} from './types';

const t = messages.expeditedShipment;

export interface TargetPaneProps {
  hasLot: boolean;
  period: Period;
  isPeriodUsable: boolean;
  targets: readonly ShipmentRequestTarget[];
  truncated: boolean;
  isLoading: boolean;
  isError: boolean;
  selected: ShipmentRequestTarget | null;
  line: ShipmentRequestTargetLine | null;
  limits: QuantityLimits | null;
  qty: string;
  qtyError: string | undefined;
  showQtyError: boolean;
  uoms: ExpeditedLookup;
  onChangePeriod: (period: Period) => void;
  onSelect: (shipmentRequestId: number | null) => void;
  onChangeQty: (qty: string) => void;
}

export const TargetPane = ({
  hasLot,
  period,
  isPeriodUsable,
  targets,
  truncated,
  isLoading,
  isError,
  selected,
  line,
  limits,
  qty,
  qtyError,
  showQtyError,
  uoms,
  onChangePeriod,
  onSelect,
  onChangeQty,
}: TargetPaneProps) => {
  const periodId = useId();
  const periodNoteId = `${periodId}-note`;
  const selectId = useId();
  const qtyId = useId();
  const qtyNoteId = `${qtyId}-note`;
  const hasQtyError = showQtyError && qtyError !== undefined;

  if (!hasLot) {
    return (
      <section className="pane" aria-label={t.panes.target}>
        <h2>{t.panes.target}</h2>
        <EmptyState size="sm" title={t.target.selectLotFirst} />
      </section>
    );
  }

  const options = targets.map((target) => ({
    value: String(target.shipmentRequestId),
    label: `${target.shipmentRequestNo} · ${target.requestedShipDate}`,
  }));

  return (
    <section className="pane" aria-label={t.panes.target}>
      <h2>{t.panes.target}</h2>

      <div className="filter-bar">
        <DateRangeFields
          required
          startLabel={t.target.fields.requestedShipDateFrom}
          endLabel={t.target.fields.requestedShipDateTo}
          info={t.target.periodNote}
          placeholder={messages.common.selectDate}
          describedBy={isPeriodUsable ? undefined : periodNoteId}
          from={period.from}
          to={period.to}
          onChange={(from, to) => onChangePeriod({ from, to })}
          note={
            !isPeriodUsable && (
              <span id={periodNoteId} className="field-note">
                {t.target.periodInvalid}
              </span>
            )
          }
        />
      </div>

      {isError ? (
        <AlertBanner variant="error">{t.target.loadFailed}</AlertBanner>
      ) : isLoading ? (
        <div role="status" aria-label={t.target.loading}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <>
          <div className="field-cell wide-select">
            <InfoLabel
              htmlFor={selectId}
              label={t.target.label}
              info={t.target.filteredByItem}
              required
            />
            <Select
              id={selectId}
              options={options}
              value={selected === null ? null : String(selected.shipmentRequestId)}
              placeholder={options.length === 0 ? t.target.empty : t.target.placeholder}
              onChange={(value) => onSelect(value === '' ? null : Number(value))}
            />
          </div>

          {truncated && <AlertBanner variant="warning">{t.lot.truncated}</AlertBanner>}
        </>
      )}

      {selected !== null && line === null && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.target.noLine}</AlertBanner>
        </div>
      )}

      {line !== null && (
        <>
          <dl className="filter-bar">
            <div className="field-cell">
              <dt className="field-label">{t.target.fields.allocatedQty}</dt>
              <dd>{formatQty(line.allocatedQty)}</dd>
            </div>
            <div className="field-cell">
              <dt className="field-label">{t.target.fields.remainingQty}</dt>
              <dd>
                {formatQty(remainingQtyOf(line))} {lookupDisplayLabel(uoms, line.uomId)}
              </dd>
            </div>
          </dl>

          <div className="field-cell">
            {limits === null ? (
              <span className="field-label">
                <label htmlFor={qtyId}>{t.target.fields.qty}</label>
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              </span>
            ) : (
              <InfoLabel
                htmlFor={qtyId}
                label={t.target.fields.qty}
                info={t.qty.limitNote(formatQty(limits.lotQty), formatQty(limits.remainingQty))}
                required
              />
            )}
            <TextField
              id={qtyId}
              value={qty}
              inputMode="decimal"
              aria-required="true"
              aria-describedby={hasQtyError ? qtyNoteId : undefined}
              aria-invalid={hasQtyError}
              onChange={(event) => onChangeQty(event.target.value)}
            />
            {hasQtyError && (
              <span id={qtyNoteId} className="field-error">
                {qtyError}
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
};
