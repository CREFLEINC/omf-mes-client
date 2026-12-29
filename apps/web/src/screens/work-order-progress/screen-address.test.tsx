import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderScreen, WORK_ORDER } from './screen-harness';

const t = messages.workOrderProgress;

describe('WorkOrderProgressScreen — 주소 수명', () => {
  describe('갱신', () => {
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

    it('갱신을 누르면 선택한 W/O의 부족 자재도 다시 조회한다', async () => {
      const { urls, user } = renderScreen({
        route: '/production/work-order-progress?workOrderId=7001&tab=issues',
        workOrders: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }],
      });
      const previews = () => urls.filter((url) => url.endsWith('/7001/final-close-preview')).length;

      await waitFor(() => expect(previews()).toBeGreaterThan(0));
      const before = previews();
      await user.click(screen.getByRole('button', { name: t.basis.refresh }));

      await waitFor(() => expect(previews()).toBeGreaterThan(before));
    });
  });
});
