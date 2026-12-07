import {
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Table,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { CutHint } from '../../patterns/cut-hint';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { Select } from '../../patterns/select';

import { NUMERIC_DATA_TYPE } from './item-validation';
import type { ItemDraft, SelectOption } from './types';

const t = messages.inspectionStandard;

/** 디자인 시스템이 그리는 순서 이동 열의 폭(px). */
const REORDER_COLUMN_WIDTH = 96;

export interface ItemPaneProps {
  drafts: ItemDraft[];
  /** 단위 id를 사람이 읽는 이름으로. 선택 목록에 없으면 코드를 그대로 낸다. */
  uomLabel: (uomId: string) => string;
  /** 검사값 유형 코드를 공통코드 이름으로 — 코드값(NUMERIC 등)을 그대로 보이지 않는다(#196). */
  dataTypeLabel: (dataTypeCode: string) => string;
  isLoading: boolean;
  isVersionSelected: boolean;
  loadError: ReactNode;
  /** 선택 목록이 잘렸거나 실패했다는 안내 슬롯 */
  optionsNotice: ReactNode;
  /** 편집할 수 있는 상태인가. 확정·폐기 버전은 항목도 잠긴다. */
  isEditable: boolean;
  /** 저장 실패 배너 슬롯 */
  banner: ReactNode;
  onRemove: (draftId: string) => void;
  /** 초안 배열의 위치 기준 이동. **여기서 서버를 부르지 않는다** */
  onReorder: (from: number, to: number) => void;
  /**
   * 줄에서 바로 고치기(사용자 결정 2026-12-07 시안 B · dx-vina 검사 기준서의 [수정]) — 주면 표가 입력 칸으로 바뀐다. 항목의 모든 칸
   * (코드 · 항목명 · 유형 · 규격 · 단위 · 측정 · 판정 · 방법 · 장비 · 필수)을 한 줄에서 고친다. 종전 「자세히」 항목 창은 걷었다(사용자 지시 2026-12-07).
   */
  inlineEdit?: InlineEdit;
}

export interface InlineEdit {
  /** 저장된 초안 — 바뀐 칸을 노랗게 짚는다. */
  baseline: readonly ItemDraft[];
  /** 줄의 검증 오류(칸 이름 → 문구). 임시 저장을 눌러 걸렸을 때만 빨갛게 보인다. */
  errorsOf: (draft: ItemDraft) => Record<string, string>;
  showErrors: boolean;
  onChange: (draftId: string, patch: Partial<ItemDraft>) => void;
  /** 줄의 선택 칸 목록 — 「사용 중인 것 + 그 줄의 값」. 목록을 고르는 규칙은 화면이 갖는다. */
  options: {
    dataType: (value: string) => SelectOption[];
    uom: (value: string) => SelectOption[];
    method: (value: string) => SelectOption[];
    equipment: (value: string) => SelectOption[];
  };
}

/** 숫자 글 — 소수 끝 0 을 떼지 않는다(입력한 그대로). 빈 값은 빈 글. */
const num = (value: string): number | null => (value === '' ? null : Number(value));
const fmt = (value: number): string => String(Number(value.toFixed(6)));

/**
 * 규격 두 층(사용자 결정 2026-12-07 시안 B · dx-vina 검사 기준서 · 검사 결과 입력 값 표와 같은 표기) — 위는 도면 표기(「6.76 ±0.1 mm」,
 * 위아래 공차가 다르면 「+a/-b」), 아래는 판정에 쓰는 한계(「6.66 ~ 6.86」). 기준값이 없거나 한쪽 한계뿐이면 있는 대로 한 층.
 * 종전에는 목표 · 범위 두 칸이었다(2026-11-27) — 한 칸 한 줄이면 범위가 잘렸지만 두 층이면 잘리지 않는다.
 */
export const specLayers = (draft: ItemDraft, unit: string | null): [string, string | null] => {
  const target = num(draft.targetValue);
  const lower = num(draft.lowerLimit);
  const upper = num(draft.upperLimit);
  const withUnit = (text: string): string => (unit === null ? text : `${text} ${unit}`);
  const range =
    lower !== null && upper !== null
      ? t.values.range(fmt(lower), fmt(upper))
      : lower !== null
        ? `≥ ${fmt(lower)}`
        : upper !== null
          ? `≤ ${fmt(upper)}`
          : null;
  if (target === null) return [range === null ? t.values.empty : withUnit(range), null];
  if (lower === null || upper === null) return [withUnit(fmt(target)), range];
  const plus = Number((upper - target).toFixed(6));
  const minus = Number((target - lower).toFixed(6));
  const nominal =
    plus === minus ? `${fmt(target)} ±${fmt(plus)}` : `${fmt(target)} +${fmt(plus)}/-${fmt(minus)}`;
  return [withUnit(nominal), range];
};

/** 위 공차(상한 − 기준값) · 아래 공차(기준값 − 하한) — 둘 중 하나라도 없으면 빈 글. */
export const tolPlusOf = (draft: ItemDraft): string => {
  const target = num(draft.targetValue);
  const upper = num(draft.upperLimit);
  return target === null || upper === null || Number.isNaN(target) || Number.isNaN(upper)
    ? ''
    : fmt(upper - target);
};

export const tolMinusOf = (draft: ItemDraft): string => {
  const target = num(draft.targetValue);
  const lower = num(draft.lowerLimit);
  return target === null || lower === null || Number.isNaN(target) || Number.isNaN(lower)
    ? ''
    : fmt(target - lower);
};

export type SpecField = 'targetValue' | 'tolPlus' | 'tolMinus' | 'lowerLimit' | 'upperLimit';

/**
 * 규격 칸 하나를 고친 결과(dx-vina 검사 기준서와 같은 다섯 칸) — 저장되는 값은 기준값 · 하한 · 상한이고 공차는 거기서 셈한다.
 * 공차를 고치면 기준값 ± 공차로 하한 · 상한을, 기준값을 고치면 공차를 그대로 두고 하한 · 상한을 옮긴다. 하한 · 상한은 그대로 받는다.
 * 숫자로 읽히지 않는 중간 글(「-」 · 「.」)이면 셈하지 않는다.
 */
export const specPatch = (draft: ItemDraft, field: SpecField, text: string): Partial<ItemDraft> => {
  const value = text.trim();
  const parsed = value === '' ? null : Number(value);
  const valid = parsed === null || !Number.isNaN(parsed);
  if (field === 'lowerLimit' || field === 'upperLimit') return { [field]: value };
  const target = num(draft.targetValue);
  if (field === 'targetValue') {
    if (!valid || parsed === null) return { targetValue: value };
    const plus = tolPlusOf(draft);
    const minus = tolMinusOf(draft);
    return {
      targetValue: value,
      ...(plus === '' ? {} : { upperLimit: fmt(parsed + Number(plus)) }),
      ...(minus === '' ? {} : { lowerLimit: fmt(parsed - Number(minus)) }),
    };
  }
  if (!valid || target === null || Number.isNaN(target)) return {};
  const limit = field === 'tolPlus' ? 'upperLimit' : 'lowerLimit';
  if (parsed === null) return { [limit]: '' };
  return { [limit]: fmt(field === 'tolPlus' ? target + parsed : target - parsed) };
};

/**
 * 셈한 값 칸(공차) — 고치는 동안은 친 글을 그대로 두고(「0.」이 「0」으로 바뀌지 않게), 칸을 떠나면 셈한 값으로 돌아간다.
 */
const DerivedField = ({
  value,
  onChange,
  disabled,
  label,
  changed,
}: {
  value: string;
  onChange: (text: string) => void;
  disabled: boolean;
  label: string;
  changed: boolean;
}) => {
  const [text, setText] = useState<string | null>(null);
  return (
    <TextField
      size="sm"
      inputMode="decimal"
      aria-label={label}
      disabled={disabled}
      value={text ?? value}
      containerClassName={`inspection-standard-cell-input${changed ? ' is-changed' : ''}`}
      onFocus={() => setText(value)}
      onBlur={() => setText(null)}
      onChange={(event) => {
        setText(event.target.value);
        onChange(event.target.value);
      }}
    />
  );
};

/** 판정 방식 — 자동판정이면 그 이름, 아니면 「없음」. 필수 여부는 항목 칸 앞 라벨이 말한다(검사 조회·판정 표와 같다 · #196). */
const judgmentLabel = (draft: ItemDraft): string =>
  draft.automaticJudgment ? t.fields.automaticJudgment : t.values.none;

/**
 * 우 하단 — 검사 항목.
 *
 * **표시 번호는 목록 안의 위치(1..N)다.** 저장된 순서 값을 그대로 보이지 않는다 —
 * 서버 채번은 서버 재량이라 10·20으로 올 수 있고, 그 값을 보이면 사용자가 그것을 자료로 읽는다.
 *
 * **정렬 가능한 열을 두지 않는다.** 정렬은 보는 방식이고 재배치는 편집이라
 * 함께 쓰면 결과가 어긋난다(디자인 시스템도 정렬이 켜지면 이동 버튼을 비활성화한다).
 *
 * **순서를 바꿔도 저장하지 않는다.** 순서 컬럼에 유일 제약이 있어 행 단위 저장은
 * 중간 상태가 반드시 제약을 위반한다 — 최종 순서 전체를 「저장」에서 한 번에 보낸다(공유계약 A-5).
 */
export const ItemPane = ({
  drafts,
  uomLabel,
  dataTypeLabel,
  isLoading,
  isVersionSelected,
  loadError,
  optionsNotice,
  isEditable,
  banner,
  onRemove,
  onReorder,
  inlineEdit,
}: ItemPaneProps) => {
  /*
   * 값 칸(목표 · 범위 · 유형 · 횟수 · 판정)은 값이 잘리지 않는 고정 폭이고, 「항목」만 폭을 정하지 않아 남는 폭을 맡는다
   * (사용자 지시 2026-11-27) — 항목 이름은 길어 말줄임 · title 로 보고, 숫자 값은 끝까지 보인다.
   * 칸이 좁으면 항목이 0 으로 사라지지 않게 표 최소 폭(app.css `.inspection-standard-item-rows table`)이 자리를 남기고,
   * 그보다 좁으면 표 안에서 옆으로 구른다.
   */
  const columns: Column<ItemDraft>[] = [
    {
      key: 'displayNo',
      header: t.fields.sequence,
      align: 'end',
      width: '64px',
      render: (_row, rowIndex) => String(rowIndex + 1),
    },
    {
      key: 'inspectionItemCode',
      header: t.fields.itemSpec,
      /*
       * 「필수」는 이름 앞 라벨 — 검사 조회·판정의 검사 항목별 결과 표와 같다(#196).
       * 칸 글은 왼쪽 정렬이고(머리글은 다른 열처럼 가운데 · 사용자 지시 2026-11-27), 이름이 잘렸을 때만 커서를 두면 힌트로 다 보인다.
       */
      render: (row) => {
        const label = t.values.itemLabel(row.inspectionItemCode, row.inspectionItemName);
        return (
          <CutHint className="inspection-standard-item-cell" text={label}>
            {row.requiredFlag && (
              <Chip variant="status" size="sm" status="idle">
                {t.fields.requiredFlag}
              </Chip>
            )}
            <span className="inspection-standard-item-name" data-cut-text>
              {label}
            </span>
          </CutHint>
        );
      },
    },
    /* 규격 한 칸 두 층 — 숫자 항목이 아니면 검사값 유형(「불리언」 등)을 적는다(사용자 결정 2026-12-07 시안 B). */
    {
      key: 'spec',
      header: t.fields.spec,
      align: 'end',
      width: '170px',
      render: (row) => {
        if (row.dataTypeCode !== '' && row.dataTypeCode !== 'NUMERIC') {
          return (
            <span className="inspection-standard-spec-muted">
              {dataTypeLabel(row.dataTypeCode)}
            </span>
          );
        }
        /* 단위는 코드만(「MM」) — 「MM · 밀리미터」면 칸이 좁아 아래 한계 줄이 잘렸다(실데이터 2026-12-07). */
        const unit = row.uomId === '' ? null : (uomLabel(row.uomId).split(' · ')[0] ?? null);
        const [top, bottom] = specLayers(row, unit);
        return (
          <span className="inspection-standard-spec">
            {top}
            {bottom === null ? null : (
              <span className="inspection-standard-spec-limit">{bottom}</span>
            )}
          </span>
        );
      },
    },
    {
      key: 'measurementCount',
      header: t.fields.measurementCount,
      align: 'end',
      width: '96px',
    },
    {
      key: 'judgment',
      header: t.fields.judgment,
      align: 'center',
      width: '96px',
      render: (row) => judgmentLabel(row),
    },
    {
      key: 'rowActions',
      header: t.fields.rowActions,
      align: 'center',
      width: '96px',
      render: (row, rowIndex) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={t.actions.removeItem(rowIndex + 1)}
          disabled={!isEditable}
          onClick={() => onRemove(row.draftId)}
        />
      ),
    },
  ];

  /*
   * 줄에서 바로 고치기(사용자 결정 2026-12-07 시안 B) — 칸이 곧 입력이다. 바뀐 칸은 노랗게, 임시 저장에서 걸린 칸은 빨갛게.
   * 열 폭은 고정이고(입력 칸이 잘리지 않게) 사용자가 바꾼 읽기 표의 순서 · 폭과 섞지 않는다. 숫자 항목이 아니면 규격 칸을 잠근다.
   */
  const editColumns: Column<ItemDraft>[] | null =
    inlineEdit === undefined
      ? null
      : (() => {
          const ti = t.inline;
          const baseOf = (row: ItemDraft) =>
            inlineEdit.baseline.find((base) => base.draftId === row.draftId);
          const isChanged = (row: ItemDraft, key: keyof ItemDraft): boolean => {
            const base = baseOf(row);
            return base === undefined || base[key] !== row[key];
          };
          /* 줄에 바뀐 칸이 하나라도 있거나 새 줄이면 줄 전체가 노랗다(시안 B). */
          const isRowChanged = (row: ItemDraft): boolean => {
            const base = baseOf(row);
            return (
              base === undefined ||
              (Object.keys(row) as (keyof ItemDraft)[]).some((key) => base[key] !== row[key])
            );
          };
          const errorsOf = (row: ItemDraft): Record<string, string> =>
            inlineEdit.showErrors ? inlineEdit.errorsOf(row) : {};
          const isNumeric = (row: ItemDraft): boolean =>
            row.dataTypeCode === '' || row.dataTypeCode === NUMERIC_DATA_TYPE;
          const box = (changed: boolean, error: string | undefined): string =>
            `inspection-standard-cell-input${error !== undefined ? ' is-invalid' : changed ? ' is-changed' : ''}`;
          const input = (
            row: ItemDraft,
            rowIndex: number,
            field:
              | 'inspectionItemCode'
              | 'inspectionItemName'
              | 'targetValue'
              | 'lowerLimit'
              | 'upperLimit'
              | 'measurementCount',
            header: string,
            numeric = false,
          ) => {
            const error = errorsOf(row)[field];
            return (
              <TextField
                size="sm"
                aria-label={ti.cellLabel(rowIndex + 1, header)}
                aria-invalid={error !== undefined || undefined}
                title={error}
                inputMode={numeric ? 'decimal' : undefined}
                value={row[field]}
                containerClassName={box(isChanged(row, field), error)}
                onChange={(event) =>
                  inlineEdit.onChange(
                    row.draftId,
                    field === 'inspectionItemCode' ||
                      field === 'inspectionItemName' ||
                      field === 'measurementCount'
                      ? { [field]: event.target.value }
                      : specPatch(row, field, event.target.value),
                  )
                }
              />
            );
          };
          const derived = (
            row: ItemDraft,
            rowIndex: number,
            field: 'tolPlus' | 'tolMinus',
            header: string,
          ) => (
            <DerivedField
              label={ti.cellLabel(rowIndex + 1, header)}
              disabled={row.targetValue === ''}
              value={field === 'tolPlus' ? tolPlusOf(row) : tolMinusOf(row)}
              /* 공차 칸은 공차 자체가 바뀌었을 때만 — 기준값만 바꿔 한계가 따라 움직인 것은 바뀐 칸이 아니다. */
              changed={(() => {
                const base = baseOf(row);
                const tolOf = field === 'tolPlus' ? tolPlusOf : tolMinusOf;
                return base === undefined || tolOf(base) !== tolOf(row);
              })()}
              onChange={(text) => inlineEdit.onChange(row.draftId, specPatch(row, field, text))}
            />
          );
          /*
           * 하한 · 상한 — 기준값이 있으면 기준값 ± 공차로 셈한 글(시안 B), 없으면(「≤ 0.5」 같은 한쪽 한계) 그대로 입력 칸.
           * 숫자 항목이 아니면 이 줄의 규격 칸들은 비우고 기준값 칸이 「OK / NG 항목 — 규격 없음」을 다섯 칸에 걸쳐 적는다.
           */
          const limit = (
            row: ItemDraft,
            rowIndex: number,
            key: 'lowerLimit' | 'upperLimit',
            header: string,
          ) => {
            if (!isNumeric(row)) return null;
            if (row.targetValue === '') return input(row, rowIndex, key, header, true);
            const error = errorsOf(row)[key];
            return (
              <span
                className={`inspection-standard-limit-text${error !== undefined ? ' is-invalid' : ''}`}
                title={error}
              >
                {row[key]}
              </span>
            );
          };
          const noSpec = (row: ItemDraft): string =>
            ti.noSpec(row.dataTypeCode === 'BOOLEAN' ? ti.okNg : dataTypeLabel(row.dataTypeCode));
          /* 선택 칸 — 바뀌면 주황, 걸리면 빨강 테두리. 값이 없으면 흐린 「선택」. */
          const select = (
            row: ItemDraft,
            rowIndex: number,
            field:
              'dataTypeCode' | 'uomId' | 'inspectionMethodCode' | 'defaultInspectionEquipmentId',
            header: string,
            options: SelectOption[],
            onPick: (value: string) => Partial<ItemDraft>,
          ) => {
            const error = errorsOf(row)[field];
            return (
              <span className={box(isChanged(row, field), error)} title={error}>
                <Select
                  size="sm"
                  aria-label={ti.cellLabel(rowIndex + 1, header)}
                  options={options}
                  value={row[field]}
                  placeholder={t.values.empty}
                  invalid={error !== undefined}
                  onChange={(value) => inlineEdit.onChange(row.draftId, onPick(value))}
                />
              </span>
            );
          };
          /* 수치가 아닌 유형으로 바꾸면 단위 · 기준값 · 한계를 비운다(종전 항목 창과 같은 규칙 · 2026-11-30). */
          const pickDataType = (dataTypeCode: string): Partial<ItemDraft> =>
            dataTypeCode !== '' && dataTypeCode !== NUMERIC_DATA_TYPE
              ? { dataTypeCode, uomId: '', targetValue: '', lowerLimit: '', upperLimit: '' }
              : { dataTypeCode };
          const opts = inlineEdit.options;
          return [
            {
              key: 'displayNo',
              header: ti.no,
              width: '44px',
              align: 'center',
              /* 바뀐 줄 표식은 숨은 span — 줄 전체를 노랗게 칠하는 CSS(`tr:has(...)`)가 겨눈다. */
              render: (row, rowIndex) => (
                <>
                  {isRowChanged(row) && <span className="inspection-standard-row-changed" hidden />}
                  {rowIndex + 1}
                </>
              ),
            },
            {
              key: 'inspectionItemCode',
              header: ti.code,
              width: '104px',
              render: (row, rowIndex) => input(row, rowIndex, 'inspectionItemCode', ti.code),
            },
            {
              key: 'inspectionItemName',
              header: ti.item,
              render: (row, rowIndex) => input(row, rowIndex, 'inspectionItemName', ti.item),
            },
            {
              key: 'dataTypeCode',
              header: ti.dataType,
              width: '104px',
              render: (row, rowIndex) =>
                select(
                  row,
                  rowIndex,
                  'dataTypeCode',
                  ti.dataType,
                  opts.dataType(row.dataTypeCode),
                  pickDataType,
                ),
            },
            {
              key: 'targetValue',
              header: t.fields.targetValue,
              width: '80px',
              render: (row, rowIndex) =>
                isNumeric(row) ? (
                  input(row, rowIndex, 'targetValue', t.fields.targetValue, true)
                ) : (
                  <span className="inspection-standard-no-spec">{noSpec(row)}</span>
                ),
            },
            {
              key: 'tolPlus',
              header: ti.tolPlus,
              width: '64px',
              render: (row, rowIndex) =>
                isNumeric(row) ? derived(row, rowIndex, 'tolPlus', ti.tolPlus) : null,
            },
            {
              key: 'tolMinus',
              header: ti.tolMinus,
              width: '64px',
              render: (row, rowIndex) =>
                isNumeric(row) ? derived(row, rowIndex, 'tolMinus', ti.tolMinus) : null,
            },
            {
              key: 'lowerLimit',
              header: ti.lower,
              align: 'end',
              width: '68px',
              render: (row, rowIndex) => limit(row, rowIndex, 'lowerLimit', ti.lower),
            },
            {
              key: 'upperLimit',
              header: ti.upper,
              align: 'end',
              width: '68px',
              render: (row, rowIndex) => limit(row, rowIndex, 'upperLimit', ti.upper),
            },
            {
              key: 'uomId',
              header: ti.uom,
              width: '96px',
              /* 단위는 수치 항목만 — 아니면 규격 없음 글이 이 칸까지 걸친다. */
              render: (row, rowIndex) =>
                isNumeric(row)
                  ? select(row, rowIndex, 'uomId', ti.uom, opts.uom(row.uomId), (uomId) => ({
                      uomId,
                    }))
                  : null,
            },
            {
              key: 'measurementCount',
              header: ti.count,
              width: '56px',
              render: (row, rowIndex) => input(row, rowIndex, 'measurementCount', ti.count, true),
            },
            {
              key: 'judgment',
              header: t.fields.judgment,
              width: '84px',
              render: (row, rowIndex) => (
                <span className={box(isChanged(row, 'automaticJudgment'), undefined)}>
                  <Select
                    size="sm"
                    aria-label={ti.cellLabel(rowIndex + 1, t.fields.judgment)}
                    options={[
                      { value: 'auto', label: ti.judgmentAuto },
                      { value: 'manual', label: ti.judgmentManual },
                    ]}
                    value={row.automaticJudgment ? 'auto' : 'manual'}
                    onChange={(value) =>
                      inlineEdit.onChange(row.draftId, { automaticJudgment: value === 'auto' })
                    }
                  />
                </span>
              ),
            },
            {
              key: 'inspectionMethodCode',
              header: ti.method,
              width: '112px',
              render: (row, rowIndex) =>
                select(
                  row,
                  rowIndex,
                  'inspectionMethodCode',
                  ti.method,
                  [{ value: '', label: t.values.empty }, ...opts.method(row.inspectionMethodCode)],
                  (inspectionMethodCode) => ({ inspectionMethodCode }),
                ),
            },
            {
              key: 'defaultInspectionEquipmentId',
              header: ti.equipment,
              width: '128px',
              render: (row, rowIndex) =>
                select(
                  row,
                  rowIndex,
                  'defaultInspectionEquipmentId',
                  ti.equipment,
                  [
                    { value: '', label: t.values.empty },
                    ...opts.equipment(row.defaultInspectionEquipmentId),
                  ],
                  (defaultInspectionEquipmentId) => ({ defaultInspectionEquipmentId }),
                ),
            },
            {
              key: 'requiredFlag',
              header: ti.required,
              width: '52px',
              align: 'center',
              render: (row, rowIndex) => (
                <span
                  className={`inspection-standard-cell-check${isChanged(row, 'requiredFlag') ? ' is-changed' : ''}`}
                >
                  <Checkbox
                    aria-label={ti.cellLabel(rowIndex + 1, ti.required)}
                    checked={row.requiredFlag}
                    onChange={(event) =>
                      inlineEdit.onChange(row.draftId, { requiredFlag: event.target.checked })
                    }
                  />
                </span>
              ),
            },
            {
              key: 'rowActions',
              header: '',
              align: 'center',
              width: '40px',
              /* 줄 끝 ✕ 하나 — 「자세히」 창은 걷었다(모든 칸이 줄에 있다 · 사용자 지시 2026-12-07). 순서 이동은 그 옆 DS 열. */
              render: (row, rowIndex) => (
                <IconButton
                  icon="close"
                  size="sm"
                  className="inspection-standard-row-remove"
                  aria-label={t.actions.removeItem(rowIndex + 1)}
                  onClick={() => onRemove(row.draftId)}
                />
              ),
            },
          ];
        })();

  /*
   * 열 순서 · 폭은 사용자가 바꾸고 브라우저에 남는다 — 검사 기준 목록 · 검사 조회·판정 표와 같다(omf-all-around#196).
   * 고칠 수 없는 버전에는 편집 열을 두지 않는다 — 누를 수 없는 단추만 줄마다 남는다.
   */
  const ordered = useColumnOrder(
    /* `:v3` — 유형 · 목표 · 범위를 「규격」 한 열로 합쳤다(2026-12-07 시안 B). 예전 순서 · 폭은 버린다. */
    'omf-mes:inspection-standard:columns:items:order:v3',
    isEditable ? columns : columns.filter((column) => column.key !== 'rowActions'),
  );
  /* `:v2` — 모든 열이 고정 폭이던 때 최소 폭으로 잘못 저장된 값을 버리고 새로 시작한다(#196). */
  const resizable = useColumnWidths('omf-mes:inspection-standard:columns:items:v3', ordered, {
    fitContent: true,
  });
  /*
   * 순서 이동 열은 디자인 시스템이 따로 그린다 — 그 폭을 빼고 맞추지 않으면 그 열이 3px로 눌려
   * 끌 손잡이를 잡을 수 없다(#196).
   */
  const fit = useFitColumns(resizable.columns, {
    scrollX: true,
    reserve: isEditable ? REORDER_COLUMN_WIDTH : 0,
  });

  /** 선택 전 → 조회 실패 → 로딩 → 표 순서로 하나만 낸다. */
  const listSlot = (): ReactNode => {
    if (!isVersionSelected) {
      return (
        <EmptyState
          size="sm"
          /* 둥근 바탕 위 아이콘 · 제목 · 설명 — 「검사 기준을 선택해 주세요」와 같은 모양(사용자 시안 · #196). */
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="layers" size={20} />
            </span>
          }
          title={t.empty.versionNotSelected}
          description={t.empty.versionNotSelectedDescription}
        />
      );
    }

    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.items}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    if (editColumns !== null) {
      return (
        /* 순서 이동 열(DS)은 시안 B 에서 뺐다가 되살림(사용자 지시 2026-12-07) — 줄 끝 맨 오른쪽. */
        <div className="inspection-queue-table inspection-standard-table-box inspection-standard-item-rows is-editing is-reorderable">
          <Table
            density="compact"
            columns={editColumns}
            rows={drafts}
            getRowId={(row) => row.draftId}
            reorderable
            onRowReorder={onReorder}
            empty={
              <EmptyState
                size="sm"
                live
                icon={<Icon name="content_paste_off" size={32} />}
                title={t.empty.itemNoneTitle}
                description={t.empty.itemNoneDescription}
              />
            }
          />
        </div>
      );
    }

    return (
      /* 표 전체를 얇은 테두리 상자로 — 0건이어도 머리를 두고 표 안에 아이콘 · 제목 · 안내를 띄운다(검사 조회·판정과 같다 · #196). */
      <div
        ref={fit.ref}
        className={`inspection-queue-table inspection-standard-table-box inspection-standard-item-rows${isEditable ? ' is-reorderable' : ''}`}
        style={resizable.style}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={drafts}
          getRowId={(row) => row.draftId}
          /*
           * 순서 이동 열은 디자인 시스템이 렌더하고 접근성 처리(포커스 이동·라이브 안내)도 맡는다.
           * 잠긴 상태에서는 이 열 자체를 내지 않는다 — 눌러도 아무 일이 없는 버튼을 남기는 것보다 없는 편이 정직하다.
           * 무엇이 막혔는지는 머리의 「읽기 전용」과 안내 한 줄이 말한다.
           */
          reorderable={isEditable}
          onRowReorder={onReorder}
          empty={
            <EmptyState
              size="sm"
              live
              icon={<Icon name="content_paste_off" size={32} />}
              title={t.empty.itemNoneTitle}
              /* 고칠 수 없는 버전에는 설명을 두지 않는다 — 안내는 상태 표시 오른쪽 한 줄(사용자 지시 · #258). */
              description={isEditable ? t.empty.itemNoneDescription : undefined}
            />
          }
        />
      </div>
    );
  };

  return (
    <section className="pane" aria-label={t.panes.items}>
      {optionsNotice}
      {banner}

      {/*
       * 머리 — 제목은 「버전별 설정」 줄(「검사 항목」 · 건수)이 말하므로 화면에서는 감추고 접근 이름으로만 남긴다.
       * 「+ 항목 추가」는 그 줄 오른쪽 끝에 있다(사용자 시안 · omf-all-around#258).
       */}
      {isVersionSelected && (
        <h4 className="inspection-standard-visually-hidden">
          {t.versionSection.itemsTitle(drafts.length)}
        </h4>
      )}

      {/* 「임시 저장」은 카드 바닥 줄 「확정」 왼쪽 하나로 모았다 — 항목 · 도면을 한 번에(사용자 지시 · #258). */}
      {listSlot()}
    </section>
  );
};
