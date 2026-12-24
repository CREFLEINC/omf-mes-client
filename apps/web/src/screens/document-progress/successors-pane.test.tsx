import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { documentSuccessorFixtures } from './fixtures';
import { type ScreenRouteTable } from './screen-routes';
import { SuccessorsPane } from './successors-pane';

const t = messages.documentProgress;

const filledRoutes: ScreenRouteTable = { 'SYN-SCREEN-02': '/logistics/synthetic-successor' };

describe('SuccessorsPane', () => {
  it('열기를 누르면 표가 정한 주소를 화면에 넘긴다', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();

    render(
      <SuccessorsPane
        successors={documentSuccessorFixtures}
        routes={filledRoutes}
        onOpen={onOpen}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: t.actions.openSuccessor('SYN-GI-2026-0101') }),
    );

    expect(onOpen).toHaveBeenCalledWith('/logistics/synthetic-successor');
  });
});
