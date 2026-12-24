import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DetailPane } from './detail-pane';
import { documentProgressDetail } from './fixtures';
import { type ScreenRouteTable } from './screen-routes';

vi.mock('../../patterns/item-text');

const t = messages.documentProgress;

const filledRoutes: ScreenRouteTable = { 'SYN-SCREEN-01': '/logistics/synthetic-document' };

const NAMES = { statusName: (code: string) => code, subTypeName: (code: string) => code };

describe('DetailPane — 문서 열기', () => {
  it('표를 채우면 열기가 서고 주소를 화면에 넘긴다', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();

    render(
      <DetailPane
        detail={documentProgressDetail()}
        routes={filledRoutes}
        onOpen={onOpen}
        {...NAMES}
      />,
    );

    await user.click(screen.getByRole('button', { name: t.actions.openDocument }));

    expect(onOpen).toHaveBeenCalledWith('/logistics/synthetic-document');
  });
});
