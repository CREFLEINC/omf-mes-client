import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { WORK_ORDER_PROGRESS_PATH } from './filters';
import { renderScreen } from './screen-harness';

const t = messages.workOrderProgress;

const address = (): HTMLElement => screen.getByTestId('location');

describe('WorkOrderProgressScreen — 주소 수명', () => {
  it('기본 기간을 주소에도 적는다 — 지금 화면을 그대로 공유할 수 있게', async () => {
    renderScreen();

    await waitFor(() => {
      expect(address()).toHaveTextContent('from=2026-07-01');
    });
  });

  it.each([
    ['비어 있으면', '?from=&to='],
    ['달력에 없는 날이면', '?from=2026-13-45&to=2026-13-46'],
  ])('⛔ 주소의 기간이 %s 화면이 거는 기간으로 고쳐 적는다', async (_name, search) => {
    renderScreen({ route: `${WORK_ORDER_PROGRESS_PATH}${search}` });

    await waitFor(() => {
      expect(address()).toHaveTextContent('from=2026-07-01');
    });
    expect(address()).toHaveTextContent('to=2026-07-29');
  });

  it('⛔ 기간을 채워 넣으면서 고른 W/O 를 지우지 않는다', async () => {
    renderScreen({ route: `${WORK_ORDER_PROGRESS_PATH}?workOrderId=7001` });

    await waitFor(() => {
      expect(address()).toHaveTextContent('from=');
    });
    expect(address()).toHaveTextContent('workOrderId=7001');
  });

  describe('조건과 쪽', () => {
    it('조회를 누르면 고친 조건이 주소에 걸린다', async () => {
      const { user } = renderScreen();

      await user.type(screen.getByLabelText(t.filters.keyword), 'SYN-WO');
      await user.click(screen.getByRole('button', { name: t.filters.search }));

      await waitFor(() => {
        expect(address()).toHaveTextContent('q=SYN-WO');
      });
    });

    it('⛔ 조건이 바뀌면 고른 W/O 를 놓는다', async () => {
      const { user } = renderScreen({
        route: `${WORK_ORDER_PROGRESS_PATH}?from=2026-07-01&to=2026-07-31&workOrderId=7001`,
      });

      await user.click(screen.getByRole('button', { name: t.filters.search }));

      await waitFor(() => {
        expect(address()).not.toHaveTextContent('workOrderId');
      });
    });

    it('줄을 누르면 상세가 열리고 쪽은 그대로다', async () => {
      const { user } = renderScreen({
        route: `${WORK_ORDER_PROGRESS_PATH}?from=2026-07-01&to=2026-07-31&page=2`,
      });

      await user.click(await screen.findByRole('button', { name: t.list.select('SYN-WO-0007') }));

      expect(await screen.findByRole('region', { name: t.detail.title })).toHaveTextContent(
        'SYN-WO-0007',
      );
      expect(address()).toHaveTextContent('page=2');
    });

    it('고른 줄을 다시 누르면 주소에서도 놓는다', async () => {
      const { user } = renderScreen({
        route: `${WORK_ORDER_PROGRESS_PATH}?from=2026-07-01&to=2026-07-31&workOrderId=7001`,
      });

      await user.click(await screen.findByRole('button', { name: t.list.select('SYN-WO-0007') }));

      await waitFor(() => {
        expect(address()).not.toHaveTextContent('workOrderId');
      });
    });

    it('⛔ 없는 쪽을 가리키면 첫 쪽으로 되돌릴 길을 준다', async () => {
      const { user } = renderScreen({
        route: `${WORK_ORDER_PROGRESS_PATH}?from=2026-07-01&to=2026-07-31&page=9`,
        workOrders: [],
        total: 12,
      });

      expect(await screen.findByText(t.page.beyondLast)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: t.page.toFirst }));

      await waitFor(() => {
        expect(address()).not.toHaveTextContent('page=9');
      });
    });
  });

  describe('마지막 갱신 시각과 갱신', () => {
    it('기준 시각을 상시 보인다', async () => {
      renderScreen();

      await screen.findByText(/SYN-WO-0007/);
      expect(screen.getByText(/^마지막 갱신 /)).toBeInTheDocument();
    });

    it('갱신을 누르면 같은 조회를 다시 한다', async () => {
      const { urls, user } = renderScreen();

      await screen.findByText(/SYN-WO-0007/);
      const before = urls.filter((url) => url.startsWith('/production/work-orders?')).length;
      await user.click(screen.getByRole('button', { name: t.basis.refresh }));

      await waitFor(() => {
        expect(
          urls.filter((url) => url.startsWith('/production/work-orders?')).length,
        ).toBeGreaterThan(before);
      });
    });
  });
});
