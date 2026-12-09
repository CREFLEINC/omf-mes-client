import { Button, Chip, type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { OneLine } from '../../patterns/po-board';
import { splitCodeName } from '../../patterns/split-code-name';
import { sourceCodeLabel, stageLabel, stageTone } from './codes';
import type { ListPageSize } from './filters';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import type { TargetRow } from './types';

const t = messages.dispositionRequest;
const dash = t.values.notAvailable;

export interface TargetListProps {
  rows: TargetRow[];
  isLoading: boolean;
  error: ReactNode;
  /** 표 위에 놓는 알림(부를 수 없는 조건) — 표 자리를 대신하지 않는다 */
  notice?: ReactNode;
  page: PageView;
  selectedKey: string | null;
  onSelect: (row: TargetRow) => void;
  /** 고른 줄을 다시 눌렀다 — 적은 값이 있으면 화면이 먼저 묻는다. */
  onUnselect: () => void;
  onChangePage: (page: number) => void;
  /** 쪽 크기 선택(10 · 20 · 50건 · #360) — 주면 「N건 ▾」를 그린다. */
  pageSizes?: readonly ListPageSize[];
  onChangePageSize?: (size: ListPageSize) => void;
}

/** 상태 칩 — 목록과 상세 제목 줄이 같은 색을 쓴다. 모르는 상태 코드는 이름을 지어내지 않고 코드를 그대로 보인다(G-9). */
export const StageChip = ({ row }: { row: Pick<TargetRow, 'stage' | 'stageCodeText'> }) => (
  <Chip variant="status" status={stageTone(row.stage)} size="sm">
    {stageLabel(row.stage, row.stageCodeText)}
  </Chip>
);

/**
 * 판정 대상 목록 — 줄은 LOT 하나다. 줄을 누르면 오른쪽에서 그 LOT 의 판정을 의뢰한다.
 *
 * **한 칸에 값 하나, 한 줄**이다(사용자 결정 2026-12-09 안 A) — 입고일 · 원천 · 품목코드 · 품목명 · LOT No. · 수량 · 상태.
 * 입고번호 · 거래처 · 창고는 상세 머리 표가 말한다. LOT 번호는 칸보다 길면 앞을 줄여 끝 번호가 남는다.
 */
export const TargetList = ({
  rows,
  isLoading,
  error,
  notice = null,
  page,
  selectedKey,
  onSelect,
  onUnselect,
  onChangePage,
  pageSizes,
  onChangePageSize,
}: TargetListProps) => {
  const columns: Column<TargetRow>[] = [
    {
      key: 'receivedAt',
      align: 'center',
      header: t.fields.receivedAt,
      width: '118px',
      render: (row) => row.receivedAtText ?? dash,
    },
    {
      key: 'source',
      align: 'center',
      header: t.fields.sourceCode,
      width: '96px',
      render: (row) => sourceCodeLabel(row.sourceCode),
    },
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '124px',
      render: (row) => <OneLine text={splitCodeName(row.itemText, dash).code} />,
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => <OneLine text={splitCodeName(row.itemText, dash).name} />,
    },
    {
      key: 'lotNo',
      header: t.fields.lotNo,
      /* 끝 열여섯 자쯤 — 날짜 · 공급사 · 순번처럼 LOT 을 가르는 뒷부분이 보이는 폭. */
      width: '158px',
      /* 번호가 칸보다 길면 **앞**을 줄인다 — LOT 을 가르는 것은 끝 번호다. 커서를 두면 전체가 뜬다. */
      render: (row) => (
        <CutHint text={row.lotNo}>
          <span data-cut-text className="cut-hint-text disposition-request-lot-no">
            <bdi>{row.lotNo}</bdi>
          </span>
        </CutHint>
      ),
    },
    { key: 'qty', align: 'end', header: t.fields.qty, width: '64px', render: (row) => row.qtyText },
    {
      key: 'stage',
      align: 'center',
      header: t.fields.stage,
      width: '100px',
      render: (row) => <StageChip row={row} />,
    },
  ];

  if (error !== null && error !== undefined) return <>{error}</>;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  return (
    <>
      {notice}
      <BoardTable
        label={t.panes.list}
        className="disposition-request-list"
        widthKey="omf-mes:disposition-request:columns:list"
        fit
        columns={columns}
        rows={rows}
        getRowId={(row) => row.key}
        empty={
          page.isBeyondLast ? (
            <ListEmpty
              live
              title={t.empty.beyondTitle}
              description={t.empty.beyondDescription}
              action={
                <Button variant="outlined" size="sm" onClick={() => onChangePage(1)}>
                  {t.actions.goFirstPage}
                </Button>
              }
            />
          ) : (
            <ListEmpty live title={t.empty.title} description={t.empty.description} />
          )
        }
        pick={{
          /* 첫 칸(입고일)이 고르는 단추다 — LOT 번호 칸은 앞을 줄여 적느라 단추로 감싸지 않는다. */
          columnKey: 'receivedAt',
          label: (row) => t.actions.selectRow(row.lotNo),
          currentId: selectedKey,
          onPick: onSelect,
          onUnpick: onUnselect,
        }}
      />
      <PageNav
        view={page}
        onChange={onChangePage}
        sizes={pageSizes}
        onChangeSize={onChangePageSize}
      />
    </>
  );
};
