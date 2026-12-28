import { Button, type Column, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { documentTypeName } from './document-types';
import { judgeScreenOpen, type ScreenRouteTable } from './screen-routes';
import type { DocumentSuccessorView } from './types';

const t = messages.documentProgress;

export const buildSuccessorColumns = (
  routes: ScreenRouteTable,
  onOpen: (path: string) => void,
  successors: readonly DocumentSuccessorView[] = [],
): Column<DocumentSuccessorView>[] => {
  const canOpenAny = successors.some(
    (successor) => judgeScreenOpen(successor.screenId ?? '', routes).kind === 'open',
  );
  const columns: Column<DocumentSuccessorView>[] = [
    {
      key: 'successorTypeCode',
      header: t.successors.typeCode,
      align: 'center',
      width: '144px',
      render: (successor) => documentTypeName(successor.successorTypeCode),
    },
    {
      key: 'successorNo',
      header: t.successors.documentNo,
      align: 'center',
      render: (successor) => (
        <CutHint className="cut-hint-text" text={successor.successorNo}>
          {successor.successorNo}
        </CutHint>
      ),
    },
    {
      key: 'qty',
      header: t.successors.qty,
      width: '120px',
      align: 'center',
      render: (successor) => String(successor.qty),
    },
  ];

  return canOpenAny ? [...columns, openColumn(routes, onOpen)] : columns;
};

const openColumn = (
  routes: ScreenRouteTable,
  onOpen: (path: string) => void,
): Column<DocumentSuccessorView> => ({
  key: 'open',
  header: t.successors.open,
  align: 'center',
  width: '96px',
  render: (successor) => {
    const state = judgeScreenOpen(successor.screenId ?? '', routes);

    if (state.kind !== 'open') return null;

    return (
      <Button
        variant="outlined"
        size="sm"
        aria-label={t.actions.openSuccessor(successor.successorNo)}
        onClick={() => {
          onOpen(state.path);
        }}
      >
        {t.successors.open}
      </Button>
    );
  },
});

export interface SuccessorsPaneProps {
  successors: DocumentSuccessorView[];
  routes: ScreenRouteTable;
  onOpen: (path: string) => void;
}

export const SuccessorsPane = ({ successors, routes, onOpen }: SuccessorsPaneProps) => (
  <section className="detail-section" aria-label={t.successors.caption}>
    <div className="detail-section-head">
      <h3>{t.successors.caption}</h3>
      <span className="detail-section-count">
        {messages.common.paneList.count(successors.length)}
      </span>
    </div>
    <ListTable
      label={t.successors.caption}
      storageKey="omf-mes:document-progress:columns:successors"
      scrollX={false}
      columns={buildSuccessorColumns(routes, onOpen, successors)}
      rows={successors}
      getRowId={(successor) => `${successor.successorTypeCode}:${String(successor.successorId)}`}
      empty={<EmptyState size="sm" title={t.successors.emptyTitle} />}
    />
  </section>
);
