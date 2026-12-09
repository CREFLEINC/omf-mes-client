import { type Column, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { BoardTable } from '../../patterns/board-table';
import { FitLine } from '../../patterns/fit-line';
import type { DocumentProgressItemView } from './types';

const t = messages.documentProgress;

/**
 * 품목 표의 열 — 품목코드 · 품목명 · 계획 · 처리 · 단위(사용자 지시 2026-12-09 「품목코드가 보여야」).
 * 글자는 왼쪽, 수량은 오른쪽, 단위는 가운데다(표 정렬 규칙 2026-12-05). 품목명이 남는 폭을 받는다.
 */
export const itemColumns: Column<DocumentProgressItemView>[] = [
  {
    key: 'itemCode',
    header: t.items.itemCode,
    width: '144px',
    render: (item) => <FitLine text={item.itemCode} />,
  },
  { key: 'itemName', header: t.items.itemName, render: (item) => <FitLine text={item.itemName} /> },
  {
    key: 'plannedQty',
    header: t.items.plannedQty,
    width: '96px',
    align: 'end',
    render: (item) => String(item.plannedQty),
  },
  {
    key: 'processedQty',
    header: t.items.processedQty,
    width: '96px',
    align: 'end',
    render: (item) => String(item.processedQty),
  },
  {
    key: 'unitCode',
    header: t.items.unit,
    width: '64px',
    align: 'center',
    render: (item) => item.unitCode,
  },
];

export interface ItemsPaneProps {
  items: DocumentProgressItemView[];
}

/** 고른 전표의 품목 — 줄 번호 순서 그대로(서버가 정렬해 내려준다). 같은 품목이 두 줄이면 두 줄로 나온다. */
export const ItemsPane = ({ items }: ItemsPaneProps) => (
  <section className="detail-section" aria-label={t.items.caption}>
    <div className="detail-section-head">
      <h3>{t.items.caption}</h3>
      <span className="detail-section-count">{messages.common.paneList.count(items.length)}</span>
    </div>
    <BoardTable
      label={t.items.caption}
      widthKey="omf-mes:document-progress:columns:items"
      fit
      columns={itemColumns}
      rows={items}
      /* 같은 품목이 두 줄일 수 있어 순번을 붙인다 — 화면에 나오지 않는 React key 다. */
      getRowId={(item) => `${String(items.indexOf(item))}:${item.itemCode}`}
      empty={<EmptyState size="sm" title={t.items.emptyTitle} />}
    />
  </section>
);
