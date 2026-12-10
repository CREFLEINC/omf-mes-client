import { Chip, Icon, TextField } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';

import { withUom } from '../iqc-inspection/uom-lookup';
import { numberOf } from './form-state';
import { acceptanceOf, judgeDimension, judgeValue, type ItemJudgment } from './judgment';

type ItemSpec = components['schemas']['InspectionItemSpec'];

const t = messages.partsIqcInspection;

/** 검사 내용 칸 — 이름은 칸 가운데, 필수 항목만 이름 앞에 붉은 「*」(칩 대신 · 사용자 지시 2026-12-07). */
export const ItemNameCell = ({ item }: { item: ItemSpec }) => (
  <span className="iqc-inspection-item-cell">
    {item.requiredFlag && (
      <span className="iqc-inspection-required">
        <span aria-hidden="true">*</span>
        <span className="iqc-inspection-required-text">
          {messages.iqcInspection.measurements.requiredMark}
        </span>
      </span>
    )}
    <span className="iqc-inspection-item-name">{item.inspectionItemName}</span>
  </span>
);

/** 「6.76 ±0.1」 — 위아래 공차가 같으면 ±, 다르면 「+a/-b」. 규격이 한쪽뿐이면 그 한쪽만. */
export const specLines = (item: ItemSpec): [string, string] => {
  const fmt = (v: number): string => String(Number(v.toFixed(6)));
  const { targetValue: target, lowerLimit: lower, upperLimit: upper } = item;
  const range =
    lower != null && upper != null
      ? `${fmt(lower)} ~ ${fmt(upper)}`
      : lower != null
        ? `≥ ${fmt(lower)}`
        : upper != null
          ? `≤ ${fmt(upper)}`
          : '-';
  if (target == null || lower == null || upper == null)
    return [target == null ? '' : fmt(target), range];
  const plus = Number((upper - target).toFixed(6));
  const minus = Number((target - lower).toFixed(6));
  return [
    plus === minus ? `${fmt(target)} ±${fmt(plus)}` : `${fmt(target)} +${fmt(plus)}/-${fmt(minus)}`,
    range,
  ];
};

/**
 * 줄의 형편 — 항목 번호 칸의 이름(`title`)과 판정 칸의 글로 말한다(번호 칸 바탕색은 걷었다 · 실검증 2026-10-30).
 * 벗어난 시료가 이미 허용 불량 수(c)를 넘었으면 덜 적었어도 불합격이 정해진 줄이다 — 표시만 그렇고 판정 계산은 시료를 다 재야 낸다.
 */
export type RowState = 'err' | 'empty' | 'wait' | 'done';

export const rowStateOf = (
  put: number,
  count: number,
  outCount: number,
  acceptance: number,
): RowState =>
  outCount > acceptance ? 'err' : put === 0 ? 'empty' : put < count ? 'wait' : 'done';

export interface MeasurementTableProps {
  items: ItemSpec[];
  /** 항목 단위 코드 — 규격 값 뒤에 붙인다(사용자 지시 2026-11-19 · omf-all-around#296). 없으면 단위 없이. */
  uomCodeOf?: (uomId: number) => string | null;
  values: Record<number, string[]>;
  versionAcceptance: number | null;
  /** 자동 판정이 꺼진 항목의 고른 판정(항목 id → OK/NG). */
  judgments: Record<number, ItemJudgment>;
  disabled: boolean;
  onChange: (itemId: number, index: number, text: string) => void;
  onJudge: (itemId: number, judgment: ItemJudgment) => void;
  /** 저장을 막는 까닭(값만 적고 판정을 고르지 않은 항목) — 없으면 `null`. */
  blockedNote?: string | null;
  /** 「검사 항목」 제목 오른쪽에 붙는 안내(omf-all-around#351). */
  headNote?: ReactNode;
  /** 치수가 아닌 검사 항목 — 치수 줄 아래에 같은 표로 잇는다. 판정은 OK/NG 를 고르고, 텍스트 항목은 측정 칸에 글을 적는다. */
  checkItems?: ItemSpec[];
  texts?: Record<number, string>;
  onText?: (item: ItemSpec, text: string) => void;
  /** AQL 기준이면 NG 인 기타 항목에 찾은 불량 수를 받는다(omf-all-around#264). 주지 않으면 칸이 없다. */
  defects?: Record<number, string>;
  onDefects?: (itemId: number, text: string) => void;
  /**
   * 시료 열을 이 수만큼은 늘 둔다 — 시료가 적은 기준도 표 폭이 들쭉날쭉하지 않게, 없는 칸은 빗금(결과 입력 창 · 사용자 지시 2026-12-07).
   */
  minSamples?: number;
}

/** 줄 끝의 OK/NG 고르기 — 누른 것을 다시 누르면 푼다. */
const JudgmentChips = ({
  item,
  picked,
  disabled,
  onJudge,
}: {
  item: ItemSpec;
  picked: ItemJudgment;
  disabled: boolean;
  onJudge: (itemId: number, judgment: ItemJudgment) => void;
}) => (
  <div className="parts-iqc-check-row" role="group" aria-label={item.inspectionItemName}>
    {(['ACCEPTED', 'REJECTED'] as const).map((value) => (
      <Chip
        key={value}
        variant="filter"
        data-judgment={value}
        aria-pressed={picked === value}
        selected={picked === value}
        disabled={disabled}
        onSelectedChange={(on) => onJudge(item.inspectionItemSpecId, on ? value : null)}
      >
        {value === 'ACCEPTED' ? t.ok : t.ng}
      </Chip>
    ))}
  </div>
);

/** 기준서에서 자동 판정을 끈 수치 항목 — 값은 받되 판정은 검사자가 OK/NG 로 고른다(#247 · 사용자 지시 2026-11-10). */
export const isManualDimension = (item: ItemSpec): boolean => item.automaticJudgment === false;

/** 방향키로 오가는 칸 — 치수는 (줄, 시료) 칸 하나, 기타 텍스트 항목은 줄 전체가 한 칸이다(시료 `null`). */
export interface GridCell {
  row: number;
  sample: number | null;
}

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

const ARROW_KEYS: readonly string[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/**
 * 방향키로 옮겨 갈 칸(사용자 지시 2026-12-11) — ←→ 는 같은 줄의 앞뒤 시료, ↑↓ 는 같은 시료의 위아래 줄. 그 시료 칸이 없는 줄
 * (시료 수가 적은 항목)은 건너뛰고, 텍스트 항목 줄은 어느 시료에서든 들어간다. 텍스트 칸에서 위로 나오면 마지막에 있던 시료
 * 열(`column`)로 간다. 갈 칸이 없으면 `undefined`.
 */
export const arrowTargetOf = <T extends GridCell>(
  cells: readonly T[],
  from: GridCell,
  key: ArrowKey,
  column: number,
): T | undefined => {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (from.sample === null) return undefined;
    const want = from.sample + (key === 'ArrowLeft' ? -1 : 1);
    return cells.find((cell) => cell.row === from.row && cell.sample === want);
  }
  const down = key === 'ArrowDown';
  const want = from.sample ?? column;
  return cells
    .filter(
      (cell) =>
        (down ? cell.row > from.row : cell.row < from.row) &&
        (cell.sample === null || cell.sample === want),
    )
    .sort((a, b) => (down ? a.row - b.row : b.row - a.row))[0];
};

/** ←→ 는 글자 끝에 닿았을 때만 칸을 옮긴다 — 들어오며 칸 전체가 골라진 상태도 끝으로 본다. 글 중간이면 커서만 움직인다. */
const atEdge = (input: HTMLInputElement, key: 'ArrowLeft' | 'ArrowRight'): boolean => {
  const { selectionStart: start, selectionEnd: end, value } = input;
  if (start === null || end === null) return true;
  if (start === 0 && end === value.length) return true;
  return key === 'ArrowLeft'
    ? start === 0 && end === 0
    : start === value.length && end === value.length;
};

/**
 * 검사 항목(치수 · 기타를 한 상자로 · 사용자 지시 #252). 치수 줄(레퍼런스 화면 · 사용자 시안 2026-10-30) — 엑셀처럼 한 표에 항목 · 검사 내용 · 규격 · n1~nN · 판정(검사 내용 #247). 열은 가장 많이 재는 항목의
 * 시료 수만큼, 항목마다 자기 시료 수까지만 칸이 열린다. 규격을 벗어난 값은 그 칸이 붉다. 판정 칸은 그 항목의 모든 시료
 * 기준이다 — 덜 적은 줄은 「3/5」처럼 잰 수. Enter 는 같은 시료의 아래 칸으로, 열의 마지막 칸에서는 다음 시료 열의 첫 칸으로 간다
 * (스캐너·키보드 입력 흐름 — 시료 하나를 집어 항목을 차례로 잰다). 방향키는 엑셀처럼 위아래 · 앞뒤 칸으로 옮긴다(`arrowTargetOf`).
 */
export const MeasurementTable = ({
  items,
  uomCodeOf,
  values,
  versionAcceptance,
  judgments,
  disabled,
  onChange,
  onJudge,
  blockedNote = null,
  headNote = null,
  checkItems = [],
  texts = {},
  onText,
  defects,
  onDefects,
  minSamples = 1,
}: MeasurementTableProps) => {
  const columns = Math.max(minSamples, 1, ...items.map((item) => item.measurementCount));
  const total = items.length + checkItems.length;
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  /* 마지막으로 있던 시료 열 — 텍스트 항목 칸에서 ↑ 로 치수 줄에 돌아갈 때 그 열로 간다. */
  const lastColumn = useRef(0);

  const filled =
    items.filter((item) =>
      isManualDimension(item)
        ? (judgments[item.inspectionItemSpecId] ?? null) !== null
        : (values[item.inspectionItemSpecId] ?? []).some((text) => numberOf(text) !== null),
    ).length +
    checkItems.filter((item) => (judgments[item.inspectionItemSpecId] ?? null) !== null).length;

  /* 열 순서(n1 의 모든 항목 → n2 …)로 다음 칸 — 시료 수가 적은 항목은 그 열에 칸이 없어 건너뛴다. */
  const onEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.preventDefault();
    const cells = Array.from(
      bodyRef.current?.querySelectorAll<HTMLInputElement>('input.parts-iqc-cell') ?? [],
    ).sort(
      (a, b) =>
        Number(a.dataset.sample) - Number(b.dataset.sample) ||
        Number(a.dataset.row) - Number(b.dataset.row),
    );
    cells[cells.indexOf(event.currentTarget) + 1]?.focus();
  };
  const onArrow = (event: KeyboardEvent<HTMLInputElement>, key: ArrowKey): void => {
    const input = event.currentTarget;
    const cells = Array.from(
      bodyRef.current?.querySelectorAll<HTMLInputElement>('input[data-row]') ?? [],
    )
      .filter((el) => !el.disabled)
      .map((el) => ({
        el,
        row: Number(el.dataset.row),
        sample: el.dataset.sample === undefined ? null : Number(el.dataset.sample),
      }));
    const from = cells.find((cell) => cell.el === input);
    if (from === undefined) return;
    if ((key === 'ArrowLeft' || key === 'ArrowRight') && !atEdge(input, key)) return;
    const target = arrowTargetOf(cells, from, key, lastColumn.current);
    if (target === undefined) return;
    event.preventDefault();
    target.el.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      if (event.currentTarget.dataset.sample !== undefined) onEnter(event);
      return;
    }
    /* Shift · Ctrl · Alt · Cmd 를 함께 누르면 글 고르기 등 본래 동작 그대로. */
    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    if (ARROW_KEYS.includes(event.key)) onArrow(event, event.key as ArrowKey);
  };

  return (
    <section className="parts-iqc-card" aria-labelledby="parts-iqc-dimension">
      <div className="parts-iqc-block-head">
        <div className="parts-iqc-head-title">
          <h3 id="parts-iqc-dimension">{t.dimension.heading}</h3>
          {headNote}
        </div>
        <span className="parts-iqc-muted">
          {total === 0 ? t.dimension.none : t.dimension.progress(filled, total)}
        </span>
      </div>
      {total === 0 ? null : (
        <div className="parts-iqc-grid-scroll">
          <table className="parts-iqc-grid">
            <thead>
              <tr>
                <th scope="col" className="parts-iqc-item">
                  {t.dimension.item}
                </th>
                <th scope="col" className="parts-iqc-name">
                  {t.dimension.content}
                </th>
                <th scope="col" className="parts-iqc-spec">
                  {t.dimension.spec}
                </th>
                <th scope="col" className="parts-iqc-range">
                  {t.dimension.range}
                </th>
                {/* 치수 없이 기타 항목만이면 시료 열 대신 측정 결과 한 열이다. */}
                {items.length === 0 ? (
                  <th scope="col">{t.visual.checkValue}</th>
                ) : (
                  Array.from({ length: columns }, (_, i) => (
                    <th key={i} scope="col">
                      {t.dimension.sample(i + 1)}
                    </th>
                  ))
                )}
                <th scope="col" className="parts-iqc-verdict-head">
                  {t.dimension.judgment}
                </th>
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {items.map((item, position) => {
                const row = values[item.inspectionItemSpecId] ?? [];
                const numbers = Array.from({ length: item.measurementCount }, (_, i) =>
                  numberOf(row[i]),
                );
                const { outCount } = judgeDimension(numbers, item, versionAcceptance);
                const put = numbers.filter((value) => value !== null).length;
                const manual = isManualDimension(item);
                const picked = judgments[item.inspectionItemSpecId] ?? null;
                const state: RowState = manual
                  ? picked === 'REJECTED'
                    ? 'err'
                    : picked === 'ACCEPTED'
                      ? 'done'
                      : put === 0
                        ? 'empty'
                        : 'wait'
                  : rowStateOf(
                      put,
                      item.measurementCount,
                      outCount,
                      acceptanceOf(item, versionAcceptance),
                    );
                const [nominal, range] = specLines(item);
                /* 단위는 규격 값 뒤에(사용자 지시 2026-11-19 · omf-all-around#296). */
                const unit =
                  item.uomId == null || uomCodeOf === undefined ? null : uomCodeOf(item.uomId);
                const withUnit = (value: string): string =>
                  value === '-' ? value : withUom(value, unit);
                return (
                  <tr
                    key={item.inspectionItemSpecId}
                    className={state === 'err' ? 'parts-iqc-row-ng' : undefined}
                  >
                    {/* 치수 항목 차례(①②…) — 도면 풍선 번호와 맞춘다. 기준서 순번은 외관 등 앞 항목까지 세어 어긋난다. */}
                    <th scope="row" title={t.dimension.state[state]} data-align="end">
                      {position + 1}
                    </th>
                    <td className="parts-iqc-name">
                      <ItemNameCell item={item} />
                    </td>
                    {/* 규격(목표 ±공차)과 범위(하한 ~ 상한)는 따로 칸(사용자 지시 2026-12-07). 목표가 없으면 규격 칸은 「-」. */}
                    <td className="parts-iqc-spec">{nominal === '' ? '-' : withUnit(nominal)}</td>
                    <td className="parts-iqc-range">{withUnit(range)}</td>
                    {Array.from({ length: columns }, (_, i) => {
                      if (i >= item.measurementCount)
                        return <td key={i} className="parts-iqc-cell-off" aria-hidden="true" />;
                      const cellNg = judgeValue(numbers[i] ?? null, item) === 'REJECTED';
                      return (
                        <td key={i} data-align="end">
                          <input
                            className={
                              cellNg ? 'parts-iqc-cell parts-iqc-cell-ng' : 'parts-iqc-cell'
                            }
                            inputMode="decimal"
                            aria-label={t.dimension.cell(position + 1, i + 1)}
                            aria-invalid={cellNg || undefined}
                            data-row={position}
                            data-sample={i}
                            value={row[i] ?? ''}
                            disabled={disabled}
                            onFocus={(event) => {
                              lastColumn.current = i;
                              event.currentTarget.select();
                            }}
                            onKeyDown={onKeyDown}
                            onChange={(event) =>
                              onChange(item.inspectionItemSpecId, i, event.target.value)
                            }
                          />
                        </td>
                      );
                    })}
                    <td
                      data-align="center"
                      className={
                        state === 'err'
                          ? 'parts-iqc-verdict parts-iqc-verdict-ng'
                          : state === 'done'
                            ? 'parts-iqc-verdict parts-iqc-verdict-ok'
                            : 'parts-iqc-verdict'
                      }
                    >
                      {/* 치수는 규격으로 저절로 판정한다 — 판정 전에는 「자동」 라벨(이름은 2026-12-07 「자동 판정」에서 줄임), 판정이 나면 합격 · 불합격 글만(#247 · 사용자 지시 2026-11-10). */}
                      {/* 자동 판정이 꺼진 항목은 기타 검사 항목처럼 OK/NG 를 고른다. 누른 것을 다시 누르면 푼다. */}
                      {manual ? (
                        <JudgmentChips
                          item={item}
                          picked={picked}
                          disabled={disabled}
                          onJudge={onJudge}
                        />
                      ) : state === 'err' ? (
                        t.judgment.REJECTED
                      ) : state === 'done' ? (
                        t.judgment.ACCEPTED
                      ) : (
                        <Chip
                          variant="status"
                          size="sm"
                          status="idle"
                          title={messages.iqcInspection.measurements.autoJudgmentTitle}
                        >
                          {messages.iqcInspection.measurements.autoJudgmentMark}
                        </Chip>
                      )}
                    </td>
                  </tr>
                );
              })}
              {/* 기타 항목 — 치수 다음 번호로 잇는다(치수 번호는 도면 풍선과 맞춘 그대로). 규격 칸은 비우고, 시료 칸 자리는 하나로 합쳐 텍스트 항목만 글을 적는다. */}
              {checkItems.map((item, index) => {
                const picked = judgments[item.inspectionItemSpecId] ?? null;
                return (
                  <tr
                    key={item.inspectionItemSpecId}
                    className={picked === 'REJECTED' ? 'parts-iqc-row-ng' : undefined}
                  >
                    <th scope="row" data-align="end">
                      {items.length + index + 1}
                    </th>
                    <td className="parts-iqc-name">
                      <ItemNameCell item={item} />
                    </td>
                    <td className="parts-iqc-spec">-</td>
                    <td className="parts-iqc-range">-</td>
                    <td
                      colSpan={items.length === 0 ? 1 : columns}
                      className="parts-iqc-check-value"
                    >
                      <div className="parts-iqc-check-fields">
                        {item.dataTypeCode === 'TEXT' && onText !== undefined && (
                          <TextField
                            fullWidth
                            aria-label={t.visual.checkValueLabel(item.inspectionItemName)}
                            /* 줄 전체가 한 칸 — 위아래 방향키로 치수 칸과 오간다(시료 번호 없음). */
                            data-row={items.length + index}
                            value={texts[item.inspectionItemSpecId] ?? ''}
                            maxLength={200}
                            disabled={disabled}
                            onKeyDown={onKeyDown}
                            onChange={(event) => onText(item, event.target.value)}
                          />
                        )}
                        {/* AQL 은 찾은 불량 수로 판정한다 — NG 를 고르면 칸이 열린다(omf-all-around#264). */}
                        {picked === 'REJECTED' &&
                          defects !== undefined &&
                          onDefects !== undefined && (
                            <TextField
                              className="parts-iqc-defects"
                              type="number"
                              min={1}
                              step={1}
                              label={t.visual.defects}
                              required
                              aria-label={t.visual.defectsLabel(item.inspectionItemName)}
                              value={defects[item.inspectionItemSpecId] ?? ''}
                              disabled={disabled}
                              onChange={(event) =>
                                onDefects(item.inspectionItemSpecId, event.target.value)
                              }
                            />
                          )}
                      </div>
                    </td>
                    <td
                      className={
                        picked === 'ACCEPTED'
                          ? 'parts-iqc-verdict parts-iqc-verdict-ok'
                          : 'parts-iqc-verdict'
                      }
                      data-align="center"
                    >
                      <JudgmentChips
                        item={item}
                        picked={picked}
                        disabled={disabled}
                        onJudge={onJudge}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {blockedNote !== null && (
        <p className="iqc-inspection-action-note" data-tone="info">
          <Icon name="info" size={14} aria-hidden />
          {blockedNote}
        </p>
      )}
    </section>
  );
};
