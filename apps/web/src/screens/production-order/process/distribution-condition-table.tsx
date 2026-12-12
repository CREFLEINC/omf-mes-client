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

export const shiftChoices = (shifts: readonly PlanShift[]) => [
  ...(shifts.length > 1 ? [{ value: ALL_SHIFTS, label: '주야간 모두' }] : []),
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
        aria-label={`조건 ${n} 기준 수량`}
        className={segmentCycleQty(base, row) === null ? 'erp-wo-required-empty' : undefined}
        value={row.cycleQty ?? String(base)}
        disabled={disabled}
        onChange={(event) => onChange(row.id, { cycleQty: event.target.value })}
      />
      <span>{unit}</span>
      {changed ? (
        <span className="dist-condition-muted">기본 {formatQty(base)}</span>
      ) : (
        cavity && (
          <span className="dist-condition-muted">
            {cavity.active < cavity.count
              ? `캐비티 ${cavity.count} 중 ${cavity.active}`
              : `캐비티 ${cavity.count}`}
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
        placeholder="없음"
        className={changeoverMinutesValid(text) ? undefined : 'erp-wo-required-empty'}
        value={text ?? baseText}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      {changed && base !== null && <span className="dist-condition-muted">기본 {baseText}</span>}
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
        <caption className="visually-hidden">분배 조건</caption>
        <thead>
          <tr>
            <th className="dist-condition-select">
              {!selectable ? null : onSelectAll ? (
                <input
                  type="checkbox"
                  aria-label="분배 조건 전체 선택"
                  checked={allSelected}
                  disabled={disabled || rows.length === 0}
                  ref={(input) => {
                    if (input) input.indeterminate = someSelected && !allSelected;
                  }}
                  onChange={(event) => onSelectAll(event.target.checked)}
                />
              ) : (
                <span className="visually-hidden">선택</span>
              )}
            </th>
            <th className="dist-condition-line">
              생산 라인<span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-period">
              분배 기간<span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-shift">
              교대<span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-ct">표준 C/T</th>
            <th className="dist-condition-cycle-qty">기준 수량</th>
            <th className="dist-condition-changeover">금형 교체 (분)</th>
            <th className="dist-condition-changeover">퍼징 (분)</th>
            <th className="dist-condition-qty">
              분배 수량{unit ? ` (${unit})` : ''}
              <span className="required-mark"> *</span>
            </th>
            <th className="dist-condition-holiday">휴일</th>
            <th className="dist-condition-remove">
              <span className="visually-hidden">삭제</span>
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
                      aria-label={`분배 조건 ${n} 선택`}
                      checked={selected.includes(row.id)}
                      disabled={disabled}
                      onChange={(event) => onSelect(row.id, event.target.checked)}
                    />
                  )}
                </td>
                <td className={row.lineId ? undefined : 'erp-wo-required-empty'}>
                  <DistributionLinePicker
                    label={`조건 ${n} 생산 라인`}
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
                    label={`조건 ${n} 분배 기간`}
                    value={[row.start, row.end]}
                    disabled={disabled}
                    onChange={([start, end]) => onChange(row.id, { start, end })}
                  />
                </td>
                <td data-align="center" className={chosen ? undefined : 'erp-wo-required-empty'}>
                  {shifts === undefined ? (
                    <span className="dist-condition-muted">하루 전체</span>
                  ) : (
                    <Select
                      size="sm"
                      aria-label={`조건 ${n} 교대`}
                      placeholder="교대 선택"
                      options={shiftChoices(shifts)}
                      value={chosen && row.shiftId !== '' ? row.shiftId : null}
                      disabled={disabled}
                      onChange={(shiftId) => onChange(row.id, { shiftId })}
                    />
                  )}
                </td>
                <td className="dist-condition-ct" data-align="end">
                  {row.applied ? (
                    <span className="dist-condition-muted">반영됨</span>
                  ) : target?.cycleTimeUnavailable ? (
                    <span className="dist-condition-muted">확인 필요</span>
                  ) : cycleTime == null ? (
                    <span className="dist-condition-muted">미설정</span>
                  ) : (
                    `${formatQty(cycleTime)}초`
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
                    !row.applied && <span className="dist-condition-muted">균등 분배</span>
                  )}
                </td>
                {(['moldChangeMinutes', 'purgeMinutes'] as const).map((field) => (
                  <td key={field} className="dist-condition-changeover" data-align="end">
                    {!row.applied &&
                      target &&
                      cycleTime != null &&
                      (info.changeover ? (
                        <ChangeoverCell
                          label={`조건 ${n} ${field === 'moldChangeMinutes' ? '금형 교체' : '퍼징'} 시간`}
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
                    aria-label={`조건 ${n} 수량`}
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
                    aria-label={`조건 ${n} 휴일 포함`}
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
                    aria-label={`조건 ${n} 삭제`}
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
