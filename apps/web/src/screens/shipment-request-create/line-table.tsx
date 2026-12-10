import { Button, Checkbox, IconButton, Table, TextField, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { splitCodeName } from '../../patterns/split-code-name';
import { shortageQtyOf } from './shortage-banner';
import {
  describeAvailableQty,
  describeReference,
  toReference,
  type AvailableQtyLookup,
  type ItemNameLookup,
  type ReferenceSource,
} from './lookups';
import type { AssignmentMode, SelectOption, ShipmentRequestLineDraft } from './types';
import type { SelectItems } from '@crefle/web-ui';
import { lineFieldId, readQty, type LineFieldName } from './validation';

const t = messages.shipmentRequestCreate;

/**
 * 열 폭 — 흡수 열(품목)에도 예산을 잡는다(`docs/layout-conventions.md` 의 방법).
 *
 * | 열 | 폭 | 근거 |
 * | --- | ---: | --- |
 * | **품목** | **미지정** | 「코드 · 이름」을 담고 남는 폭을 흡수한다(예산 **272px**) |
 * | 요청 | 112px | 수 + 단위 표기(지시서 경유) 또는 `sm` 입력칸(단독 생성) |
 * | 단위 | 144px | 이름 표기(지시서 경유) 또는 `sm` 선택칸(단독 생성) |
 * | 가용 | 96px | 수만(로딩·실패 문구도 이 폭 안) |
 * | 배정 | 152px | `sm` 입력칸 + 오류 + 「부족」 표식 |
 * | 검사 | 120px | 체크 + 「기준 없음」(2026-12-09 — OQC 기준이 없으면 붙는다) |
 * | 행 조작(단독 생성만) | 64px | 아이콘 버튼 하나 |
 * | **지정 폭 합** | **624 · 688px** | 흡수 열 예산 272px 을 더하면 896 · 960px (2026-12-09 검사 칸 +32px) |
 *
 * ⭐ **두 열을 걷어 품목 열이 넓어졌다**(사용자 결정 2026-09-18). 종전에는 「고객 LOT 요구」
 * 200px·「잔여 유효기간」 128px 이 더 있어 지정 폭 합이 **984px** 이었고, 담는 칸 928px 을
 * 넘은 56px 이 **폭을 지정하지 않은 품목 열에서 깎였다** — 가장 중요한 열이 가장 좁았다.
 * 게다가 그 칸 안에 검색칸·선택칸·한계 문구가 세로로 쌓여 있었다.
 *
 * ⚠ **단위 열 144px 은 종전 예산 표에 빠져 있었다**(이 주석의 앞 판과 설계 선행 문서 둘 다).
 * 그래서 「지정 폭 합 840」으로 읽혔는데 실제는 984 였다 — 이번에 실측해 바로잡았다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
const WIDTH = {
  /**
   * 품목 「코드 · 이름」. 정해 두지 않으면 고정 칸(수량·단위·창고·검사 …)이 자리를 다 가져가
   * 1440 폭에서 「FG-A · 통합 완제품」처럼 여러 줄로 잘린다(omf-all-around#348). 표가 넓어지면 가로로 민다.
   */
  item: '240px',
  requestedQty: '112px',
  uom: '144px',
  availableQty: '96px',
  allocatedQty: '152px',
  inspection: '120px',
  rowActions: '64px',
} as const;

/**
 * 단독 생성(ERP S/O 없이 생성 팝업 · #360) — 넓은 팝업(80rem)이라 남는 폭을 품목 · 출고 창고에 먼저 준다
 * (사용자 지시 2026-11-27). 지정 폭 합 1,224px(2026-12-09 검사 칸 +32px) — 팝업 본문 폭 안이다. S/O 편성 폼은 위 폭 그대로.
 */
const STANDALONE_WIDTH = {
  item: '296px',
  warehouse: '240px',
} as const;

/**
 * S/O 편성 표(사용자 결정 2026-12-08 안 A) — **칸마다 값 하나, 줄은 한 줄.** 종전에는 「코드 · 이름」이 240px 칸에서 세 줄로
 * 접히고 그 밑에 ERP 창고 · 「첫 줄 창고로 채움」이 붙어 줄 하나가 93~113px 였다(27줄 S/O 의 상세 3,132px).
 * 품목명만 폭을 정하지 않아 남는 폭을 받고, 잘리면 잘린 글 힌트로 본다. 지정 폭 합 712px — 품목명 최소 120px 을 더한
 * 832px 보다 좁으면 표만 가로로 민다(`.sr-create-sheet .wide-table table`).
 */
const ORDER_WIDTH = {
  itemCode: '120px',
  requestedQty: '60px',
  /* 숫자 6자리가 늘 들어가는 고정 폭(사용자 지시 2026-12-10) — 입력칸 안 글자 자리 59px(6자리 51px + 여유).
     종전 76px 은 글자 자리가 6자리보다 좁았다. */
  allocatedQty: '104px',
  uom: '44px',
  availableQty: '64px',
  warehouse: '148px',
  /* 체크 + 「기준 없음」 한 줄(사용자 결정 2026-12-09 안 A) — 종전 52px 은 체크 하나 폭이었다. */
  inspection: '112px',
  split: '60px',
} as const;

export interface LineTableProps {
  mode: AssignmentMode;
  rows: ShipmentRequestLineDraft[];
  /** 줄 단위 오류. 열쇠는 `lineFieldId`가 만든다 — 줄이 둘 이상일 때 서로 섞이지 않는다 */
  errors: Record<string, string>;
  /** 품목 이름 풀이 — 번호 하나씩 푼다(`lookups.ts` 의 `useItemNames`). */
  itemNames: ItemNameLookup;
  uomLookup: ReferenceSource;
  uomOptions: SelectOption[];
  availableQty: AvailableQtyLookup;
  isLocked?: boolean;
  onPatch: (key: string, patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>) => void;
  onRemove: (key: string) => void;
  /** 검사 머리 칸 — 모든 줄의 출하검사 대상을 한 번에 켜거나 끈다. S/O 편성 표에서만 쓰인다. */
  onSetAllInspection?: (required: boolean) => void;
  /**
   * 그 품목에 출하 요청일 기준 OQC 검사 기준이 없는가(`oqc-readiness.ts`). 검사를 켠 줄에만 「기준 없음」이 붙는다
   * (사용자 결정 2026-12-09 안 A). 모르면 `false` 라 아무것도 붙지 않는다.
   */
  isInspectionPlanMissing?: (itemId: string) => boolean;
  /** 그 줄의 품목을 고르거나 바꿨다(검색 선택칸 · #360). 단독 생성에서만 쓰인다. 기준 단위도 함께 넘긴다. */
  onSelectItem: (key: string, item: { itemId: number; baseUomId: number }) => void;
  /** 출고 창고 선택지(피처 012 FR-003) — 고른 사업부의 활성 창고. 묶음 제목에 사업부가 붙는다. */
  warehouseOptions: SelectItems;
  /** 사업부를 골랐는가 — 아니면 창고 칸·[나누기]가 잠긴다(US1-2). */
  hasBusinessUnit: boolean;
  onChangeWarehouse: (key: string, warehouseId: string) => void;
  /** S/O 줄을 나눈다(FR-005). S/O 경유에서만 쓰인다. */
  onSplit: (key: string) => void;
  /** 나눈 줄을 「SO 번호 n행」으로 가리킨다. 단독 생성은 `null`. */
  salesOrderNo: string | null;
}

/**
 * 출하작업지시 라인 표 — 5열(품목·요청·단위·가용·배정·검사)에 단독 생성일 때만 행 조작 열이
 * 붙는다.
 *
 * ⛔ **「고객 LOT 요구」·「잔여 유효기간」 두 열을 걷었다**(사용자 결정 2026-09-18). 표시만이
 * 아니라 입력 자리와 본문 실림까지 없앴다 — 계약은 둘 다 선택으로 두고, 값이 없으면 서버가
 * 조건 판정 자체를 하지 않는다(`assertShelfLife` 는 하한이 널이면 곧바로 반환한다). 지시서가
 * 두 값을 실어 오지 않으므로 **들어오는 데이터를 버리는 일도 없다.** 되살리려면 이 표와
 * 초안·검증·본문 네 곳을 되돌린다.
 *
 * **지시서 경유는 품목·요청 수량이 읽기 전용이다**(미결 항목 표의 구현 판단). 배정 수량·검사
 * 대상은 계약이 라인마다 받으므로(`ShipmentRequestLineCreate`) 두 모드 모두에서 고칠 수 있다.
 *
 * 표 안의 입력칸이라 보이는 라벨을 둘 자리가 없다 — `aria-label`에 줄번호를 넣는다
 * (배치 규범 3의 이탈 조건).
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const LineTable = ({
  mode,
  rows,
  errors,
  itemNames,
  uomLookup,
  uomOptions,
  availableQty,
  isLocked = false,
  onPatch,
  onRemove,
  onSelectItem,
  warehouseOptions,
  hasBusinessUnit,
  onChangeWarehouse,
  onSplit,
  salesOrderNo,
  onSetAllInspection,
  isInspectionPlanMissing,
}: LineTableProps) => {
  const isFromOrder = mode === 'fromOrder';

  const errorOf = (row: ShipmentRequestLineDraft, field: LineFieldName): string | undefined =>
    errors[lineFieldId(row.key, field)];

  /** 필수 열 머리 — 빨간 * 는 이름 밖(aria-hidden)이라 열 머리 접근 이름이 그대로다. */
  const requiredHeader = (label: string) => (
    <>
      {label}
      <span className="required-mark" aria-hidden="true">
        {' *'}
      </span>
    </>
  );

  /**
   * 그 줄의 단위 이름 — **단위 열이 쓰는 유일한 자리**다.
   *
   * ⛔ **수량 칸에 다시 적지 않는다**(사용자 지시 2026-09-18). 종전에는 요청·배정 수량 아래에
   *    보조 문구로 단위를 달았는데, 그 한 줄이 입력칸을 밀어 올려 **줄마다 높이가 달라 보였다.**
   *    게다가 `shipment_request_line` 의 단위 칸은 `uom_id` **하나**이고 요청·배정·출하 수량
   *    셋이 그것을 함께 쓴다 — 계약 본문도 라인당 `uomId` 하나다. 수량마다 단위를 다시 적는 것은
   *    **구조상 있을 수 없는 차이**를 있는 것처럼 보이게 하는 중복이었다.
   */
  /** 「SO 번호 n행」 — 나눈 줄과 묶음 합계가 S/O 줄을 가리킬 때 쓴다. */
  const sourceRefOf = (row: ShipmentRequestLineDraft): string =>
    salesOrderNo === null || row.salesOrderLineNo === null
      ? t.values.empty
      : t.lineTable.salesOrderLineRef(salesOrderNo, row.salesOrderLineNo);

  const uomNameOf = (row: ShipmentRequestLineDraft): string =>
    row.uomId === '' ? '' : describeReference(toReference(uomLookup, Number(row.uomId)));

  const isShort = (row: ShipmentRequestLineDraft): boolean =>
    shortageQtyOf(row, availableQty) !== null;

  /** 품목 「코드 · 이름」을 두 칸으로 — 코드에는 「 · 」가 없다(`lookups.ts` 의 `fetchItemName`). 풀기 전이면 이름 칸에 상태 글. */
  const itemPartsOf = (row: ShipmentRequestLineDraft): { code: string; name: string } => {
    const state = itemNames.of(row.itemId === '' ? null : Number(row.itemId));

    if (state.kind !== 'named') return { code: t.values.empty, name: describeReference(state) };

    return splitCodeName(state.label, '');
  };

  /**
   * 검사 칸 — 체크 뒤에 「기준 없음」을 한 줄로 붙인다(사용자 결정 2026-12-09 안 A). 칸은 왼쪽 정렬이라 표시가 붙었다
   * 떨어져도 체크 자리가 움직이지 않는다.
   */
  const inspectionCell = (row: ShipmentRequestLineDraft, rowIndex: number) => (
    <span className="sr-inspection-cell">
      <Checkbox
        aria-label={t.lineTable.inspectionLabel(rowIndex + 1)}
        checked={row.shippingInspectionRequired}
        disabled={isLocked}
        onChange={(event) => {
          onPatch(row.key, { shippingInspectionRequired: event.target.checked });
        }}
      />
      {row.shippingInspectionRequired && isInspectionPlanMissing?.(row.itemId) === true && (
        <span className="sr-inspection-missing">{t.lineTable.inspectionPlanMissing}</span>
      )}
    </span>
  );

  const allInspection = rows.length > 0 && rows.every((row) => row.shippingInspectionRequired);
  const someInspection = rows.some((row) => row.shippingInspectionRequired);

  /*
   * ⭐ S/O 편성 표(사용자 결정 2026-12-08 안 A) — 품목코드 · 품목명 두 칸, 단위는 코드만, ERP 창고 · 채움 문구 · 부족 글자를
   *    줄 안에 두지 않는다. 가용이 모자라면 가용 숫자만 황갈색으로 짚고, 개수는 단추 줄이 한 번 말한다.
   */
  const orderColumns: Column<ShipmentRequestLineDraft>[] = [
    {
      key: 'itemCode',
      header: t.lineTable.itemCode,
      width: ORDER_WIDTH.itemCode,
      render: (row) =>
        row.splitOf !== null ? null : (
          <CutHint className="cut-hint-text sr-item-code" text={itemPartsOf(row).code}>
            {itemPartsOf(row).code}
          </CutHint>
        ),
    },
    {
      key: 'itemName',
      header: t.lineTable.itemName,
      render: (row) => {
        /* 나눈 줄 — 품목은 원 줄과 같다. 어느 S/O 줄에서 나왔는지만 적는다(시안 W0401-After). */
        const text =
          row.splitOf !== null
            ? t.lineTable.splitRowLabel(sourceRefOf(row))
            : itemPartsOf(row).name;

        return (
          <CutHint
            className={row.splitOf === null ? 'cut-hint-text' : 'cut-hint-text sr-split-row'}
            text={text}
          >
            {text}
          </CutHint>
        );
      },
    },
    {
      key: 'requestedQty',
      header: t.lineTable.requestedQtyShort,
      align: 'end',
      width: ORDER_WIDTH.requestedQty,
      render: (row) => (row.splitOf !== null ? t.values.empty : row.requestedQty),
    },
    {
      key: 'allocatedQty',
      header: t.lineTable.allocatedQtyShort,
      align: 'end',
      width: ORDER_WIDTH.allocatedQty,
      render: (row, rowIndex) => (
        <TextField
          size="sm"
          fullWidth
          inputMode="decimal"
          aria-label={t.lineTable.allocatedQtyLabel(rowIndex + 1)}
          value={row.allocatedQty}
          disabled={isLocked}
          error={errorOf(row, 'allocatedQty')}
          onChange={(event) => {
            onPatch(row.key, { allocatedQty: event.target.value });
          }}
        />
      ),
    },
    {
      key: 'uom',
      header: t.lineTable.uom,
      align: 'center',
      width: ORDER_WIDTH.uom,
      /* 「EA · 개」 대신 코드만 — 줄마다 같은 말을 되풀이하지 않는다. */
      render: (row) => splitCodeName(uomNameOf(row), '').code,
    },
    {
      key: 'availableQty',
      header: t.lineTable.availableQtyShort,
      align: 'end',
      width: ORDER_WIDTH.availableQty,
      render: (row) => {
        const text = describeAvailableQty(
          availableQty.of(
            row.itemId === '' ? null : Number(row.itemId),
            row.warehouseId === '' ? null : Number(row.warehouseId),
          ),
        );

        return isShort(row) ? <span className="sr-short-qty">{text}</span> : text;
      },
    },
    {
      key: 'warehouse',
      header: (
        <span className="info-label">
          {t.lineTable.warehouse}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
          <InfoTip text={t.notes.warehouseRule} />
        </span>
      ),
      width: ORDER_WIDTH.warehouse,
      /* 빈 칸 · 오류는 칸 바탕 · 테로만 — 줄 밑에 글을 달면 줄이 높아진다. 막는 사유는 단추 줄이 말한다. */
      render: (row, rowIndex) => (
        <div
          className={
            row.warehouseCleared ? 'field-cell sr-warehouse is-cleared' : 'field-cell sr-warehouse'
          }
        >
          <Select
            size="sm"
            options={warehouseOptions}
            value={row.warehouseId === '' ? null : row.warehouseId}
            placeholder={
              !hasBusinessUnit
                ? t.lineTable.warehouseNeedsBusinessUnit
                : row.warehouseCleared
                  ? t.lineTable.warehouseReselect
                  : t.lineTable.warehousePlaceholder
            }
            invalid={errorOf(row, 'warehouseId') !== undefined}
            disabled={isLocked || !hasBusinessUnit}
            aria-label={t.lineTable.warehouseLabel(rowIndex + 1)}
            aria-required="true"
            onChange={(value) => {
              onChangeWarehouse(row.key, value);
            }}
          />
        </div>
      ),
    },
    {
      key: 'shippingInspectionRequired',
      /* 머리 칸 체크 — 모든 줄을 한 번에 켜고 끈다. */
      header: (
        <span className="sr-inspection-head">
          <Checkbox
            aria-label={t.lineTable.inspectionAll}
            checked={allInspection}
            indeterminate={someInspection && !allInspection}
            disabled={isLocked || rows.length === 0}
            onChange={(event) => {
              onSetAllInspection?.(event.target.checked);
            }}
          />
          {t.lineTable.inspection}
        </span>
      ),
      align: 'start',
      width: ORDER_WIDTH.inspection,
      render: inspectionCell,
    },
    {
      key: 'rowActions',
      header: '',
      align: 'center',
      width: ORDER_WIDTH.split,
      /* 원 줄은 [나누기](FR-005), 나눈 줄은 [삭제]로 되돌린다. 원 줄은 지울 수 없다(S/O 가 정한 줄). */
      render: (row, rowIndex) =>
        row.splitOf === null ? (
          <Button
            variant="outlined"
            size="sm"
            disabled={isLocked || !hasBusinessUnit}
            aria-label={t.actions.splitLineLabel(rowIndex + 1)}
            onClick={() => {
              onSplit(row.key);
            }}
          >
            {t.actions.splitLine}
          </Button>
        ) : (
          <IconButton
            icon="delete"
            size="sm"
            aria-label={t.actions.removeSplitLine(rowIndex + 1)}
            disabled={isLocked}
            onClick={() => {
              onRemove(row.key);
            }}
          />
        ),
    },
  ];

  if (isFromOrder) {
    return (
      <div className="wide-table sr-order-lines">
        <Table density="compact" columns={orderColumns} rows={rows} getRowId={(row) => row.key} />
      </div>
    );
  }

  /* ERP S/O 없이 생성 팝업의 표(#360) — 품목 · 단위 · 요청 수량을 직접 고른다. */
  const columns: Column<ShipmentRequestLineDraft>[] = [
    {
      key: 'item',
      header: requiredHeader(t.lineTable.item),
      width: STANDALONE_WIDTH.item,
      /* 단독 생성은 표 안 검색 선택칸으로 고르고 바꾼다 — 잘못 고른 줄을 지우고 다시 만들지 않아도 된다. */
      render: (row, rowIndex) => {
        const label = describeReference(
          itemNames.of(row.itemId === '' ? null : Number(row.itemId)),
        );

        if (row.splitOf !== null) {
          /* 나눈 줄 — 품목은 원 줄과 같다. 어느 S/O 줄에서 나왔는지만 적는다(시안 W0401-After). */
          return (
            <span className="sr-split-row">{t.lineTable.splitRowLabel(sourceRefOf(row))}</span>
          );
        }

        /* 품목은 검색 선택칸 — 펼치면 목록, 코드 · 이름으로 찾는다(사용자 지시 · #360). 고른 품목의 기준 단위도 채운다(종전 그대로). */
        return (
          <div className="field-cell">
            <ItemSelect
              size="sm"
              value={row.itemId === '' ? null : row.itemId}
              selectedOption={row.itemId === '' ? null : { value: row.itemId, label }}
              placeholder={t.lineTable.itemUnpicked}
              invalid={errorOf(row, 'itemId') !== undefined}
              disabled={isLocked}
              aria-label={t.lineTable.itemLabel(rowIndex + 1)}
              aria-required="true"
              onItemChange={(item) => {
                onSelectItem(row.key, { itemId: item.itemId, baseUomId: item.baseUomId });
              }}
            />
            {errorOf(row, 'itemId') !== undefined && (
              <span className="field-error">{errorOf(row, 'itemId')}</span>
            )}
          </div>
        );
      },
    },
    {
      key: 'requestedQty',
      header: requiredHeader(t.lineTable.requestedQty),
      align: 'end',
      width: WIDTH.requestedQty,
      render: (row, rowIndex) =>
        row.splitOf !== null ? (
          t.values.empty
        ) : (
          <TextField
            size="sm"
            fullWidth
            inputMode="decimal"
            aria-label={t.lineTable.requestedQtyLabel(rowIndex + 1)}
            aria-required="true"
            value={row.requestedQty}
            disabled={isLocked}
            error={errorOf(row, 'requestedQty')}
            onChange={(event) => {
              onPatch(row.key, { requestedQty: event.target.value });
            }}
          />
        ),
    },
    {
      key: 'uom',
      header: requiredHeader(t.lineTable.uom),
      width: WIDTH.uom,
      render: (row, rowIndex) => (
        <Select
          size="sm"
          options={uomOptions}
          value={row.uomId === '' ? null : row.uomId}
          placeholder={t.lineTable.uomPlaceholder}
          invalid={errorOf(row, 'uomId') !== undefined}
          disabled={isLocked}
          aria-label={t.lineTable.uomLabel(rowIndex + 1)}
          aria-required="true"
          onChange={(value) => {
            onPatch(row.key, { uomId: value });
          }}
        />
      ),
    },
    {
      key: 'availableQty',
      header: t.lineTable.availableQty,
      align: 'end',
      width: WIDTH.availableQty,
      /* 읽기 전용이다 — 장부는 시스템이 아는 값이고 이 화면이 고치는 값이 아니다. */
      render: (row) =>
        describeAvailableQty(
          availableQty.of(
            row.itemId === '' ? null : Number(row.itemId),
            row.warehouseId === '' ? null : Number(row.warehouseId),
          ),
        ),
    },
    {
      key: 'allocatedQty',
      header: t.lineTable.allocatedQty,
      align: 'end',
      width: WIDTH.allocatedQty,
      render: (row, rowIndex) => (
        <div className="field-cell">
          <TextField
            size="sm"
            fullWidth
            inputMode="decimal"
            aria-label={t.lineTable.allocatedQtyLabel(rowIndex + 1)}
            value={row.allocatedQty}
            disabled={isLocked}
            error={errorOf(row, 'allocatedQty')}
            onChange={(event) => {
              onPatch(row.key, { allocatedQty: event.target.value });
            }}
          />
          {/* 0(제외)이나 오류가 아니라 「가용보다 많다」는 사실만 밝힌다 — 막지 않는다(C5). */}
          {/* 부족한 줄에만 「N EA 부족」 작은 글자 — 칸 높이는 다른 줄과 같게 둔다(사용자 개선안 · #360). */}
          {(() => {
            const short = shortageQtyOf(row, availableQty);
            if (short === null) return null;
            const uomCode = uomNameOf(row).split(' · ')[0] ?? '';
            return <span className="sr-shortage-note">{t.shortage.rowNote(short, uomCode)}</span>;
          })()}
        </div>
      ),
    },
    {
      key: 'warehouse',
      /* 고를 수 있는 창고 규칙은 칸 머리 ⓘ 로(관리웹 정리 시안 A — 늘 보이는 규칙 문장을 걷는다). */
      header: (
        <span className="info-label">
          {t.lineTable.warehouse}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
          {/* 단독 생성은 새 줄 창고 규칙(종전 [라인 추가] 아래 ⓘ)도 이 칸 ⓘ 에 함께 적는다(#360). */}
          <InfoTip text={`${t.notes.warehouseRule} ${t.notes.addLineWarehouse}`} />
        </span>
      ),
      width: STANDALONE_WIDTH.warehouse,
      /*
       * ⭐ 줄마다 출고 창고 하나(피처 012 FR-003). 사업부를 고르기 전에는 잠긴다(US1-2).
       * 새 줄은 첫 줄 창고로 채우고(FR-004), 사업부를 바꿔 비운 줄은 노란 테로 짚는다.
       */
      render: (row, rowIndex) => {
        const error = errorOf(row, 'warehouseId');
        const placeholder = !hasBusinessUnit
          ? t.lineTable.warehouseNeedsBusinessUnit
          : row.warehouseCleared
            ? t.lineTable.warehouseReselect
            : t.lineTable.warehousePlaceholder;

        return (
          <div
            className={
              row.warehouseCleared
                ? 'field-cell sr-warehouse is-cleared'
                : 'field-cell sr-warehouse'
            }
          >
            <Select
              size="sm"
              options={warehouseOptions}
              value={row.warehouseId === '' ? null : row.warehouseId}
              placeholder={placeholder}
              invalid={error !== undefined}
              disabled={isLocked || !hasBusinessUnit}
              aria-label={t.lineTable.warehouseLabel(rowIndex + 1)}
              aria-required="true"
              onChange={(value) => {
                onChangeWarehouse(row.key, value);
              }}
            />
            {error !== undefined && <span className="field-error">{error}</span>}
          </div>
        );
      },
    },
    {
      key: 'shippingInspectionRequired',
      /* 단독 생성 팝업은 「검사 요청」(이 줄을 출하검사에 넘길지 · #360). */
      header: t.dialog.inspection,
      align: 'start',
      width: WIDTH.inspection,
      render: inspectionCell,
    },
    {
      key: 'rowActions',
      header: t.dialog.rowActions,
      align: 'center',
      width: WIDTH.rowActions,
      render: (row: ShipmentRequestLineDraft) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={t.dialog.removeLine}
          disabled={isLocked || rows.length <= 1}
          onClick={() => {
            onRemove(row.key);
          }}
        />
      ),
    } satisfies Column<ShipmentRequestLineDraft>,
  ];

  return (
    <div className="wide-table">
      {/*
       * `getRowId`가 초안 키를 쓴다 — 인덱스가 키가 되면 가운데 줄을 지울 때 치고 있던 칸의
       * DOM 노드가 대신 지워져 입력과 포커스가 다른 줄로 옮겨 붙는다.
       */}
      <Table density="compact" columns={columns} rows={rows} getRowId={(row) => row.key} />
    </div>
  );
};
