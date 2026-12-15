import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { InspectionHistoryPanel, detailLines } from './panel';

const t = messages.inspectionHistory;

const renderPanel = (fetch: StubFetch) =>
  renderWithProviders(<InspectionHistoryPanel inspectionRequestId={5} />, { fetch });

describe('detailLines', () => {
  const event = {
    occurredAt: '2026-10-16T03:00:00Z',
    eventTypeCode: 'RESULT_CONFIRMED',
    inspectionRound: 1,
    overallJudgmentCode: 'HELD',
  } as const;

  it('판정 코드를 부르는 화면이 준 이름으로 옮긴다', () => {
    expect(detailLines(event, (code) => (code === 'HELD' ? '보류' : code))).toContain(
      t.judgment('보류'),
    );
  });

  it('이름을 주지 않았거나 모르는 코드는 코드 그대로다', () => {
    expect(detailLines(event)).toContain(t.judgment('HELD'));
    expect(detailLines(event, () => 'HELD')).toContain(t.judgment('HELD'));
  });
});

describe('InspectionHistoryPanel', () => {
  it('전달 문서와 시간순 이벤트를 보인다', async () => {
    renderPanel(async (request) => {
      expect(new URL(request.url).pathname).toBe('/quality/inspection-requests/5/history');
      return jsonResponse({
        inspectionRequestId: 5,
        inspectionRequestNo: 'IRQ-5',
        inspectionTypeCode: 'IQC',
        source: { targetTypeCode: 'LOT', targetId: 10, documentNo: 'IR-77', lotNo: 'MLOT-10' },
        events: [
          { occurredAt: '2026-10-16T01:00:00Z', eventTypeCode: 'REQUESTED' },
          {
            occurredAt: '2026-10-16T03:00:00Z',
            eventTypeCode: 'RESULT_CONFIRMED',
            inspectionRound: 1,
            overallJudgmentCode: 'REJECTED',
            acceptedQty: 90,
            rejectedQty: 10,
            heldQty: 0,
            actorName: '검사자 김',
          },
          {
            occurredAt: '2026-10-16T03:00:01Z',
            eventTypeCode: 'LOT_STATUS_CHANGED',
            previousStatusCode: 'INSPECTION_PENDING',
            newStatusCode: 'DEFECTIVE',
            lotNo: 'MLOT-10',
          },
        ],
      });
    });

    expect(await screen.findByText('IR-77')).toBeInTheDocument();
    expect(screen.getByText('MLOT-10')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(t.events.REQUESTED))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(t.events.RESULT_CONFIRMED))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(t.quantities(90, 10, 0)))).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(t.lotStatus('MLOT-10', 'INSPECTION_PENDING', 'DEFECTIVE'))),
    ).toBeInTheDocument();
  });

  it('수동 건은 수동 등록을 맨 위에, 나머지는 시간순으로 함께 보인다', async () => {
    const history = {
      inspectionRequestId: 5,
      inspectionRequestNo: 'IRQ-5',
      inspectionTypeCode: 'PQC',
      source: { targetTypeCode: 'MANUAL', targetId: 5 },
      events: [
        { occurredAt: '2026-12-15T01:18:00Z', eventTypeCode: 'RESULT_SAVED', inspectionRound: 1 },
        {
          occurredAt: '2026-12-15T01:18:52Z',
          eventTypeCode: 'RESULT_CONFIRMED',
          inspectionRound: 1,
          overallJudgmentCode: 'ACCEPTED',
        },
      ],
      requestEvents: [
        {
          occurredAt: '2026-12-15T01:18:50Z',
          eventCode: 'MANUAL_CREATED',
          actorName: '검사자 하',
          detail: '결과 1 수동 등록',
          inspectionResultId: 9,
          summaryBefore: null,
          summaryAfter: null,
          reason: null,
        },
        {
          occurredAt: '2026-12-15T01:18:51Z',
          eventCode: 'RESULT_ADDED',
          actorName: null,
          detail: null,
          inspectionResultId: 9,
          summaryBefore: null,
          summaryAfter: null,
          reason: null,
        },
      ],
    };
    const { container } = renderWithProviders(
      <InspectionHistoryPanel inspectionRequestId={5} showManualEvents />,
      { fetch: async () => jsonResponse(history) },
    );

    expect(await screen.findByText(t.manualEvents.MANUAL_CREATED ?? '')).toBeInTheDocument();
    expect(screen.getByText(`결과 1 수동 등록 · ${t.by('검사자 하')}`)).toBeInTheDocument();
    expect(
      [...container.querySelectorAll('li[data-event]')].map((li) => li.getAttribute('data-event')),
    ).toEqual(['MANUAL_CREATED', 'RESULT_SAVED', 'RESULT_CONFIRMED']);
  });

  it('수동 사건 보기를 켜지 않으면 요청 이력은 그리지 않는다', async () => {
    renderPanel(async () =>
      jsonResponse({
        inspectionRequestId: 5,
        inspectionRequestNo: 'IRQ-5',
        inspectionTypeCode: 'PQC',
        source: { targetTypeCode: 'MANUAL', targetId: 5 },
        events: [{ occurredAt: '2026-12-15T01:18:52Z', eventTypeCode: 'RESULT_CONFIRMED' }],
        requestEvents: [
          { occurredAt: '2026-12-15T01:18:50Z', eventCode: 'MANUAL_CREATED', actorName: null },
        ],
      }),
    );

    expect(await screen.findByText(new RegExp(t.events.RESULT_CONFIRMED))).toBeInTheDocument();
    expect(screen.queryByText(t.manualEvents.MANUAL_CREATED ?? '')).not.toBeInTheDocument();
  });

  it('불러오지 못하면 그렇다고 말한다', async () => {
    renderPanel(async () => jsonResponse({ message: '오류' }, { status: 500 }));

    expect(await screen.findByText(t.loadFailed)).toBeInTheDocument();
  });
});
