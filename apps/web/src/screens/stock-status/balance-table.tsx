import {
  Button,
  Chip,
  type ChipStatus,
  type Column,
  EmptyState,
  SkeletonText,
  Table,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { CutHint } from '../../patterns/cut-hint';
import { locationOptionLabel } from '../../patterns/location-label';
import { formatTransactionAt } from './as-of';
import { inventoryTone, qualityTone } from './code-tone';
import type { StockCodeNames } from './code-names';
import type { InboundLotRef } from './filters';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { sortableKeysOf, toSortState, type SortKey } from './sort';
import { toGroupKey, toRowKey, type BalanceView } from './types';
import { groupAxisOf, type ViewAxis } from './view-axis';

const t = messages.stockStatus;

/**
 * 열 폭 예산.
 *
 * **모든 열이 폭을 지정한다.** 디자인 시스템 `Table`은 `table-layout: fixed`이고 폭을
 * `<colgroup>`에 싣는다(번들 실측) — 고정 배치에서 **폭을 지정하지 않은 열은 남는 폭의
 * 잔여분**을 받는다. 지정 합이 표 폭에 가까우면 그 열에 남는 것이 사실상 없다.
 *
 * 이것이 브라우저 확인 F-B2의 원인이다: 지정 합 924px에 `.wide-table` 하한 928px이라
 * 미지정이던 품목 열에 4px만 남았고, 실렌더 82px에서 「ABC-123 · 하우징 커버 A」가
 * **네 줄로 쪼개졌다.** 주 식별자 열이라 표를 훑을 수 없게 된다.
 *
 * **합과 하한의 관계가 뒤집혀 있다.** `.wide-table`은 `min-width`라 **바닥이지 천장이 아니다** —
 * 합이 하한보다 **작으면** 고정 배치가 남는 폭을 나눠 넣어 선언과 실렌더가 어긋나고,
 * 합이 하한 **이상이면** 각 열이 선언한 폭 그대로 렌더되고 모자란 폭은
 * 디자인 시스템의 `overflow-x` 상자가 가로 스크롤로 처리한다(브라우저 확인 B6의 통과 기준이
 * 「좁으면 가로 스크롤이 생긴다」이다). **그래서 합을 하한 아래로 누르지 않는다.**
 *
 * 값은 `docs/layout-conventions.md`의 방법으로 도출한다 — `--type-body-sm` 14px ·
 * ASCII 자폭 약 7.5px · 한글 14px · 셀 여백 32px · 칩 안쪽 여백 24px.
 *
 * | 열 | 폭 | 근거 |
 * | --- | ---: | --- |
 * | 축 열(위치) | **200px** | 「코드 · 이름」이 한 줄에 들어가는 폭. W-06-02 「항목」·W-01-09 흡수 예산과 같은 값 |
 * | 품목코드 · 품목명 | 120px · 160px | 품목은 두 열로 나눈다(사용자 지시 2026-11-24) — 합 280px |
 * | LOT | 144px | `LOT-2026-000045` 15자 113px + 셀 여백 32px |
 * | 보유 | 120px | 수 아래 「음수 보유」 칩(4한글 56 + 공백 4 + 칩 여백 24 = 84) + 32 |
 * | 가용 | 88px | 여섯 자리 수 45 + 32. 아래에 쌓이는 것이 없다 |
 * | 보류 | 136px | 수 아래 「보류 LOT n건」 칩(80 + 칩 여백 24 = 104) + 32 |
 * | 단위 | 96px | **단위 코드만** 낸다(전체 이름은 상세에서) — 8자 60 + 32 |
 * | 품질 상태 · 재고 상태 | 각 120px | 코드 배지 하나(8자 60 + 24 = 84) + 32 |
 * | 소유 | 128px | 「(자사 소유)」 또는 거래처명 아래에 소유 구분 코드 배지가 쌓인다 |
 * | 최근 거래 | 168px | **`yyyy-MM-dd HH:mm`** 16자 120 + 32(`as-of.ts`가 그 형태로 줄인다 · 사용자 지시 2026-10-19) |
 * | 입하 LOT(LOT별만 · 005 FR-035) | 168px | `IL-20261112-0001` 16자 120 + 글자 단추 여백 16 + 32 |
 *
 * | 보기 | 축 열 | 합 |
 * | --- | --- | ---: |
 * | 품목별 | 품목코드 · 품목명 | **1,256px** |
 * | LOT별 | 품목코드 · 품목명 · LOT · 입하 LOT | **1,568px**(입하 LOT 열 포함) |
 * | 위치별 | 위치 · 품목코드 · 품목명 | **1,456px** |
 *
 * **세 합이 모두 928px을 넘는다.** 열이 9~10개인 표를 928px에 넣으려면 열마다 66~91px이라
 * 칩 하나도 한 줄에 들어가지 않는다 — 이 표는 그 하한에 들어가지 않는다.
 * `docs/layout-conventions.md`가 예고한 「세 번째 화면이 하한을 넘겨야 하는」 자리이며,
 * 문서가 권하는 첫 수단(**열을 줄인다**)은 계획 §5.4가 정한 열 구성을 바꾸는 일이라
 * 실행 담당이 단독으로 정하지 않는다(실행 보고에 판단 요청으로 남긴다).
 */
const WIDTH = {
  axis: '200px',
  /* 굵은 품목코드(13자 안팎)가 잘리지 않는 폭(사용자 지시 2026-12-02). */
  itemCode: '152px',
  itemName: '160px',
  lot: '144px',
  onHandQty: '120px',
  availableQty: '88px',
  blocked: '136px',
  uom: '96px',
  code: '120px',
  ownership: '128px',
  lastTransactionAt: '168px',
  inboundLot: '168px',
  count: '96px',
} as const;

export interface BalanceColumnDeps {
  view: ViewAxis;
  uomLookup: ReferenceSource;
  partnerLookup: ReferenceSource;
  /** 위치 목록 — 위치 칸이 별칭을 보이려고 쓴다(별칭이 없거나 아직 안 풀리면 응답 값). */
  locationLookup?: ReferenceSource;
  /**
   * 품질 상태 · 재고 상태 · 소유 구분 코드의 이름(서버 코드 목록 · omf-all-around#360). 없으면 코드를 그대로 보인다.
   */
  codeNames?: StockCodeNames;
  /** 지금 상세를 보고 있는 LOT. 주소가 소유하므로 표는 받아 쓰기만 한다. */
  selectedLotId: number | null;
  onToggleSelect: (lotId: number) => void;
  /** 005 FR-035 — 행의 입하 LOT 번호를 눌러 그 입하 LOT 으로 거른다. 없으면 번호를 글로만 보인다. */
  onFilterInboundLot?: (ref: InboundLotRef) => void;
  /**
   * 품목별 · 위치별 보기에서 고른 줄(`balanceRowKey`). 그 줄의 처리 대기 판정으로 [재등록] · [폐기 요청]을
   * 연다(omf-all-around#375). 없으면 두 보기의 줄은 고르지 않는다.
   */
  pickedRowKey?: string | null;
  onPickRow?: (row: BalanceView) => void;
  /**
   * 「실사」 칸(omf-all-around#393) — 진행 중 실사를 골랐을 때만 화면이 넘긴다. 품목명(LOT별은 LOT) 다음에 선다.
   */
  countCell?: (row: BalanceView) => ReactNode;
  /**
   * 블라인드 실사가 진행 중인 창고의 줄인가(명세 2장 · PR #1881 리뷰) — 그 줄의 보유 · 가용 · 보류 칸에 수량 대신 「블라인드」
   * 표식을 낸다. 조회 조건의 창고와 상관없이 줄의 창고로 가른다. 판정 전 · 실패면 화면이 참을 돌려준다(가리는 쪽).
   */
  isRowBlind?: (row: BalanceView) => boolean;
  /** 지금 쪽에 가린 줄이 있는가 — 있으면 수량 열 정렬을 닫는다(정렬 순서로 가린 수량이 드러난다). */
  hasBlindRow?: boolean;
}

/** 품목별 · 위치별 줄의 식별 — 같은 품목이 위치마다 따로 선다. */
/* 위치별 줄은 위치 · 품목 · LOT 하나다 — LOT 이 빠지면 같은 위치 · 품목의 LOT 줄이 함께 골라진다(omf-all-around#393). */
export const balanceRowKey = (row: BalanceView): string =>
  `${String(row.itemId)}:${row.locationId === null ? '' : String(row.locationId)}:${row.lotId === null ? '' : String(row.lotId)}`;

/** 값이 없는 칸은 비워 두지 않는다 — 자료가 없는 것인지 화면이 빠뜨린 것인지 구분되지 않는다. */
const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

/**
 * 값 목록이 확정되지 않은 코드의 배지.
 *
 * **중립 변형 하나로만 쓴다**(계획 결정 12). 값 집합을 모르는 채 색을 가르면 뜻을 지어내는
 * 것이고, 나중에 값이 확정됐을 때 화면이 이미 틀린 뜻을 말하고 있게 된다.
 * 글자는 서버 코드 목록의 이름(사용자 지시 2026-11-27 · omf-all-around#360) — 이름이 없으면 서버가 준 코드 그대로.
 */
const codeChip = (
  code: string | null,
  nameOf?: (code: string) => string,
  toneOf?: (code: string) => ChipStatus,
): ReactNode =>
  code === null || code === '' ? (
    t.values.empty
  ) : (
    <Chip variant="status" size="sm" status={toneOf?.(code)}>
      {nameOf === undefined ? code : nameOf(code)}
    </Chip>
  );

/** 품목 표기 「코드 · 이름」 — 응답의 값으로 만든다(omf-all-around#379). 조건 줄 선택칸과 같은 모양이다. */
const itemLabelOf = (row: BalanceView): string =>
  row.itemCode === null
    ? t.values.empty
    : row.itemName === null || row.itemName.trim() === ''
      ? row.itemCode
      : `${row.itemCode} · ${row.itemName}`;

/**
 * 위치 표기 — 조건 줄 선택칸과 같은 모양(`locationOptionLabel`)이다. 위치 목록에서 풀리면 그 이름(별칭이 있으면 별칭)을
 * 쓰고, 아직 안 풀렸거나 목록에 없으면 응답의 위치코드 · 위치명으로 만든다(omf-all-around#379 — 잔액 응답에 별칭이 없다).
 * 위치 무관 줄(품목별 · LOT별, 합쳐진 줄)은 비어 오므로 대시로 둔다 — 「(LOT 무관)」 같은 고유 표기를 만들지 않는다.
 */
export const locationLabelOf = (row: BalanceView, locationLookup?: ReferenceSource): string => {
  if (row.locationId === null) return t.values.empty;
  if (locationLookup !== undefined) {
    const named = toReference(locationLookup, row.locationId);
    if (named.kind === 'named') return named.label;
  }
  return row.locationCode === null
    ? t.values.empty
    : locationOptionLabel({ locationCode: row.locationCode, locationName: row.locationName });
};

/** 목록 칸은 모두 가운데 정렬한다(사용자 지시 2026-12-02 「목록도 중앙 정렬」).  */
const QTY_ALIGN = 'center' as const;

/** 블라인드 실사 동안 가리는 수량 칸(명세 2장 — 보유 · 가용 · 보류). */
const QUANTITY_KEYS: ReadonlySet<string> = new Set(['onHandQty', 'availableQty', 'blockedQty']);

/**
 * 보기마다의 열 구성. **부품 밖으로 내보내 열 폭 합과 정렬 가능한 열을 값으로 검사한다.**
 *
 * 세 보기가 뒤쪽 여덟 열을 공유하고 앞쪽 축 열만 다르다 — 품목별 하나, LOT별·위치별 둘이라
 * 열이 9~10개가 된다.
 */
export const buildBalanceColumns = ({
  view,
  uomLookup,
  partnerLookup,
  locationLookup,
  codeNames,
  selectedLotId,
  onToggleSelect,
  onFilterInboundLot,
  pickedRowKey = null,
  onPickRow,
  countCell,
  isRowBlind,
  hasBlindRow = false,
}: BalanceColumnDeps): Column<BalanceView>[] => {
  /*
   * **번호를 문자열로 바꾸는 자리가 없다**(#44). 이름으로 풀 수 없는 세 갈래(미도착·목록에
   * 없음·실패)는 전부 문구로 갈리며, 어느 갈래에도 원시 번호가 담기지 않는다.
   */
  const itemCodeNameOf = (row: BalanceView): { code: string; name: string } => ({
    code: row.itemCode ?? t.values.empty,
    name: row.itemName === null || row.itemName.trim() === '' ? t.values.empty : row.itemName,
  });

  const itemColumn: Column<BalanceView> = {
    /*
     * **열 `key`를 계약의 정렬 열거값과 같게 둔다.** 제어 정렬이 `SortState.key`로 열을 가리키고
     * 디자인 시스템이 그 키로 `aria-sort`를 붙이므로, 표시용 이름을 키로 쓰면 정렬 표시가
     * 어느 머리글에도 붙지 않는다. 정렬되지 않는 열만 뜻이 읽히는 이름을 쓴다.
     */
    key: 'itemCode',
    header: t.table.itemCode,
    width: WIDTH.itemCode,
    align: QTY_ALIGN,
    render: (row) => {
      const code = itemCodeNameOf(row).code;
      /* 품목코드는 굵게 — 다른 목록과 같다(사용자 지시 2026-12-02). */
      if (view === 'lot' || onPickRow === undefined)
        return <strong className="stock-status-item-code">{code}</strong>;

      /* 품목별 · 위치별 줄 고르기 — LOT 칸과 같은 손잡이(줄 아무 곳이나 누르면 이 단추로 넘어온다). */
      const isPicked = balanceRowKey(row) === pickedRowKey;

      return (
        <button
          type="button"
          className={`link-cell stock-status-item-code ${ROW_PICK_CLASS}`}
          aria-current={isPicked ? 'true' : undefined}
          aria-label={isPicked ? t.actions.deselectRow(code) : t.actions.selectRow(code)}
          onClick={() => {
            onPickRow(row);
          }}
        >
          {code}
        </button>
      );
    },
  };

  /** 품목명 칸 — 품목코드와 나눠 둔다(사용자 지시 2026-11-24). 정렬 열거값이 없어 정렬하지 않는다. */
  const itemNameColumn: Column<BalanceView> = {
    key: 'itemName',
    header: t.table.itemName,
    width: WIDTH.itemName,
    align: QTY_ALIGN,
    /*
     * 목록은 한 줄 — 넘치면 말줄임하고 전체 이름은 마우스를 올리면 보인다(사용자 지시 2026-12-02). 브라우저 기본 힌트(`title`)는
     * 뜨지 않을 때가 있어 잘렸을 때만 뜨는 공용 힌트로 띄운다(omf-all-around#405).
     */
    render: (row) => {
      const { name } = itemCodeNameOf(row);
      return (
        <CutHint className="cut-hint-text" text={name}>
          {name}
        </CutHint>
      );
    },
  };

  const lotColumn: Column<BalanceView> = {
    key: 'lotNo',
    header: t.table.lot,
    width: WIDTH.lot,
    /* LOT 번호는 왼쪽, 나머지는 가운데(사용자 지시 · omf-all-around#395). */
    align: 'start',
    /*
     * **`null`이 확정된 뜻을 갖는 자리다**(계획 결정 10) — `toReference`에 그냥 넘기면
     * 「알 수 없음」이 되어 *값이 잘못됐다*는 뜻으로 뒤집힌다. 넘기기 전에 갈라낸다.
     */
    render: (row) => {
      if (row.lotId === null) return t.values.noLot;

      const lotId = row.lotId;
      /* 응답의 LOT 번호를 그대로 쓴다(omf-all-around#379). 번호가 비어 오면 「알 수 없음」 — 이름을 지어내지 않는다. */
      const name = row.lotNo ?? t.values.unknown;
      const isSelected = lotId === selectedLotId;

      /*
       * LOT 칸이 곧 상세를 여는 손잡이다(사용자 지시 2026-11-26 · 「선택」 열 대신 줄 아무 곳이나 눌러 연다 —
       * 표 상자의 `rowPickHandlers` 가 줄 누름을 이 단추로 넘긴다). 고른 LOT 을 다시 누르면 상세를 닫는다(#360).
       *
       * 접근 이름에 **LOT 이름**을 넣는다 — 어느 LOT을 여는지 알 수 있게. **번호를 넣지 않는다**(#44): 이름을
       * 못 푼 줄에는 LOT 칸과 **같은 대체 표기**가 들어가, 눈으로 읽는 값과 보조기술이 읽는 값이 어긋나지 않는다.
       */
      return (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={isSelected ? 'true' : undefined}
          aria-label={isSelected ? t.actions.deselectRow(name) : t.actions.selectRow(name)}
          onClick={() => {
            onToggleSelect(lotId);
          }}
        >
          {name}
        </button>
      );
    },
  };

  const locationColumn: Column<BalanceView> = {
    key: 'locationCode',
    header: t.table.location,
    width: WIDTH.axis,
    align: QTY_ALIGN,
    /*
     * 위치별 보기에서는 계약이 늘 채워 준다. 비는 것은 정상 형태가 아니므로
     * 「(LOT 무관)」 같은 고유 표기를 만들지 않고 대시로 둔다 — 뜻을 지어내지 않는다.
     */
    /* 「코드 · 이름」이 길면 말줄임 — 잘렸을 때만 마우스를 올리면 전체가 뜬다(omf-all-around#405). */
    render: (row) => {
      const label = locationLabelOf(row, locationLookup);
      return (
        <CutHint className="cut-hint-text" text={label}>
          {label}
        </CutHint>
      );
    },
  };

  /**
   * 입하 LOT 열 — **LOT별 보기에만**(계약 §13 — 다른 묶음 방식에는 칸이 없다 · 005 FR-035). 입하 LOT 이 없는 LOT(생산 ·
   * 재생)은 빈칸이다 — 대시로 두면 자료가 빠진 것으로 읽힌다(screens/W-01-07.md 「없으면 빈칸」). 번호를 누르면 그 입하 LOT
   * 으로 거른다(`inboundLotId`).
   */
  const inboundLotColumn: Column<BalanceView> = {
    key: 'inboundLot',
    header: t.table.inboundLot,
    width: WIDTH.inboundLot,
    align: 'start',
    render: (row) => {
      const { inboundLotId, inboundLotNo } = row;

      if (inboundLotId === null || inboundLotNo === null) return '';
      if (onFilterInboundLot === undefined) return inboundLotNo;

      return (
        <Button
          variant="text"
          size="sm"
          aria-label={t.actions.filterInboundLot(inboundLotNo)}
          onClick={() => {
            onFilterInboundLot({ inboundLotId, inboundLotNo });
          }}
        >
          {inboundLotNo}
        </Button>
      );
    },
  };

  /** 축 열 — 보기가 정한다. 「코드 · 이름」이 한 줄에 들어가는 폭을 **지정한다**(위 표). */
  const countColumn: Column<BalanceView>[] =
    countCell === undefined
      ? []
      : [
          {
            key: 'count',
            header: messages.stocktaking.inStatus.column,
            width: WIDTH.count,
            /* 실사 표식은 칸 가운데(사용자 지시 2026-12-03). */
            align: 'center',
            render: countCell,
          },
        ];

  const axisColumns: Column<BalanceView>[] = {
    item: [itemColumn, itemNameColumn, ...countColumn],
    lot: [itemColumn, itemNameColumn, lotColumn, ...countColumn, inboundLotColumn],
    location: [locationColumn, itemColumn, itemNameColumn, ...countColumn],
  }[view];

  const columns: Column<BalanceView>[] = [
    ...axisColumns,
    {
      key: 'onHandQty',
      header: t.table.onHandQty,
      width: WIDTH.onHandQty,
      align: QTY_ALIGN,
      render: (row) => (
        <div className="stock-status-cell-inline">
          <span>{row.onHandQty}</span>
          {/*
           * **오류로 부르지 않는다.** 음수를 허용하는 품목인지 알 수 있는 필드가 계약에 없어
           * 「잘못됐다」고 말할 근거가 없다 — 「음수」라는 사실만 표시한다.
           */}
          {row.onHandQty < 0 && (
            <Chip variant="status" status="warning" size="sm">
              {t.values.negativeOnHand}
            </Chip>
          )}
        </div>
      ),
    },
    {
      key: 'availableQty',
      header: t.table.availableQty,
      width: WIDTH.availableQty,
      align: QTY_ALIGN,
      /*
       * **서버가 계산해 내려준 값을 그대로 그린다**(계약에서 `readonly`). 보유−예약−피킹−보류를
       * 화면이 다시 빼면 서버와 다른 답을 낼 수 있다 — 이슈 #21 §6의 금지 항목이다.
       */
      render: (row) => row.availableQty,
    },
    {
      key: 'blockedQty',
      header: t.table.blockedQty,
      width: WIDTH.blocked,
      align: QTY_ALIGN,
      render: (row) => (
        <div className="stock-status-cell-inline">
          <span>{row.blockedQty}</span>
          {/*
           * 계약이 「화면이 보류를 따로 세지 않게 한다」며 내려준 값이다 — 세지 말고 그대로 쓴다.
           * 0과 「없음」을 함께 감춘다: 0은 보류가 없다는 뜻이고 없음은 세어 주지 않은 것이라,
           * 어느 쪽도 밝힐 것이 없다.
           */}
          {row.heldLotCount !== null && row.heldLotCount > 0 && (
            <Chip variant="status" status="warning" size="sm">
              {t.values.heldLotCount(row.heldLotCount)}
            </Chip>
          )}
        </div>
      ),
    },
    {
      key: 'uom',
      header: t.table.uom,
      width: WIDTH.uom,
      align: QTY_ALIGN,
      render: (row) => describeReference(toReference(uomLookup, row.uomId)),
    },
    {
      key: 'qualityStatusCode',
      header: t.table.qualityStatus,
      width: WIDTH.code,
      align: QTY_ALIGN,
      render: (row) => codeChip(row.qualityStatusCode, codeNames?.quality, qualityTone),
    },
    {
      key: 'inventoryStatusCode',
      header: t.table.inventoryStatus,
      width: WIDTH.code,
      align: QTY_ALIGN,
      render: (row) => codeChip(row.inventoryStatusCode, codeNames?.inventory, inventoryTone),
    },
    {
      key: 'ownership',
      header: t.table.ownership,
      width: WIDTH.ownership,
      align: QTY_ALIGN,
      render: (row) => (
        <div className="stock-status-cell-inline">
          {/*
           * **`null`이 확정된 뜻을 갖는 둘째 자리다**(계획 결정 10) — 계약이 소유처를
           * 「소유가 자사가 아닐 때의 거래처」로 두어 비는 것이 곧 자사 소유다.
           * 대시로 두면 자료 누락으로 읽힌다.
           */}
          {/* 자사 소유는 라벨 하나만 — 「(자사 소유)」 글자와 겹쳐 보이지 않게(사용자 지시 2026-12-02). */}
          {row.ownerPartnerId !== null && (
            <span>{describeReference(toReference(partnerLookup, row.ownerPartnerId))}</span>
          )}
          {codeChip(row.ownershipTypeCode, codeNames?.ownership)}
        </div>
      ),
    },
    {
      key: 'lastTransactionAt',
      header: t.table.lastTransactionAt,
      width: WIDTH.lastTransactionAt,
      align: QTY_ALIGN,
      render: (row) => orEmptyMark(formatTransactionAt(row.lastTransactionAt)),
    },
  ];

  /*
   * **정렬 가능 여부를 열마다 적지 않고 한 곳에서 파생시킨다**(이슈 #21 §6 「임의 열 정렬을
   * 열지 마세요」). 열 정의가 스스로 `sortable`을 켜면 계약 열거값 목록과 정본이 둘이 되어
   * 한쪽만 고쳐지고, 표에는 정렬 버튼이 보이는데 눌러도 요청에 실리지 않는 열이 생긴다.
   *
   * `sortableKeysOf`가 유일한 정본이다 — 요청에 실을 열을 고르는 `sort.ts`와 같은 자리를 본다.
   */
  const sortable = new Set<string>(sortableKeysOf(view));
  const shown =
    isRowBlind === undefined
      ? columns
      : columns.map((column) =>
          QUANTITY_KEYS.has(column.key)
            ? {
                ...column,
                render: (row: BalanceView, index: number) =>
                  isRowBlind(row) ? (
                    <Chip variant="status" size="sm" status="idle">
                      {messages.stocktaking.inStatus.blindBadge}
                    </Chip>
                  ) : (
                    column.render?.(row, index)
                  ),
              }
            : column,
        );

  return shown.map((column) => ({
    ...column,
    sortable: sortable.has(column.key) && !(hasBlindRow && QUANTITY_KEYS.has(column.key)),
  }));
};

export interface BalanceTableProps extends BalanceColumnDeps {
  rows: BalanceView[];
  isLoading: boolean;
  /**
   * 조회가 실제로 나갔는가. **거짓이면 「결과가 없다」로 말하지 않는다** —
   * 창고를 고르기 전에는 요청 자체가 나가지 않는데, 그때 결과 없음을 내면
   * 사용자가 자료가 없는 줄 알고 조건을 더 넓힌다(무엇을 해도 결과가 같다).
   */
  hasQuery: boolean;
  /** 결과는 있는데 이 쪽에는 없다. 「결과가 없다」와 다른 안내를 낸다. */
  isBeyondLast: boolean;
  sortKey: SortKey | null;
  onSortChange: (next: SortState | null) => void;
  onFirstPage: () => void;
  /** 이 구획이 소유하는 참조(단위·소유처)의 복구. 조건 줄의 참조는 조건 줄이 소유한다. */
  onRetryReferences: () => void;
}

/**
 * 재고 잔액 표 — **같은 목록의 세 보기**를 한 부품이 그린다.
 *
 * 보기를 부품 셋으로 나누지 않는 이유: 뒤쪽 여덟 열이 같고 빈 상태·정렬·안내가 전부 같아,
 * 나누면 같은 규칙이 세 벌로 복제되어 한쪽만 고쳐진다.
 *
 * **1단 그룹 헤더만 만든다**(이슈 #21 §4 미결 4). `groupAxisOf`가 축을 하나만 돌려주므로
 * 중첩 그룹을 만들 자리가 구조적으로 없다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const BalanceTable = ({
  view,
  rows,
  isLoading,
  hasQuery,
  isBeyondLast,
  sortKey,
  selectedLotId,
  onSortChange,
  onFirstPage,
  onToggleSelect,
  onFilterInboundLot,
  onRetryReferences,
  uomLookup,
  partnerLookup,
  locationLookup,
  codeNames,
  pickedRowKey,
  onPickRow,
  countCell,
  isRowBlind,
  hasBlindRow,
}: BalanceTableProps) => {
  const lookups = { uomLookup, partnerLookup };
  const columns = buildBalanceColumns({
    view,
    ...lookups,
    ...(locationLookup === undefined ? {} : { locationLookup }),
    codeNames,
    selectedLotId,
    onToggleSelect,
    ...(onFilterInboundLot === undefined ? {} : { onFilterInboundLot }),
    ...(onPickRow === undefined ? {} : { onPickRow, pickedRowKey: pickedRowKey ?? null }),
    ...(countCell === undefined ? {} : { countCell }),
    ...(isRowBlind === undefined ? {} : { isRowBlind }),
    ...(hasBlindRow === undefined ? {} : { hasBlindRow }),
  });
  /* 열 순서 · 폭은 사용자가 바꾸고 브라우저에 남는다(다른 목록과 같다 · 사용자 지시 2026-12-02). */
  const ordered = useColumnOrder('omf-mes:stock-status:columns:balances:order', columns);
  /* 열이 많아 표가 칸보다 넓다 — 상하 배치(좁은 창)에서도 열을 넓힐 수 있게 연다(사용자 지시 2026-12-02 「품목명 너비 조정」). */
  const resizable = useColumnWidths('omf-mes:stock-status:columns:balances', ordered, {
    freeGrow: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });
  const groupAxis = groupAxisOf(view);

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.balances}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  /**
   * 조회 전 → 범위 밖 쪽 → 결과 없음 순서로 하나만 낸다. 셋은 사용자가 할 조치가 서로 다르다.
   *
   * **조회 전이 맨 앞이다.** 요청을 보내지 않은 상태를 「결과가 없다」로 말하면
   * 안내가 시키는 조치(조건을 줄여라)가 실제 원인(창고를 안 골랐다)과 어긋난다.
   * 사유는 조건 줄의 잠긴 버튼이 이미 밝히고 있으므로 여기서는 `live`를 붙이지 않는다 —
   * 붙이면 같은 사정이 보조기술에 두 번 읽힌다.
   */
  const emptySlot = (): ReactNode => {
    if (!hasQuery) {
      return <EmptyState size="sm" title={t.empty.notQueriedTitle} />;
    }

    if (isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    return <EmptyState size="sm" live title={t.empty.noResultTitle} />;
  };

  /**
   * 그룹 키. **이름이 아니라 축의 식별자로 묶는다** — 이름으로 묶으면 아직 못 푼 줄들이
   * 「알 수 없음」 한 덩어리로 잘못 뭉쳐, 서로 다른 품목이 한 그룹으로 보인다.
   *
   * 식별자를 문자열로 옮기는 자리는 `types.ts`의 `toIdentityKey` 하나뿐이다(행 키와 공유) —
   * **표시되는 값으로 옮기는 자리가 아니다.**
   */
  const groupKeyOf = (row: BalanceView): string =>
    toGroupKey(row, groupAxis === 'item' ? 'item' : 'location');

  /**
   * 그룹 헤더의 내용. **키를 되짚어 풀지 않고 그 그룹의 첫 줄에서 푼다** —
   * 키는 식별용이고 표시용이 아니다(문자열을 다시 숫자로 되돌리는 자리를 만들지 않는다).
   */
  const groupHeaderOf = (_key: string, groupRows: readonly BalanceView[]): ReactNode => {
    const first = groupRows[0];

    if (first === undefined) return null;

    return groupAxis === 'item'
      ? t.groupHeader.item(itemLabelOf(first))
      : t.groupHeader.location(locationLabelOf(first, locationLookup));
  };

  /*
   * 이 구획이 이름을 내는 참조 둘. **문구가 적은 대상과 「다시 시도」가 다시 부르는 대상이
   * 같아야 한다** — 조건 줄이 소유하는 참조(창고·위치·품목·LOT)는 여기서 말하지 않는다.
   */
  const listReferencesFailed = uomLookup.isError || partnerLookup.isError;

  return (
    <>
      {/*
       * `.wide-table`이 표에 최소 폭을 준다 — 폭이 모자라면 짓누르는 대신 가로로 넘긴다.
       * 스크롤 상자는 디자인 시스템 `Table`이 이미 갖고 있어 우리가 만들지 않는다.
       */}
      {/* 줄 아무 곳이나 누르면 그 LOT 의 상세를 연다(LOT별 보기 · 사용자 지시 2026-11-26). */}
      <div
        ref={fit.ref}
        className="wide-table stock-status-balance-table"
        style={resizable.style}
        {...rowPickHandlers}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={rows}
          /*
           * `inventoryBalanceId`가 묶인 줄에는 없어 행을 가르는 축 전부를 이어 키를 만든다.
           * **이 문자열은 화면에 나오지 않는다** — React key로만 쓰인다(#44).
           */
          getRowId={toRowKey}
          /*
           * **제어 정렬이다.** 계약의 `sort`가 전체 결과를 정렬해 쪽을 다시 나눠 주므로
           * 표가 현재 쪽 안에서 다시 정렬하면 서버가 준 순서를 덮어써 표시와 내용이 어긋난다.
           * `sort`를 주면 디자인 시스템이 내부 재정렬을 쓰지 않는다(실측).
           *
           * W-01-09는 정반대다 — 그 계약에는 정렬 파라미터가 없어 `defaultSort`만 준다.
           *
           * **조회하지 않았으면 정렬 표시를 내지 않는다**(리뷰 m-2). 주소의 `sort`는 그대로 둔다 —
           * 조건 변경·조회에서 정렬을 유지하는 것이 승인된 수명 표 2행이고, 창고를 고르면 그
           * 정렬로 조회되어야 한다. 다만 요청이 0회인 표에는 정렬할 결과가 없어, 표시까지 남기면
           * 보조기술이 빈 표를 「이 열 기준 오름차순 정렬됨」으로 읽는다.
           * **가르는 자리는 표시 계층 하나**다 — 주소·요청 쪽을 함께 건드리면 규칙이 둘이 된다.
           *
           * `null`도 제어다(`sort !== undefined`가 제어 판정 — 번들 실측). 내부 재정렬로
           * 넘어가지 않는다.
           */
          sort={hasQuery ? toSortState(sortKey) : null}
          onSortChange={onSortChange}
          groupBy={groupAxis === null ? undefined : groupKeyOf}
          renderGroupHeader={groupAxis === null ? undefined : groupHeaderOf}
          empty={emptySlot()}
        />
      </div>

      {/* 정렬·그룹 범위 안내문은 걷었다(사용자 지시 2026-11-18). */}

      {listReferencesFailed && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.listReferencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
