/**
 * 자동 분배 조건 표(사용자 결정 2026-12-02 「C안」) — 줄 하나가 조건 하나(생산 라인 · 분배 기간 · 교대 · 표준 C/T · 기준 수량 ·
 * 분배 수량). 교대는 선택 칸 「주야간 모두」(기본) · 교대 이름(사용자 지시 2026-12-02 「교대를 select 로」). 표준 C/T 와 기준
 * 수량은 열을 나눈다(사용자 지시 2026-12-02). 금형 교체 · 퍼징 시간도 열로 보이고 이번 분배만 고친다(사용자 2026-12-02
 * 「이거 조정 가능해야하고 분배할 때, 확인도 가능해야지」).
 */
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

/** 교대 선택지 — 교대가 둘 이상이면 맨 앞에 「주야간 모두」, 나머지는 시작 시각 순 이름만(시간은 미리보기 제목 옆에 한 번). */
export const shiftChoices = (shifts: readonly PlanShift[]) => [
  ...(shifts.length > 1 ? [{ value: ALL_SHIFTS, label: '주야간 모두' }] : []),
  ...[...shifts]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((shift) => ({
      value: String(shift.id),
      label: shift.name,
    })),
];

/**
 * 기준 수량 칸 — 표준 C/T 동안 만드는 수량. 이번 분배에서만 고친다(사용자 결정 2026-12-02 「A, B」의 B — 캐비티 하나가 막혀
 * 3개만 나올 때). 고친 값이 기본값과 다르면 뒤에 「기본 4」를 흐리게 둔다.
 */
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
  /* 기준 수량이 금형에서 왔으면 「캐비티 4 중 3」(줄이지 않았으면 「캐비티 4」)을 참고로 둔다. */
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

/**
 * 금형 교체 · 퍼징 칸(분) — 기본값은 품목·BOM 정보 › 설비·금형의 그 라인 값이고, 이번 분배에서만 고친다. 0 이면 빼지 않는다.
 * 등록이 없으면 칸이 비고 흐린 「없음」, 고친 값이 기본값과 다르면 뒤에 「기본 30」. 단위 「분」은 머리글에 둔다(칸이 좁다).
 */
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

/** 조건의 기본 표준 C/T(그 라인 기본 금형 반영)와, 기준 수량이 금형에서 왔으면 캐비티 수. */
export interface CycleInfo {
  base: StandardCycle | null;
  cavity?: { count: number; active: number };
  /** 그 라인의 금형 교체 · 퍼징 기본 시간(분) — 등록이 없으면 null. 라인 정보를 받기 전에는 없다. */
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
  /** 조건 번호(1부터) — 접근 이름 「조건 1 수량」. */
  numberOf: (row: DistributionSegment) => number;
  targetOf: (owner: string) => DistributionTarget | undefined;
  shiftsOf: (owner: string) => readonly PlanShift[] | undefined;
  /** 조건(라인)의 기본 표준 C/T 와 캐비티 — 라인 기본 금형을 받기 전에는 공정 기준값. */
  cycleOf: (row: DistributionSegment) => CycleInfo;
  selectable: boolean;
  selected: readonly string[];
  /** 표 머리의 전체 선택(사용자 지시 2026-12-02 「전체선택을 표 헤더로」) — 모든 조건이 골라졌나 · 일부만 골라졌나. */
  allSelected?: boolean;
  someSelected?: boolean;
  onSelectAll?: (checked: boolean) => void;
  /** 분배 수량이 0 인 조건 — 수량 칸을 빨간 테두리로 짚는다(사용자 지시 2026-12-03). */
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
            {/*
             * 선택 칸 자리는 조건이 하나일 때도 비워 둔다 — 라인을 더할 때 칸이 새로 생겨 표가 밀리지 않게(사용자 지시 2026-12-06).
             */}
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
