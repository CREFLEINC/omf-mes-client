import { Button, Chip, type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { splitCodeName } from '../../patterns/split-code-name';
import { sourceCodeLabel, stageLabel, stageTone } from './codes';
import type { ListPageSize } from './filters';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import type { TargetRow } from './types';

const t = messages.dispositionRequest;
const dash = t.values.notAvailable;

const oneLine = (text: string): ReactNode => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export interface TargetListProps {
  rows: TargetRow[];
  isLoading: boolean;
  error: ReactNode;
  notice?: ReactNode;
  page: PageView;
  selectedKey: string | null;
  onSelect: (row: TargetRow) => void;
  onUnselect: () => void;
  onChangePage: (page: number) => void;
  pageSizes?: readonly ListPageSize[];
  onChangePageSize?: (size: ListPageSize) => void;
}

export const StageChip = ({ row }: { row: Pick<TargetRow, 'stage' | 'stageCodeText'> }) => (
  <Chip variant="status" status={stageTone(row.stage)} size="sm">
    {stageLabel(row.stage, row.stageCodeText)}
  </Chip>
);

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
      render: (row) => oneLine(splitCodeName(row.itemText, dash).code),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => oneLine(splitCodeName(row.itemText, dash).name),
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'lotNo',
      header: t.fields.lotNo,
      width: '158px',
      align: 'center',
      render: (row) => (
        <CutHint text={row.lotNo}>
          <span data-cut-text className="cut-hint-text disposition-request-lot-no">
            <bdi>{row.lotNo}</bdi>
          </span>
        </CutHint>
      ),
    },
    {
      key: 'qty',
      align: 'center',
      header: t.fields.qty,
      width: '64px',
      render: (row) => row.qtyText,
    },
    {
      key: 'stage',
      header: t.fields.stage,
      width: '100px',
      align: 'center',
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
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:disposition-request:columns:list"
        className="disposition-request-list"
        scrollX={false}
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
