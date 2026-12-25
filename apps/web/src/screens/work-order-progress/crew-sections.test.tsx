import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CrewSections } from './crew-sections';
import type { WorkOrderCrew } from './queries';

const t = messages.workOrderProgress.detail;

const crew = (overrides: Partial<WorkOrderCrew> = {}): WorkOrderCrew => ({
  sessions: [
    {
      workSessionId: 1,
      sessionNo: 1,
      startedAt: '2026-10-20T08:00:00+09:00',
      endedAt: null,
      participants: [
        {
          workSessionWorkerId: 11,
          workerId: 101,
          workerNo: 'W101',
          workerName: '홍길동',
          role: 'MAIN',
          joinedAt: '2026-10-20T08:00:00+09:00',
          leftAt: null,
          participatedMinutes: 30.256,
        },
      ],
    },
  ],
  workerResults: [
    {
      workerId: 101,
      workerNo: 'W101',
      workerName: '홍길동',
      role: 'MAIN',
      goodQty: 60,
      defectQty: 1,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
    },
  ],
  defectTypes: [{ defectCodeId: 11, label: '외관 › 긁힘', qty: 4 }],
  resultCount: 1,
  sessionsTruncated: false,
  resultsTruncated: false,
  ...overrides,
});

describe('CrewSections', () => {
  it('작업자별 실적은 양품·불량만 두고, 다른 수량은 0 이 아닐 때만 연다', () => {
    const { rerender } = render(<CrewSections crew={crew()} isLoading={false} isError={false} />);
    const headers = () =>
      within(screen.getByRole('region', { name: t.workerResults.heading }))
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent?.replace('drag_indicator', ''));

    expect(headers()).toEqual([
      t.workerResults.columns.worker,
      t.workerResults.columns.role,
      t.workerResults.columns.goodQty,
      t.workerResults.columns.defectQty,
    ]);

    const [first] = crew().workerResults;
    if (first === undefined) throw new Error('행 없음');
    rerender(
      <CrewSections
        crew={crew({ workerResults: [{ ...first, scrapQty: 2 }] })}
        isLoading={false}
        isError={false}
      />,
    );
    expect(headers()).toContain(t.workerResults.columns.scrapQty);
    expect(headers()).not.toContain(t.workerResults.columns.holdQty);
  });
});
