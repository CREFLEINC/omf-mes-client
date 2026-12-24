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

describe('MessageDetailPane — 전송 내용 구획', () => {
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
