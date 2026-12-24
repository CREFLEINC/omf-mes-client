import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { messageRow } from './fixtures';
import { MessageDetailPane } from './message-detail-pane';
import type { MessageDetailView } from './types';

const NOW = new Date('2026-08-06T12:00:00+09:00');

const renderPane = (props: Partial<Parameters<typeof MessageDetailPane>[0]> = {}) => {
  render(
    <MessageDetailPane
      view={messageRow()}
      isLoading={false}
      loadError={null}
      now={NOW}
      {...props}
    />,
  );
};

const fieldValue = (label: string): string =>
  screen.getByText(label, { selector: 'dt' }).parentElement?.querySelector('dd')?.textContent ?? '';

describe('MessageDetailPane — 항목', () => {
  it('목록에 없던 항목이 전부 나온다', () => {
    renderPane({
      view: messageRow({
        directionCode: 'INBOUND',
        targetTypeCode: 'SAMPLE_TARGET',
        targetId: 9101,
        sentAt: '2026-08-04T09:13:00+09:00',
        completedAt: '2026-08-04T09:15:00+09:00',
        lockedBy: 'sync-worker-01',
        lockedAt: '2026-08-04T11:20:00+09:00',
        availableAt: '2026-08-07T09:20:00+09:00',
      }),
    });

    expect(fieldValue('문서 번호')).toBe('SAMPLE-KEY-0001');
    expect(fieldValue('연동 항목')).toBe('IF-SAMPLE-A');
    expect(fieldValue('송수신 구분')).toBe('수신');
    expect(screen.getByText('2026-08-04 09:20부터 처리 중')).toBeInTheDocument();
    expect(fieldValue('전송 일시')).toBe('2026-08-04 07:13');
    expect(fieldValue('완료 일시')).toBe('2026-08-04 07:15');
    expect(fieldValue('다음 재시도 일시')).toBe('2026-08-07 07:20');
    expect(screen.queryByText('대상')).toBeNull();
    expect(screen.queryByText(/sync-worker-01/)).toBeNull();
    expect(screen.queryByText(/SAMPLE_TARGET/)).toBeNull();
  });

  it('null인 값은 빈 칸이 아니라 「—」로 나온다', () => {
    renderPane({
      view: messageRow({
        sentAt: null,
        completedAt: null,
        lockedAt: null,
        lockedBy: null,
        lastErrorMessage: null,
      }),
    });

    expect(fieldValue('전송 일시')).toBe('—');
    expect(fieldValue('완료 일시')).toBe('—');
    expect(screen.queryByText(/처리 중/)).toBeNull();
    expect(screen.queryByText('다음 재시도 일시')).toBeNull();
    expect(screen.queryByText('오류 내용')).toBeNull();
  });

  it('오류 내용이 있으면 정보 상자 바로 아래에 전체 폭으로 선다(#358)', () => {
    renderPane({ view: messageRow({ lastErrorMessage: 'ERP 응답 없음' }) });

    const error = screen.getByText('ERP 응답 없음').closest('.integration-sync-detail-error');
    expect(error).not.toBeNull();
    expect(error?.previousElementSibling).toHaveClass('detail-head');
  });

  it('상자 맨 위에 「연동 이력 상세」 제목이 선다(#358)', () => {
    renderPane();

    expect(screen.getByRole('heading', { level: 2, name: '연동 이력 상세' })).toBeInTheDocument();
  });

  it('정보 상자 하나에 문서 번호 · 상태 → 연동 항목 · 송수신 구분 · 재시도 횟수 → 발생 · 전송 · 완료 일시 순으로 선다(#358)', () => {
    renderPane();

    const boxes = document.querySelectorAll('.detail-head');
    expect(boxes).toHaveLength(1);
    const labels = [...(boxes[0] as HTMLElement).querySelectorAll('dt')].map(
      (dt) => dt.textContent,
    );
    expect(labels).toEqual([
      '문서 번호',
      '상태',
      '연동 항목',
      '송수신 구분',
      '재시도 횟수',
      '연동일시',
      '전송 일시',
      '완료 일시',
    ]);
  });

  it('시도 횟수가 0이어도 그대로 보인다', () => {
    renderPane({ view: messageRow({ retryCount: 0 }) });

    expect(fieldValue('재시도 횟수')).toBe('0회');
  });

  it('처리 중인데 시작 시각이 없으면 「처리 중」만 낸다 — 시각을 지어내지 않는다', () => {
    renderPane({ view: messageRow({ lockedBy: 'sync-worker-01', lockedAt: null }) });

    expect(screen.getByText('처리 중')).toBeInTheDocument();
    expect(screen.queryByText(/부터 처리 중/)).toBeNull();
  });
});

describe('MessageDetailPane — 전송 내용 구획', () => {
  it('늘 잠긴 「전송 내용 보기」 단추와 그 사유 안내를 두지 않는다(사용자 지시 2026-10-27)', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: '전송 내용 보기' })).toBeNull();
    expect(screen.queryByText(/열람 범위가 정해진 뒤/)).toBeNull();
  });

  it('화면 타입에 전문이 없어 그릴 값 자체가 없다', () => {
    const view: MessageDetailView = messageRow();

    expect(Object.keys(view)).not.toContain('payload');
  });

  it('전문이 실린 객체가 들어와도 그 값을 그리지 않는다', () => {
    const marker = 'SAMPLE-PAYLOAD-MARKER';
    const leaked = { ...messageRow(), payload: { sampleField: marker } } as MessageDetailView;

    renderPane({ view: leaked });

    expect(screen.queryByText(marker)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(marker);
    expect(document.body.textContent).not.toContain('sampleField');
  });
});

describe('MessageDetailPane — 불러오는 중과 실패', () => {
  it('아직 받지 못했으면 빈 값을 자료로 보이지 않는다', () => {
    renderPane({ view: undefined, isLoading: true });

    expect(
      screen.getByRole('status', { name: '연동 이력 정보를 불러오는 중' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('방향')).not.toBeInTheDocument();
  });

  it('실패하면 항목 대신 실패 표시를 낸다', () => {
    renderPane({ loadError: <p>불러오지 못했습니다</p> });

    expect(screen.getByText('불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByText('방향')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '전송 내용 보기' })).not.toBeInTheDocument();
  });
});

describe('MessageDetailPane — 보내는 내용', () => {
  const SEND_CONTENT = {
    stateCode: 'SENT',
    blockedReason: null,
    isCancellation: false,
    erpOrderNo: 'SAMPLE-PD-0001',
    itemCode: null,
    itemName: null,
    goodQty: null,
    defectQty: null,
    movementTypeCode: 'I01',
    storageLocationCodes: ['WH22'],
    reportDate: '2026-12-16',
    lineCount: 1,
    lines: [
      {
        itemCode: 'SAMPLE-MAT-01',
        itemName: '견본 자재 1',
        qty: 672,
        uomCode: 'EA',
        storageLocationCode: 'WH22',
      },
    ],
  };

  const renderWithContent = (interfaceCode: string) => {
    const requested: string[] = [];
    const stub = createStubFetch([
      {
        match: (request) =>
          request.method === 'GET' &&
          new URL(request.url).pathname === '/integration/messages/9001/send-content',
        respond: () => jsonResponse(SEND_CONTENT),
      },
    ]);
    renderWithProviders(
      <MessageDetailPane
        view={messageRow({ interfaceCode })}
        isLoading={false}
        loadError={null}
        now={NOW}
      />,
      {
        fetch: (request) => {
          requested.push(new URL(request.url).pathname);
          return stub(request);
        },
      },
    );
    return requested;
  };

  it('자재 소모 송신 건이면 ERP 로 보낸 내용과 자재별 수량을 함께 보인다', async () => {
    renderWithContent('IF-OTHER-ISSUE-SEND');

    const content = within(await screen.findByRole('region', { name: '보내는 내용' }));
    const lines = await content.findByRole('table', { name: '자재별 수량' });
    const valueOf = (label: string): string =>
      content.getByText(label, { selector: 'dt' }).parentElement?.querySelector('dd')
        ?.textContent ?? '';
    expect(valueOf('송신 내용')).toBe('보냄');
    expect(valueOf('ERP W/O 번호')).toBe('SAMPLE-PD-0001');
    expect(valueOf('수불유형')).toBe('I01');
    expect(valueOf('자재 수')).toBe('1종');
    expect(within(lines).getByText('SAMPLE-MAT-01')).toBeInTheDocument();
    expect(within(lines).getByText('672')).toBeInTheDocument();
  });

  const renderMoveDay = (targetTypeCode: string) => {
    const requested: string[] = [];
    const stub = createStubFetch([
      {
        match: (request) =>
          new URL(request.url).pathname === '/integration/messages/9001/send-content',
        respond: () =>
          jsonResponse({
            ...SEND_CONTENT,
            erpOrderNo: null,
            movementTypeCode: 'T02',
            storageLocationCodes: ['WH10'],
            reportDate: '2026-12-21',
            lines: [
              {
                itemCode: 'SAMPLE-MAT-01',
                itemName: '견본 자재 1',
                qty: 108,
                uomCode: 'EA',
                storageLocationCode: 'WH10',
                toStorageLocationCode: 'WH22',
              },
            ],
          }),
      },
      {
        match: (request) =>
          new URL(request.url).pathname === '/integration/messages/9001/move-receipts',
        respond: () =>
          jsonResponse({
            items: [
              {
                documentTypeCode: 'SHOPFLOOR_RECEIPT',
                documentId: 1,
                documentNo: 'SAMPLE-SR-1',
                sourceDocumentNo: 'SAMPLE-GI-1',
                businessDate: '2026-12-21',
                receivedAt: '2026-12-21T09:10:00+07:00',
                itemCode: 'SAMPLE-MAT-01',
                itemName: '견본 자재 1',
                qty: 60,
                uomCode: 'EA',
                isCancellation: false,
              },
              {
                documentTypeCode: 'SHOPFLOOR_RECEIPT',
                documentId: 2,
                documentNo: 'SAMPLE-SR-2',
                sourceDocumentNo: 'SAMPLE-GI-2',
                businessDate: '2026-12-21',
                receivedAt: '2026-12-21T14:30:00+07:00',
                itemCode: 'SAMPLE-MAT-01',
                itemName: '견본 자재 1',
                qty: 48,
                uomCode: 'EA',
                isCancellation: true,
              },
            ],
          }),
      },
    ]);
    renderWithProviders(
      <MessageDetailPane
        view={messageRow({ interfaceCode: 'IF-MAT-MOVE-SEND', targetTypeCode })}
        isLoading={false}
        loadError={null}
        now={NOW}
      />,
      {
        fetch: (request) => {
          requested.push(new URL(request.url).pathname);
          return stub(request);
        },
      },
    );
    return requested;
  };

  it('하루 합산 이동이면 보낸 창고 · 받은 창고 · 이동일과 합쳐진 수령 전표를 보인다', async () => {
    renderMoveDay('MOVE_DAY');

    const content = within(await screen.findByRole('region', { name: '보내는 내용' }));
    const valueOf = (label: string): string =>
      content.getByText(label, { selector: 'dt' }).parentElement?.querySelector('dd')
        ?.textContent ?? '';
    await content.findByRole('table', { name: '자재별 수량' });
    expect(valueOf('수불유형')).toBe('T02');
    expect(valueOf('보낸 창고')).toBe('WH10');
    expect(valueOf('받은 창고')).toBe('WH22');
    expect(valueOf('이동일')).toBe('2026-12-21');
    expect(content.queryByText('ERP W/O 번호')).toBeNull();

    const receipts = await content.findByRole('table', { name: '합쳐진 수령 전표' });
    expect(within(receipts).getByText('SAMPLE-GI-1')).toBeInTheDocument();
    expect(within(receipts).getByText('보충 출고 수령 취소')).toBeInTheDocument();
  });

  it('하루 합산이 아닌 창고 간 이동 송신은 보내는 내용을 조회하지 않는다', () => {
    const requested = renderMoveDay('GOODS_ISSUE');

    expect(screen.queryByRole('region', { name: '보내는 내용' })).toBeNull();
    expect(requested).toEqual([]);
  });

  it('생산입고 · 자재 소모가 아닌 연동 항목은 보내는 내용을 조회하지 않는다', () => {
    const requested = renderWithContent('IF-GR-SEND');

    expect(screen.queryByRole('region', { name: '보내는 내용' })).toBeNull();
    expect(requested).toEqual([]);
  });
});
