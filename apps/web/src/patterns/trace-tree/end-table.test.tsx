import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TraceEndTable } from './end-table';

/* 피처 017 W-02-13·W-02-14 — 최종 마감 전 W/O 몫을 끝 표에 넣지 않았다는 안내(screens/W-02-13-W-02-14 노트). */
const t = messages.traceTree;
interface Row {
  id: string;
}
const renderEnd = (rows: Row[], blockedNote: string | null) =>
  render(
    <TraceEndTable<Row>
      title="합성 영향 제품 LOT"
      columns={[{ key: 'id', header: '합성 LOT', render: (row) => row.id }]}
      rows={rows}
      getRowId={(row) => row.id}
      lotNoOf={(row) => row.id}
      activeId={null}
      onLocate={() => undefined}
      emptyTitle={t.material.endEmpty}
      note="합성 표 아래 안내"
      blockedNote={blockedNote}
      partial={false}
      widthKey="omf-mes:test:end"
    />,
  );

describe('TraceEndTable — 최종 마감 전 안내', () => {
  it('US2-5 O4 비었고 최종 마감 전 W/O 가 있으면 빈 상태 제목이 「최종 마감 전 작업지시의 생산 LOT 은 넣지 않습니다.」', () => {
    renderEnd([], t.end.notFinalizedForward);
    expect(screen.getByText(t.end.notFinalizedForward)).toBeInTheDocument();
    expect(screen.queryByText(t.material.endEmpty)).not.toBeInTheDocument();
    expect(screen.getAllByText(t.end.notFinalizedForward)).toHaveLength(1);
  });

  it('US2-5 줄이 있으면 표 아래 안내 줄로, 최종 마감 전이 없으면 종전 빈 상태', () => {
    renderEnd([{ id: 'SYN-P1' }], t.end.notFinalizedForward);
    expect(screen.getByText(t.end.notFinalizedForward)).toBeInTheDocument();
    expect(screen.getByText('합성 표 아래 안내')).toBeInTheDocument();
  });

  it('최종 마감 전이 없으면 「아직 생산에 투입되지 않았습니다」 그대로', () => {
    renderEnd([], null);
    expect(screen.getByText(t.material.endEmpty)).toBeInTheDocument();
  });
});
