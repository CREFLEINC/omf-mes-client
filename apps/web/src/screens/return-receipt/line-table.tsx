import { Button, type Column, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { BoardTable } from '../../patterns/board-table';
import { CutHint } from '../../patterns/cut-hint';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { splitCodeName } from '../../patterns/split-code-name';
import type { ActiveLine, LineDraft } from './line-draft';
import type { ItemNameLookup } from './lookups';
import { formatQty, type ReturnLineSource } from './types';

const t = messages.returnReceipt;

/** 표의 한 줄 — 적는 중인 줄(`qtyText`)이거나 등록을 마친 줄(`qty`). 한 표가 둘 다 그린다. */
export interface LineRow {
  source: ReturnLineSource;
  qtyText?: string;
  qty?: number;
}

export interface LineTableProps {
  /** 적는 중인 줄. 등록을 마친 뒤에는 `registered` 를 준다 */
  drafts?: readonly LineDraft[];
  registered?: readonly ActiveLine[];
  /** 수량이 틀린 줄(키 = 줄의 `source.key`) — 칸 테두리만 빨갛게 하고 까닭은 바닥 점검 줄이 말한다 */
  errors?: Record<string, string>;
  uoms: LookupSource;
  /** 품목은 번호마다 하나씩 푼다 — 목록 원천이 아니라 풀이 함수를 받는다. */
  items: ItemNameLookup;
  isLocked?: boolean;
  /** 원 출하 없이 등록 — 직접 찾은 LOT 줄은 지울 수 있다 */
  canRemove?: boolean;
  onChangeQty?: (key: string, qtyText: string) => void;
  onRemove?: (key: string) => void;
}

/**
 * 반품 LOT 표 — No · 품목코드 · 품목명 · LOT No. · 출하 · 반품 수량 · 단위. **한 줄에 한 LOT, 한 칸에 값 하나**다
 * (사용자 결정 2026-12-09 안 A).
 *
 * 배분에서 온 줄은 지울 수 없다(수량을 비우면 보내지 않는다). 직접 찾은 LOT 줄만 지운다.
 * 수량이 틀리면 칸 테두리만 빨갛다 — 줄 아래 글을 쌓지 않아 줄 높이가 흔들리지 않는다.
 */
export const LineTable = ({
  drafts,
  registered,
  errors = {},
  uoms,
  items,
  isLocked = false,
  canRemove = false,
  onChangeQty,
  onRemove,
}: LineTableProps) => {
  const rows: LineRow[] = [...(registered ?? drafts ?? [])];
  const isDone = registered !== undefined;

  /** 배분은 코드 · 이름을 실어 온다. 직접 찾은 LOT 은 품목 번호로 푼다 — 못 푼 안내는 품목코드 칸에 둔다. */
  const itemOf = (source: ReturnLineSource): { code: string; name: string } => {
    if (source.itemCode !== null && source.itemName !== null) {
      return { code: source.itemCode, name: source.itemName };
    }
    const solved = splitCodeName(
      lookupDisplayLabel(items.of(source.itemId), source.itemId),
      messages.common.reference.empty,
    );

    return { code: source.itemCode ?? solved.code, name: source.itemName ?? solved.name };
  };

  const columns: Column<LineRow>[] = [
    {
      key: 'lineNo',
      align: 'center',
      header: t.fields.lineNo,
      width: '48px',
      render: (_row, index) => String(index + 1),
    },
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '164px',
      render: (row) => <span className="return-receipt-item-code">{itemOf(row.source).code}</span>,
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => {
        const name = itemOf(row.source).name;

        return (
          <CutHint text={name}>
            <span data-cut-text className="cut-hint-text">
              {name}
            </span>
          </CutHint>
        );
      },
    },
    {
      key: 'lotNo',
      header: t.fields.lotNo,
      /* 지우기 칸이 붙는 표(원 출하 없이)는 그만큼 좁힌다 — 단위 머리칸이 잘리지 않게. */
      width: canRemove ? '160px' : '170px',
      /* 번호가 칸보다 길면 **앞**을 줄인다 — LOT 을 가르는 것은 끝 번호다. 커서를 두면 전체가 뜬다. */
      render: (row) => (
        <CutHint text={row.source.lotNo}>
          <span data-cut-text className="cut-hint-text return-receipt-lot-no">
            <bdi>{row.source.lotNo}</bdi>
          </span>
        </CutHint>
      ),
    },
    {
      key: 'shipped',
      header: t.fields.shippedQty,
      align: 'end',
      width: '76px',
      render: (row) =>
        row.source.shippedQty === null ? t.values.notAvailable : formatQty(row.source.shippedQty),
    },
    {
      key: 'returnQty',
      align: 'end',
      /* 한 줄 이상 반품 수량이 있어야 등록된다 — 열 제목에 필수 표시. */
      header: isDone ? (
        t.fields.returnQty
      ) : (
        <>
          {t.fields.returnQty}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      width: '104px',
      render: (row, index) =>
        row.qty !== undefined ? (
          formatQty(row.qty)
        ) : (
          <TextField
            size="sm"
            fullWidth
            containerClassName="return-receipt-qty"
            aria-label={t.lines.qtyLabel(index + 1)}
            aria-invalid={errors[row.source.key] === undefined ? undefined : true}
            value={row.qtyText ?? ''}
            inputMode="decimal"
            disabled={isLocked}
            onChange={(event) => onChangeQty?.(row.source.key, event.target.value)}
          />
        ),
    },
    {
      key: 'uom',
      align: 'center',
      header: t.fields.uom,
      width: canRemove ? '60px' : '52px',
      render: (row) => lookupDisplayLabel(uoms, row.source.uomId),
    },
    ...(canRemove && !isDone
      ? ([
          {
            key: 'remove',
            align: 'center',
            header: '',
            width: '44px',
            render: (row) =>
              row.source.allocationId === null ? (
                <Button
                  variant="text"
                  size="sm"
                  className="return-receipt-remove"
                  disabled={isLocked}
                  aria-label={t.actions.removeLine(row.source.lotNo)}
                  onClick={() => onRemove?.(row.source.key)}
                >
                  <Icon name="close" size={16} aria-hidden />
                </Button>
              ) : null,
          },
        ] satisfies Column<LineRow>[])
      : []),
  ];

  return (
    <BoardTable
      label={isDone ? t.panes.registered : t.panes.lines}
      className="return-receipt-lines"
      widthKey={
        canRemove
          ? 'omf-mes:return-receipt:columns:lines-direct'
          : 'omf-mes:return-receipt:columns:lines'
      }
      fit
      columns={columns}
      rows={rows}
      getRowId={(row) => row.source.key}
    />
  );
};
