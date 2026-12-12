import { Checkbox, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import type { DecisionFormErrors, DecisionFormValue } from './decision-form';
import { IqcMatchChips } from './iqc-match';
import { formatQty, type NonconformanceLotRow } from './types';

const t = messages.dispositionDecision.sort;

export const lotTail = (lotNo: string): string =>
  lotNo.includes('|') ? (lotNo.split('|').pop() ?? lotNo) : lotNo;

export const sumQty = (lots: readonly NonconformanceLotRow[]): number =>
  lots.reduce((sum, lot) => sum + (lot.affectedQty ?? 0), 0);

export const sortQtyValues = (
  lots: readonly NonconformanceLotRow[],
  sortLotIds: readonly number[],
): { goodQty: string; defectQty: string } => {
  const picked = new Set(sortLotIds);
  const text = (rows: readonly NonconformanceLotRow[]): string =>
    String(Math.round(sumQty(rows) * 1e6) / 1e6);
  return {
    goodQty: text(lots.filter((lot) => !picked.has(lot.lotId))),
    defectQty: text(lots.filter((lot) => picked.has(lot.lotId))),
  };
};

export const lotNames = (
  lots: readonly NonconformanceLotRow[],
  rows: readonly NonconformanceLotRow[],
): string => {
  const tails = lots.map((lot) => lotTail(lot.lotNoText));
  const useTail = new Set(tails).size === tails.length;
  return rows.map((row) => (useTail ? lotTail(row.lotNoText) : row.lotNoText)).join(', ');
};

export interface SortSplitPaneProps {
  lots: readonly NonconformanceLotRow[];
  value: DecisionFormValue;
  errors: DecisionFormErrors;
  disabled: boolean;
  describedBy: string | undefined;
  allSelectedId: string;
  uomLabel: string;
  inspectionRequestNo: string | null | undefined;
  onChange: (value: DecisionFormValue) => void;
}

export const SortSplitPane = ({
  lots,
  value,
  errors,
  disabled,
  describedBy,
  allSelectedId,
  uomLabel,
  inspectionRequestNo,
  onChange,
}: SortSplitPaneProps) => {
  const headingId = useId();
  const goodQtyId = useId();
  const defectQtyId = useId();
  const unit = uomLabel === '' ? '' : ` ${uomLabel}`;
  const selected = new Set(value.sortLotIds);
  const moved = lots.filter((lot) => selected.has(lot.lotId));
  const rest = lots.filter((lot) => !selected.has(lot.lotId));
  const isAll = lots.length > 0 && moved.length >= lots.length;
  const names = (rows: readonly NonconformanceLotRow[]): string => lotNames(lots, rows);

  const toggle = (lotId: number, checked: boolean): void => {
    const sortLotIds = checked
      ? [...value.sortLotIds, lotId]
      : value.sortLotIds.filter((id) => id !== lotId);
    onChange({ ...value, sortLotIds, ...sortQtyValues(lots, sortLotIds) });
  };

  return (
    <div className="disposition-sort" role="group" aria-labelledby={headingId}>
      <div className="disposition-sort-head">
        <h4 className="disposition-sort-heading" id={headingId}>
          {t.heading}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </h4>
        <p className="iqc-inspection-action-note disposition-sort-note" data-tone="info">
          <Icon name="info" size={14} aria-hidden />
          {t.headNote}
        </p>
      </div>
      <ul className="disposition-sort-lots" aria-label={t.lotsLabel}>
        {lots.map((lot) => (
          <li
            key={lot.nonconformanceLotId}
            className="disposition-sort-lot"
            data-checked={selected.has(lot.lotId) ? 'true' : undefined}
          >
            <Checkbox
              checked={selected.has(lot.lotId)}
              disabled={disabled}
              aria-describedby={describedBy}
              onChange={(event) => toggle(lot.lotId, event.target.checked)}
            >
              {lot.lotNoText}
            </Checkbox>
            <span className="disposition-sort-lot-qty">{`${lot.affectedQtyText}${unit}`}</span>
            <IqcMatchChips
              results={lot.matchedResults}
              rejectedCount={lot.rejectedResultCount}
              emptyText={t.noMatch}
            />
          </li>
        ))}
      </ul>
      {isAll && (
        <p id={allSelectedId} className="field-error" role="alert">
          {t.allSelected}
        </p>
      )}
      <div className="disposition-sort-qty">
        <div className="field-cell">
          <InfoLabel htmlFor={goodQtyId} label={t.goodQty} info={t.qtyNote} />
          <TextField
            id={goodQtyId}
            value={value.goodQty}
            inputMode="decimal"
            placeholder={formatQty(sumQty(rest))}
            disabled={disabled}
            aria-describedby={describedBy}
            error={errors.goodQty}
            onChange={(event) => onChange({ ...value, goodQty: event.target.value })}
          />
        </div>
        <div className="field-cell">
          <InfoLabel htmlFor={defectQtyId} label={t.defectQty} info={t.qtyNote} />
          <TextField
            id={defectQtyId}
            value={value.defectQty}
            inputMode="decimal"
            placeholder={formatQty(sumQty(moved))}
            disabled={disabled}
            aria-describedby={describedBy}
            error={errors.defectQty}
            onChange={(event) => onChange({ ...value, defectQty: event.target.value })}
          />
        </div>
      </div>
      {moved.length > 0 && !isAll && (
        <div className="disposition-sort-preview" aria-label={t.previewTitle} role="group">
          <strong>
            <Icon name="fact_check" size={18} aria-hidden />
            {t.previewTitle}
          </strong>
          <p>
            <Icon name="check_circle" size={16} aria-hidden />
            <span>{t.previewRestLabel}</span>
            <span>{t.previewTarget(names(rest), `${formatQty(sumQty(rest))}${unit}`)}</span>
          </p>
          <p>
            <Icon name="call_split" size={16} aria-hidden />
            <span>{t.previewMovedLabel}</span>
            <span>{t.previewTarget(names(moved), `${formatQty(sumQty(moved))}${unit}`)}</span>
          </p>
          <ul className="disposition-sort-preview-notes">
            {t.previewNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
            {inspectionRequestNo !== null && inspectionRequestNo !== undefined && (
              <li>{t.previewIqc(inspectionRequestNo)}</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
