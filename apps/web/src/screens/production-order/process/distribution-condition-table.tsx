import { IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Select } from '../../../patterns/select';
import { DistributionLinePicker } from './distribution-line-picker';
import { DistributionPeriodPicker } from './distribution-period-picker';
import { formatQty } from './process-model';
import type { PlanShift } from './plan-shifts';
import {
  ALL_SHIFTS,
  changeoverMinutesValid,
  segmentCycleQty,
  segmentShifts,
  type DistributionSegment,
  type DistributionTarget,
  type StandardCycle,
} from './segmented-distribution-model';

const ph = messages.erpWorkOrderFlow.process.placeholders;
const t = messages.erpWoDistribution.conditions;

export const shiftChoices = (shifts: readonly PlanShift[]) => [
  ...(shifts.length > 1 ? [{ value: ALL_SHIFTS, label: t.allShifts }] : []),
  ...[...shifts]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((shift) => ({
      value: String(shift.id),
      label: shift.name,
    })),
];

const CycleQtyCell = ({
  n,
  row,
  unit,
  info,
  disabled,
  onChange,
}: {
  n: number;
  row: DistributionSegment;
  unit: string;
  info: CycleInfo;
  disabled: boolean;
  onChange: (rowId: string, patch: Partial<DistributionSegment>) => void;
}) => {
  const base = info.base?.qty ?? 1;
  const changed = row.cycleQty !== undefined && Number(row.cycleQty) !== base;
  const cavity = info.cavity;
  return (
    <div className="dist-condition-cycle">
      <TextField
        size="sm"
        inputMode="decimal"
        aria-label={t.cycleQty(n)}
        className={segmentCycleQty(base, row) === null ? 'erp-wo-required-empty' : undefined}
        value={row.cycleQty ?? String(base)}
        disabled={disabled}
        onChange={(event) => onChange(row.id, { cycleQty: event.target.value })}
      />
      <span>{unit}</span>
      {changed ? (
        <span className="dist-condition-muted">{t.base(formatQty(base))}</span>
      ) : (
        cavity && (
          <span className="dist-condition-muted">
            {cavity.active < cavity.count
              ? t.cavityOf(cavity.count, cavity.active)
              : t.cavity(cavity.count)}
          </span>
        )
      )}
    </div>
  );
};

const ChangeoverCell = ({
  label,
  text,
  base,
  disabled,
  onChange,
}: {
  label: string;
  text: string | undefined;
  base: number | null;
  disabled: boolean;
  onChange: (text: string) => void;
}) => {
  const baseText = base === null ? '' : formatQty(base);
  const changed = text !== undefined && text.trim() !== baseText;
  return (
    <div className="dist-condition-cycle">
      <TextField
        size="md"
        inputMode="numeric"
        aria-label={label}
        placeholder={t.none}
        className={changeoverMinutesValid(text) ? undefined : 'erp-wo-required-empty'}
        value={text ?? baseText}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      {changed && base !== null && <span className="dist-condition-muted">{t.base(baseText)}</span>}
    </div>
  );
};

export interface CycleInfo {
  base: StandardCycle | null;
  cavity?: { count: number; active: number };
  changeover?: { moldChangeMinutes: number | null; purgeMinutes: number | null };
}

export const DistributionConditionTable = ({
  rows,
  numberOf,
  targetOf,
  shiftsOf,
  cycleOf,
  selectable,
  selected,
  allSelected = false,
  someSelected = false,
  onSelectAll,
  invalidQtyIds,
  disabled,
  onSelect,
  onChange,
  onRemove,
}: {
  rows: readonly DistributionSegment[];
  numberOf: (row: DistributionSegment) => number;
  targetOf: (owner: string) => DistributionTarget | undefined;
  shiftsOf: (owner: string) => readonly PlanShift[] | undefined;
  cycleOf: (row: DistributionSegment) => CycleInfo;
  selectable: boolean;
  selected: readonly string[];
  allSelected?: boolean;
  someSelected?: boolean;
  onSelectAll?: (checked: boolean) => void;
  invalidQtyIds?: ReadonlySet<string>;
  disabled: boolean;
  onSelect: (rowId: string, checked: boolean) => void;
  onChange: (rowId: string, patch: Partial<DistributionSegment>) => void;
  onRemove: (rowId: string) => void;
}) => {
  const unit = rows.length ? (targetOf(rows[0]!.owner)?.unit ?? '') : '';
  return (
    <div className="dist-condition-frame">
      <table className="dist-condition-table">
        <caption className="visually-hidden">{t.caption}</caption>
        <thead>
          <tr>
            <th className="dist-condition-select">
              {!selectable ? null : onSelectAll ? (
                <input
                  type="checkbox"
                  aria-label={t.selectAll}
                  checked={allSelected}
                  disabled={disabled || rows.length === 0}
                  ref={(input) => {
                    if (input) input.indeterminate = someSelected && !allSelected;
                  }}
                  onChange={(event) => onSelectAll(event.target.checked)}
                />
              ) : (
                <span className="visually-hidden">{t.select}</span>
              )}
            </th>
            <th className="dist-condition-line">
              {t.line}
              <span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-period">
              {t.period}
              <span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-shift">
              {t.shift}
              <span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-ct">{t.cycleTime}</th>
            <th className="dist-condition-cycle-qty">{t.cycleQtyHeader}</th>
            <th className="dist-condition-changeover">{t.moldChangeHeader}</th>
            <th className="dist-condition-changeover">{t.purgeHeader}</th>
            <th className="dist-condition-qty">
              {t.qty}
              {unit ? ` (${unit})` : ''}
              <span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-holiday">{t.holiday}</th>
            <th className="dist-condition-remove">
              <span className="visually-hidden">{t.remove}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const n = numberOf(row);
            const target = targetOf(row.owner);
            const shifts = shiftsOf(row.owner);
            const chosen =
              shifts === undefined || segmentShifts({ shifts }, row.shiftId).length > 0;
            const info = cycleOf(row);
            const cycleTime = info.base?.seconds;
            return (
              <tr key={row.id} className={row.applied ? 'is-applied' : undefined}>
                <td className="dist-condition-select">
                  {selectable && (
                    <input
                      type="checkbox"
                      aria-label={t.selectRow(n)}
                      checked={selected.includes(row.id)}
                      disabled={disabled}
                      onChange={(event) => onSelect(row.id, event.target.checked)}
                    />
                  )}
                </td>
                <td className={row.lineId ? undefined : 'erp-wo-required-empty'}>
                  <DistributionLinePicker
                    label={t.lineOf(n)}
                    lines={target?.lines ?? []}
                    value={row.lineId}
                    disabled={disabled}
                    onChange={(lineId) => onChange(row.id, { lineId })}
                  />
                </td>
                <td
                  data-align="center"
                  className={`erp-wo-distribution-period${!row.start || !row.end ? ' erp-wo-required-empty' : ''}`}
                >
                  <DistributionPeriodPicker
                    label={t.periodOf(n)}
                    value={[row.start, row.end]}
                    disabled={disabled}
                    onChange={([start, end]) => onChange(row.id, { start, end })}
                  />
                </td>
                <td data-align="center" className={chosen ? undefined : 'erp-wo-required-empty'}>
                  {shifts === undefined ? (
                    <span className="dist-condition-muted">{t.wholeDay}</span>
                  ) : (
                    <Select
                      size="sm"
                      aria-label={t.shiftOf(n)}
                      placeholder={t.pickShift}
                      options={shiftChoices(shifts)}
                      value={chosen && row.shiftId !== '' ? row.shiftId : null}
                      disabled={disabled}
                      onChange={(shiftId) => onChange(row.id, { shiftId })}
                    />
                  )}
                </td>
                <td className="dist-condition-ct" data-align="end">
                  {row.applied ? (
                    <span className="dist-condition-muted">{t.applied}</span>
                  ) : target?.cycleTimeUnavailable ? (
                    <span className="dist-condition-muted">{t.checkNeeded}</span>
                  ) : cycleTime == null ? (
                    <span className="dist-condition-muted">{t.notSet}</span>
                  ) : (
                    t.seconds(formatQty(cycleTime))
                  )}
                </td>
                <td className="dist-condition-cycle-qty" data-align="end">
                  {!row.applied && target && cycleTime != null ? (
                    <CycleQtyCell
                      n={n}
                      row={row}
                      unit={target.unit}
                      info={info}
                      disabled={disabled}
                      onChange={onChange}
                    />
                  ) : (
                    !row.applied && <span className="dist-condition-muted">{t.equal}</span>
                  )}
                </td>
                {(['moldChangeMinutes', 'purgeMinutes'] as const).map((field) => (
                  <td key={field} className="dist-condition-changeover" data-align="end">
                    {!row.applied &&
                      target &&
                      cycleTime != null &&
                      (info.changeover ? (
                        <ChangeoverCell
                          label={
                            field === 'moldChangeMinutes' ? t.moldChangeTime(n) : t.purgeTime(n)
                          }
                          text={row[field]}
                          base={info.changeover[field]}
                          disabled={disabled}
                          onChange={(text) => onChange(row.id, { [field]: text })}
                        />
                      ) : (
                        <span className="dist-condition-muted">—</span>
                      ))}
                  </td>
                ))}
                <td
                  data-align="end"
                  className={
                    row.quantity.trim() === ''
                      ? 'erp-wo-required-empty'
                      : invalidQtyIds?.has(row.id)
                        ? 'erp-wo-invalid-qty'
                        : undefined
                  }
                >
                  <TextField
                    size="sm"
                    aria-label={t.qtyOf(n)}
                    aria-invalid={invalidQtyIds?.has(row.id) || undefined}
                    placeholder={ph.distributionQty}
                    value={row.quantity}
                    inputMode="decimal"
                    disabled={disabled}
                    onChange={(event) => onChange(row.id, { quantity: event.target.value })}
                  />
                </td>
                <td className="dist-condition-holiday">
                  <input
                    type="checkbox"
                    aria-label={t.holidayOf(n)}
                    checked={row.includeHolidays ?? false}
                    disabled={disabled}
                    onChange={(event) =>
                      onChange(row.id, { includeHolidays: event.target.checked })
                    }
                  />
                </td>
                <td className="dist-condition-remove" data-align="center">
                  <IconButton
                    icon="delete"
                    size="sm"
                    aria-label={t.removeOf(n)}
                    disabled={disabled}
                    onClick={() => onRemove(row.id)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
