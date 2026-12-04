import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { HUB_ACTIONS_ID } from './hub-actions';
import { HubSlot } from './hub-slot';

describe('HubSlot', () => {
  it('탭 막대의 일 단추 자리가 있으면 그 안에 그린다', () => {
    render(
      <>
        <div id={HUB_ACTIONS_ID} data-testid="hub" />
        <HubSlot className="hub-view-switch">
          <button type="button">요청 목록</button>
        </HubSlot>
      </>,
    );

    expect(
      within(screen.getByTestId('hub')).getByRole('button', { name: '요청 목록' }),
    ).toBeInTheDocument();
  });

  it('자리가 없으면(화면만 그린 시험 · 탭 묶음 밖) 제자리에 그린다', () => {
    const { container } = render(
      <HubSlot className="hub-view-switch">
        <button type="button">요청 목록</button>
      </HubSlot>,
    );

    expect(container.querySelector('.hub-view-switch')).toContainElement(
      screen.getByRole('button', { name: '요청 목록' }),
    );
  });
});
