import { Chip, type Column, EmptyState, IconButton, Table, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { isOutsideBom } from './bom-origin';
import type { ItemLookupResult, LookupResult } from './lookups';
import type { MaterialIssueLineDraft, SelectOption } from './types';
import { lineFieldId, readQty, type LineFieldName } from './validation';

const t = messages.materialIssueRequest;

/**
 * 열 폭 — 흡수 열(품목)에도 예산을 잡는다(`docs/layout-conventions.md` 관례).
 *
 * | 열 | 폭 | 근거 |
 * | --- | ---: | --- |
 * | **품목** | **미지정** | 「코드 · 이름」 또는 선택칸에 「BOM 밖」 표식이 붙는다 — 남는 폭을 흡수한다 |
 * | BOM 소요 | 96px | 수만. 서버가 낸 값이라 입력칸이 없다 |
 * | 기출고 | 96px | 같음 |
 * | 부족 | 96px | 같음 |
 * | 요청 수량 | 136px | `sm` 입력칸 + 오류 한 줄 |
 * | 단위 | 160px | 「코드 · 이름」을 담는 `sm` 선택칸 |
 * | 행 조작 | 64px | 아이콘 버튼 하나 |
 * | **지정 폭 합** | **648px** | 흡수 열 예산 280px 을 더하면 928px — `58rem` 안이라 가로 스크롤이 없다 |
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
const WIDTH = {
  requiredQty: '96px',
  issuedQty: '96px',
  shortageQty: '96px',
  requestedQty: '136px',
  uom: '160px',
  rowActions: '64px',
} as const;

export interface LineTableProps {
  rows: MaterialIssueLineDraft[];
  /** 줄 단위 오류. 열쇠는 `lineFieldId`가 만든다 — 줄이 둘 이상일 때 서로 섞이지 않는다 */
  errors: Record<string, string>;
  itemLookup: ItemLookupResult;
  /**
   * BOM 유래 줄의 품목 이름 — 품목 ID 마다 상세로 푼 것(`useItemNameSources`). 목록 한 쪽에
   * 없는 품목도 이름이 선다. 여기 없는 ID 만 품목 목록으로 푼다.
   */
  itemNameSources: ReadonlyMap<string, LookupSource>;
  uomLookup: LookupResult;
  uomOptions: SelectOption[];
  isLocked?: boolean;
  onPatch: (key: string, patch: Partial<Omit<MaterialIssueLineDraft, 'key'>>) => void;
  onRemove: (key: string) => void;
  /**
   * 생산 창고 공장(피처 003)이면 줄마다 출발 생산 창고와 남은 수량. 주면 「출발 생산 창고」 · 「남은 수량」 열이
   * 서고, 요청이 남은 수량을 넘으면 노랑 「+N」(screens/W-02-10.md, 검토 4). 지금 방식 공장은 주지 않는다.
   */
  sourceOf?: (row: MaterialIssueLineDraft) => LineSource | null;
  /** 「BOM 소요량 불러오기」가 0줄을 냈다 — 빈 표 문구를 「이 공정에 걸린 BOM 자재가 없습니다」로 바꾼다. */
  isBomEmpty?: boolean;
}

/** 한 줄의 출발 생산 창고와 그 창고의 남은 수량. `warehouse` 가 null 이면 재고 있는 생산 창고가 없다. */
export interface LineSource {
  warehouse: string | null;
  remaining: number | null;
}

/** 서버가 낸 수를 그대로 보인다. 손으로 더한 줄은 셋 다 값이 없다. */
const readOnlyQty = (value: number | null): string =>
  value === null ? t.values.empty : String(value);

/**
 * 요청 품목 표 — 6열(품목·BOM 소요·기출고·부족·요청 수량·단위) + 행 조작.
 *
 * ⛔ **BOM 소요·기출고·부족 세 열은 읽기 전용이다.** 화면이 다시 계산하지 않는다
 * (공유계약 L-2 — `shortageQty` 는 서버가 낸다).
 *
 * **BOM 유래 줄은 품목·단위를 고칠 수 없다** — 소요 목록이 정한 값이다. 손으로 더한 줄만
 * 둘을 고른다.
 *
 * **BOM 밖 표식은 막지 않는다**(스펙 §5-3). 표식과 본문의 `bomComponentId` 가 `bom-origin.ts`
 * 의 같은 판정을 지난다.
 *
 * 표 안의 입력칸이라 보이는 라벨을 둘 자리가 없다 — `aria-label`에 줄번호를 넣는다
 * (배치 규범 3의 이탈 조건).
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const LineTable = ({
  rows,
  errors,
  itemLookup,
  itemNameSources,
  uomLookup,
  uomOptions,
  isLocked = false,
  onPatch,
  onRemove,
  sourceOf,
  isBomEmpty = false,
}: LineTableProps) => {
  const errorOf = (row: MaterialIssueLineDraft, field: LineFieldName): string | undefined =>
    errors[lineFieldId(row.key, field)];

  const columns: Column<MaterialIssueLineDraft>[] = [
    {
      key: 'item',
      header: (
        <>
          {t.lineTable.item}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      render: (row, rowIndex) => (
        <div className="field-cell">
          {row.origin === 'shortage' ? (
            <span>
              {lookupDisplayLabel(itemNameSources.get(row.itemId) ?? itemLookup, row.itemId)}
            </span>
          ) : (
            <ItemSelect
              size="sm"
              includeInactive
              value={row.itemId === '' ? null : row.itemId}
              invalid={errorOf(row, 'itemId') !== undefined}
              disabled={isLocked}
              aria-label={t.lineTable.itemLabel(rowIndex + 1)}
              onChange={(value) => {
                onPatch(row.key, { itemId: value });
              }}
              onItemChange={(item) => {
                /*
                 * 품목을 고르면 기준단위를 함께 채운다 — 단위를 따로 고르게 두면 비운 채로
                 * 두기 쉽고, 그 줄은 본문에서 조용히 빠진다.
                 */
                onPatch(row.key, { uomId: String(item.baseUomId) });
              }}
            />
          )}
          {row.itemId !== '' && isOutsideBom(row) && (
            <Chip variant="status" status="warning" size="sm">
              {t.warnings.outsideBom}
            </Chip>
          )}
        </div>
      ),
    },
    {
      key: 'requiredQty',
      header: t.lineTable.requiredQty,
      align: 'end',
      width: WIDTH.requiredQty,
      render: (row) => readOnlyQty(row.requiredQty),
    },
    {
      key: 'issuedQty',
      header: t.lineTable.issuedQty,
      align: 'end',
      width: WIDTH.issuedQty,
      render: (row) => readOnlyQty(row.issuedQty),
    },
    {
      key: 'shortageQty',
      header: t.lineTable.shortageQty,
      align: 'end',
      width: WIDTH.shortageQty,
      render: (row) => readOnlyQty(row.shortageQty),
    },
    {
      key: 'requestedQty',
      header: t.lineTable.requestedQty,
      align: 'end',
      width: WIDTH.requestedQty,
      render: (row, rowIndex) => (
        <TextField
          size="sm"
          fullWidth
          inputMode="decimal"
          aria-label={t.lineTable.requestedQtyLabel(rowIndex + 1)}
          value={row.requestedQty}
          disabled={isLocked || row.conversionUnavailable}
          error={
            row.conversionUnavailable
              ? '환산 불가 — 배포 확인에서 환산 비율을 등록한 후 다시 불러오세요.'
              : errorOf(row, 'requestedQty')
          }
          onChange={(event) => {
            onPatch(row.key, { requestedQty: event.target.value });
          }}
        />
      ),
    },
    ...(sourceOf === undefined
      ? []
      : ([
          {
            key: 'sourceWarehouse',
            header: t.lineTable.sourceWarehouse,
            render: (row) => {
              const source = sourceOf(row);
              if (source === null) return t.values.empty;
              return source.warehouse ?? t.lineTable.noStockedWarehouse;
            },
          },
          {
            key: 'remainingQty',
            header: t.lineTable.remainingQty,
            align: 'end',
            render: (row) => {
              const source = sourceOf(row);
              if (source === null || source.remaining === null) return t.values.empty;
              const read = readQty(row.requestedQty);
              const over = read.kind === 'qty' ? read.value - source.remaining : 0;
              return (
                <span className="material-issue-request-remaining">
                  {String(source.remaining)}
                  {over > 0 && (
                    <Chip
                      size="sm"
                      status="warning"
                      aria-label={t.lineTable.overRemainingLabel(String(over))}
                    >
                      {t.lineTable.overRemaining(String(over))}
                    </Chip>
                  )}
                </span>
              );
            },
          },
        ] satisfies Column<MaterialIssueLineDraft>[])),
    {
      key: 'uom',
      header: (
        <>
          {t.lineTable.uom}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      width: WIDTH.uom,
      render: (row, rowIndex) =>
        row.origin === 'shortage' ? (
          <span>{lookupDisplayLabel(uomLookup, row.uomId)}</span>
        ) : (
          <Select
            size="sm"
            options={uomOptions}
            value={row.uomId === '' ? null : row.uomId}
            invalid={errorOf(row, 'uomId') !== undefined}
            disabled={isLocked}
            aria-label={t.lineTable.uomLabel(rowIndex + 1)}
            onChange={(value) => {
              onPatch(row.key, { uomId: value });
            }}
          />
        ),
    },
    {
      key: 'rowActions',
      header: t.lineTable.rowActions,
      align: 'center',
      width: WIDTH.rowActions,
      render: (row, rowIndex) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={t.actions.removeLine(rowIndex + 1)}
          disabled={isLocked}
          onClick={() => {
            onRemove(row.key);
          }}
        />
      ),
    },
  ];

  return (
    <div className="wide-table material-issue-request-table">
      {/*
       * `getRowId`가 초안 키를 쓴다 — 인덱스가 키가 되면 가운데 줄을 지울 때 치고 있던 칸의
       * DOM 노드가 대신 지워져 입력과 포커스가 다른 줄로 옮겨 붙는다.
       */}
      <Table
        density="compact"
        columns={columns}
        rows={rows}
        getRowId={(row) => row.key}
        caption={t.panes.lines}
        empty={
          <EmptyState
            size="sm"
            live
            title={isBomEmpty ? t.empty.noBomLinesTitle : t.empty.noLinesTitle}
            description={isBomEmpty ? t.empty.noBomLinesDescription : t.empty.noLinesDescription}
          />
        }
      />
    </div>
  );
};
