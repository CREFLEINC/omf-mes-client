import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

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

const fieldValue = (label: string): string => {
  const cell = screen.getByText(label).closest('.parts-iqc-fact');

  return (cell?.textContent ?? '').replace(label, '');
};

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

    expect(screen.getByRole('heading', { name: 'SAMPLE-KEY-0001' })).toBeInTheDocument();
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
    expect(error?.previousElementSibling).toHaveClass('parts-iqc-facts');
  });

  it('상자 맨 위에 「연동 이력 상세」 제목이 선다(#358)', () => {
    renderPane();

    expect(screen.getByRole('heading', { level: 2, name: '연동 이력 상세' })).toBeInTheDocument();
  });

  it('정보 상자 하나에 문서 번호 → 연동 항목 · 송수신 구분 · 재시도 횟수 → 발생 · 전송 · 완료 일시 순으로 선다(#358)', () => {
    renderPane();

    const boxes = document.querySelectorAll('.parts-iqc-facts');
    expect(boxes).toHaveLength(1);
    const labels = [...(boxes[0] as HTMLElement).querySelectorAll('dt')].map(
      (dt) => dt.textContent,
    );
    expect(labels).toEqual([
      '문서 번호',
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
